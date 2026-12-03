import { execSync, spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const KEY_IDS = [
  'steelco-signing', 'tata-signing', 'chennai-signing', 'hdfc-signing', 'axis-signing', 'investor-signing',
  'citi-custody', 'citi-valuation', 'demo-issuer', 'paysim-provider', 'citi-agent',
];

async function reachable(url: string) {
  try { return (await fetch(`${url}/identities`)).ok; } catch { return false; }
}

export default async function globalSetup() {
  const databaseUrl = process.env.DATABASE_URL_TEST;
  if (!databaseUrl || !/_test$/.test(new URL(databaseUrl).pathname.replace(/^\//, '').split('?')[0])) {
    throw new Error('Set DATABASE_URL_TEST to a PostgreSQL database whose name ends in _test (it is reset).');
  }
  const emulatorUrl = process.env.LEDGER_EMULATOR_URL_TEST ?? 'http://127.0.0.1:7546';
  const keyDir = mkdtempSync(path.join(tmpdir(), 'harvey-demo-keys-'));
  for (const keyId of KEY_IDS) {
    const { privateKey } = generateKeyPairSync('ed25519');
    writeFileSync(path.join(keyDir, `${keyId}.pem`), privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 });
  }
  Object.assign(process.env, {
    HARVEY_FIXTURE_VERIFIER: 'true',
    DATABASE_URL: databaseUrl, NODE_ENV: 'test', LEDGER_MODE: 'emulator', LEDGER_EMULATOR_URL: emulatorUrl,
    DRUNIX_CHANNEL: 'mychannel', HARVEY_DEMO_SIGNING: 'true', HARVEY_DEMO_KEY_DIR: keyDir, JWT_SECRET: 'integration-test-secret',
  });

  const backendDir = path.resolve(__dirname, '../../..');
  execSync('npx prisma migrate reset --force --skip-seed --skip-generate', { cwd: backendDir, env: process.env, stdio: 'inherit' });

  if (await reachable(emulatorUrl)) return;
  const emulatorDir = path.resolve(backendDir, '../tools/ledger-emulator');
  const binary = path.join(emulatorDir, 'bin', process.platform === 'win32' ? 'ledger-emulator.exe' : 'ledger-emulator');
  const windowsGo = 'C:\\Program Files\\Go\\bin\\go.exe';
  const go = process.env.GO_BIN ?? (process.platform === 'win32' && existsSync(windowsGo) ? `"${windowsGo}"` : 'go');
  execSync(`${go} build -o "${binary}" .`, { cwd: emulatorDir, stdio: 'inherit' });
  const child = spawn(binary, [], { cwd: emulatorDir, env: { ...process.env, EMULATOR_PORT: new URL(emulatorUrl).port }, stdio: 'ignore' });
  (globalThis as { __EMULATOR__?: typeof child }).__EMULATOR__ = child;
  for (let i = 0; i < 240; i += 1) {
    if (await reachable(emulatorUrl)) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Ledger emulator did not start at ${emulatorUrl}`);
}
