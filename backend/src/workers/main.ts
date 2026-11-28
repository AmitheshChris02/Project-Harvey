// Worker process (plan section 9.1): drains the outbox continuously and runs the servicing
// scheduler and purchase expiry on an interval. Runs separately from the API process.
import 'dotenv/config';
import { buildContainer } from '../container';
import { drainOutbox } from './runner';

async function main() {
  const container = buildContainer();
  const { config, db, jobs, services } = container;
  let stopping = false;
  console.log(`Worker started (ledger mode ${config.LEDGER_MODE}, poll ${config.WORKER_POLL_MS} ms)`);

  const scheduler = setInterval(() => {
    void (async () => {
      try {
        const asOf = await services.ledgerClock();
        const servicing = await services.servicing.tick(asOf);
        const expiry = await services.purchases.expire();
        if (servicing.snapshots || servicing.due || expiry.expiredConsents || expiry.releasedReservations) {
          console.log(`scheduler ${asOf.toISOString()}`, { ...servicing, ...expiry });
        }
      } catch (error) {
        console.error('scheduler tick failed', error);
      }
    })();
  }, config.SCHEDULER_INTERVAL_MS);

  const stop = async (signal: string) => {
    console.log(`${signal} received, finishing current jobs`);
    stopping = true;
    clearInterval(scheduler);
  };
  process.on('SIGINT', () => void stop('SIGINT'));
  process.on('SIGTERM', () => void stop('SIGTERM'));

  while (!stopping) {
    try {
      const { processed } = await drainOutbox(db, jobs, { batch: config.WORKER_BATCH, leaseMs: config.WORKER_LEASE_MS, maxJobs: config.WORKER_BATCH * 5 });
      if (processed === 0) await new Promise((resolve) => setTimeout(resolve, config.WORKER_POLL_MS));
    } catch (error) {
      console.error('worker loop error', error);
      await new Promise((resolve) => setTimeout(resolve, config.WORKER_POLL_MS * 4));
    }
  }
  await container.close();
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
