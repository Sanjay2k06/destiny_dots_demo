import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { env } from './config/env';
import { analyticsRoutes } from './routes/analytics';
import { authRoutes } from './routes/auth';
import { codingRoutes } from './routes/coding';
import { historyRoutes } from './routes/history';
import { interviewRoutes } from './routes/interviews';
import { platformRoutes } from './routes/platform';
import { profileRoutes } from './routes/profile';
import { resultsRoutes } from './routes/results';
import { resumeRoutes } from './routes/resumes';
import { testRoutes } from './routes/tests';

import { resultsHandler } from './routes/results';
import { historyHandler } from './routes/history';
import { requireAuth } from './middleware/auth';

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
