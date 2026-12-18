import crypto from 'node:crypto';
import Groq from 'groq-sdk';
import { z, ZodSchema } from 'zod';
import { env } from '../../config/env.js';
import { prisma } from '../../db/prisma.js';

export interface LLMCallResult<T> {
  data: T;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  latencyMs: number;
  cached?: boolean;
}

export interface QuotaCheckResult {
  allowed: boolean;
  reason?: string;
}

export async function getActiveAIConfig() {
  let cfg = await prisma.aIConfig.findFirst({ where: { isActive: true }, orderBy: { id: 'asc' } });
  if (!cfg) {
    cfg = await prisma.aIConfig.create({
      data: {
        provider: 'groq',
        model: env.GROQ_MODEL,
        maxQuestions: 6,
        sessionDurationMinutes: 20,
        maxTokensPerCall: 1024,
        sessionRecoveryHours: 24,
        rubricVersion: 'v1.0',
        promptVersions: {},
        promptTemplates: {},
        technicalRubricWeights: {
          technical_accuracy: 0.35,
          problem_solving: 0.25,
          depth: 0.20,
          clarity: 0.20,
        },
        hrRubricWeights: {
          communication: 0.30,
          clarity_structure: 0.25,
          self_awareness: 0.20,
          role_fit: 0.25,
        },
        isActive: true,
      },
    });
  }
  return cfg;
}

export async function ensureUserSubscription(userId: number) {
  let sub = await prisma.subscription.findUnique({ where: { userId } });
  if (!sub) {
    sub = await prisma.subscription.create({
      data: { userId, planName: 'free' },
    });
  }
  return sub;
}

export async function checkUserQuota(userId: number, feature = 'ai_call'): Promise<QuotaCheckResult> {
  const sub = await ensureUserSubscription(userId);
  if (!sub.isActive) {
    return { allowed: false, reason: 'Subscription is inactive.' };
  }

  const now = new Date();
  const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  if (feature === 'interview_start') {
    const [dailySessions, monthlyInterviews] = await Promise.all([
      prisma.interview.count({ where: { userId, startedAt: { gte: startOfDay } } }),
      prisma.interview.count({ where: { userId, startedAt: { gte: startOfMonth } } }),
    ]);
    if (dailySessions >= sub.dailySessionLimit) {
      return { allowed: false, reason: `Daily interview session limit (${sub.dailySessionLimit}) reached.` };
    }
    if (monthlyInterviews >= sub.monthlyInterviewLimit) {
      return { allowed: false, reason: `Monthly interview limit (${sub.monthlyInterviewLimit}) reached.` };
    }
    return { allowed: true };
  }

  const [dailyRequests, monthlyTokenAgg] = await Promise.all([
    prisma.usageRecord.count({ where: { userId, createdAt: { gte: startOfDay } } }),
    prisma.usageRecord.aggregate({
      where: { userId, createdAt: { gte: startOfMonth } },
      _sum: { totalTokens: true },
    }),
  ]);

  if (dailyRequests >= sub.dailyAiRequestLimit) {
    return { allowed: false, reason: `Daily AI request limit (${sub.dailyAiRequestLimit}) reached.` };
  }
  const monthlyTokens = monthlyTokenAgg._sum.totalTokens || 0;
  if (monthlyTokens >= sub.monthlyTokenLimit) {
    return { allowed: false, reason: `Monthly token limit (${sub.monthlyTokenLimit}) reached.` };
  }
  return { allowed: true };
}

export async function recordUsage(params: {
  userId?: number | null;
  sessionId?: number | null;
  feature: string;
  provider: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  latencyMs?: number;
  status?: 'success' | 'failed';
  errorDetails?: string;
}) {
  const inputTokens = params.inputTokens || 0;
  const outputTokens = params.outputTokens || 0;
  const totalTokens = params.totalTokens || inputTokens + outputTokens;
  const estimatedCostUsd = Number(((totalTokens / 1_000_000) * 0.25).toFixed(6));

  try {
    await prisma.usageRecord.create({
      data: {
        userId: params.userId ?? null,
        sessionId: params.sessionId ?? null,
        feature: params.feature,
        provider: params.provider,
        model: params.model,
        inputTokens,
        outputTokens,
        totalTokens,
        estimatedCostUsd,
        latencyMs: params.latencyMs || 0,
        status: params.status || 'success',
        errorDetails: (params.errorDetails || '').slice(0, 500),
      },
    });
  } catch (err) {
    console.warn('Failed to record usage:', err);
  }
}

export function makePublicCacheKey(prefix: string, payload: unknown): string {
  const hash = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  return `${prefix}:${hash}`;
}

export async function getCachedValue<T>(key: string): Promise<T | null> {
  try {
    const row = await prisma.lLMCache.findUnique({ where: { cacheKey: key } });
    if (!row) return null;
    if (row.expiresAt < new Date()) {
      await prisma.lLMCache.delete({ where: { cacheKey: key } }).catch(() => {});
      return null;
    }
    return row.value as T;
  } catch {
    return null;
  }
}

export async function setCachedValue(key: string, value: unknown, ttlSeconds = 86400): Promise<void> {
  try {
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    await prisma.lLMCache.upsert({
      where: { cacheKey: key },
      update: { value: value as object, expiresAt },
      create: { cacheKey: key, value: value as object, expiresAt },
    });
  } catch {
    // ignore cache write failure
  }
}

function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  // Strip markdown fences if present
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    const firstBracket = candidate.indexOf('[');
    const lastBracket = candidate.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      return JSON.parse(candidate.slice(firstBracket, lastBracket + 1));
    }
    throw new Error('Could not parse JSON from LLM output');
  }
}

async function rawChatCompletion(params: {
  systemPrompt: string;
  userPrompt: string;
  model: string;
  provider: string;
  maxTokens: number;
  temperature?: number;
  jsonMode?: boolean;
}): Promise<{
  text: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}> {
  const useOpenAICompat =
    params.provider === 'openai_compat' && env.OPENAI_COMPAT_BASE_URL && env.OPENAI_COMPAT_API_KEY;

  if (!useOpenAICompat && env.GROQ_API_KEY) {
    const groq = new Groq({ apiKey: env.GROQ_API_KEY });
    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await groq.chat.completions.create({
          model: params.model || env.GROQ_MODEL,
          messages: [
            { role: 'system', content: params.systemPrompt },
            { role: 'user', content: params.userPrompt },
          ],
          temperature: params.temperature ?? 0.3,
          max_tokens: params.maxTokens,
          ...(params.jsonMode && attempt === 0 ? { response_format: { type: 'json_object' } } : {}),
        });
        const text = res.choices?.[0]?.message?.content || '';
        return {
          text,
          provider: 'groq',
          model: params.model || env.GROQ_MODEL,
          inputTokens: res.usage?.prompt_tokens || 0,
          outputTokens: res.usage?.completion_tokens || 0,
          totalTokens: res.usage?.total_tokens || 0,
        };
      } catch (err) {
        lastErr = err;
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
      }
    }
    if (!env.OPENAI_COMPAT_BASE_URL || !env.OPENAI_COMPAT_API_KEY) {
      throw lastErr;
    }
  }

  if (env.OPENAI_COMPAT_BASE_URL && env.OPENAI_COMPAT_API_KEY) {
    const baseUrl = env.OPENAI_COMPAT_BASE_URL.replace(/\/+$/, '');
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.OPENAI_COMPAT_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.OPENAI_COMPAT_MODEL || params.model || env.GROQ_MODEL,
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
        temperature: params.temperature ?? 0.3,
        max_tokens: params.maxTokens,
        ...(params.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
    });
    if (!res.ok) {
      throw new Error(`OpenAI-compat error ${res.status}: ${await res.text()}`);
    }
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };
    return {
      text: json.choices?.[0]?.message?.content || '',
      provider: 'openai_compat',
      model: env.OPENAI_COMPAT_MODEL || params.model,
      inputTokens: json.usage?.prompt_tokens || 0,
      outputTokens: json.usage?.completion_tokens || 0,
      totalTokens: json.usage?.total_tokens || 0,
    };
  }

  throw new Error('No LLM API key configured (GROQ_API_KEY or OPENAI_COMPAT_API_KEY).');
}

export async function callLLMJson<T>(params: {
  systemPrompt: string;
  userPrompt: string;
  schema: ZodSchema<T>;
  feature: string;
  userId?: number | null;
  sessionId?: number | null;
  maxTokens?: number;
  temperature?: number;
}): Promise<LLMCallResult<T>> {
  const start = Date.now();
  const cfg = await getActiveAIConfig();
  const model = cfg.model || env.GROQ_MODEL;
  const maxTokens = params.maxTokens ?? cfg.maxTokensPerCall ?? 1024;

  let currentUserPrompt = params.userPrompt;
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const raw = await rawChatCompletion({
        systemPrompt: params.systemPrompt,
        userPrompt: currentUserPrompt,
        model,
        provider: cfg.provider,
        maxTokens,
        temperature: params.temperature ?? 0.25,
        jsonMode: true,
      });

      const parsedJson = extractJsonFromText(raw.text);
      const validated = params.schema.parse(parsedJson);
      const latencyMs = Date.now() - start;

      await recordUsage({
        userId: params.userId,
        sessionId: params.sessionId,
        feature: params.feature,
        provider: raw.provider,
        model: raw.model,
        inputTokens: raw.inputTokens,
        outputTokens: raw.outputTokens,
        totalTokens: raw.totalTokens,
        latencyMs,
        status: 'success',
      });

      return {
        data: validated,
        provider: raw.provider,
        model: raw.model,
        inputTokens: raw.inputTokens,
        outputTokens: raw.outputTokens,
        totalTokens: raw.totalTokens,
        latencyMs,
      };
    } catch (err) {
      lastError = err;
      currentUserPrompt = `${params.userPrompt}\n\nIMPORTANT: Your previous response was invalid JSON or missed required fields (${err instanceof Error ? err.message : 'parse error'}). Return ONLY valid JSON matching the exact schema.`;
    }
  }

  const latencyMs = Date.now() - start;
  await recordUsage({
    userId: params.userId,
    sessionId: params.sessionId,
    feature: params.feature,
    provider: cfg.provider,
    model,
    latencyMs,
    status: 'failed',
    errorDetails: lastError instanceof Error ? lastError.message : String(lastError),
  });

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export async function callLLMText(params: {
  systemPrompt: string;
  userPrompt: string;
  feature: string;
  userId?: number | null;
  sessionId?: number | null;
  maxTokens?: number;
  temperature?: number;
}): Promise<LLMCallResult<string>> {
  const start = Date.now();
  const cfg = await getActiveAIConfig();
  const model = cfg.model || env.GROQ_MODEL;
  const maxTokens = params.maxTokens ?? cfg.maxTokensPerCall ?? 1024;

  try {
    const raw = await rawChatCompletion({
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
      model,
      provider: cfg.provider,
      maxTokens,
      temperature: params.temperature ?? 0.3,
      jsonMode: false,
    });
    const latencyMs = Date.now() - start;
    await recordUsage({
      userId: params.userId,
      sessionId: params.sessionId,
      feature: params.feature,
      provider: raw.provider,
      model: raw.model,
      inputTokens: raw.inputTokens,
      outputTokens: raw.outputTokens,
      totalTokens: raw.totalTokens,
      latencyMs,
      status: 'success',
    });
    return {
      data: raw.text.trim(),
      provider: raw.provider,
      model: raw.model,
      inputTokens: raw.inputTokens,
      outputTokens: raw.outputTokens,
      totalTokens: raw.totalTokens,
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Date.now() - start;
    await recordUsage({
      userId: params.userId,
      sessionId: params.sessionId,
      feature: params.feature,
      provider: cfg.provider,
      model,
      latencyMs,
      status: 'failed',
      errorDetails: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

export async function testGroqConnectivity(modelOverride?: string) {
  const start = Date.now();
  const model = modelOverride || env.GROQ_MODEL;
  if (!env.GROQ_API_KEY) {
    return { ok: false, model, error: 'GROQ_API_KEY is not configured.' };
  }
  try {
    const groq = new Groq({ apiKey: env.GROQ_API_KEY });
    const res = await groq.chat.completions.create({
      model,
      messages: [{ role: 'user', content: 'Reply with OK' }],
      max_tokens: 10,
    });
    return {
      ok: true,
      model,
      latency_ms: Date.now() - start,
      reply: res.choices?.[0]?.message?.content?.trim() || 'OK',
    };
  } catch (err) {
    return {
      ok: false,
      model,
      latency_ms: Date.now() - start,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

// Re-export z for convenience
export { z };
