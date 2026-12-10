import {
  type ProviderHealthStatus,
  type RateEntry,
  type SipTrunkConfig,
  type TelephonyProviderType,
} from '../types.js';
import { DEFAULT_TWILIO_NL_RATE_TABLE } from '../cost/eeaRateProtection.js';

export interface ProviderDialTarget {
  /** Asterisk PJSIP endpoint name (e.g. twilio-trunk-prod) */
  pjsipEndpoint: string;
  /** SIP URI dialed by Asterisk ARI (never Twilio Programmable Voice API) */
  sipDialString: string;
  callerId: string;
  customHeaders: Record<string, string>;
}

/**
 * Provider-agnostic SIP Trunk interface.
 * Asterisk remains responsible for call setup and teardown; the adapter manages
 * routing, provider metadata, health, rate tables, and usage reconciliation.
 */
export interface SipTrunkProvider {
  readonly providerType: TelephonyProviderType;
  readonly config: SipTrunkConfig;
  getDialTarget(destinationE164: string, callerId: string, crmCallId: string): ProviderDialTarget;
  getRateTable(): RateEntry[];
  checkHealth(): Promise<ProviderHealthStatus>;
}

/**
 * Primary production provider: Twilio Elastic SIP Trunking.
 * Uses SIP Termination URI (no SIP REGISTER) and TLS/SRTP via Asterisk PJSIP.
 * Explicitly does NOT use Twilio Programmable Voice Calls API.
 */
export class TwilioElasticSipProvider implements SipTrunkProvider {
  public readonly providerType: TelephonyProviderType = 'twilio_elastic_sip';

  constructor(
    public readonly config: SipTrunkConfig,
    private readonly pjsipEndpointName = 'twilio-elastic-trunk',
    private readonly rateTable: RateEntry[] = DEFAULT_TWILIO_NL_RATE_TABLE
  ) {}

  public getDialTarget(
    destinationE164: string,
    callerId: string,
    crmCallId: string
  ): ProviderDialTarget {
    return {
      pjsipEndpoint: this.pjsipEndpointName,
      sipDialString: `PJSIP/${destinationE164}@${this.pjsipEndpointName}`,
      callerId,
      customHeaders: {
        'X-CRMos-Call-Id': crmCallId,
        'X-CRMos-Org-Id': this.config.organizationId,
      },
    };
  }

  public getRateTable(): RateEntry[] {
    return this.rateTable;
  }

  public async checkHealth(): Promise<ProviderHealthStatus> {
    const uriConfigured = Boolean(
      this.config.terminationUri && this.config.terminationUri.endsWith('.pstn.twilio.com')
    );
    return {
      providerId: this.config.providerId,
      providerType: this.providerType,
      healthy: this.config.enabled && uriConfigured && this.config.tlsEnabled && this.config.srtpEnabled,
      latencyMs: null,
      lastCheckedAt: new Date().toISOString(),
      message: uriConfigured
        ? `Twilio Elastic SIP Trunk configured (${this.config.terminationUri}, edge: ${this.config.edgeLocation}). Live SIP OPTIONS probe runs from Asterisk.`
        : 'Twilio Termination URI missing or invalid (*.pstn.twilio.com required).',
    };
  }
}

/**
 * Generic RFC 3261 SIP Trunk adapter (BYO SIP Trunk / Model B).
 */
export class GenericSipProvider implements SipTrunkProvider {
  public readonly providerType: TelephonyProviderType = 'generic_sip';

  constructor(
    public readonly config: SipTrunkConfig,
    private readonly pjsipEndpointName = 'generic-sip-trunk',
    private readonly rateTable: RateEntry[] = DEFAULT_TWILIO_NL_RATE_TABLE
  ) {}

  public getDialTarget(
    destinationE164: string,
    callerId: string,
    crmCallId: string
  ): ProviderDialTarget {
    return {
      pjsipEndpoint: this.pjsipEndpointName,
      sipDialString: `PJSIP/${destinationE164}@${this.pjsipEndpointName}`,
      callerId,
      customHeaders: {
        'X-CRMos-Call-Id': crmCallId,
      },
    };
  }

  public getRateTable(): RateEntry[] {
    return this.rateTable;
  }

  public async checkHealth(): Promise<ProviderHealthStatus> {
    return {
      providerId: this.config.providerId,
      providerType: this.providerType,
      healthy: this.config.enabled && Boolean(this.config.terminationUri),
      latencyMs: null,
      lastCheckedAt: new Date().toISOString(),
      message: this.config.terminationUri
        ? `Generic SIP Trunk ready (${this.config.terminationUri}).`
        : 'Termination URI not configured.',
    };
  }
}

// Prepared future provider adapters (zero changes needed in Agent Workspace / Dialer)
export class TelnyxSipProvider extends GenericSipProvider {
  public override readonly providerType: TelephonyProviderType = 'telnyx_sip';
}

export class RedworksSipProvider extends GenericSipProvider {
  public override readonly providerType: TelephonyProviderType = 'redworks_sip';
}

export class CMComSipProvider extends GenericSipProvider {
  public override readonly providerType: TelephonyProviderType = 'cmcom_sip';
}

export class DidwwSipProvider extends GenericSipProvider {
  public override readonly providerType: TelephonyProviderType = 'didww_sip';
}

export function createSipProvider(config: SipTrunkConfig, pjsipEndpoint?: string): SipTrunkProvider {
  switch (config.providerType) {
    case 'twilio_elastic_sip':
      return new TwilioElasticSipProvider(config, pjsipEndpoint || `twilio-${config.providerId}`);
    case 'telnyx_sip':
      return new TelnyxSipProvider(config, pjsipEndpoint || `telnyx-${config.providerId}`);
    case 'redworks_sip':
      return new RedworksSipProvider(config, pjsipEndpoint || `redworks-${config.providerId}`);
    case 'cmcom_sip':
      return new CMComSipProvider(config, pjsipEndpoint || `cmcom-${config.providerId}`);
    case 'didww_sip':
      return new DidwwSipProvider(config, pjsipEndpoint || `didww-${config.providerId}`);
    case 'generic_sip':
    default:
      return new GenericSipProvider(config, pjsipEndpoint || `generic-${config.providerId}`);
  }
}

/**
 * Multi-tenant Provider Registry supporting both Model A (CRMos Managed)
 * and Model B (Bring Your Own SIP Trunk) with priority failover.
 */
export class SipProviderRegistry {
  private readonly providers = new Map<string, SipTrunkProvider>();

  public register(provider: SipTrunkProvider): void {
    this.providers.set(provider.config.providerId, provider);
  }

  public getForOrganization(organizationId: string): SipTrunkProvider[] {
    const tenantProviders = Array.from(this.providers.values())
      .filter(
        (p) =>
          p.config.enabled &&
          (p.config.organizationId === organizationId || p.config.tenantModel === 'crmos_managed')
      )
      .sort((a, b) => {
        // Prefer organization's BYO trunk over shared managed trunk if both exist
        const aIsByo = a.config.organizationId === organizationId && a.config.tenantModel === 'byo_sip_trunk';
        const bIsByo = b.config.organizationId === organizationId && b.config.tenantModel === 'byo_sip_trunk';
        if (aIsByo !== bIsByo) return aIsByo ? -1 : 1;
        return a.config.priority - b.config.priority;
      });
    return tenantProviders;
  }

  public selectPrimary(organizationId: string): SipTrunkProvider | null {
    return this.getForOrganization(organizationId)[0] || null;
  }
}
