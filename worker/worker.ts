import { Worker } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import { Redis } from 'ioredis';
import { config } from './services/config.js';
import { processAiClinicalContext, AiJobPayload } from './jobs/ai/processor.js';
import { processNotificationJob } from './jobs/email/processor.js';
import { NotificationJobPayload } from './jobs/email/types.js';

const prisma = new PrismaClient();
const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });

export const aiWorker = new Worker<AiJobPayload>(
  'ai-clinical-context',
  async (job) => {
    await processAiClinicalContext(job, prisma);
  },
  {
    connection,
    concurrency: 5,
  }
);

export const notificationWorker = new Worker<NotificationJobPayload>(
  'caresync-notifications',
  async (job) => {
    await processNotificationJob(job, prisma);
  },
  {
    connection,
    concurrency: 5,
  }
);

aiWorker.on('ready', () => {
  console.log(`CareSync AI worker ready (AI_PROVIDER=${config.AI_PROVIDER})`);
});

aiWorker.on('completed', (job) => {
  console.log(`[AI Worker] Completed job ${job.id} for appointment ${job.data.appointmentId}`);
});

aiWorker.on('failed', (job, error) => {
  console.error(`[AI Worker] Job ${job?.id ?? 'unknown'} failed attempt ${job?.attemptsMade ?? 0}: ${error.message}`);
});

notificationWorker.on('ready', () => {
  console.log(`CareSync Notification worker ready (EMAIL_PROVIDER=${config.EMAIL_PROVIDER})`);
});

notificationWorker.on('completed', (job) => {
  console.log(`[Notification Worker] Completed job ${job.id} (${job.data.type}) for appointment ${job.data.appointmentId}`);
});

notificationWorker.on('failed', (job, error) => {
  console.error(`[Notification Worker] Job ${job?.id ?? 'unknown'} failed attempt ${job?.attemptsMade ?? 0}: ${error.message}`);
});

async function shutdown() {
  console.log('Shutting down CareSync workers...');
  await Promise.allSettled([
    aiWorker.close(),
    notificationWorker.close(),
    connection.quit(),
    prisma.$disconnect(),
  ]);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
