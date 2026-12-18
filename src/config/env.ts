if (!process.env.DATABASE_URL) {
  try {
    process.loadEnvFile('.env');
  } catch {
    // .env is optional when env vars are injected by the host (e.g., Vercel)
  }
}

export const env = {
  PORT: Number(process.env.PORT || 8000),
  DATABASE_URL: process.env.DATABASE_URL || '',
  JWT_SECRET:
    process.env.JWT_SECRET ||
    process.env.SECRET_KEY ||
    'dev-insecure-change-this-in-production-mock-interview-platform',
  ACCESS_TOKEN_TTL_SECONDS: 6 * 60 * 60, // 6 hours
  REFRESH_TOKEN_TTL_SECONDS: 7 * 24 * 60 * 60, // 7 days
  CORS_ALLOW_ALL_ORIGINS: (process.env.CORS_ALLOW_ALL_ORIGINS || 'true').toLowerCase() === 'true',
  CORS_ALLOWED_ORIGINS: (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  GROQ_API_KEY: process.env.GROQ_API_KEY || '',
  GROQ_MODEL: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
  OPENAI_COMPAT_BASE_URL: process.env.OPENAI_COMPAT_BASE_URL || '',
  OPENAI_COMPAT_API_KEY: process.env.OPENAI_COMPAT_API_KEY || '',
  OPENAI_COMPAT_MODEL: process.env.OPENAI_COMPAT_MODEL || '',
  HF_API_KEY: process.env.HF_API_KEY || '',
  EMBEDDING_MODEL: process.env.EMBEDDING_MODEL || 'sentence-transformers/all-MiniLM-L6-v2',
  OPENAI_EMBEDDING_API_KEY: process.env.OPENAI_EMBEDDING_API_KEY || '',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  BLOB_READ_WRITE_TOKEN: process.env.BLOB_READ_WRITE_TOKEN || '',
  JUDGE0_API_URL: (process.env.JUDGE0_API_URL || 'https://ce.judge0.com').replace(/\/+$/, ''),
  JUDGE0_API_KEY: process.env.JUDGE0_API_KEY || '',
  DESTINY_SSO_SECRET: process.env.DESTINY_SSO_SECRET || '',
};
