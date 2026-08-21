import { PrismaClient } from '@prisma/client';
import { Job } from 'bullmq';
import { getAIProvider } from './factory.js';
import { clinicalContextSchema } from './schema.js';

export interface AiJobPayload {
  appointmentId: string;
}

export async function processAiClinicalContext(
  job: Job<AiJobPayload>,
  prisma: PrismaClient
): Promise<void> {
  const { appointmentId } = job.data;
  if (!appointmentId) {
    throw new Error('Invalid job payload: missing appointmentId.');
  }

  // 1. Fetch appointment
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
        jobType: 'ai-clinical-context',
        status: 'FAILED',
        provider: 'system',
        message: 'Appointment not found in database.',
        attempts: job.attemptsMade + 1,
      },
    });
    return;
  }

  if (appointment.status === 'CANCELLED' || appointment.status === 'LEAVE_CANCELLED') {
    await prisma.jobLog.create({
      data: {
        appointmentId,
        jobType: 'ai-clinical-context',
        status: 'SKIPPED',
        provider: 'system',
        message: `Appointment is ${appointment.status}; skipping AI processing.`,
        attempts: job.attemptsMade + 1,
      },
    });
    return;
  }

  // 2. Idempotency check: if already processed successfully, skip
  if (appointment.preVisitStatus === 'SUCCEEDED' && appointment.preVisitSummary) {
    return;
  }

  // 3. Mark PENDING in DB
  await prisma.appointment.update({
    where: { id: appointmentId },
    data: { preVisitStatus: 'PENDING' },
  });

  const provider = getAIProvider();

  try {
    // 4. Generate Clinical Context
    const rawResult = await provider.generateClinicalContext({
      appointmentId,
      patientName: appointment.patient.fullName,
      symptoms: appointment.symptoms,
      doctorSpecialization: appointment.doctor.specialization,
      startsAt: appointment.startsAt,
    });

    // 5. Validate Output Schema
    const validated = clinicalContextSchema.parse(rawResult);

    // 6. Persist to PostgreSQL
    await prisma.appointment.update({
      where: { id: appointmentId },
      data: {
        preVisitSummary: validated as any,
        preVisitStatus: 'SUCCEEDED',
      },
    });

    await prisma.jobLog.create({
      data: {
        appointmentId,
        jobType: 'ai-clinical-context',
        status: 'SUCCEEDED',
        provider: validated.provider,
        message: `Clinical context generated successfully with model ${validated.model}.`,
        attempts: job.attemptsMade + 1,
      },
    });
  } catch (error: any) {
    const isFinalAttempt = job.attemptsMade + 1 >= (job.opts.attempts || 3);
    const sanitizedError = (error?.message || 'AI processing failure').slice(0, 300);

    if (isFinalAttempt) {
      await prisma.appointment.update({
        where: { id: appointmentId },
        data: { preVisitStatus: 'FAILED' },
      });

      await prisma.jobLog.create({
        data: {
          appointmentId,
          jobType: 'ai-clinical-context',
          status: 'FAILED',
          provider: provider.name,
          message: `Permanent failure after ${job.attemptsMade + 1} attempts: ${sanitizedError}`,
          attempts: job.attemptsMade + 1,
        },
      });
    } else {
      await prisma.jobLog.create({
        data: {
          appointmentId,
          jobType: 'ai-clinical-context',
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
