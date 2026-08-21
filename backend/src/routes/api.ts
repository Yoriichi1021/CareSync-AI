import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { AppointmentStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { redis } from '../lib/redis.js';
import { ApiError, asyncRoute } from '../lib/api.js';
import { clearSessionCookie, issueSession, requireAuth, requireRole, sessionCookie } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { assertBookable, parseDate, slotsFor, toMinutes, validDurations } from '../services/scheduling.js';
import {
  enqueueAiClinicalContext,
  enqueueConfirmationNotification,
  enqueueCancellationNotification,
  scheduleAppointmentReminder,
  enqueueCalendarCreate,
  enqueueCalendarCancel,
} from '../lib/queue.js';
import { encryptToken } from '../lib/crypto.js';
import { env } from '../config/env.js';

const uuid = z.string().uuid(); const role = z.enum(['ADMIN', 'DOCTOR', 'PATIENT']);
const credentials = z.object({ email: z.string().email().max(254).transform((value) => value.toLowerCase()), password: z.string().min(12).max(128) });
const doctorInput = z.object({ fullName: z.string().trim().min(2).max(120), email: z.string().email().max(254).transform((value) => value.toLowerCase()), password: z.string().min(12).max(128), specialization: z.string().trim().min(2).max(100), bio: z.string().trim().max(1000).optional().nullable(), slotDurationMinutes: z.union([z.literal(15), z.literal(30), z.literal(60)]).default(30) });
const hoursInput = z.array(z.object({ weekday: z.number().int().min(0).max(6), startTime: z.string(), endTime: z.string() })).min(1).max(7).superRefine((rows, context) => { const seen = new Set<number>(); for (const [index, row] of rows.entries()) { if (seen.has(row.weekday)) context.addIssue({ code: 'custom', message: 'Duplicate weekday.', path: [index, 'weekday'] }); seen.add(row.weekday); try { if (toMinutes(row.startTime) >= toMinutes(row.endTime)) context.addIssue({ code: 'custom', message: 'startTime must precede endTime.', path: [index] }); } catch { context.addIssue({ code: 'custom', message: 'Invalid time.', path: [index] }); } } });
const publicDoctor = (doctor: any) => ({ id: doctor.id, fullName: doctor.user.fullName, specialization: doctor.specialization, bio: doctor.bio, slotDurationMinutes: doctor.slotDurationMinutes, workingHours: doctor.workingHours });
const appointmentView = (appointment: any) => ({
  id: appointment.id,
  doctorId: appointment.doctorId,
  patientId: appointment.patientId,
  startsAt: appointment.startsAt,
  endsAt: appointment.endsAt,
  status: appointment.status,
  symptoms: appointment.symptoms,
  preVisitStatus: appointment.preVisitStatus,
  preVisitSummary: appointment.preVisitSummary,
  calendarEventId: appointment.calendarEventId,
  calendarEvent: appointment.calendarEvent ? { status: appointment.calendarEvent.status, provider: appointment.calendarEvent.provider } : undefined,
  doctor: appointment.doctor ? { id: appointment.doctor.id, fullName: appointment.doctor.user.fullName, specialization: appointment.doctor.specialization } : undefined,
  patient: appointment.patient ? { id: appointment.patient.id, fullName: appointment.patient.fullName, email: appointment.patient.email } : undefined,
});
const holdKey = (doctorId: string, startsAt: Date) => `slot_hold:${doctorId}:${startsAt.toISOString()}`;
const audit = (actorId: string | undefined, action: string, entityType: string, entityId?: string) => prisma.auditLog.create({ data: { actorId, action, entityType, entityId } });

export const apiRouter = Router();
apiRouter.post('/auth/register', rateLimit('register', 10, 600), asyncRoute(async (request, response) => { const input = credentials.extend({ fullName: z.string().trim().min(2).max(120) }).parse(request.body); const existing = await prisma.user.findUnique({ where: { email: input.email } }); if (existing) throw new ApiError(409, 'CONFLICT', 'Unable to create account.'); const user = await prisma.user.create({ data: { email: input.email, fullName: input.fullName, passwordHash: await bcrypt.hash(input.password, 12), role: 'PATIENT' } }); await audit(user.id, 'AUTH_REGISTER', 'User', user.id); const cookie = sessionCookie(issueSession(user)); response.cookie(cookie.name, cookie.value, cookie.options).status(201).json({ user: { id: user.id, email: user.email, fullName: user.fullName, role: user.role } }); }));
apiRouter.post('/auth/login', rateLimit('login', 10, 600), asyncRoute(async (request, response) => { const input = credentials.parse(request.body); const user = await prisma.user.findUnique({ where: { email: input.email } }); if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.'); await audit(user.id, 'AUTH_LOGIN', 'User', user.id); const cookie = sessionCookie(issueSession(user)); response.cookie(cookie.name, cookie.value, cookie.options).json({ user: { id: user.id, email: user.email, fullName: user.fullName, role: user.role } }); }));
apiRouter.post('/auth/logout', requireAuth, asyncRoute(async (request, response) => { await audit(request.auth!.userId, 'AUTH_LOGOUT', 'User', request.auth!.userId); clearSessionCookie(response); response.status(204).send(); }));
apiRouter.get('/auth/me', requireAuth, asyncRoute(async (request, response) => { const user = await prisma.user.findUnique({ where: { id: request.auth!.userId } }); if (!user) throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication is required.'); response.json({ user: { id: user.id, email: user.email, fullName: user.fullName, role: user.role } }); }));

apiRouter.get('/doctors', requireAuth, asyncRoute(async (request, response) => { const query = z.object({ specialization: z.string().max(100).optional(), q: z.string().max(100).optional() }).parse(request.query); const doctors = await prisma.doctorProfile.findMany({ where: { ...(query.specialization ? { specialization: { contains: query.specialization, mode: 'insensitive' } } : {}), ...(query.q ? { user: { fullName: { contains: query.q, mode: 'insensitive' } } } : {}) }, include: { user: true, workingHours: { orderBy: { weekday: 'asc' } } }, orderBy: { user: { fullName: 'asc' } } }); response.json({ doctors: doctors.map(publicDoctor) }); }));
apiRouter.get('/doctors/:doctorId', requireAuth, asyncRoute(async (request, response) => { const id = uuid.parse(request.params.doctorId); const doctor = await prisma.doctorProfile.findUnique({ where: { id }, include: { user: true, workingHours: { orderBy: { weekday: 'asc' } } } }); if (!doctor) throw new ApiError(404, 'NOT_FOUND', 'Doctor not found.'); response.json({ doctor: publicDoctor(doctor) }); }));
apiRouter.get('/doctors/:doctorId/slots', requireAuth, asyncRoute(async (request, response) => { const doctorId = uuid.parse(request.params.doctorId); const date = z.string().parse(request.query.date); const { slots } = await slotsFor(prisma, doctorId, date); const occupied = await prisma.appointment.findMany({ where: { doctorId, startsAt: { gte: new Date(`${date}T00:00:00.000Z`), lt: new Date(`${date}T23:59:59.999Z`) }, status: { in: ['CONFIRMED', 'COMPLETED'] } }, select: { startsAt: true } }); const taken = new Set(occupied.map((item) => item.startsAt.getTime())); response.json({ slots: slots.map((slot) => ({ startsAt: slot.startsAt, endsAt: slot.endsAt, available: !taken.has(slot.startsAt.getTime()) })) }); }));
apiRouter.get('/doctor/me', requireAuth, requireRole('DOCTOR'), asyncRoute(async (request, response) => { const doctor = await prisma.doctorProfile.findUnique({ where: { userId: request.auth!.userId }, include: { user: true, workingHours: { orderBy: { weekday: 'asc' } }, leaveDays: true } }); if (!doctor) throw new ApiError(404, 'NOT_FOUND', 'Doctor profile not found.'); response.json({ doctor: publicDoctor(doctor), leaveDays: doctor.leaveDays }); }));

apiRouter.post('/admin/doctors', requireAuth, requireRole('ADMIN'), asyncRoute(async (request, response) => { const input = doctorInput.parse(request.body); const exists = await prisma.user.findUnique({ where: { email: input.email } }); if (exists) throw new ApiError(409, 'CONFLICT', 'A user with that email already exists.'); const doctor = await prisma.doctorProfile.create({ data: { specialization: input.specialization, bio: input.bio, slotDurationMinutes: input.slotDurationMinutes, user: { create: { fullName: input.fullName, email: input.email, passwordHash: await bcrypt.hash(input.password, 12), role: 'DOCTOR' } } }, include: { user: true, workingHours: true } }); await audit(request.auth!.userId, 'DOCTOR_CREATE', 'DoctorProfile', doctor.id); response.status(201).json({ doctor: publicDoctor(doctor) }); }));
apiRouter.get('/admin/doctors', requireAuth, requireRole('ADMIN'), asyncRoute(async (_request, response) => { const doctors = await prisma.doctorProfile.findMany({ include: { user: true, workingHours: { orderBy: { weekday: 'asc' } } } }); response.json({ doctors: doctors.map(publicDoctor) }); }));
apiRouter.get('/admin/doctors/:doctorId', requireAuth, requireRole('ADMIN'), asyncRoute(async (request, response) => { const doctor = await prisma.doctorProfile.findUnique({ where: { id: uuid.parse(request.params.doctorId) }, include: { user: true, workingHours: { orderBy: { weekday: 'asc' } }, leaveDays: true } }); if (!doctor) throw new ApiError(404, 'NOT_FOUND', 'Doctor not found.'); response.json({ doctor: publicDoctor(doctor) }); }));
apiRouter.patch('/admin/doctors/:doctorId', requireAuth, requireRole('ADMIN'), asyncRoute(async (request, response) => { const id = uuid.parse(request.params.doctorId); const input = doctorInput.omit({ email: true, password: true }).partial().parse(request.body); if (input.slotDurationMinutes && !validDurations.includes(input.slotDurationMinutes)) throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid slot duration.'); const doctor = await prisma.doctorProfile.update({ where: { id }, data: { specialization: input.specialization, bio: input.bio, slotDurationMinutes: input.slotDurationMinutes, user: input.fullName ? { update: { fullName: input.fullName } } : undefined }, include: { user: true, workingHours: true } }).catch(() => { throw new ApiError(404, 'NOT_FOUND', 'Doctor not found.'); }); await audit(request.auth!.userId, 'DOCTOR_UPDATE', 'DoctorProfile', id); response.json({ doctor: publicDoctor(doctor) }); }));
apiRouter.put('/admin/doctors/:doctorId/working-hours', requireAuth, requireRole('ADMIN'), asyncRoute(async (request, response) => { const doctorId = uuid.parse(request.params.doctorId); const workingHours = hoursInput.parse(request.body.workingHours); await prisma.$transaction(async (tx) => { const doctor = await tx.doctorProfile.findUnique({ where: { id: doctorId } }); if (!doctor) throw new ApiError(404, 'NOT_FOUND', 'Doctor not found.'); await tx.workingHour.deleteMany({ where: { doctorId } }); await tx.workingHour.createMany({ data: workingHours.map((row) => ({ ...row, doctorId })) }); }); await audit(request.auth!.userId, 'WORKING_HOURS_UPDATE', 'DoctorProfile', doctorId); response.json({ workingHours }); }));
apiRouter.put('/admin/doctors/:doctorId/leave-days', requireAuth, requireRole('ADMIN'), asyncRoute(async (request, response) => { const doctorId = uuid.parse(request.params.doctorId); const leaveDays = z.array(z.object({ leaveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().max(300).optional() })).max(365).parse(request.body.leaveDays); await prisma.$transaction(async (tx) => { const doctor = await tx.doctorProfile.findUnique({ where: { id: doctorId } }); if (!doctor) throw new ApiError(404, 'NOT_FOUND', 'Doctor not found.'); await tx.leaveDay.deleteMany({ where: { doctorId } }); if (leaveDays.length) await tx.leaveDay.createMany({ data: leaveDays.map((item) => ({ doctorId, leaveDate: parseDate(item.leaveDate), reason: item.reason })) }); }); await audit(request.auth!.userId, 'LEAVE_DAYS_UPDATE', 'DoctorProfile', doctorId); response.json({ leaveDays }); }));

// Calendar OAuth & Management
apiRouter.get('/calendar/oauth/url', requireAuth, requireRole('DOCTOR'), rateLimit('oauth_url', 10, 300), asyncRoute(async (request, response) => {
  const doctor = await prisma.doctorProfile.findUnique({ where: { userId: request.auth!.userId } });
  if (!doctor) throw new ApiError(404, 'NOT_FOUND', 'Doctor profile not found.');
  const state = randomBytes(24).toString('hex');
  await redis.set(`oauth_state:${state}`, JSON.stringify({ doctorId: doctor.id, userId: request.auth!.userId }), 'EX', 600);
  const clientId = process.env.GOOGLE_CLIENT_ID || 'mock-google-client-id';
  const redirectUri = `${env.FRONTEND_URL}/api/calendar/oauth/callback`;
  const googleUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent('https://www.googleapis.com/auth/calendar.events')}&access_type=offline&prompt=consent&state=${state}`;
  response.json({ url: googleUrl, state, provider: process.env.CALENDAR_PROVIDER || 'mock' });
}));

apiRouter.get('/calendar/oauth/callback', rateLimit('oauth_callback', 20, 300), asyncRoute(async (request, response) => {
  const { code, state } = request.query as { code?: string; state?: string };
  if (!state) throw new ApiError(400, 'INVALID_OAUTH_STATE', 'Missing OAuth state parameter.');
  const rawState = await redis.get(`oauth_state:${state}`);
  if (!rawState) throw new ApiError(400, 'INVALID_OAUTH_STATE', 'OAuth state is invalid or has expired.');
  await redis.del(`oauth_state:${state}`);
  const { doctorId } = JSON.parse(rawState);

  if (!code) {
    return response.redirect(`${env.FRONTEND_URL}/doctor?calendar=denied`);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  let encryptedAccessToken: string | null = null;
  let encryptedRefreshToken: string | null = null;
  let expiresAt: Date | null = null;

  if (clientId && clientSecret && code !== 'mock-code') {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: `${env.FRONTEND_URL}/api/calendar/oauth/callback`,
      }).toString(),
    });
    if (!tokenRes.ok) {
      throw new ApiError(400, 'OAUTH_EXCHANGE_FAILED', 'Failed to exchange Google OAuth code.');
    }
    const tokenData: any = await tokenRes.json();
    if (tokenData.access_token) encryptedAccessToken = encryptToken(tokenData.access_token);
    if (tokenData.refresh_token) encryptedRefreshToken = encryptToken(tokenData.refresh_token);
    if (tokenData.expires_in) expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);
  }

  await prisma.calendarIntegration.upsert({
    where: { doctorId },
    update: {
      provider: clientId && clientSecret ? 'google' : 'mock',
      encryptedAccessToken,
      encryptedRefreshToken,
      expiresAt,
    },
    create: {
      doctorId,
      provider: clientId && clientSecret ? 'google' : 'mock',
      encryptedAccessToken,
      encryptedRefreshToken,
      expiresAt,
    },
  });

  response.redirect(`${env.FRONTEND_URL}/doctor?calendar=connected`);
}));

apiRouter.post('/calendar/connect-mock', requireAuth, requireRole('DOCTOR'), rateLimit('calendar_connect', 10, 300), asyncRoute(async (request, response) => {
  const doctor = await prisma.doctorProfile.findUnique({ where: { userId: request.auth!.userId } });
  if (!doctor) throw new ApiError(404, 'NOT_FOUND', 'Doctor profile not found.');
  const integration = await prisma.calendarIntegration.upsert({
    where: { doctorId: doctor.id },
    update: { provider: 'mock', encryptedAccessToken: null, encryptedRefreshToken: null, expiresAt: null },
    create: { doctorId: doctor.id, provider: 'mock' },
  });
  await audit(request.auth!.userId, 'CALENDAR_CONNECT_MOCK', 'CalendarIntegration', integration.id);
  response.json({ connected: true, provider: 'mock', integrationId: integration.id });
}));

apiRouter.post('/calendar/disconnect', requireAuth, requireRole('DOCTOR'), rateLimit('calendar_disconnect', 10, 300), asyncRoute(async (request, response) => {
  const doctor = await prisma.doctorProfile.findUnique({ where: { userId: request.auth!.userId } });
  if (!doctor) throw new ApiError(404, 'NOT_FOUND', 'Doctor profile not found.');
  await prisma.calendarIntegration.deleteMany({ where: { doctorId: doctor.id } });
  await audit(request.auth!.userId, 'CALENDAR_DISCONNECT', 'CalendarIntegration', doctor.id);
  response.json({ connected: false });
}));

apiRouter.get('/calendar/status', requireAuth, requireRole('DOCTOR'), asyncRoute(async (request, response) => {
  const doctor = await prisma.doctorProfile.findUnique({ where: { userId: request.auth!.userId } });
  if (!doctor) throw new ApiError(404, 'NOT_FOUND', 'Doctor profile not found.');
  const integration = await prisma.calendarIntegration.findUnique({ where: { doctorId: doctor.id } });
  response.json({
    connected: !!integration,
    provider: integration?.provider || null,
    updatedAt: integration?.updatedAt || null,
  });
}));

apiRouter.post('/appointments/hold', requireAuth, requireRole('PATIENT'), rateLimit('hold', 30, 300), asyncRoute(async (request, response) => { const input = z.object({ doctorId: uuid, startsAt: z.string().datetime() }).parse(request.body); const startsAt = new Date(input.startsAt); await assertBookable(prisma, input.doctorId, startsAt); const key = holdKey(input.doctorId, startsAt); const result = await redis.set(key, JSON.stringify({ patientId: request.auth!.userId }), 'EX', 300, 'NX'); if (result !== 'OK') throw new ApiError(409, 'SLOT_UNAVAILABLE', 'The selected slot is temporarily unavailable.'); await audit(request.auth!.userId, 'APPOINTMENT_HOLD', 'AppointmentSlot', key); response.status(201).json({ holdExpiresInSeconds: 300, doctorId: input.doctorId, startsAt }); }));
apiRouter.post('/appointments', requireAuth, requireRole('PATIENT'), rateLimit('booking', 20, 300), asyncRoute(async (request, response) => { const input = z.object({ doctorId: uuid, startsAt: z.string().datetime(), symptoms: z.string().trim().min(1).max(4000), idempotencyKey: z.string().uuid() }).parse(request.body); const startsAt = new Date(input.startsAt); const existing = await prisma.appointment.findUnique({ where: { patientId_idempotencyKey: { patientId: request.auth!.userId, idempotencyKey: input.idempotencyKey } }, include: { doctor: { include: { user: true } }, calendarEvent: true } }); if (existing) { if (existing.doctorId !== input.doctorId || existing.startsAt.getTime() !== startsAt.getTime()) throw new ApiError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key was used for a different request.'); return response.json({ appointment: appointmentView(existing), idempotent: true }); }
  const key = holdKey(input.doctorId, startsAt); let appointment: any; try { appointment = await prisma.$transaction(async (tx) => { const rawHold = await redis.get(key); if (!rawHold || JSON.parse(rawHold).patientId !== request.auth!.userId) throw new ApiError(409, 'SLOT_UNAVAILABLE', 'A valid hold for this slot is required.'); const { endsAt } = await assertBookable(tx, input.doctorId, startsAt); return tx.appointment.create({ data: { patientId: request.auth!.userId, doctorId: input.doctorId, startsAt, endsAt, symptoms: input.symptoms, idempotencyKey: input.idempotencyKey, preVisitStatus: 'PENDING' }, include: { doctor: { include: { user: true } }, calendarEvent: true } }); }); } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') { const prior = await prisma.appointment.findUnique({ where: { patientId_idempotencyKey: { patientId: request.auth!.userId, idempotencyKey: input.idempotencyKey } }, include: { doctor: { include: { user: true } }, calendarEvent: true } }); if (prior) return response.json({ appointment: appointmentView(prior), idempotent: true }); throw new ApiError(409, 'SLOT_UNAVAILABLE', 'The selected slot is unavailable.'); } throw error; }
  await redis.eval("if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end", 1, key, JSON.stringify({ patientId: request.auth!.userId })); await audit(request.auth!.userId, 'APPOINTMENT_CREATE', 'Appointment', appointment.id);
  await enqueueAiClinicalContext(appointment.id).catch((err) => console.error('AI queue enqueue error:', err));
  await enqueueConfirmationNotification(appointment.id).catch((err) => console.error('Confirmation notification enqueue error:', err));
  await scheduleAppointmentReminder(appointment.id, startsAt).catch((err) => console.error('Reminder schedule error:', err));
  await enqueueCalendarCreate(appointment.id, input.doctorId).catch((err) => console.error('Calendar create enqueue error:', err));
  response.status(201).json({ appointment: appointmentView(appointment) }); }));
apiRouter.get('/appointments', requireAuth, asyncRoute(async (request, response) => { const where = request.auth!.role === 'PATIENT' ? { patientId: request.auth!.userId } : request.auth!.role === 'DOCTOR' ? { doctor: { userId: request.auth!.userId } } : {}; const rows = await prisma.appointment.findMany({ where, include: { doctor: { include: { user: true } }, patient: true, calendarEvent: true }, orderBy: { startsAt: 'asc' } }); response.json({ appointments: rows.map(appointmentView) }); }));
apiRouter.get('/appointments/:appointmentId', requireAuth, asyncRoute(async (request, response) => { const item = await prisma.appointment.findUnique({ where: { id: uuid.parse(request.params.appointmentId) }, include: { doctor: { include: { user: true } }, patient: true, calendarEvent: true } }); if (!item) throw new ApiError(404, 'NOT_FOUND', 'Appointment not found.'); const allowed = request.auth!.role === 'ADMIN' || (request.auth!.role === 'PATIENT' && item.patientId === request.auth!.userId) || (request.auth!.role === 'DOCTOR' && item.doctor.userId === request.auth!.userId); if (!allowed) throw new ApiError(403, 'FORBIDDEN', 'You are not authorized to access this appointment.'); response.json({ appointment: appointmentView(item) }); }));
apiRouter.get('/appointments/:appointmentId/ai-context', requireAuth, asyncRoute(async (request, response) => { const item = await prisma.appointment.findUnique({ where: { id: uuid.parse(request.params.appointmentId) }, include: { doctor: { include: { user: true } }, patient: true } }); if (!item) throw new ApiError(404, 'NOT_FOUND', 'Appointment not found.'); const allowed = request.auth!.role === 'ADMIN' || (request.auth!.role === 'PATIENT' && item.patientId === request.auth!.userId) || (request.auth!.role === 'DOCTOR' && item.doctor.userId === request.auth!.userId); if (!allowed) throw new ApiError(403, 'FORBIDDEN', 'You are not authorized to access this appointment AI context.'); response.json({ appointmentId: item.id, status: item.preVisitStatus, preVisitSummary: item.preVisitSummary, symptoms: item.symptoms }); }));
apiRouter.get('/appointments/:appointmentId/notifications', requireAuth, asyncRoute(async (request, response) => { const id = uuid.parse(request.params.appointmentId); const item = await prisma.appointment.findUnique({ where: { id }, include: { doctor: { include: { user: true } }, patient: true } }); if (!item) throw new ApiError(404, 'NOT_FOUND', 'Appointment not found.'); const allowed = request.auth!.role === 'ADMIN' || (request.auth!.role === 'PATIENT' && item.patientId === request.auth!.userId) || (request.auth!.role === 'DOCTOR' && item.doctor.userId === request.auth!.userId); if (!allowed) throw new ApiError(403, 'FORBIDDEN', 'You are not authorized to access this appointment notifications.'); const notifications = await prisma.notification.findMany({ where: { appointmentId: id }, orderBy: { createdAt: 'desc' } }); response.json({ notifications }); }));
apiRouter.post('/appointments/:appointmentId/cancel', requireAuth, asyncRoute(async (request, response) => { const id = uuid.parse(request.params.appointmentId); const item = await prisma.appointment.findUnique({ where: { id }, include: { doctor: true } }); if (!item) throw new ApiError(404, 'NOT_FOUND', 'Appointment not found.'); const allowed = request.auth!.role === 'ADMIN' || (request.auth!.role === 'PATIENT' && item.patientId === request.auth!.userId) || (request.auth!.role === 'DOCTOR' && item.doctor.userId === request.auth!.userId); if (!allowed) throw new ApiError(403, 'FORBIDDEN', 'You are not authorized to cancel this appointment.'); const appointment = await prisma.appointment.update({ where: { id }, data: { status: AppointmentStatus.CANCELLED }, include: { doctor: { include: { user: true } }, patient: true, calendarEvent: true } }); await audit(request.auth!.userId, 'APPOINTMENT_CANCEL', 'Appointment', id);
  await enqueueCancellationNotification(appointment.id).catch((err) => console.error('Cancellation notification enqueue error:', err));
  await enqueueCalendarCancel(appointment.id, appointment.doctorId, appointment.calendarEventId || undefined).catch((err) => console.error('Calendar cancel enqueue error:', err));
  response.json({ appointment: appointmentView(appointment) }); }));
