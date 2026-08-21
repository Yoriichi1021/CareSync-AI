import assert from 'node:assert/strict';
import { PrismaClient, NotificationStatus, AppointmentStatus } from '@prisma/client';
import { MockEmailProvider } from '../jobs/email/mock-provider.js';
import { ResendEmailProvider } from '../jobs/email/resend-provider.js';
import { getEmailProvider } from '../jobs/email/factory.js';
import { buildEmailContent } from '../jobs/email/templates.js';
import { processNotificationJob } from '../jobs/email/processor.js';

const prisma = new PrismaClient();

async function runNotificationTests() {
  console.log('Running Worker Notification & Reminder Unit Tests...');

  // 1. Provider Abstraction
  const mockProvider = getEmailProvider('mock');
  assert.equal(mockProvider.name, 'mock');

  const defaultProvider = getEmailProvider();
  assert.equal(defaultProvider.name, 'mock');

  // 2. Mock Email Delivery
  const sendResult = await mockProvider.sendEmail({
    to: 'patient@caresync.test',
    recipientName: 'Test Patient',
    subject: 'CareSync AI: Appointment Confirmed',
    bodyText: 'Your appointment is confirmed.',
    notificationType: 'APPOINTMENT_CONFIRMED',
    appointmentId: '00000000-0000-0000-0000-000000000001',
  });
  assert.equal(sendResult.success, true);
  assert.equal(sendResult.provider, 'mock');
  assert(sendResult.messageId?.startsWith('mock-msg-'));

  // 3. Resend provider safe failure without API key
  const resendProvider = new ResendEmailProvider();
  await assert.rejects(
    async () => {
      await resendProvider.sendEmail({
        to: 'patient@caresync.test',
        recipientName: 'Test Patient',
        subject: 'Test',
        bodyText: 'Test',
        notificationType: 'APPOINTMENT_CONFIRMED',
        appointmentId: '00000000-0000-0000-0000-000000000001',
      });
    },
    (err: any) => err.message.includes('RESEND_API_KEY is not configured')
  );

  // 4. Safe Templates (Logistics only, no clinical symptoms/AI summary)
  const confirmedEmail = buildEmailContent('APPOINTMENT_CONFIRMED', {
    patientName: 'John Doe',
    doctorName: 'Dr. Sarah Smith',
    specialization: 'Cardiology',
    startsAt: new Date('2026-09-01T10:00:00Z'),
    endsAt: new Date('2026-09-01T10:30:00Z'),
    appointmentId: 'test-appt-123',
    status: 'CONFIRMED',
  });
  assert(confirmedEmail.subject.includes('Confirmed'));
  assert(confirmedEmail.bodyText.includes('Dr. Sarah Smith'));
  assert(confirmedEmail.bodyText.includes('Cardiology'));
  // Asserts no symptoms or diagnosis in content
  assert(!confirmedEmail.bodyText.includes('symptoms'));
  assert(!confirmedEmail.bodyText.includes('migraine'));
  assert(!confirmedEmail.bodyText.includes('preVisitSummary'));

  const cancelledEmail = buildEmailContent('APPOINTMENT_CANCELLED', {
    patientName: 'John Doe',
    doctorName: 'Dr. Sarah Smith',
    specialization: 'Cardiology',
    startsAt: new Date('2026-09-01T10:00:00Z'),
    endsAt: new Date('2026-09-01T10:30:00Z'),
    appointmentId: 'test-appt-123',
    status: 'CANCELLED',
  });
  assert(cancelledEmail.subject.includes('Cancelled'));

  const reminderEmail = buildEmailContent('APPOINTMENT_REMINDER', {
    patientName: 'John Doe',
    doctorName: 'Dr. Sarah Smith',
    specialization: 'Cardiology',
    startsAt: new Date('2026-09-01T10:00:00Z'),
    endsAt: new Date('2026-09-01T10:30:00Z'),
    appointmentId: 'test-appt-123',
    status: 'CONFIRMED',
  });
  assert(reminderEmail.subject.includes('Reminder'));

  // 5. End-to-end Processor test with DB
  // Create test doctor and patient
  const doctorUser = await prisma.user.upsert({
    where: { email: 'notif-doc@caresync.test' },
    update: {},
    create: {
      email: 'notif-doc@caresync.test',
      fullName: 'Dr. Notif Test',
      passwordHash: 'dummy',
      role: 'DOCTOR',
    },
  });
  const doctor = await prisma.doctorProfile.upsert({
    where: { userId: doctorUser.id },
    update: {},
    create: {
      userId: doctorUser.id,
      specialization: 'Neurology',
      slotDurationMinutes: 30,
    },
  });
  const patientUser = await prisma.user.upsert({
    where: { email: 'notif-patient@caresync.test' },
    update: {},
    create: {
      email: 'notif-patient@caresync.test',
      fullName: 'Patient Notif',
      passwordHash: 'dummy',
      role: 'PATIENT',
    },
  });

  // Create Confirmed Appointment
  const appt = await prisma.appointment.create({
    data: {
      patientId: patientUser.id,
      doctorId: doctor.id,
      startsAt: new Date('2026-09-10T14:00:00Z'),
      endsAt: new Date('2026-09-10T14:30:00Z'),
      status: AppointmentStatus.CONFIRMED,
      symptoms: 'Patient reports severe headaches and dizziness',
    },
  });

  // Test Confirmation Notification Job Processing
  const confirmationJob: any = {
    id: `notification-confirmed-${appt.id}`,
    data: { appointmentId: appt.id, type: 'APPOINTMENT_CONFIRMED' },
    attemptsMade: 0,
    opts: { attempts: 3 },
  };
  await processNotificationJob(confirmationJob, prisma);

  const confirmationRecord = await prisma.notification.findFirst({
    where: { appointmentId: appt.id, type: 'APPOINTMENT_CONFIRMED' },
  });
  assert(confirmationRecord, 'Notification record should be persisted');
  assert.equal(confirmationRecord.status, NotificationStatus.SENT);
  assert.equal(confirmationRecord.recipientEmail, 'notif-patient@caresync.test');

  // Test Reminder Notification for Active Confirmed Appointment
  const reminderJob: any = {
    id: `appointment-reminder-${appt.id}`,
    data: { appointmentId: appt.id, type: 'APPOINTMENT_REMINDER' },
    attemptsMade: 0,
    opts: { attempts: 3 },
  };
  await processNotificationJob(reminderJob, prisma);

  const reminderRecord = await prisma.notification.findFirst({
    where: { appointmentId: appt.id, type: 'APPOINTMENT_REMINDER' },
  });
  assert(reminderRecord, 'Reminder record should be created');
  assert.equal(reminderRecord.status, NotificationStatus.SENT);

  // 6. Cancelled Appointment Reminder Prevention Safety
  // Now cancel the appointment
  await prisma.appointment.update({
    where: { id: appt.id },
    data: { status: AppointmentStatus.CANCELLED },
  });

  // Delete previous reminder to test if a new reminder will be skipped
  await prisma.notification.deleteMany({
    where: { appointmentId: appt.id, type: 'APPOINTMENT_REMINDER' },
  });

  await processNotificationJob(reminderJob, prisma);

  const skippedReminder = await prisma.notification.findFirst({
    where: { appointmentId: appt.id, type: 'APPOINTMENT_REMINDER' },
  });
  assert.equal(skippedReminder, null, 'Reminder MUST NOT be sent for cancelled appointment');

  const skippedJobLog = await prisma.jobLog.findFirst({
    where: { appointmentId: appt.id, jobType: 'notification-appointment_reminder', status: 'SKIPPED' },
  });
  assert(skippedJobLog, 'JobLog should record SKIPPED for cancelled appointment reminder');

  // Clean up
  await prisma.notification.deleteMany({ where: { appointmentId: appt.id } });
  await prisma.jobLog.deleteMany({ where: { appointmentId: appt.id } });
  await prisma.appointment.delete({ where: { id: appt.id } });

  await prisma.$disconnect();
  console.log('Worker Notification & Reminder Unit Tests passed successfully.');
}

runNotificationTests().catch((err) => {
  console.error('Notification test failed:', err);
  process.exit(1);
});
