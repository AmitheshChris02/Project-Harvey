import { z } from 'zod';

const bool = (fallback: boolean) =>
  z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((value) => (value === undefined ? fallback : value === 'true' || value === '1'));

const int = (fallback: number) =>
  z
    .string()
    .regex(/^\d+$/)
    .optional()
    .transform((value) => (value === undefined ? fallback : Number(value)));

const isDev = (process.env.NODE_ENV ?? 'development') !== 'production';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: int(3001),
  CORS_ORIGIN: z.string().default('http://localhost:5174'),
  DATABASE_URL: z.string().optional(),
  JWT_SECRET: isDev ? z.string().default('dev-secret-change-me') : z.string().min(32),
  ALLOW_OPEN_ROLE_SIGNUP: bool(isDev),
  LEGACY_ROUTES_ENABLED: bool(true),
  STORAGE_DIR: z.string().default('./storage'),
  UPLOAD_MAX_BYTES: int(10 * 1024 * 1024),
  LEDGER_MODE: z.enum(['emulator', 'gateway']).default('emulator'),
  LEDGER_EMULATOR_URL: z.string().url().default('http://127.0.0.1:7545'),
  DRUNIX_CHANNEL: z.string().default('mychannel'),
  DRUNIX_CHAINCODE: z.string().default('trusted-asset'),
  DRUNIX_PEER_ENDPOINT: z.string().default('localhost:7051'),
  DRUNIX_PEER_HOST_ALIAS: z.string().default('peer0.org1.example.com'),
  DRUNIX_PEER_TLS_CERT_PATH: z.string().optional(),
  DRUNIX_IDENTITIES_FILE: z.string().default('./config/drunix-identities.json'),
  LEDGER_EVALUATE_TIMEOUT_MS: int(5000),
  LEDGER_ENDORSE_TIMEOUT_MS: int(15000),
  LEDGER_SUBMIT_TIMEOUT_MS: int(5000),
  LEDGER_COMMIT_TIMEOUT_MS: int(60000),
  LEDGER_MAX_ATTEMPTS: int(5),
  DEMO_WALLET_ENABLED: bool(isDev),
  DEV_KEYS_FILE: z.string().default('./.keys/dev-keys.json'),
  CHALLENGE_TTL_SECONDS: int(600),
  PURCHASE_TTL_SECONDS: int(900),
  VERIFY_MAX_ATTEMPTS: int(5),
  WORKER_POLL_MS: int(500),
  WORKER_BATCH: int(10),
  WORKER_LEASE_MS: int(30000),
  SCHEDULER_INTERVAL_MS: int(60000),
  SSE_POLL_MS: int(500),
  SSE_HEARTBEAT_MS: int(15000),
  AUTO_CLOSE_WITH_DEMO_WALLET: bool(false),
  PAYMENT_PROVIDER_ID: z.string().default('ORG-PAYSIM'),
  SERVICING_AGENT_ID: z.string().default('ORG-CITI'),
});

export type AppConfig = z.infer<typeof schema>;

let cached: AppConfig | null = null;

/** Parses and validates the environment once. Throws with every invalid variable listed. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = schema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new Error(`Invalid configuration: ${issues}`);
  }
  return result.data;
}

export function config(): AppConfig {
  if (!cached) cached = loadConfig();
  return cached;
}

/** Test hook: replace the cached configuration. */
export function setConfig(value: AppConfig): void {
  cached = value;
}
