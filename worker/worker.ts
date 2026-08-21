import { Worker } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import { Redis } from 'ioredis';
import { config } from './services/config.js';
import { processAiClinicalContext, AiJobPayload } from './jobs/ai/processor.js';
import { processNotificationJob } from './jobs/email/processor.js';
import { NotificationJobPayload } from './jobs/email/types.js';
import { processCalendarJob } from './jobs/calendar/processor.js';
import { CalendarJobPayload } from './jobs/calendar/types.js';

const prisma = new PrismaClient();
const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });

export const aiWorker = new Worker<AiJobPayload>(
  'ai-clinical-context',
  async (job) => {
    await processAiClinicalContext(job, prisma);
  },
  { connection, concurrency: 5 }
);

export const notificationWorker = new Worker<NotificationJobPayload>(
  'caresync-notifications',
  async (job) => {
    await processNotificationJob(job, prisma);
  },
  { connection, concurrency: 5 }
);

export const calendarWorker = new Worker<CalendarJobPayload>(
  'caresync-calendar',
  async (job) => {
    await processCalendarJob(job, prisma);
  },
  { connection, concurrency: 5 }
);

aiWorker.on('ready', () => {
  console.log(`CareSync AI worker ready (AI_PROVIDER=${config.AI_PROVIDER})`);
});

notificationWorker.on('ready', () => {
  console.log(`CareSync Notification worker ready (EMAIL_PROVIDER=${config.EMAIL_PROVIDER})`);
});

calendarWorker.on('ready', () => {
  console.log(`CareSync Calendar worker ready (CALENDAR_PROVIDER=${config.CALENDAR_PROVIDER})`);
});

calendarWorker.on('completed', (job) => {
  console.log(`[Calendar Worker] Completed ${job.data.type} for appointment ${job.data.appointmentId}`);
});

calendarWorker.on('failed', (job, error) => {
  console.error(`[Calendar Worker] Job ${job?.id ?? 'unknown'} failed: ${error.message}`);
});

async function shutdown() {
  console.log('Shutting down CareSync workers...');
  await Promise.allSettled([
    aiWorker.close(),
    notificationWorker.close(),
    calendarWorker.close(),
    connection.quit(),
    prisma.$disconnect(),
  ]);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
