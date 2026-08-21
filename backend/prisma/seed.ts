import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, UserRole } from '@prisma/client';

const seedPassword = process.env.SEED_DEMO_PASSWORD;
if (!seedPassword || seedPassword.length < 16) throw new Error('SEED_DEMO_PASSWORD must be set to a development-only value of at least 16 characters.');

const prisma = new PrismaClient();
const ids = { admin: '10000000-0000-4000-8000-000000000001', doctorUser: '10000000-0000-4000-8000-000000000002', doctor: '20000000-0000-4000-8000-000000000001', patientOne: '10000000-0000-4000-8000-000000000003', patientTwo: '10000000-0000-4000-8000-000000000004' };
async function main() {
  const passwordHash = await bcrypt.hash(seedPassword!, 12);
  for (const user of [
    [ids.admin, 'admin@caresync.test', 'CareSync Administrator', UserRole.ADMIN],
    [ids.doctorUser, 'doctor@caresync.test', 'Dr. Maya Rao', UserRole.DOCTOR],
    [ids.patientOne, 'patient1@caresync.test', 'Asha Sharma', UserRole.PATIENT],
    [ids.patientTwo, 'patient2@caresync.test', 'Rohan Mehta', UserRole.PATIENT],
  ] as const) await prisma.user.upsert({ where: { email: user[1] }, update: { fullName: user[2], role: user[3], passwordHash }, create: { id: user[0], email: user[1], fullName: user[2], role: user[3], passwordHash } });
  await prisma.doctorProfile.upsert({ where: { userId: ids.doctorUser }, update: { specialization: 'General Medicine', slotDurationMinutes: 30 }, create: { id: ids.doctor, userId: ids.doctorUser, specialization: 'General Medicine', bio: 'Development demonstration profile.', slotDurationMinutes: 30 } });
  await prisma.workingHour.deleteMany({ where: { doctorId: ids.doctor } });
  await prisma.workingHour.createMany({ data: [1, 2, 3, 4, 5].map((weekday) => ({ doctorId: ids.doctor, weekday, startTime: '09:00', endTime: '17:00' })) });
  const futureLeave = new Date('2027-01-15T00:00:00.000Z');
  await prisma.leaveDay.deleteMany({ where: { doctorId: ids.doctor } });
  await prisma.leaveDay.create({ data: { doctorId: ids.doctor, leaveDate: futureLeave, reason: 'Seeded development leave day' } });
  console.log('Seeded deterministic CareSync development users.');
}
main().finally(() => prisma.$disconnect());
