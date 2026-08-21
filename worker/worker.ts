import { Worker } from 'bullmq'; import { PrismaClient } from '@prisma/client'; import { Redis } from 'ioredis'; import { config } from './services/config.js';
const prisma = new PrismaClient(); const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
const worker = new Worker('caresync-jobs', async (job) => { await prisma.jobLog.create({ data: { jobType: job.name, status: 'completed', provider: 'mock', message: 'Phase 1 worker accepted job', attempts: job.attemptsMade } }); }, { connection });
worker.on('ready', () => console.log(`CareSync worker ready (AI=${config.AI_PROVIDER}, email=${config.EMAIL_PROVIDER}, calendar=${config.CALENDAR_PROVIDER})`)); worker.on('failed', (job, error) => console.error(`Job ${job?.id ?? 'unknown'} failed: ${error.message}`));
async function shutdown() { await worker.close(); await connection.quit(); await prisma.$disconnect(); } process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
