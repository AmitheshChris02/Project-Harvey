// Idempotent ledger trust setup. Run after the emulator or Drunix network is up and the DB is seeded.
import 'dotenv/config';
import * as path from 'path';
import { buildContainer } from '../src/container';
import { ensureDevKeys } from '../src/config/dev-keys';

async function main() {
  const container = buildContainer();
  try {
    const keys = ensureDevKeys(path.resolve(container.config.DEV_KEYS_FILE));
    const steps = await container.governance.bootstrap(keys);
    for (const step of steps) console.log(`${step.outcome.padEnd(12)} ${step.step}`);
    console.log(`Ledger bootstrap complete on channel ${container.ledger.channelId}`);
  } finally {
    await container.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
