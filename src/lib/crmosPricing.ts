export const crmosPlanPrices = {
  starter: { monthly: 490, annual: 390 },
  pro: { monthly: 1190, annual: 950 },
  enterprise: { monthly: 2490, annual: 1990 },
} as const;

export const crmosTelephonyPrices = {
  setup: 2000,
  monthly: 500,
  includedAgents: 5,
  extraAgentMonthly: 50,
  perMinute: 1,
  unlimitedMonthly: 500,
} as const;

export function formatCrmosPrice(amount: number, language: 'nl' | 'en' = 'nl') {
  return `€${new Intl.NumberFormat(language === 'nl' ? 'nl-NL' : 'en-IE').format(amount)}`;
}
