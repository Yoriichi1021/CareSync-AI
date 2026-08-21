import assert from 'node:assert/strict';
import { PrismaClient, AppointmentStatus } from '@prisma/client';
import { encryptToken, decryptToken } from '../services/crypto.js';
import { MockCalendarProvider } from '../jobs/calendar/mock-provider.js';
import { GoogleCalendarProvider } from '../jobs/calendar/google-provider.js';
import { getCalendarProvider } from '../jobs/calendar/factory.js';
import { processCalendarJob } from '../jobs/calendar/processor.js';

const prisma = new PrismaClient();

async function runCalendarTests() {
  console.log('Running Worker Calendar Integration Unit Tests...');

  // 1. Encryption & Decryption at Rest (AES-256-GCM)
  const rawToken = 'ya29.a0AfH6SMD_SampleGoogleRefreshToken_123456789';
  const encrypted = encryptToken(rawToken);
  assert.notEqual(encrypted, rawToken);
  assert(encrypted.includes(':'), 'encrypted string format is iv:authTag:ciphertext');

  const decrypted = decryptToken(encrypted);
  assert.equal(decrypted, rawToken, 'decrypted token must match original token');

  // Tamper detection: altering ciphertext must throw authentication error
  const parts = encrypted.split(':');
  const lastChar = parts[2].slice(-1);
  const replacementChar = lastChar === 'a' ? 'b' : 'a';
  const tamperedCiphertext = parts[2].slice(0, -1) + replacementChar;
  const tampered = `${parts[0]}:${parts[1]}:${tamperedCiphertext}`;
  assert.throws(() => decryptToken(tampered));

  // 2. Provider Abstraction
  const mockProvider = getCalendarProvider('mock');
  assert.equal(mockProvider.name, 'mock');

  const defaultProvider = getCalendarProvider();
  assert.equal(defaultProvider.name, 'mock');

  // 3. Mock Calendar Provider Event Creation & Deletion
  const start = new Date('2026-09-15T10:00:00Z');
  const end = new Date('2026-09-15T10:30:00Z');
  const mockCreate = await mockProvider.createEvent({
    appointmentId: 'appt-test-101',
    doctorName: 'Dr. John Watson',
    specialization: 'General Medicine',
    patientName: 'Sherlock Holmes',
    startsAt: start,
    endsAt: end,
  });
  assert.equal(mockCreate.success, true);
  assert.equal(mockCreate.provider, 'mock');
  assert.equal(mockCreate.externalEventId, 'mock-cal-event-appt-test-101');

  const mockDelete = await mockProvider.deleteEvent({
    appointmentId: 'appt-test-101',
    externalEventId: mockCreate.externalEventId,
  });
  assert.equal(mockDelete.success, true);
  assert.equal(mockDelete.provider, 'mock');

  // 4. Google Calendar Provider safe failure without credentials
  const googleProvider = new GoogleCalendarProvider();
  await assert.rejects(
    async () => {
      await googleProvider.createEvent({
        appointmentId: 'appt-test-102',
        doctorName: 'Dr. Jane Foster',
        specialization: 'Astrophysics',
        patientName: 'Thor Odinson',
        startsAt: start,
        endsAt: end,
      });
    },
    (err: any) => err.message.includes('Google Calendar access token') || err.message.includes('GOOGLE_CLIENT_ID')
  );

  // 5. Database & Processor Workflow Test
  const docUser = await prisma.user.upsert({
    where: { email: 'cal-doc@caresync.test' },
    update: {},
    create: {
      email: 'cal-doc@caresync.test',
      fullName: 'Dr. Calendar Specialist',
      passwordHash: 'dummy',
      role: 'DOCTOR',
    },
  });

  const doctor = await prisma.doctorProfile.upsert({
    where: { userId: docUser.id },
    update: {},
    create: {
      userId: docUser.id,
      specialization: 'Internal Medicine',
      slotDurationMinutes: 30,
    },
  });

  // Connect Mock Calendar for this doctor
  await prisma.calendarIntegration.upsert({
    where: { doctorId: doctor.id },
    update: { provider: 'mock' },
    create: { doctorId: doctor.id, provider: 'mock' },
  });

  const patient = await prisma.user.upsert({
    where: { email: 'cal-pat@caresync.test' },
    update: {},
    create: {
      email: 'cal-pat@caresync.test',
      fullName: 'Calendar Patient',
      passwordHash: 'dummy',
      role: 'PATIENT',
    },
  });

  const appt = await prisma.appointment.create({
    data: {
      patientId: patient.id,
      doctorId: doctor.id,
      startsAt: start,
      endsAt: end,
      status: AppointmentStatus.CONFIRMED,
      symptoms: 'Patient reports persistent cough and fatigue',
    },
  });

  // Process CALENDAR_CREATE job
  const createJob: any = {
    id: `calendar-create-${appt.id}`,
    data: { appointmentId: appt.id, doctorId: doctor.id, type: 'CALENDAR_CREATE' },
    attemptsMade: 0,
    opts: { attempts: 3 },
  };
  await processCalendarJob(createJob, prisma);

  const calEvent = await prisma.calendarEvent.findUnique({
    where: { appointmentId: appt.id },
  });
  assert(calEvent, 'CalendarEvent record must be persisted');
  assert.equal(calEvent.status, 'SYNCED');
  assert.equal(calEvent.externalEventId, `mock-cal-event-${appt.id}`);

  const updatedAppt = await prisma.appointment.findUnique({
    where: { id: appt.id },
  });
  assert.equal(updatedAppt?.calendarEventId, `mock-cal-event-${appt.id}`);

  // Idempotency: re-running create job should not create duplicate or error
  await processCalendarJob(createJob, prisma);
  const countAfter = await prisma.calendarEvent.count({ where: { appointmentId: appt.id } });
  assert.equal(countAfter, 1, 'Only one CalendarEvent record must exist');

  // Process CALENDAR_CANCEL job
  await prisma.appointment.update({
    where: { id: appt.id },
    data: { status: AppointmentStatus.CANCELLED },
  });

  const cancelJob: any = {
    id: `calendar-cancel-${appt.id}`,
    data: {
      appointmentId: appt.id,
      doctorId: doctor.id,
      type: 'CALENDAR_CANCEL',
      externalEventId: calEvent.externalEventId,
    },
    attemptsMade: 0,
    opts: { attempts: 3 },
  };
  await processCalendarJob(cancelJob, prisma);

  const cancelledCalEvent = await prisma.calendarEvent.findUnique({
    where: { appointmentId: appt.id },
  });
  assert.equal(cancelledCalEvent?.status, 'CANCELLED');

  // Clean up
  await prisma.calendarEvent.deleteMany({ where: { appointmentId: appt.id } });
  await prisma.calendarIntegration.deleteMany({ where: { doctorId: doctor.id } });
  await prisma.jobLog.deleteMany({ where: { appointmentId: appt.id } });
  await prisma.appointment.delete({ where: { id: appt.id } });

  await prisma.$disconnect();
  console.log('Worker Calendar Integration Unit Tests passed successfully.');
}

runCalendarTests().catch((err) => {
  console.error('Calendar worker test failed:', err);
  process.exit(1);
});
