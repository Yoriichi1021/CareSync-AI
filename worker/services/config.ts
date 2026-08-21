import dotenv from 'dotenv'; import { resolve } from 'node:path'; import { z } from 'zod';
dotenv.config({ path: resolve(process.cwd(), '.env') }); dotenv.config({ path: resolve(process.cwd(), '..', '.env') });
export const config = z.object({ DATABASE_URL: z.string().url(), REDIS_URL: z.string().url(), AI_PROVIDER: z.enum(['mock', 'openai']).default('mock'), EMAIL_PROVIDER: z.enum(['mock', 'resend']).default('mock'), CALENDAR_PROVIDER: z.enum(['mock', 'google']).default('mock') }).parse(process.env);
