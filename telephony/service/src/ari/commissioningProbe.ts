import { readFile } from 'node:fs/promises';
import { AsteriskAriClient } from './ariClient.js';

const credentialPath = '/run/crmos-ari-commission/password';
const commissioningUsername = 'crmos_ari_commission';

/**
 * Read-only gate inside the API network namespace. The endpoint and user are not
 * externally parameterized. No normal API probe reads or exposes this credential.
 */
export async function verifyCommissioningAri(
  read: () => Promise<string> = () => readFile(credentialPath, 'utf8'),
  ping = (password: string) => new AsteriskAriClient({
    baseUrl: 'http://127.0.0.1:8088/ari',
    username: commissioningUsername,
    password,
    appName: 'crmos-ari-commission',
    timeoutMs: 2000,
  }).ping(),
): Promise<boolean> {
  try {
    const password = await read();
    if (!/^[a-zA-Z0-9_-]{32,128}$/.test(password)) return false;
    const result = await ping(password);
    return result.ok && typeof result.asteriskVersion === 'string' &&
      /^20\.\d+\.\d+(?:[-+.][a-zA-Z0-9.+-]+)?$/.test(result.asteriskVersion);
  } catch {
    // Do not put secret contents, error response payloads, or network paths in logs.
    return false;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ok = await verifyCommissioningAri();
  if (ok) {
    console.log('Authenticated private Asterisk 20 ARI read probe passed.');
  } else {
    console.error('Authenticated private ARI read probe failed.');
    process.exitCode = 1;
  }
}
