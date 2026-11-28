// Integration test context: real Postgres (tasr_test), the ledger emulator, a container wired
// exactly like production, and helpers to drive the outbox to completion.
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import { PrismaClient } from '@prisma/client';
import { loadConfig, setConfig, type AppConfig } from '../../config/env';
import { buildContainer, type Container } from '../../container';
import { ensureDevKeys, type DevKeyFile } from '../../config/dev-keys';
import { EmulatorLedgerAdapter } from '../../integrations/drunix/emulator.adapter';
import { seedRail } from '../../seed/rail-seed';
import { drainOutbox } from '../../workers/runner';

export type TestContext = {
  container: Container;
  db: PrismaClient;
  emulator: EmulatorLedgerAdapter;
  devKeys: DevKeyFile;
  config: AppConfig;
  drain(options?: { maxJobs?: number; jobTypes?: string[] }): Promise<Awaited<ReturnType<typeof drainOutbox>>>;
  close(): Promise<void>;
};

const SHARED_KEYS = path.join(os.tmpdir(), 'harvey-test-dev-keys.json');

export async function truncateAll(db: PrismaClient): Promise<void> {
  const tables = await db.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
}

/** Fresh DB + fresh ledger, seeded and bootstrapped. */
export async function createTestContext(overrides: Partial<Record<keyof AppConfig, string>> = {}): Promise<TestContext> {
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'harvey-storage-'));
  const config = loadConfig({
    ...process.env,
    NODE_ENV: 'test',
    LEDGER_MODE: 'emulator',
    DEV_KEYS_FILE: SHARED_KEYS,
    STORAGE_DIR: storageDir,
    DEMO_WALLET_ENABLED: 'true',
    ALLOW_OPEN_ROLE_SIGNUP: 'false',
    LEDGER_MAX_ATTEMPTS: '3',
    ...overrides,
  } as NodeJS.ProcessEnv);
  setConfig(config);
  const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  const emulator = new EmulatorLedgerAdapter(config.LEDGER_EMULATOR_URL, config.DRUNIX_CHANNEL);
  await truncateAll(db);
  await emulator.reset();
  const devKeys = ensureDevKeys(SHARED_KEYS);
  await seedRail(db, devKeys, { includeCoreUsers: true });
  const container = buildContainer({ config, db, ledger: emulator });
  await container.governance.bootstrap(devKeys);
  return {
    container,
    db,
    emulator,
    devKeys,
    config,
    drain: (options = {}) => drainOutbox(db, container.jobs, { ignoreSchedule: true, ...options }),
    async close() {
      await emulator.setClock(null);
      await db.$disconnect();
      fs.rmSync(storageDir, { recursive: true, force: true });
    },
  };
}
