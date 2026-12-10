import {
  type CallerIdValidationResult,
  type DestinationType,
  type OriginClassification,
  type RateEntry,
  usdToMicroUsd,
} from '../types.js';

/**
 * E.164 strict validation regex (+ followed by 8 to 15 digits, never starting with 0)
 */
const E164_REGEX = /^\+[1-9]\d{7,14}$/;

/**
 * EEA country calling codes (EU + Iceland, Liechtenstein, Norway)
 */
const EEA_CALLING_PREFIXES: Array<{ prefix: string; iso: string }> = [
  { prefix: '+31', iso: 'NL' },
  { prefix: '+32', iso: 'BE' },
  { prefix: '+33', iso: 'FR' },
  { prefix: '+34', iso: 'ES' },
  { prefix: '+351', iso: 'PT' },
  { prefix: '+352', iso: 'LU' },
  { prefix: '+353', iso: 'IE' },
  { prefix: '+354', iso: 'IS' },
  { prefix: '+357', iso: 'CY' },
  { prefix: '+358', iso: 'FI' },
  { prefix: '+359', iso: 'BG' },
  { prefix: '+36', iso: 'HU' },
  { prefix: '+370', iso: 'LT' },
  { prefix: '+371', iso: 'LV' },
  { prefix: '+372', iso: 'EE' },
  { prefix: '+385', iso: 'HR' },
  { prefix: '+386', iso: 'SI' },
  { prefix: '+39', iso: 'IT' },
  { prefix: '+40', iso: 'RO' },
  { prefix: '+420', iso: 'CZ' },
  { prefix: '+421', iso: 'SK' },
  { prefix: '+423', iso: 'LI' },
  { prefix: '+43', iso: 'AT' },
  { prefix: '+45', iso: 'DK' },
  { prefix: '+46', iso: 'SE' },
  { prefix: '+47', iso: 'NO' },
  { prefix: '+48', iso: 'PL' },
  { prefix: '+49', iso: 'DE' },
  { prefix: '+30', iso: 'GR' },
  { prefix: '+356', iso: 'MT' },
].sort((a, b) => b.prefix.length - a.prefix.length);

/**
 * Default configurable Twilio Elastic SIP Trunking reference rate table (USD/min).
 * Verify actual rates in Twilio Console before production activation.
 */
export const DEFAULT_TWILIO_NL_RATE_TABLE: RateEntry[] = [
  {
    countryIso: 'NL',
    destinationType: 'mobile',
    originClassification: 'eea',
    rateMicroUsdPerMinute: usdToMicroUsd(0.0201),
    billingIncrementSeconds: 60,
    minimumBillableSeconds: 60,
    rateVersion: 'twilio-nl-ref-2026-v1',
  },
  {
    countryIso: 'NL',
    destinationType: 'mobile',
    originClassification: 'non_eea',
    rateMicroUsdPerMinute: usdToMicroUsd(0.2723),
    billingIncrementSeconds: 60,
    minimumBillableSeconds: 60,
    rateVersion: 'twilio-nl-ref-2026-v1',
  },
  {
    countryIso: 'NL',
    destinationType: 'landline',
    originClassification: 'eea',
    rateMicroUsdPerMinute: usdToMicroUsd(0.0139),
    billingIncrementSeconds: 60,
    minimumBillableSeconds: 60,
    rateVersion: 'twilio-nl-ref-2026-v1',
  },
  {
    countryIso: 'NL',
    destinationType: 'landline',
    originClassification: 'non_eea',
    rateMicroUsdPerMinute: usdToMicroUsd(0.045),
    billingIncrementSeconds: 60,
    minimumBillableSeconds: 60,
    rateVersion: 'twilio-nl-ref-2026-v1',
  },
];

export const DEFAULT_BLOCKED_PREFIXES = [
  '+31900',
  '+31906',
  '+31909',
  '+3184',
  '+3187',
  '+3118',
  '+3197',
];

export function isValidE164(phoneNumber: string): boolean {
  return E164_REGEX.test(phoneNumber.trim());
}

export function maskPhoneNumber(phoneNumber: string): string {
  const clean = phoneNumber.trim();
  if (clean.length <= 6) return '***';
  return `${clean.slice(0, 4)}****${clean.slice(-3)}`;
}

export function detectCountryIso(e164: string): string | null {
  for (const entry of EEA_CALLING_PREFIXES) {
    if (e164.startsWith(entry.prefix)) {
      return entry.iso;
    }
  }
  if (e164.startsWith('+1')) return 'US';
  if (e164.startsWith('+44')) return 'GB';
  return null;
}

export function classifyDestination(e164: string): {
  countryIso: string | null;
  destinationType: DestinationType;
} {
  const countryIso = detectCountryIso(e164);
  if (countryIso === 'NL') {
    if (/^\+3190[069]/.test(e164) || /^\+3118/.test(e164)) {
      return { countryIso: 'NL', destinationType: 'premium' };
    }
    if (/^\+316\d{8}$/.test(e164)) {
      return { countryIso: 'NL', destinationType: 'mobile' };
    }
    if (/^\+31[1-578]\d{7,8}$/.test(e164)) {
      return { countryIso: 'NL', destinationType: 'landline' };
    }
    return { countryIso: 'NL', destinationType: 'unknown' };
  }
  return { countryIso, destinationType: 'unknown' };
}

export function classifyCallerIdOrigin(callerId: string): OriginClassification {
  const clean = callerId.trim();
  if (!isValidE164(clean)) return 'unknown';
  for (const entry of EEA_CALLING_PREFIXES) {
    if (clean.startsWith(entry.prefix)) {
      return 'eea';
    }
  }
  return 'non_eea';
}

/**
 * Crucial EEA Rate Protection check:
 * Validates E.164 format, authorized Caller ID list, and EEA origin classification
 * so outbound NL mobile calls do not accidentally incur $0.2723/min instead of $0.0201/min.
 */
export function validateCallerIdForEeaProtection(
  callerId: string,
  allowedCallerIds: string[],
  allowNonEeaOverride = false
): CallerIdValidationResult {
  const normalized = callerId.trim();
  if (!isValidE164(normalized)) {
    return {
      valid: false,
      originClassification: 'unknown',
      reason: 'Caller ID is not in valid E.164 format.',
    };
  }

  const normalizedAllowed = new Set(allowedCallerIds.map((c) => c.trim()));
  if (!normalizedAllowed.has(normalized)) {
    return {
      valid: false,
      normalizedCallerId: normalized,
      originClassification: classifyCallerIdOrigin(normalized),
      reason: 'Caller ID is not in the authorized organization Caller ID list.',
    };
  }

  const originClassification = classifyCallerIdOrigin(normalized);
  if (originClassification !== 'eea' && !allowNonEeaOverride) {
    return {
      valid: false,
      normalizedCallerId: normalized,
      originClassification,
      reason:
        'Caller ID does not qualify for EEA origin classification. Blocked to prevent non-EEA surcharge ($0.2723/min vs $0.0201/min for NL mobile).',
    };
  }

  return {
    valid: true,
    normalizedCallerId: normalized,
    originClassification,
  };
}

export function lookupEstimatedRate(
  destinationE164: string,
  originClassification: OriginClassification,
  rateTable: RateEntry[] = DEFAULT_TWILIO_NL_RATE_TABLE
): RateEntry | null {
  const { countryIso, destinationType } = classifyDestination(destinationE164);
  if (!countryIso || destinationType === 'premium' || destinationType === 'unknown') {
    return null;
  }
  return (
    rateTable.find(
      (r) =>
        r.countryIso === countryIso &&
        r.destinationType === destinationType &&
        r.originClassification === originClassification
    ) || null
  );
}

export function calculateBillableCostMicroUsd(
  durationSeconds: number,
  rate: RateEntry
): number {
  if (durationSeconds <= 0) return 0;
  const billedSeconds = Math.max(
    rate.minimumBillableSeconds,
    Math.ceil(durationSeconds / rate.billingIncrementSeconds) * rate.billingIncrementSeconds
  );
  return Math.ceil((billedSeconds * rate.rateMicroUsdPerMinute) / 60);
}
