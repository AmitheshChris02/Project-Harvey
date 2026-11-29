import 'dotenv/config';
import { setTimeout as delay } from 'node:timers/promises';
import prisma from '../config/prisma';
import { claimExtraction } from '../repositories/outbox.repository';
import { runExtraction } from './extract';

let stopping = false;
process.once('SIGINT', () => { stopping = true; });
process.once('SIGTERM', () => { stopping = true; });

async function main() {
  console.log('Invoice extraction worker ready');
  while (!stopping) {
    try {
      const job = await claimExtraction();
      if (job) await runExtraction(job);
      else await delay(1000);
    } catch (error) {
      console.error('Invoice extraction worker failed to complete the current job', error);
      await delay(2000);
    }
  }
}

void main().finally(() => prisma.$disconnect());
