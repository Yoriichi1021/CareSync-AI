import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { app } from '../src/server.js';
import { prisma } from '../src/lib/prisma.js';
import { redis } from '../src/lib/redis.js';

const port = 4100; const base = `http://127.0.0.1:${port}/api`; const password = process.env.SEED_DEMO_PASSWORD!;
if (!password) throw new Error('SEED_DEMO_PASSWORD is required for integration tests.');
const server = app.listen(port); const email = (name: string) => `${name.replace(/[^a-z0-9]/gi, '').toLowerCase()}.${Date.now()}.${Math.floor(Math.random() * 100000)}@test.local`;
type Session = { cookie: string; user: any };
async function call(path: string, init: RequestInit = {}, cookie?: string) { const response = await fetch(`${base}${path}`, { ...init, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...(init.headers ?? {}) } }); const body = response.status === 204 ? null : await response.json(); return { response, body, cookie: response.headers.get('set-cookie')?.split(';')[0] }; }
async function register(name: string): Promise<Session> { const result = await call('/auth/register', { method: 'POST', body: JSON.stringify({ fullName: name, email: email(name), password }) }); assert.equal(result.response.status, 201); assert.ok(result.cookie); return { cookie: result.cookie!, user: result.body.user }; }
async function login(address: string, secret = password): Promise<Session> { const result = await call('/auth/login', { method: 'POST', body: JSON.stringify({ email: address, password: secret }) }); assert.equal(result.response.status, 200); return { cookie: result.cookie!, user: result.body.user }; }
function nextWeekday(weekday: number) { const value = new Date(); value.setUTCHours(0, 0, 0, 0); while (value.getUTCDay() !== weekday || value <= new Date()) value.setUTCDate(value.getUTCDate() + 1); return value.toISOString().slice(0, 10); }

async function main() {
  try {
    await prisma.appointment.deleteMany({}); await redis.flushdb();
    const patientA = await register('Patient A'); const patientB = await register('Patient B');
    assert.equal((await call('/auth/register', { method: 'POST', body: JSON.stringify({ fullName: 'Duplicate', email: patientA.user.email, password }) })).response.status, 409, 'duplicate registration');
    assert.equal((await call('/auth/login', { method: 'POST', body: JSON.stringify({ email: patientA.user.email, password: 'wrong-password-value' }) })).response.status, 401, 'generic invalid credentials');
    assert.equal((await call('/auth/me')).response.status, 401, 'protected endpoint rejects anonymous user');
    assert.equal((await call('/auth/me', {}, patientA.cookie)).body.user.id, patientA.user.id, 'authenticated session');
    const admin = await login('admin@caresync.test');
    assert.equal((await call('/admin/doctors', { method: 'POST', body: JSON.stringify({}) }, patientA.cookie)).response.status, 403, 'patient cannot manage doctors');
    const otherDoctorEmail = email('doctor'); const createDoctor = await call('/admin/doctors', { method: 'POST', body: JSON.stringify({ fullName: 'Dr. Test Two', email: otherDoctorEmail, password, specialization: 'Cardiology', slotDurationMinutes: 15 }) }, admin.cookie); assert.equal(createDoctor.response.status, 201, 'admin creates doctor');
    assert.equal((await call(`/admin/doctors/${createDoctor.body.doctor.id}`, { method: 'PATCH', body: JSON.stringify({ slotDurationMinutes: 22 }) }, admin.cookie)).response.status, 400, 'invalid slot duration rejected');
    const doctors = await call('/doctors?specialization=General', {}, patientA.cookie); assert.equal(doctors.response.status, 200); const doctor = doctors.body.doctors[0]; assert.ok(doctor);
    const leaveDate = nextWeekday(2); assert.equal((await call(`/admin/doctors/${doctor.id}/leave-days`, { method: 'PUT', body: JSON.stringify({ leaveDays: [{ leaveDate, reason: 'test leave' }] }) }, admin.cookie)).response.status, 200); assert.equal((await call(`/doctors/${doctor.id}/slots?date=${leaveDate}`, {}, patientA.cookie)).body.slots.length, 0, 'leave blocks slots');
    const leaveStartsAt = `${leaveDate}T09:00:00.000Z`; assert.equal((await call('/appointments/hold', { method: 'POST', body: JSON.stringify({ doctorId: doctor.id, startsAt: leaveStartsAt }) }, patientA.cookie)).response.status, 409, 'booking during leave fails hold');
    assert.equal((await call('/appointments', { method: 'POST', body: JSON.stringify({ doctorId: doctor.id, startsAt: leaveStartsAt, symptoms: 'Test symptom', idempotencyKey: randomUUID() }) }, patientA.cookie)).response.status, 409, 'booking during leave fails booking');
    await call(`/admin/doctors/${doctor.id}/leave-days`, { method: 'PUT', body: JSON.stringify({ leaveDays: [] }) }, admin.cookie);
    const date = nextWeekday(1); const slots = await call(`/doctors/${doctor.id}/slots?date=${date}`, {}, patientA.cookie); assert.ok(slots.body.slots.length > 0, 'working hours generate slots'); const startsAt = slots.body.slots[0].startsAt;
    const offHour = `${date}T03:00:00.000Z`; assert.equal((await call('/appointments/hold', { method: 'POST', body: JSON.stringify({ doctorId: doctor.id, startsAt: offHour }) }, patientA.cookie)).response.status, 409, 'booking outside working hours fails hold');
    assert.equal((await call('/appointments', { method: 'POST', body: JSON.stringify({ doctorId: doctor.id, startsAt: offHour, symptoms: 'Test symptom', idempotencyKey: randomUUID() }) }, patientA.cookie)).response.status, 409, 'booking outside working hours fails booking');
    assert.equal((await call('/appointments', { method: 'POST', body: JSON.stringify({ doctorId: doctor.id, startsAt, symptoms: '   ', idempotencyKey: randomUUID() }) }, patientA.cookie)).response.status, 400, 'symptom input validation works');
    assert.equal((await call('/appointments/hold', { method: 'POST', body: JSON.stringify({ doctorId: doctor.id, startsAt }) }, patientA.cookie)).response.status, 201, 'patient holds free slot');
    assert.equal((await call('/appointments/hold', { method: 'POST', body: JSON.stringify({ doctorId: doctor.id, startsAt }) }, patientB.cookie)).response.status, 409, 'second patient cannot steal hold');
    const key = `slot_hold:${doctor.id}:${new Date(startsAt).toISOString()}`; await redis.expire(key, 1); await new Promise((resolve) => setTimeout(resolve, 1200)); assert.equal((await call('/appointments/hold', { method: 'POST', body: JSON.stringify({ doctorId: doctor.id, startsAt }) }, patientB.cookie)).response.status, 201, 'hold expiry releases slot');
    assert.equal((await call('/appointments', { method: 'POST', body: JSON.stringify({ doctorId: doctor.id, startsAt, symptoms: 'headache', idempotencyKey: randomUUID() }) }, patientA.cookie)).response.status, 409, 'patient cannot confirm another patient hold');
    const holdB = await call('/appointments/hold', { method: 'POST', body: JSON.stringify({ doctorId: doctor.id, startsAt }) }, patientB.cookie); assert.equal(holdB.response.status, 409); const appointmentKey = randomUUID(); const booked = await call('/appointments', { method: 'POST', body: JSON.stringify({ doctorId: doctor.id, startsAt, symptoms: 'Persistent non-emergency symptom', idempotencyKey: appointmentKey }) }, patientB.cookie); assert.equal(booked.response.status, 201, 'booking succeeds'); const repeat = await call('/appointments', { method: 'POST', body: JSON.stringify({ doctorId: doctor.id, startsAt, symptoms: 'Persistent non-emergency symptom', idempotencyKey: appointmentKey }) }, patientB.cookie); assert.equal(repeat.response.status, 200, 'idempotent retry');
    assert.equal((await call(`/appointments/${booked.body.appointment.id}`, {}, patientA.cookie)).response.status, 403, 'patient isolation');
    assert.equal((await call(`/appointments/${booked.body.appointment.id}`, {}, admin.cookie)).response.status, 200, 'admin appointment access');
    const doctorLogin = await login('doctor@caresync.test'); assert.equal((await call(`/appointments/${booked.body.appointment.id}`, {}, doctorLogin.cookie)).response.status, 200, 'assigned doctor access'); const otherDoctor = await login(otherDoctorEmail); assert.equal((await call(`/appointments/${booked.body.appointment.id}`, {}, otherDoctor.cookie)).response.status, 403, 'doctor isolation');
    assert.equal((await call('/admin/doctors', { method: 'GET' }, doctorLogin.cookie)).response.status, 403, 'doctor cannot access admin routes');
    assert.equal((await call(`/appointments/${booked.body.appointment.id}/cancel`, { method: 'POST' }, patientB.cookie)).response.status, 200, 'patient cancellation');
    const rehold = await call('/appointments/hold', { method: 'POST', body: JSON.stringify({ doctorId: doctor.id, startsAt }) }, patientA.cookie); assert.equal(rehold.response.status, 201, 'cancelled appointment releases slot');
    const concurrentStart = slots.body.slots[1].startsAt; assert.equal((await call('/appointments/hold', { method: 'POST', body: JSON.stringify({ doctorId: doctor.id, startsAt: concurrentStart }) }, patientA.cookie)).response.status, 201);
    const attempts = await Promise.all(Array.from({ length: 10 }, () => call('/appointments', { method: 'POST', body: JSON.stringify({ doctorId: doctor.id, startsAt: concurrentStart, symptoms: 'Concurrency validation', idempotencyKey: randomUUID() }) }, patientA.cookie)));
    const successes = attempts.filter((attempt) => attempt.response.status === 201); assert.equal(successes.length, 1, 'exactly one concurrent booking succeeds'); assert.ok(attempts.filter((attempt) => attempt.response.status === 409).length >= 9, 'remaining concurrent attempts conflict'); const count = await prisma.appointment.count({ where: { doctorId: doctor.id, startsAt: new Date(concurrentStart), status: { in: ['CONFIRMED', 'COMPLETED'] } } }); assert.equal(count, 1, 'PostgreSQL active appointment invariant');
    const logout = await call('/auth/logout', { method: 'POST' }, patientA.cookie); assert.equal(logout.response.status, 204); console.log('Phase 2 integration tests passed: auth, RBAC, holds, booking, cancellation, ownership, and 10-request concurrency.');
  } finally { await Promise.allSettled([prisma.$disconnect(), redis.quit()]); await new Promise<void>((resolve) => server.close(() => resolve())); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
