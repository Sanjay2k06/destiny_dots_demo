try {
  process.loadEnvFile('.env');
} catch {
  // .env is optional if env vars are injected by the host
}

import { serve } from '@hono/node-server';
import { app } from './app';
import { env } from './config/env';

serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`AI Mock Interview TypeScript API listening on http://localhost:${info.port}`);
});
