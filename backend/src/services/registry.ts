// Builds the domain services and registers their job and projection handlers.
// Each phase of the plan adds its services here.
import * as path from 'path';
import type { AppConfig } from '../config/env';
import { ensureDevKeys } from '../config/dev-keys';
import { ISSUER_KEY_ID } from '../config/ledger-catalog';
import type { Db } from '../lib/db';
import type { LedgerPort } from '../ports/ledger.port';
import type { ExtractorPort, StoragePort, VerifierPort, WalletPort } from '../ports/intake.ports';
import { LocalStorageAdapter } from '../integrations/documents/local-storage.adapter';
import { PdfTextExtractor } from '../integrations/documents/pdf-extractor.adapter';
import { FixtureVerifierAdapter } from '../integrations/verification/fixture-verifier.adapter';
import { DemoWalletAdapter } from '../integrations/wallet/demo-wallet.adapter';
import type { LedgerOperationService } from './ledger-operation.service';
import type { JobRegistry } from '../workers/runner';
import { ChallengeService } from './challenge.service';
import { SubmissionService } from './submission.service';
import { ProjectionService } from './projection.service';
import { AssetActionService } from './asset-action.service';
import { PurchaseService } from './purchase.service';
import { ServicingService } from './servicing.service';
import { EmulatorLedgerAdapter } from '../integrations/drunix/emulator.adapter';
import type { PaymentPort } from '../ports/payment.port';
import { PaymentSimulatorAdapter } from '../integrations/payments/simulator.adapter';
import { PAYMENT_PROVIDER_KEY_ID, SERVICING_AGENT_KEY_ID } from '../config/ledger-catalog';

export type ServiceDeps = {
  config: AppConfig;
  db: Db;
  ledger: LedgerPort;
  jobs: JobRegistry;
  ledgerOps: LedgerOperationService;
};

export type Adapters = {
  storage: StoragePort;
  extractor: ExtractorPort;
  verifier: VerifierPort;
  wallet: WalletPort | null;
  payments?: PaymentPort;
};

export type Services = {
  adapters: Adapters;
  challenges: ChallengeService;
  submissions: SubmissionService;
  projections: ProjectionService;
  assetActions: AssetActionService;
  purchases: PurchaseService;
  payments: PaymentPort;
  servicing: ServicingService;
  /** Current ledger transaction date: the emulator clock, or wall time on a real network. */
  ledgerClock(): Promise<Date>;
};

/** Development adapters. Simulated parties (issuer, payment provider) sign with dev keys. */
export function defaultAdapters(config: AppConfig): Adapters {
  const keys = ensureDevKeys(path.resolve(config.DEV_KEYS_FILE));
  return {
    storage: new LocalStorageAdapter(config.STORAGE_DIR),
    extractor: new PdfTextExtractor(),
    verifier: new FixtureVerifierAdapter(keys.keys[ISSUER_KEY_ID]),
    wallet: config.DEMO_WALLET_ENABLED ? new DemoWalletAdapter(keys) : null,
  };
}

export function registerServices(deps: ServiceDeps, adapters: Adapters = defaultAdapters(deps.config)): Services {
  const challenges = new ChallengeService(deps.db, adapters.wallet, deps.config.CHALLENGE_TTL_SECONDS);
  const submissions = new SubmissionService({
    db: deps.db,
    config: deps.config,
    storage: adapters.storage,
    extractor: adapters.extractor,
    verifier: adapters.verifier,
    challenges,
    ledgerOps: deps.ledgerOps,
    jobs: deps.jobs,
  });
  const projections = new ProjectionService(deps.db, deps.ledger, deps.jobs);
  const assetActions = new AssetActionService({ db: deps.db, config: deps.config, challenges, ledgerOps: deps.ledgerOps, projections });
  const keys = ensureDevKeys(path.resolve(deps.config.DEV_KEYS_FILE));
  const payments = adapters.payments ?? new PaymentSimulatorAdapter(deps.db, deps.config.DRUNIX_CHANNEL, deps.config.PAYMENT_PROVIDER_ID,
    { keyId: PAYMENT_PROVIDER_KEY_ID, pair: keys.keys[PAYMENT_PROVIDER_KEY_ID] },
    { [deps.config.SERVICING_AGENT_ID]: { keyId: SERVICING_AGENT_KEY_ID, pair: keys.keys[SERVICING_AGENT_KEY_ID] } });
  const purchases = new PurchaseService({ db: deps.db, config: deps.config, challenges, ledgerOps: deps.ledgerOps, projections, assetActions, payments, jobs: deps.jobs });
  const servicing = new ServicingService({ db: deps.db, config: deps.config, ledgerOps: deps.ledgerOps, projections, assetActions, payments, jobs: deps.jobs });
  const ledgerClock = async (): Promise<Date> => {
    if (deps.ledger instanceof EmulatorLedgerAdapter) {
      const response = await fetch(`${deps.config.LEDGER_EMULATOR_URL}/admin/clock`);
      return new Date(((await response.json()) as { now: string }).now);
    }
    return new Date();
  };
  return { adapters, challenges, submissions, projections, assetActions, purchases, payments, servicing, ledgerClock };
}
