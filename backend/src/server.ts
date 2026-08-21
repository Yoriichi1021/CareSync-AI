import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { healthRouter } from './routes/health.js';
import { prisma } from './lib/prisma.js';
import { redis } from './lib/redis.js';

const app = express();
app.use(helmet());
app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
app.use(express.json({ limit: '32kb' }));
app.use('/health', healthRouter);
app.use((_request, response) => response.status(404).json({ error: 'Not found' }));

const server = app.listen(env.PORT, () => console.log(`CareSync API listening on ${env.PORT}`));
async function shutdown() { await Promise.allSettled([prisma.$disconnect(), redis.quit()]); server.close(); }
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
