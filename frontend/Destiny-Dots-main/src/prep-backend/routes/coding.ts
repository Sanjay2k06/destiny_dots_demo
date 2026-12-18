import { Hono, type Context } from 'hono';
import type { Prisma } from '@/generated/prep-prisma/client';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { runJudge0TestCases } from '../services/judge0.js';
import { callLLMJson } from '../services/llm/index.js';
import { SECURITY_PREAMBLE, wrapUntrustedData } from '../services/llm/prompts.js';

export const codingRoutes = new Hono();

function serializeProblem(
  p: {
    id: number;
    title: string;
    slug: string;
    difficulty: string;
    topic: string;
    statement: string;
    constraints: string;
    inputFormat: string;
    outputFormat: string;
    sampleInput: string;
    sampleOutput: string;
    starterCode: unknown;
    hint1: string;
    hint2: string;
    hint3: string;
    timeLimitSeconds: number;
    memoryLimitKb: number;
    testCases?: Array<{ id: number; inputData: string; expectedOutput: string; isSample: boolean; points: number }>;
  },
  progress?: { isSolved: boolean; lastVerdict: string; savedCode: unknown; revealedHints: unknown; language: string } | null
) {
  return {
    id: p.id,
    title: p.title,
    slug: p.slug,
    difficulty: p.difficulty,
    topic: p.topic,
    statement: p.statement,
    constraints: p.constraints,
    input_format: p.inputFormat,
    output_format: p.outputFormat,
    sample_input: p.sampleInput,
    sample_output: p.sampleOutput,
    starter_code: p.starterCode,
    time_limit_seconds: p.timeLimitSeconds,
    memory_limit_kb: p.memoryLimitKb,
    sample_cases: (p.testCases || [])
      .filter((tc) => tc.isSample)
      .map((tc) => ({ id: tc.id, input_data: tc.inputData, expected_output: tc.expectedOutput, points: tc.points })),
    is_solved: progress?.isSolved ?? false,
    last_verdict: progress?.lastVerdict ?? '',
    saved_code: progress?.savedCode ?? {},
    revealed_hints: progress?.revealedHints ?? [],
    preferred_language: progress?.language ?? 'python',
  };
}

codingRoutes.get('/levels/', requireAuth, async (c) => {
  const user = c.get('user');
  const [problems, progresses] = await Promise.all([
    prisma.codingProblem.findMany({ where: { isActive: true } }),
    prisma.codingProblemProgress.findMany({ where: { userId: user.id } }),
  ]);
  const progMap = new Map(progresses.map((pr) => [pr.problemId, pr]));

  const levelMeta = [
    { difficulty: 'easy', label: 'Easy â€“ Foundations' },
    { difficulty: 'medium', label: 'Medium â€“ Placement Standard' },
    { difficulty: 'hard', label: 'Hard â€“ Competitive' },
  ];

  const levels = levelMeta.map((meta) => {
    const probs = problems.filter((p) => p.difficulty === meta.difficulty);
    const solvedCount = probs.filter((p) => progMap.get(p.id)?.isSolved).length;
    const attemptedCount = probs.filter((p) => {
      const pr = progMap.get(p.id);
      return Boolean(pr && (pr.isSolved || pr.lastVerdict));
    }).length;
    const topics = Array.from(new Set(probs.map((p) => p.topic).filter(Boolean)));
    return {
      difficulty: meta.difficulty,
      key: meta.difficulty,
      label: meta.label,
      total_problems: probs.length,
      count: probs.length,
      solved_count: solvedCount,
      attempted_count: attemptedCount,
      topics,
    };
  });

  return c.json({
    levels,
    total_problems: problems.length,
  });
});

codingRoutes.get('/problems/', requireAuth, async (c) => {
  const user = c.get('user');
  const difficulty = c.req.query('difficulty') || '';
  const topic = c.req.query('topic') || '';
  const search = c.req.query('search') || '';
  const status = c.req.query('status') || '';

  const [problems, progresses] = await Promise.all([
    prisma.codingProblem.findMany({
      where: {
        isActive: true,
        ...(difficulty ? { difficulty } : {}),
        ...(topic ? { topic: { contains: topic, mode: 'insensitive' } } : {}),
        ...(search ? { title: { contains: search, mode: 'insensitive' } } : {}),
      },
      include: { testCases: { where: { isSample: true }, orderBy: { order: 'asc' } } },
      orderBy: { id: 'asc' },
    }),
    prisma.codingProblemProgress.findMany({ where: { userId: user.id } }),
  ]);

  const progMap = new Map(progresses.map((pr) => [pr.problemId, pr]));
  let out = problems.map((p) => serializeProblem(p, progMap.get(p.id)));
  if (status === 'solved') out = out.filter((p) => p.is_solved);
  if (status === 'unsolved') out = out.filter((p) => !p.is_solved);
  return c.json(out);
});

codingRoutes.get('/problems/:problemId/', requireAuth, async (c) => {
  const user = c.get('user');
  const problemId = Number(c.req.param('problemId'));
  const problem = await prisma.codingProblem.findUnique({
    where: { id: problemId },
    include: { testCases: { where: { isSample: true }, orderBy: { order: 'asc' } } },
  });
  if (!problem) return c.json({ detail: 'Problem not found.' }, 404);
  const prog = await prisma.codingProblemProgress.findUnique({
    where: { userId_problemId: { userId: user.id, problemId } },
  });
  return c.json(serializeProblem(problem, prog));
});

codingRoutes.post('/problems/:problemId/reveal-hint/', requireAuth, async (c) => {
  const user = c.get('user');
  const problemId = Number(c.req.param('problemId'));
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const hintNumber = Number(b.hint_number || 1);

  const problem = await prisma.codingProblem.findUnique({ where: { id: problemId } });
  if (!problem) return c.json({ detail: 'Problem not found.' }, 404);

  const hintText = hintNumber === 1 ? problem.hint1 : hintNumber === 2 ? problem.hint2 : problem.hint3;
  let prog = await prisma.codingProblemProgress.findUnique({
    where: { userId_problemId: { userId: user.id, problemId } },
  });
  const currentHints = Array.isArray(prog?.revealedHints) ? (prog!.revealedHints as number[]) : [];
  const nextHints = Array.from(new Set([...currentHints, hintNumber])).sort();

  prog = await prisma.codingProblemProgress.upsert({
    where: { userId_problemId: { userId: user.id, problemId } },
    update: { revealedHints: nextHints },
    create: { userId: user.id, problemId, revealedHints: nextHints },
  });

  return c.json({
    problem_id: problemId,
    hint_number: hintNumber,
    hint_text: hintText || 'Break the problem down into smaller subproblems and test edge cases.',
    revealed_hint_numbers: prog.revealedHints,
  });
});

const saveDraftHandler = async (c: Context) => {
  const user = c.get('user');
  const problemId = Number(c.req.param('problemId'));
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const language = String(b.language || 'python');
  const sourceCode = String(b.source_code || '');

  const existing = await prisma.codingProblemProgress.findUnique({
    where: { userId_problemId: { userId: user.id, problemId } },
  });
  const savedCode = { ...((existing?.savedCode as Record<string, string>) || {}), [language]: sourceCode };

  await prisma.codingProblemProgress.upsert({
    where: { userId_problemId: { userId: user.id, problemId } },
    update: { language, savedCode },
    create: { userId: user.id, problemId, language, savedCode },
  });

  return c.json({ saved: true, language });
};

codingRoutes.patch('/problems/:problemId/draft/', requireAuth, saveDraftHandler);
codingRoutes.post('/problems/:problemId/draft/', requireAuth, saveDraftHandler);

codingRoutes.post('/sessions/start/', requireAuth, async (c) => {
  const user = c.get('user');
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const difficulty = String(b.difficulty || 'medium');
  const topic = String(b.topic || '');
  const problemIds: number[] = Array.isArray(b.problem_ids) ? b.problem_ids.map(Number) : [];
  const questionCount = Math.min(10, Math.max(1, Number(b.question_count || 2)));
  const durationMinutes = Math.min(180, Math.max(5, Number(b.duration_minutes || 45)));

  const problems = problemIds.length
    ? await prisma.codingProblem.findMany({ where: { id: { in: problemIds }, isActive: true } })
    : (
        await prisma.codingProblem.findMany({
          where: {
            isActive: true,
            ...(difficulty && difficulty !== 'mixed' ? { difficulty } : {}),
            ...(topic ? { topic: { contains: topic, mode: 'insensitive' } } : {}),
          },
        })
      )
        .sort(() => Math.random() - 0.5)
        .slice(0, questionCount);

  const now = new Date();
  const expiresAt = new Date(now.getTime() + durationMinutes * 60 * 1000);
  const session = await prisma.codingSession.create({
    data: {
      userId: user.id,
      companyId: b.company_id ? Number(b.company_id) : null,
      roleId: b.role_id ? Number(b.role_id) : null,
      difficulty,
      durationMinutes,
      startedAt: now,
      expiresAt,
      problems: { connect: problems.map((p) => ({ id: p.id })) },
    },
    include: { problems: { include: { testCases: { where: { isSample: true } } } } },
  });

  return c.json(
    {
      id: session.id,
      status: session.status,
      difficulty: session.difficulty,
      duration_minutes: session.durationMinutes,
      total_score: session.totalScore,
      started_at: session.startedAt.toISOString(),
      expires_at: session.expiresAt?.toISOString() || null,
      problems: session.problems.map((p) => serializeProblem(p)),
    },
    201
  );
});

codingRoutes.get('/sessions/:sessionId/', requireAuth, async (c) => {
  const user = c.get('user');
  const sessionId = Number(c.req.param('sessionId'));
  const session = await prisma.codingSession.findFirst({
    where: { id: sessionId, userId: user.id },
    include: { problems: { include: { testCases: { where: { isSample: true } } } }, submissions: true },
  });
  if (!session) return c.json({ detail: 'Coding session not found.' }, 404);
  const remainingSeconds =
    session.status === 'in_progress' && session.expiresAt
      ? Math.max(0, Math.floor((session.expiresAt.getTime() - Date.now()) / 1000))
      : 0;

  return c.json({
    id: session.id,
    status: session.status,
    difficulty: session.difficulty,
    duration_minutes: session.durationMinutes,
    total_score: session.totalScore,
    remaining_seconds: remainingSeconds,
    started_at: session.startedAt.toISOString(),
    expires_at: session.expiresAt?.toISOString() || null,
    submitted_at: session.submittedAt?.toISOString() || null,
    problems: session.problems.map((p) => serializeProblem(p)),
  });
});

codingRoutes.post('/sessions/:sessionId/complete/', requireAuth, async (c) => {
  const user = c.get('user');
  const sessionId = Number(c.req.param('sessionId'));
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const session = await prisma.codingSession.findFirst({
    where: { id: sessionId, userId: user.id },
    include: { submissions: true, problems: true },
  });
  if (!session) return c.json({ detail: 'Coding session not found.' }, 404);

  // Best score per problem
  const bestByProblem = new Map<number, number>();
  for (const sub of session.submissions) {
    bestByProblem.set(sub.problemId, Math.max(bestByProblem.get(sub.problemId) || 0, sub.score));
  }
  const probCount = session.problems.length || 1;
  const totalScore = Number(
    (Array.from(bestByProblem.values()).reduce((a, b) => a + b, 0) / probCount).toFixed(2)
  );

  const updated = await prisma.codingSession.update({
    where: { id: session.id },
    data: {
      status: b.auto_submitted ? 'auto_submitted' : 'completed',
      submittedAt: new Date(),
      totalScore,
    },
  });

  return c.json({
    id: updated.id,
    status: updated.status,
    total_score: updated.totalScore,
    submitted_at: updated.submittedAt?.toISOString(),
  });
});

async function handleRunOrSubmit(c: Context, isFinalSubmit: boolean) {
  const user = c.get('user');
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const problemId = Number(b.problem_id);
  const language = String(b.language || 'python');
  const sourceCode = String(b.source_code || '');
  const sessionId = b.session_id ? Number(b.session_id) : null;

  const problem = await prisma.codingProblem.findUnique({
    where: { id: problemId },
    include: { testCases: { orderBy: { order: 'asc' } } },
  });
  if (!problem) return c.json({ detail: 'Problem not found.' }, 404);

  const casesToRun = isFinalSubmit
    ? problem.testCases
    : problem.testCases.filter((tc) => tc.isSample);

  const execRes = await runJudge0TestCases({
    language,
    sourceCode,
    testCases: casesToRun.length
      ? casesToRun
      : [{ id: 0, inputData: problem.sampleInput, expectedOutput: problem.sampleOutput, isSample: true, points: 1 }],
    timeLimitSeconds: problem.timeLimitSeconds,
    memoryLimitKb: problem.memoryLimitKb,
  });

  let aiFeedback = '';
  if (isFinalSubmit && b.include_ai_feedback !== false) {
    try {
      const fbRes = await callLLMJson({
        systemPrompt: `${SECURITY_PREAMBLE}\nReview this ${language} solution for "${problem.title}" (Verdict: ${execRes.verdict}). Return JSON: {"feedback": string}.`,
        userPrompt: wrapUntrustedData('untrusted_answer', sourceCode, 4000),
        schema: z.object({ feedback: z.string() }),
        feature: 'coding_feedback',
        userId: user.id,
        maxTokens: 350,
      });
      aiFeedback = fbRes.data.feedback;
    } catch {
      aiFeedback = `Verdict: ${execRes.verdict} (${execRes.passedCases}/${execRes.totalCases} cases passed).`;
    }
  }

  const sub = await prisma.codingSubmission.create({
    data: {
      sessionId,
      userId: user.id,
      problemId,
      language,
      sourceCode,
      isFinalSubmit,
      verdict: execRes.verdict,
      passedCases: execRes.passedCases,
      totalCases: execRes.totalCases,
      score: execRes.score,
      runtimeMs: execRes.runtimeMs,
      memoryKb: execRes.memoryKb,
      resultsDetail: execRes.resultsDetail as unknown as Prisma.InputJsonValue,
      aiFeedback,
    },
  });

  if (isFinalSubmit) {
    await prisma.codingProblemProgress.upsert({
      where: { userId_problemId: { userId: user.id, problemId } },
      update: {
        language,
        isSolved: execRes.verdict === 'Accepted',
        lastVerdict: execRes.verdict,
      },
      create: {
        userId: user.id,
        problemId,
        language,
        isSolved: execRes.verdict === 'Accepted',
        lastVerdict: execRes.verdict,
      },
    });
  }

  return c.json(
    {
      id: sub.id,
      problem: sub.problemId,
      language: sub.language,
      is_final_submit: sub.isFinalSubmit,
      verdict: sub.verdict,
      passed_cases: sub.passedCases,
      total_cases: sub.totalCases,
      score: sub.score,
      runtime_ms: sub.runtimeMs,
      memory_kb: sub.memoryKb,
      results_detail: sub.resultsDetail,
      ai_feedback: sub.aiFeedback,
      created_at: sub.createdAt.toISOString(),
    },
    201
  );
}

codingRoutes.post('/run/', requireAuth, (c) => handleRunOrSubmit(c, false));
codingRoutes.post('/submit/', requireAuth, (c) => handleRunOrSubmit(c, true));

codingRoutes.get('/submissions/', requireAuth, async (c) => {
  const user = c.get('user');
  const problemId = c.req.query('problem_id');
  const rows = await prisma.codingSubmission.findMany({
    where: {
      userId: user.id,
      ...(problemId ? { problemId: Number(problemId) } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return c.json(
    rows.map((s) => ({
      id: s.id,
      problem: s.problemId,
      language: s.language,
      verdict: s.verdict,
      passed_cases: s.passedCases,
      total_cases: s.totalCases,
      score: s.score,
      runtime_ms: s.runtimeMs,
      ai_feedback: s.aiFeedback,
      created_at: s.createdAt.toISOString(),
    }))
  );
});
