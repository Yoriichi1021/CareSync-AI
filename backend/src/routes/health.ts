import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { redis } from '../lib/redis.js';

export const healthRouter = Router();

// Liveness check (process alive)
healthRouter.get('/', (_request, response) => {
  response.json({ status: 'ok', service: 'caresync-api', timestamp: new Date().toISOString() });
});

// Comprehensive readiness check (PostgreSQL + Redis)
healthRouter.get('/ready', async (_request, response) => {
  let dbOk = false;
  let redisOk = false;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch (error) {
    dbOk = false;
  }

  try {
    if (redis.status === 'wait') await redis.connect();
    await redis.ping();
    redisOk = true;
  } catch (error) {
    redisOk = false;
  }

  const isReady = dbOk && redisOk;
  const statusCode = isReady ? 200 : 503;

  response.status(statusCode).json({
    status: isReady ? 'ok' : 'degraded',
    service: 'caresync-api',
    dependencies: {
      database: dbOk ? 'connected' : 'disconnected',
      redis: redisOk ? 'connected' : 'disconnected',
    },
    timestamp: new Date().toISOString(),
  });
});

// Individual dependency endpoints
healthRouter.get('/db', async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    response.json({ status: 'ok', service: 'postgresql' });
  } catch {
    response.status(503).json({ status: 'unavailable', service: 'postgresql' });
  }
});

healthRouter.get('/redis', async (_request, response) => {
  try {
    if (redis.status === 'wait') await redis.connect();
    await redis.ping();
    response.json({ status: 'ok', service: 'redis' });
  } catch {
    response.status(503).json({ status: 'unavailable', service: 'redis' });
  }
});
