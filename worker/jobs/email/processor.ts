import { PrismaClient, NotificationStatus } from '@prisma/client';
import { Job } from 'bullmq';
import { getEmailProvider } from './factory.js';
import { NotificationJobPayload } from './types.js';
import { buildEmailContent } from './templates.js';

export async function processNotificationJob(
  job: Job<NotificationJobPayload>,
  prisma: PrismaClient
): Promise<void> {
  const { appointmentId, type } = job.data;
  if (!appointmentId || !type) {
    throw new Error('Invalid notification job payload: missing appointmentId or type.');
  }

  // 1. Fetch appointment with patient and doctor details
  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: {
      patient: true,
      doctor: { include: { user: true } },
    },
  });

  if (!appointment) {
    await prisma.jobLog.create({
      data: {
        appointmentId,
        jobType: `notification-${type.toLowerCase()}`,
        status: 'FAILED',
        provider: 'system',
        message: 'Appointment not found in database.',
        attempts: job.attemptsMade + 1,
      },
    });
    return;
  }

  // 2. State & Cancellation Safety Check
  if (type === 'APPOINTMENT_REMINDER') {
    if (appointment.status !== 'CONFIRMED') {
      await prisma.jobLog.create({
        data: {
          appointmentId,
          jobType: 'notification-appointment_reminder',
          status: 'SKIPPED',
          provider: 'system',
          message: `Skipped reminder: appointment is ${appointment.status}.`,
          attempts: job.attemptsMade + 1,
        },
      });
      return;
    }
  }

  if (type === 'APPOINTMENT_CONFIRMED' && appointment.status !== 'CONFIRMED') {
    return;
  }

  if (
    type === 'APPOINTMENT_CANCELLED' &&
    appointment.status !== 'CANCELLED' &&
    appointment.status !== 'LEAVE_CANCELLED'
  ) {
    return;
  }

  // 3. Build Safe Email Content (Logistics only, no sensitive clinical text)
  const emailContent = buildEmailContent(type, {
    patientName: appointment.patient.fullName,
    doctorName: appointment.doctor.user.fullName,
    specialization: appointment.doctor.specialization,
    startsAt: appointment.startsAt,
    endsAt: appointment.endsAt,
    appointmentId: appointment.id,
    status: appointment.status,
  });

  // 4. Create or Update Notification Record in PostgreSQL
  const notification = await prisma.notification.create({
    data: {
      appointmentId,
      recipientEmail: appointment.patient.email,
      recipientName: appointment.patient.fullName,
      type,
      status: NotificationStatus.PROCESSING,
      provider: process.env.EMAIL_PROVIDER || 'mock',
      subject: emailContent.subject,
      bodyPreview: emailContent.bodyText.slice(0, 140),
      attempts: job.attemptsMade + 1,
    },
  });

  const provider = getEmailProvider();

  try {
    // 5. Send via Provider
    const result = await provider.sendEmail({
      to: appointment.patient.email,
      recipientName: appointment.patient.fullName,
      subject: emailContent.subject,
      bodyText: emailContent.bodyText,
      bodyHtml: emailContent.bodyHtml,
      notificationType: type,
      appointmentId,
    });

    // 6. Update Notification to SENT
    await prisma.notification.update({
      where: { id: notification.id },
      data: {
        status: NotificationStatus.SENT,
        provider: result.provider,
        providerMessageId: result.messageId,
        sentAt: new Date(),
      },
    });

    await prisma.jobLog.create({
      data: {
        appointmentId,
        jobType: `notification-${type.toLowerCase()}`,
        status: 'SUCCEEDED',
        provider: result.provider,
        message: `Sent ${type} to ${appointment.patient.email}`,
        attempts: job.attemptsMade + 1,
      },
    });
  } catch (error: any) {
    const isFinalAttempt = job.attemptsMade + 1 >= (job.opts.attempts || 3);
    const sanitizedError = (error?.message || 'Email delivery failure').slice(0, 300);

    if (isFinalAttempt) {
      await prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: NotificationStatus.FAILED,
          failedAt: new Date(),
          errorMessage: sanitizedError,
        },
      });

      await prisma.jobLog.create({
        data: {
          appointmentId,
          jobType: `notification-${type.toLowerCase()}`,
          status: 'FAILED',
          provider: provider.name,
          message: `Permanent delivery failure: ${sanitizedError}`,
          attempts: job.attemptsMade + 1,
        },
      });
    } else {
      await prisma.jobLog.create({
        data: {
          appointmentId,
          jobType: `notification-${type.toLowerCase()}`,
          status: 'RETRYING',
          provider: provider.name,
          message: `Attempt ${job.attemptsMade + 1} failed: ${sanitizedError}. Retrying...`,
          attempts: job.attemptsMade + 1,
        },
      });
    }

    throw error;
  }
}
