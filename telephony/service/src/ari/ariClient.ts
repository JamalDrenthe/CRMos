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
}
