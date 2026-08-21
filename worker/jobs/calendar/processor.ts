import { PrismaClient } from '@prisma/client';
import { Job } from 'bullmq';
import { CalendarJobPayload } from './types.js';
import { getCalendarProvider } from './factory.js';
import { decryptToken } from '../../services/crypto.js';

export async function processCalendarJob(
  job: Job<CalendarJobPayload>,
  prisma: PrismaClient
): Promise<void> {
  const { appointmentId, doctorId, type } = job.data;
  if (!appointmentId || !doctorId || !type) {
    throw new Error('Invalid calendar sync job payload.');
  }

  // 1. Fetch doctor calendar integration
  const integration = await prisma.calendarIntegration.findUnique({
    where: { doctorId },
  });

  if (!integration) {
    // Doctor has not connected calendar integration, nothing to sync
    return;
  }

  // 2. Fetch appointment
  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: {
      patient: true,
      doctor: { include: { user: true } },
      calendarEvent: true,
    },
  });

  if (!appointment) {
    await prisma.jobLog.create({
      data: {
        appointmentId,
        jobType: `calendar-${type.toLowerCase()}`,
        status: 'FAILED',
        provider: integration.provider,
        message: 'Appointment not found for calendar synchronization.',
        attempts: job.attemptsMade + 1,
      },
    });
    return;
  }

  const provider = getCalendarProvider(integration.provider);

  // Decrypt stored tokens safely if present
  let accessToken: string | undefined;
  let refreshToken: string | undefined;
  try {
    if (integration.encryptedAccessToken) {
      accessToken = decryptToken(integration.encryptedAccessToken);
    }
    if (integration.encryptedRefreshToken) {
      refreshToken = decryptToken(integration.encryptedRefreshToken);
    }
  } catch (error) {
    console.error('Failed to decrypt calendar credentials:', error);
  }

  if (type === 'CALENDAR_CREATE') {
    // Check if appointment is still confirmed
    if (appointment.status !== 'CONFIRMED') {
      await prisma.jobLog.create({
        data: {
          appointmentId,
          jobType: 'calendar-create',
          status: 'SKIPPED',
          provider: provider.name,
          message: `Skipped calendar sync: appointment status is ${appointment.status}.`,
          attempts: job.attemptsMade + 1,
        },
      });
      return;
    }

    // Idempotency check: if already synced with externalEventId, skip duplicate creation
    if (appointment.calendarEvent?.externalEventId && appointment.calendarEvent.status === 'SYNCED') {
      return;
    }

    try {
      const result = await provider.createEvent({
        appointmentId,
        doctorName: appointment.doctor.user.fullName,
        specialization: appointment.doctor.specialization,
        patientName: appointment.patient.fullName,
        startsAt: appointment.startsAt,
        endsAt: appointment.endsAt,
        accessToken,
        refreshToken,
      });

      // Upsert CalendarEvent mapping and update Appointment
      await prisma.calendarEvent.upsert({
        where: { appointmentId },
        update: {
          doctorId,
          externalEventId: result.externalEventId,
          provider: result.provider,
          status: 'SYNCED',
          lastSyncAt: new Date(),
          errorMessage: null,
        },
        create: {
          appointmentId,
          doctorId,
          externalEventId: result.externalEventId,
          provider: result.provider,
          status: 'SYNCED',
          lastSyncAt: new Date(),
        },
      });

      await prisma.appointment.update({
        where: { id: appointmentId },
        data: { calendarEventId: result.externalEventId },
      });

      await prisma.jobLog.create({
        data: {
          appointmentId,
          jobType: 'calendar-create',
          status: 'SUCCEEDED',
          provider: result.provider,
          message: `Created external calendar event: ${result.externalEventId}`,
          attempts: job.attemptsMade + 1,
        },
      });
    } catch (error: any) {
      const isFinalAttempt = job.attemptsMade + 1 >= (job.opts.attempts || 3);
      const sanitizedError = (error?.message || 'Calendar event creation failed').slice(0, 300);

      await prisma.calendarEvent.upsert({
        where: { appointmentId },
        update: {
          doctorId,
          status: isFinalAttempt ? 'FAILED' : 'RETRYING',
          errorMessage: sanitizedError,
          lastSyncAt: new Date(),
        },
        create: {
          appointmentId,
          doctorId,
          status: isFinalAttempt ? 'FAILED' : 'RETRYING',
          errorMessage: sanitizedError,
        },
      });

      await prisma.jobLog.create({
        data: {
          appointmentId,
          jobType: 'calendar-create',
          status: isFinalAttempt ? 'FAILED' : 'RETRYING',
          provider: provider.name,
          message: `Calendar creation error: ${sanitizedError}`,
          attempts: job.attemptsMade + 1,
        },
      });

      throw error;
    }
  }

  if (type === 'CALENDAR_CANCEL') {
    const externalEventId = appointment.calendarEventId || appointment.calendarEvent?.externalEventId || job.data.externalEventId;
    if (!externalEventId) {
      return;
    }

    try {
      const result = await provider.deleteEvent({
        appointmentId,
        externalEventId,
        accessToken,
        refreshToken,
      });

      if (appointment.calendarEvent) {
        await prisma.calendarEvent.update({
          where: { appointmentId },
          data: {
            status: 'CANCELLED',
            lastSyncAt: new Date(),
          },
        });
      }

      await prisma.jobLog.create({
        data: {
          appointmentId,
          jobType: 'calendar-cancel',
          status: 'SUCCEEDED',
          provider: result.provider,
          message: `Cancelled external calendar event: ${externalEventId}`,
          attempts: job.attemptsMade + 1,
        },
      });
    } catch (error: any) {
      const sanitizedError = (error?.message || 'Calendar cancellation failed').slice(0, 300);
      await prisma.jobLog.create({
        data: {
          appointmentId,
          jobType: 'calendar-cancel',
          status: 'FAILED',
          provider: provider.name,
          message: `Calendar cancellation error: ${sanitizedError}`,
          attempts: job.attemptsMade + 1,
        },
      });
      throw error;
    }
  }
}
