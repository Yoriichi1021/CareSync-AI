import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { env } from '../config/env.js';

export const queueConnection = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
  lazyConnect: true,
});

export const AI_QUEUE_NAME = 'ai-clinical-context';

export const aiQueue = new Queue(AI_QUEUE_NAME, {
  connection: queueConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 1000,
    },
    removeOnComplete: true,
    removeOnFail: false,
  },
});

export async function enqueueAiClinicalContext(appointmentId: string): Promise<boolean> {
  try {
    await aiQueue.add(
      'generate-clinical-context',
      { appointmentId },
      { jobId: `ai-appointment-${appointmentId}` }
    );
    return true;
  } catch (error) {
    console.error('Failed to enqueue AI clinical context job:', error);
    return false;
  }
}
