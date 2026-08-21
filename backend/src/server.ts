import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { healthRouter } from './routes/health.js';
import { apiRouter } from './routes/api.js';
import { prisma } from './lib/prisma.js';
import { redis } from './lib/redis.js';
import { ApiError, errorHandler } from './lib/api.js';
import { requestLogger } from './middleware/logger.js';
import { queueConnection, aiQueue, notificationQueue, calendarQueue } from './lib/queue.js';

export const app = express();

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'", env.FRONTEND_URL],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
      },
    },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  })
);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl, server-to-server) or from FRONTEND_URL
      if (!origin || origin === env.FRONTEND_URL) {
        callback(null, true);
      } else {
        callback(new ApiError(403, 'FORBIDDEN', 'CORS request rejected: unauthorized origin.'));
      }
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '32kb' }));
app.use(requestLogger);

// Origin check on mutating endpoints to mitigate CSRF in browser environments
app.use('/api', (request, _response, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) && request.headers.origin && request.headers.origin !== env.FRONTEND_URL) {
    return next(new ApiError(403, 'FORBIDDEN', 'Invalid request origin.'));
  }
  next();
});

app.use('/health', healthRouter);
app.use('/api', apiRouter);

app.use((_request, response) => response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found.' } }));
app.use(errorHandler);

if (process.argv[1]?.includes('server')) {
  const server = app.listen(env.PORT, () => console.log(`CareSync API listening on ${env.PORT}`));

  async function gracefulShutdown(signal: string) {
    console.log(`Received ${signal}, shutting down CareSync API gracefully...`);
    server.close(async () => {
      console.log('HTTP server closed.');
      await Promise.allSettled([
        prisma.$disconnect(),
        redis.quit(),
        queueConnection.quit(),
        aiQueue.close(),
        notificationQueue.close(),
        calendarQueue.close(),
      ]);
      console.log('All backend resources disconnected.');
      process.exit(0);
    });

    // Force exit after 10s if graceful shutdown hangs
    setTimeout(() => {
      console.error('Graceful shutdown timed out. Forcing exit.');
      process.exit(1);
    }, 10000).unref();
  }

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}
