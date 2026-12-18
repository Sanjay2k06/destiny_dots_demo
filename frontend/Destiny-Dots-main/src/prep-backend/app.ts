import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { env } from './config/env.js';
import { analyticsRoutes } from './routes/analytics.js';
import { authRoutes } from './routes/auth.js';
import { codingRoutes } from './routes/coding.js';
import { historyRoutes } from './routes/history.js';
import { interviewRoutes } from './routes/interviews.js';
import { platformRoutes } from './routes/platform.js';
import { profileRoutes } from './routes/profile.js';
import { resultsRoutes } from './routes/results.js';
import { resumeRoutes } from './routes/resumes.js';
import { testRoutes } from './routes/tests.js';

import { resultsHandler } from './routes/results.js';
import { historyHandler } from './routes/history.js';
import { requireAuth } from './middleware/auth.js';

export const app = new Hono();

app.use(
  '/api/*',
  cors({
    origin: (origin) => {
      if (env.CORS_ALLOW_ALL_ORIGINS || !origin) return origin || '*';
      return env.CORS_ALLOWED_ORIGINS.includes(origin) ? origin : '';
    },
    credentials: true,
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Destiny-SSO-Secret'],
  })
);

app.get('/api/health/', (c) => c.json({ status: 'ok', runtime: 'node-typescript' }));

app.route('/api/auth', authRoutes);
app.route('/api/profile', profileRoutes);
app.route('/api/platform', platformRoutes);
app.route('/api/tests', testRoutes);
app.route('/api/coding', codingRoutes);
app.route('/api/interviews', interviewRoutes);
app.get('/api/results/', requireAuth, resultsHandler);
app.get('/api/history/', requireAuth, historyHandler);
app.route('/api/results', resultsRoutes);
app.route('/api/history', historyRoutes);
app.route('/api/analytics', analyticsRoutes);
app.route('/api/resumes', resumeRoutes);

app.onError((err, c) => {
  console.error('Unhandled API error:', err);
  return c.json({ detail: err.message || 'Internal server error' }, 500);
});
