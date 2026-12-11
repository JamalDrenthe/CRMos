/**
 * Asterisk ARI (Asterisk REST Interface) Client.
 * Communicates strictly over internal VPC / localhost (port 8088) — never publicly exposed.
 */
export interface AriConfig {
  baseUrl: string;
  username: string;
  password: string;
  appName: string;
  timeoutMs?: number;
}

export interface AriOriginateParams {
  endpoint: string;
  callerId: string;
  channelId: string;
  appArgs?: string;
  timeoutSeconds?: number;
  variables?: Record<string, string>;
}

export class AsteriskAriClient {
  private readonly authHeader: string;
  private readonly timeoutMs: number;

  constructor(private readonly config: AriConfig) {
    this.authHeader = `Basic ${Buffer.from(`${config.username}:${config.password}`).toString('base64')}`;
    this.timeoutMs = config.timeoutMs ?? 8000;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const url = `${this.config.baseUrl.replace(/\/$/, '')}${path}`;
      const res = await fetch(url, {
        method,
        headers: {
          Authorization: this.authHeader,
          'Content-Type': 'application/json',
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`ARI ${method} ${path} failed (${res.status}): ${text.slice(0, 200)}`);
      }
      if (res.status === 204) return undefined as T;
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  public async ping(): Promise<{ ok: boolean; asteriskVersion?: string; error?: string }> {
    try {
      const info = await this.request<{ system?: { version?: string } }>('GET', '/asterisk/info');
      return { ok: true, asteriskVersion: info.system?.version };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  }

  public async originateChannel(params: AriOriginateParams): Promise<{ id: string }> {
    const qs = new URLSearchParams({
      endpoint: params.endpoint,
      app: this.config.appName,
      callerId: params.callerId,
      channelId: params.channelId,
      timeout: String(params.timeoutSeconds ?? 30),
    });
    if (params.appArgs) qs.set('appArgs', params.appArgs);
    return this.request<{ id: string }>('POST', `/channels?${qs.toString()}`, {
      variables: params.variables || {},
    });
  }

  public async hangupChannel(channelId: string, reason = 'normal'): Promise<void> {
    await this.request<void>('DELETE', `/channels/${encodeURIComponent(channelId)}?reason=${encodeURIComponent(reason)}`);
  }

  public async createMixingBridge(bridgeId: string): Promise<{ id: string }> {
    return this.request<{ id: string }>('POST', `/bridges?type=mixing&bridgeId=${encodeURIComponent(bridgeId)}`);
  }

  public async addChannelToBridge(bridgeId: string, channelId: string): Promise<void> {
    await this.request<void>(
      'POST',
      `/bridges/${encodeURIComponent(bridgeId)}/addChannel?channel=${encodeURIComponent(channelId)}`
    );
  }

  /**
   * Starts local Asterisk bridge recording (zero Twilio recording cost).
   */
  public async startBridgeRecording(bridgeId: string, recordingName: string): Promise<void> {
    const qs = new URLSearchParams({
      name: recordingName,
      format: 'wav',
      ifExists: 'fail',
      maxDurationSeconds: '1800',
      beep: 'false',
      terminateOn: 'none',
    });
    await this.request<void>('POST', `/bridges/${encodeURIComponent(bridgeId)}/record?${qs.toString()}`);
  }

  /**
   * Builds the loopback-only ARI Stasis WebSocket event subscription URL.
   */
  public buildEventsWebSocketUrl(): string {
    const parsed = new URL(this.config.baseUrl.replace(/\/$/, ''));
    parsed.protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    parsed.pathname = `${parsed.pathname}/events`;
    parsed.searchParams.set('app', this.config.appName);
    parsed.searchParams.set('api_key', `${this.config.username}:${this.config.password}`);
    return parsed.toString();
  }

  /**
   * Pushes a dynamic in-memory PJSIP configuration object via Asterisk ARI Sorcery.
   */
  private async putDynamicPjsipObject(
    objectType: 'auth' | 'aor' | 'endpoint',
    id: string,
    fields: Array<{ attribute: string; value: string }>
  ): Promise<void> {
    await this.request<unknown>(
      'PUT',
      `/asterisk/config/dynamic/res_pjsip/${encodeURIComponent(objectType)}/${encodeURIComponent(id)}`,
      { fields }
    );
  }

  /**
   * Dynamically provisions an isolated, ephemeral WebRTC agent endpoint in Asterisk memory.
   * Locked to context=crmos-agent-restricted so compromised credentials can NEVER dial PSTN directly.
   */
  public async provisionWebRtcAgentEndpoint(endpointId: string, ephemeralSecret: string): Promise<void> {
    if (!/^[a-z0-9_-]{3,40}$/.test(endpointId)) {
      throw new Error('Invalid PJSIP agent endpoint identifier.');
    }
    await this.putDynamicPjsipObject('auth', endpointId, [
      { attribute: 'auth_type', value: 'userpass' },
      { attribute: 'username', value: endpointId },
      { attribute: 'password', value: ephemeralSecret },
    ]);
    await this.putDynamicPjsipObject('aor', endpointId, [
      { attribute: 'max_contacts', value: '2' },
      { attribute: 'remove_existing', value: 'yes' },
      { attribute: 'qualify_frequency', value: '30' },
    ]);
    await this.putDynamicPjsipObject('endpoint', endpointId, [
      { attribute: 'transport', value: 'transport-wss' },
      { attribute: 'context', value: 'crmos-agent-restricted' },
      { attribute: 'aors', value: endpointId },
      { attribute: 'auth', value: endpointId },
      { attribute: 'disallow', value: 'all' },
      { attribute: 'allow', value: 'opus,alaw,ulaw' },
      { attribute: 'webrtc', value: 'yes' },
      { attribute: 'use_avpf', value: 'yes' },
      { attribute: 'media_encryption', value: 'dtls' },
      { attribute: 'dtls_auto_generate_cert', value: 'no' },
      { attribute: 'dtls_cert_file', value: '/etc/asterisk/certs/fullchain.pem' },
      { attribute: 'dtls_private_key', value: '/etc/asterisk/certs/privkey.pem' },
      { attribute: 'dtls_verify', value: 'fingerprint' },
      { attribute: 'dtls_setup', value: 'actpass' },
      { attribute: 'ice_support', value: 'yes' },
      { attribute: 'media_use_received_transport', value: 'yes' },
      { attribute: 'rtcp_mux', value: 'yes' },
      { attribute: 'direct_media', value: 'no' },
      { attribute: 'rtp_symmetric', value: 'yes' },
      { attribute: 'force_rport', value: 'yes' },
      { attribute: 'rewrite_contact', value: 'yes' },
      { attribute: 'dtmf_mode', value: 'rfc4733' },
      { attribute: 'callerid', value: `CRMos Agent <${endpointId}>` },
    ]);
  }
}
