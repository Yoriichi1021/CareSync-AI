import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AppointmentStatus, PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { app } from '../src/server.js';
import { redis } from '../src/lib/redis.js';
import { issueSession, sessionCookie } from '../src/middleware/auth.js';
import { queueConnection, aiQueue, notificationQueue, calendarQueue } from '../src/lib/queue.js';

const prisma = new PrismaClient();

async function runSecurityTestSuite() {
  console.log('Starting Phase 6 Security, Reliability & Observability Test Suite...');

  const server = app.listen(0);
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 4000;
  const baseUrl = `http://127.0.0.1:${port}`;

  async function apiCall(path: string, init: RequestInit = {}, cookie?: string) {
    const headers = new Headers(init.headers || {});
    headers.set('Content-Type', 'application/json');
    headers.set('Origin', 'http://localhost:3000');
    if (cookie) headers.set('Cookie', cookie);

    const res = await fetch(`${baseUrl}${path}`, { ...init, headers });
    let body: any = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return { res, body };
  }

  try {
    // 1. Health & Readiness Verification
    const liveness = await apiCall('/health');
    assert.equal(liveness.res.status, 200);
    assert.equal(liveness.body.status, 'ok');

    const readiness = await apiCall('/health/ready');
    assert.equal(readiness.res.status, 200);
    assert.equal(readiness.body.status, 'ok');
    assert.equal(readiness.body.dependencies.database, 'connected');
    assert.equal(readiness.body.dependencies.redis, 'connected');

    // 2. Request ID & Observability Headers
    assert(liveness.res.headers.get('x-request-id'), 'X-Request-Id response header must be present');

    // 3. User Setup for IDOR and RBAC Tests
    const passwordHash = await bcrypt.hash('SecurePass123!@#', 12);
    const patientUserA = await prisma.user.create({
      data: {
        email: `patient.a.${Date.now()}@security.test`,
        fullName: 'Security Patient A',
        passwordHash,
        role: 'PATIENT',
      },
    });

    const patientUserB = await prisma.user.create({
      data: {
        email: `patient.b.${Date.now()}@security.test`,
        fullName: 'Security Patient B',
        passwordHash,
        role: 'PATIENT',
      },
    });

    const doctorUser = await prisma.user.create({
      data: {
        email: `doctor.${Date.now()}@security.test`,
        fullName: 'Dr. Security Specialist',
        passwordHash,
        role: 'DOCTOR',
      },
    });

    const doctorProfile = await prisma.doctorProfile.create({
      data: {
        userId: doctorUser.id,
        specialization: 'Security & Forensics',
        slotDurationMinutes: 30,
        workingHours: {
          create: [{ weekday: 1, startTime: '09:00', endTime: '17:00' }],
        },
      },
    });

    const tokenA = issueSession(patientUserA);
    const cookieA = `${sessionCookie(tokenA).name}=${sessionCookie(tokenA).value}`;

    const tokenB = issueSession(patientUserB);
    const cookieB = `${sessionCookie(tokenB).name}=${sessionCookie(tokenB).value}`;

    const docToken = issueSession(doctorUser);
    const docCookie = `${sessionCookie(docToken).name}=${sessionCookie(docToken).value}`;

    // 4. Create an Appointment owned by Patient A
    const testAppointment = await prisma.appointment.create({
      data: {
        patientId: patientUserA.id,
        doctorId: doctorProfile.id,
        startsAt: new Date('2026-10-12T10:00:00Z'),
        endsAt: new Date('2026-10-12T10:30:00Z'),
        status: AppointmentStatus.CONFIRMED,
        symptoms: 'Confidential symptoms of Patient A',
        preVisitStatus: 'SUCCEEDED',
        preVisitSummary: { summary: 'Confidential AI Summary' },
      },
    });

    // 5. IDOR Tests: Patient B attempting to access Patient A's resources
    // Appointment details
    const idorAppt = await apiCall(`/api/appointments/${testAppointment.id}`, {}, cookieB);
    assert.equal(idorAppt.res.status, 403, 'IDOR blocked: Patient B cannot view Patient A appointment');

    // AI context
    const idorAi = await apiCall(`/api/appointments/${testAppointment.id}/ai-context`, {}, cookieB);
    assert.equal(idorAi.res.status, 403, 'IDOR blocked: Patient B cannot view Patient A AI context');

    // Notifications
    const idorNotif = await apiCall(`/api/appointments/${testAppointment.id}/notifications`, {}, cookieB);
    assert.equal(idorNotif.res.status, 403, 'IDOR blocked: Patient B cannot view Patient A notifications');

    // Cancellation
    const idorCancel = await apiCall(`/api/appointments/${testAppointment.id}/cancel`, { method: 'POST' }, cookieB);
    assert.equal(idorCancel.res.status, 403, 'IDOR blocked: Patient B cannot cancel Patient A appointment');

    // Owner access (Patient A) succeeds
    const ownerAppt = await apiCall(`/api/appointments/${testAppointment.id}`, {}, cookieA);
    assert.equal(ownerAppt.res.status, 200, 'Owner Patient A can access own appointment');

    // 6. RBAC & Privilege Escalation Tests
    // Patient attempts admin doctor creation
    const escalateAdmin = await apiCall(
      '/api/admin/doctors',
      {
        method: 'POST',
        body: JSON.stringify({
          fullName: 'Malicious Doctor',
          email: 'malicious@test.local',
          password: 'MaliciousPass123!',
          specialization: 'None',
        }),
      },
      cookieA
    );
    assert.equal(escalateAdmin.res.status, 403, 'Privilege escalation blocked: Patient cannot create doctors');

    // Patient attempts doctor calendar OAuth
    const escalateCal = await apiCall('/api/calendar/oauth/url', {}, cookieA);
    assert.equal(escalateCal.res.status, 403, 'Privilege escalation blocked: Patient cannot access doctor calendar OAuth');

    // 7. Malformed Input & UUID Validation
    const malformedUuid = await apiCall('/api/appointments/not-a-valid-uuid', {}, cookieA);
    assert.equal(malformedUuid.res.status, 400, 'Malformed UUID rejected with 400 Validation Error');

    // 8. Invalid OAuth State Rejection
    const invalidState = await apiCall('/api/calendar/oauth/callback?state=invalid-state-attack', {});
    assert.equal(invalidState.res.status, 400, 'Invalid OAuth state rejected with 400');

    // 9. Error Sanitization Test
    const notFoundRes = await apiCall('/api/appointments/00000000-0000-0000-0000-000000000000', {}, cookieA);
    assert.equal(notFoundRes.res.status, 404);
    assert.equal(notFoundRes.body.error.code, 'NOT_FOUND');
    assert.equal(notFoundRes.body.stack, undefined, 'Stack trace must not be leaked');

    // 10. Concurrency Invariant Test (10 simultaneous booking attempts)
    const holdSlotTime = '2026-10-12T14:00:00.000Z';
    const holdRes = await apiCall(
      '/api/appointments/hold',
      {
        method: 'POST',
        body: JSON.stringify({ doctorId: doctorProfile.id, startsAt: holdSlotTime }),
      },
      cookieA
    );
    assert.equal(holdRes.res.status, 201);

    const concurrentBookings = await Promise.all(
      Array.from({ length: 10 }, () =>
        apiCall(
          '/api/appointments',
          {
            method: 'POST',
            body: JSON.stringify({
              doctorId: doctorProfile.id,
              startsAt: holdSlotTime,
              symptoms: 'Concurrency security audit test',
              idempotencyKey: randomUUID(),
            }),
          },
          cookieA
        )
      )
    );

    const successCount = concurrentBookings.filter((c) => c.res.status === 201).length;
    const conflictCount = concurrentBookings.filter((c) => c.res.status === 409).length;
    assert.equal(successCount, 1, 'Exactly 1 concurrent booking succeeds');
    assert(conflictCount >= 9, 'All competing concurrent requests conflict');

    const dbCount = await prisma.appointment.count({
      where: {
        doctorId: doctorProfile.id,
        startsAt: new Date(holdSlotTime),
        status: { in: ['CONFIRMED', 'COMPLETED'] },
      },
    });
    assert.equal(dbCount, 1, 'PostgreSQL unique constraint invariant preserved under concurrency');

    // Clean up created records
    await prisma.appointment.deleteMany({ where: { doctorId: doctorProfile.id } });
    await prisma.workingHour.deleteMany({ where: { doctorId: doctorProfile.id } });
    await prisma.doctorProfile.delete({ where: { id: doctorProfile.id } });
    await prisma.user.deleteMany({
      where: { id: { in: [patientUserA.id, patientUserB.id, doctorUser.id] } },
    });

    console.log('Phase 6 Security, Reliability & Observability Tests passed 100%.');
  } finally {
    server.close();
    await Promise.allSettled([
      prisma.$disconnect(),
      redis.quit(),
      queueConnection.quit(),
      aiQueue.close(),
      notificationQueue.close(),
      calendarQueue.close(),
    ]);
  }
}

runSecurityTestSuite().catch((err) => {
  console.error('Security test suite failed:', err);
  process.exit(1);
});
