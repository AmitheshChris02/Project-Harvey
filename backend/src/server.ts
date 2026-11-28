import { createApp } from './app';
import { buildContainer } from './container';

const container = buildContainer();
const app = createApp(container);
const server = app.listen(container.config.PORT, () => {
  console.log(`TASR backend running on port ${container.config.PORT} (ledger mode: ${container.config.LEDGER_MODE})`);
});

async function shutdown(signal: string) {
  console.log(`${signal} received, shutting down`);
  server.close();
  await container.close();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
