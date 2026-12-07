export function cleanPhoneNumber(phone?: string): string {
  if (!phone) return '';
  // Remove spaces, dashes, parentheses
  let cleaned = phone.replace(/[\s\-()]/g, '');
  // Convert Dutch national 06 to +316
  if (cleaned.startsWith('06') && cleaned.length === 10) {
    cleaned = '+31' + cleaned.substring(1);
  } else if (cleaned.startsWith('0') && cleaned.length >= 9 && !cleaned.startsWith('00')) {
    cleaned = '+31' + cleaned.substring(1);
  }
  cleaned = cleaned.replace(/^00/, '+');
  return /^\+[1-9]\d{6,14}$/.test(cleaned) ? cleaned : '';
}
