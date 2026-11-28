// Integration test bootstrap: points Prisma at the test database, applies migrations
// and starts the ledger emulator if one is not already listening.
import { execSync, spawn } from 'child_process';
import * as path from 'path';
import { existsSync } from 'fs';

const EMULATOR_URL = process.env.LEDGER_EMULATOR_URL ?? 'http://127.0.0.1:7546';

async function reachable(url: string): Promise<boolean> {
  try {
    const response = await fetch(`${url}/identities`);
    return response.ok;
  } catch {
    return false;
  }
}

export default async function globalSetup(): Promise<void> {
  const databaseUrl =
    process.env.DATABASE_URL_TEST ?? 'postgresql://postgres:password@127.0.0.1:5432/tasr_test';
  // The reset below deletes every row, so refuse anything that is not clearly a test database.
  const databaseName = new URL(databaseUrl).pathname.replace(/^\//, '');
  if (!/_test$/.test(databaseName)) {
    throw new Error(`Refusing to reset "${databaseName}": DATABASE_URL_TEST must name a database ending in _test.`);
  }
  process.env.DATABASE_URL = databaseUrl;
  process.env.LEDGER_EMULATOR_URL = EMULATOR_URL;
  process.env.NODE_ENV = 'test';

  const backendDir = path.resolve(__dirname, '../../..');
  execSync('npx prisma migrate reset --force --skip-seed --skip-generate', {
    cwd: backendDir,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'inherit',
  });

  if (await reachable(EMULATOR_URL)) return;
  const port = new URL(EMULATOR_URL).port || '7546';
  const emulatorDir = path.resolve(backendDir, '../tools/ledger-emulator');
  const binary = path.join(emulatorDir, 'bin', process.platform === 'win32' ? 'ledger-emulator.exe' : 'ledger-emulator');
  // Always rebuild so contract changes are picked up; go build is incremental.
  const windowsGo = 'C:\\Program Files\\Go\\bin\\go.exe';
  const goBinary = process.env.GO_BIN ?? (process.platform === 'win32' && existsSync(windowsGo) ? `"${windowsGo}"` : 'go');
  execSync(`${goBinary} build -o "${binary}" .`, { cwd: emulatorDir, stdio: 'inherit' });
  const child = spawn(binary, [], {
    cwd: emulatorDir,
    env: { ...process.env, EMULATOR_PORT: port },
    stdio: 'ignore',
    detached: false,
  });
  (globalThis as { __EMULATOR__?: typeof child }).__EMULATOR__ = child;
  for (let i = 0; i < 240; i += 1) {
    if (await reachable(EMULATOR_URL)) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Ledger emulator did not start at ${EMULATOR_URL}`);
}
