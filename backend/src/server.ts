import app from './app';
import { startWorker } from './workers/main';

const PORT = process.env.PORT ?? 3001;

app.listen(PORT, () => {
  console.log(`TASR backend running on port ${PORT}`);
  // Start the background workflow worker automatically alongside backend
  startWorker().catch((err) => {
    console.error('Workflow worker error:', err);
  });
});
