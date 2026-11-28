// Composition root: builds ports and services from configuration. Tests build their own
// container with test configuration and the same wiring.
import { PrismaClient } from '@prisma/client';
import { config as loadAppConfig, type AppConfig } from './config/env';
import type { Db } from './lib/db';
import { EmulatorLedgerAdapter } from './integrations/drunix/emulator.adapter';
import type { GatewayLedgerAdapter as GatewayAdapterType } from './integrations/drunix/gateway.adapter';
import { loadFabricIdentities } from './integrations/drunix/identities';

// Loaded lazily: fabric-gateway pulls ESM-only crypto that is only needed in gateway mode.
function gatewayAdapter(): typeof GatewayAdapterType {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require('./integrations/drunix/gateway.adapter') as { GatewayLedgerAdapter: typeof GatewayAdapterType }).GatewayLedgerAdapter;
}
import type { LedgerPort } from './ports/ledger.port';
import { LedgerOperationService, LEDGER_SUBMIT } from './services/ledger-operation.service';
import { GovernanceLedgerService } from './services/governance-ledger.service';
import { JobRegistry } from './workers/runner';
import { registerServices, type Services } from './services/registry';

export type Container = {
  config: AppConfig;
  db: Db;
  ledger: LedgerPort;
  jobs: JobRegistry;
  ledgerOps: LedgerOperationService;
  governance: GovernanceLedgerService;
  services: Services;
  close(): Promise<void>;
};

export function buildLedger(config: AppConfig): LedgerPort {
  if (config.LEDGER_MODE === 'gateway') {
    const GatewayLedgerAdapter = gatewayAdapter();
    return new GatewayLedgerAdapter({
      peerEndpoint: config.DRUNIX_PEER_ENDPOINT,
      peerHostAlias: config.DRUNIX_PEER_HOST_ALIAS,
      tlsCertPath: config.DRUNIX_PEER_TLS_CERT_PATH,
      channel: config.DRUNIX_CHANNEL,
      chaincode: config.DRUNIX_CHAINCODE,
      identities: loadFabricIdentities(config.DRUNIX_IDENTITIES_FILE),
      timeouts: {
        evaluate: config.LEDGER_EVALUATE_TIMEOUT_MS,
        endorse: config.LEDGER_ENDORSE_TIMEOUT_MS,
        submit: config.LEDGER_SUBMIT_TIMEOUT_MS,
        commit: config.LEDGER_COMMIT_TIMEOUT_MS,
      },
    });
  }
  return new EmulatorLedgerAdapter(config.LEDGER_EMULATOR_URL, config.DRUNIX_CHANNEL, config.LEDGER_ENDORSE_TIMEOUT_MS);
}

export function buildContainer(overrides: { config?: AppConfig; db?: Db; ledger?: LedgerPort } = {}): Container {
  const config = overrides.config ?? loadAppConfig();
  const db = overrides.db ?? new PrismaClient();
  const ledger = overrides.ledger ?? buildLedger(config);
  const jobs = new JobRegistry();
  const ledgerOps = new LedgerOperationService(db, ledger, config.LEDGER_MAX_ATTEMPTS);
  jobs.register(LEDGER_SUBMIT, async (job) => {
    const result = await ledgerOps.process((job.payload as { operationId: string }).operationId);
    return result.done ? { done: true } : { done: false, code: result.reason, message: result.reason, retryAfterMs: result.retryAfterMs };
  });
  const governance = new GovernanceLedgerService(db, ledger);
  const services = registerServices({ config, db, ledger, jobs, ledgerOps });
  return {
    config,
    db,
    ledger,
    jobs,
    ledgerOps,
    governance,
    services,
    async close() {
      await ledger.close();
      await db.$disconnect();
    },
  };
}
