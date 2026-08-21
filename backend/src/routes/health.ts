import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { redis } from '../lib/redis.js';

export const healthRouter = Router();
healthRouter.get('/', (_request, response) => response.json({ status: 'ok', service: 'caresync-api' }));
healthRouter.get('/db', async (_request, response) => {
  try { await prisma.$queryRaw`SELECT 1`; response.json({ status: 'ok', service: 'postgresql' }); }
  catch { response.status(503).json({ status: 'unavailable', service: 'postgresql' }); }
});
healthRouter.get('/redis', async (_request, response) => {
  try { if (redis.status === 'wait') await redis.connect(); await redis.ping(); response.json({ status: 'ok', service: 'redis' }); }
  catch { response.status(503).json({ status: 'unavailable', service: 'redis' }); }
});
