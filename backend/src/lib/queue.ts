import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { env } from '../config/env.js';

export const queueConnection = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
  lazyConnect: true,
});

export const AI_QUEUE_NAME = 'ai-clinical-context';
export const NOTIFICATION_QUEUE_NAME = 'caresync-notifications';
export const CALENDAR_QUEUE_NAME = 'caresync-calendar';

export const aiQueue = new Queue(AI_QUEUE_NAME, {
  connection: queueConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: true,
    removeOnFail: false,
  },
});

export const notificationQueue = new Queue(NOTIFICATION_QUEUE_NAME, {
  connection: queueConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: true,
    removeOnFail: false,
  },
});

export const calendarQueue = new Queue(CALENDAR_QUEUE_NAME, {
  connection: queueConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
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

export async function enqueueConfirmationNotification(appointmentId: string): Promise<boolean> {
  try {
    await notificationQueue.add(
      'send-confirmation',
      { appointmentId, type: 'APPOINTMENT_CONFIRMED' },
      { jobId: `notification-confirmed-${appointmentId}` }
    );
    return true;
  } catch (error) {
    console.error('Failed to enqueue confirmation notification:', error);
    return false;
  }
}

export async function enqueueCancellationNotification(appointmentId: string): Promise<boolean> {
  try {
    await notificationQueue.add(
      'send-cancellation',
      { appointmentId, type: 'APPOINTMENT_CANCELLED' },
      { jobId: `notification-cancelled-${appointmentId}` }
    );
    return true;
  } catch (error) {
    console.error('Failed to enqueue cancellation notification:', error);
    return false;
  }
}

export async function scheduleAppointmentReminder(
  appointmentId: string,
  startsAt: Date,
  reminderMinutesBefore = 60
): Promise<boolean> {
  try {
    const reminderTargetTime = new Date(startsAt).getTime() - reminderMinutesBefore * 60 * 1000;
    const delay = Math.max(0, reminderTargetTime - Date.now());

    await notificationQueue.add(
      'send-reminder',
      { appointmentId, type: 'APPOINTMENT_REMINDER' },
      {
        jobId: `appointment-reminder-${appointmentId}`,
        delay,
      }
    );
    return true;
  } catch (error) {
    console.error('Failed to schedule appointment reminder:', error);
    return false;
  }
}

export async function enqueueCalendarCreate(
  appointmentId: string,
  doctorId: string
): Promise<boolean> {
  try {
    await calendarQueue.add(
      'sync-create-event',
      { appointmentId, doctorId, type: 'CALENDAR_CREATE' },
      { jobId: `calendar-create-${appointmentId}` }
    );
    return true;
  } catch (error) {
    console.error('Failed to enqueue calendar create job:', error);
    return false;
  }
}

export async function enqueueCalendarCancel(
  appointmentId: string,
  doctorId: string,
  externalEventId?: string
): Promise<boolean> {
  try {
    await calendarQueue.add(
      'sync-cancel-event',
      { appointmentId, doctorId, type: 'CALENDAR_CANCEL', externalEventId },
      { jobId: `calendar-cancel-${appointmentId}` }
    );
    return true;
  } catch (error) {
    console.error('Failed to enqueue calendar cancel job:', error);
    return false;
  }
}
