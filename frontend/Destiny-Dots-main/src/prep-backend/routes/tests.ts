import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { callLLMJson, getCachedValue, makePublicCacheKey, setCachedValue } from '../services/llm/index';

export const testRoutes = new Hono();

function serializeQuestion(q: {
  id: number;
  categoryId: number;
  section: string;
  topic: string;
  text: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption?: string;
  explanation?: string;
  supportingData: unknown;
  isCoding: boolean;
  difficulty: string;
}, includeAnswer = false) {
  return {
    id: q.id,
    category: q.categoryId,
    section: q.section,
    topic: q.topic,
    text: q.text,
    option_a: q.optionA,
    option_b: q.optionB,
    option_c: q.optionC,
    option_d: q.optionD,
    ...(includeAnswer ? { correct_option: q.correctOption, explanation: q.explanation } : {}),
    supporting_data: q.supportingData,
    is_coding: q.isCoding,
    difficulty: q.difficulty,
  };
}

function serializeAttempt(a: {
  id: number;
  categoryId: number;
  category?: { name: string };
  status: string;
  companyId: number | null;
  roleId: number | null;
  startedAt: Date;
  expiresAt: Date | null;
  submittedAt: Date | null;
  durationMinutes: number;
  durationSeconds: number;
  negativeMarking: boolean;
  negativeMarkValue: number;
  score: number;
  rawMarks: number;
  maxMarks: number;
  accuracy: number;
  totalQuestions: number;
  correctAnswers: number;
  questionIds: unknown;
  sections: unknown;
  difficulty: string;
  autosaveState: unknown;
  sectionScores: unknown;
  difficultyScores: unknown;
  weakTopics: unknown;
}) {
  return {
    id: a.id,
    category: a.categoryId,
    category_name: a.category?.name || '',
    status: a.status,
    company: a.companyId,
    role: a.roleId,
    started_at: a.startedAt.toISOString(),
    expires_at: a.expiresAt?.toISOString() || null,
    submitted_at: a.submittedAt?.toISOString() || null,
    duration_minutes: a.durationMinutes,
    duration_seconds: a.durationSeconds,
    negative_marking: a.negativeMarking,
    negative_mark_value: a.negativeMarkValue,
    score: a.score,
    raw_marks: a.rawMarks,
    max_marks: a.maxMarks,
    accuracy: a.accuracy,
    total_questions: a.totalQuestions,
    correct_answers: a.correctAnswers,
    question_ids: a.questionIds,
    sections: a.sections,
    difficulty: a.difficulty,
    autosave_state: a.autosaveState,
    section_scores: a.sectionScores,
    difficulty_scores: a.difficultyScores,
    weak_topics: a.weakTopics,
  };
}

testRoutes.get('/categories/', requireAuth, async (c) => {
  const cats = await prisma.testCategory.findMany({ orderBy: { id: 'asc' } });
  return c.json(cats);
});

testRoutes.get('/aptitude-banks/', requireAuth, async (c) => {
  const user = c.get('user');
  const aptitudeCat = await prisma.testCategory.findUnique({ where: { name: 'aptitude' } });
  const [questions, attempts] = aptitudeCat
    ? await Promise.all([
        prisma.question.findMany({ where: { categoryId: aptitudeCat.id, isActive: true } }),
        prisma.testAttempt.findMany({
          where: { userId: user.id, categoryId: aptitudeCat.id, status: { in: ['completed', 'auto_submitted'] } },
        }),
      ])
    : [[], []];

  const sectionMeta: Array<{ key: string; label: string; description: string }> = [
    {
      key: 'quantitative',
      label: 'Quantitative Aptitude',
      description: 'Percentages, ratios, probability, time & work, and number systems.',
    },
    {
      key: 'logical',
      label: 'Logical Reasoning',
      description: 'Number series, syllogisms, arrangements, and deductive puzzles.',
    },
    {
      key: 'verbal',
      label: 'Verbal Ability',
      description: 'Reading comprehension, grammar correction, and vocabulary.',
    },
    {
      key: 'data_interpretation',
      label: 'Data Interpretation',
      description: 'Tables, charts, averages, and multi-metric trend analysis.',
    },
  ];

  const diffs = [
    { key: 'easy', duration: 15 },
    { key: 'medium', duration: 20 },
    { key: 'hard', duration: 25 },
  ];

  const sections = sectionMeta.map((sec) => {
    const secQuestions = questions.filter((q) => q.section === sec.key);
    const secAttempts = attempts.filter((a) => {
      const secs = Array.isArray(a.sections) ? (a.sections as string[]) : [];
      return secs.includes(sec.key);
    });
    const bestScore = secAttempts.length ? Math.max(...secAttempts.map((a) => Math.round(a.score))) : 0;

    const levels: Record<
      string,
      { available_questions: number; best_score: number; attempts: number; recommended_duration_minutes: number }
    > = {};

    for (const d of diffs) {
      const lvlQs = secQuestions.filter((q) => q.difficulty === d.key);
      const lvlAttempts = secAttempts.filter((a) => a.difficulty === d.key);
      levels[d.key] = {
        available_questions: lvlQs.length,
        best_score: lvlAttempts.length ? Math.max(...lvlAttempts.map((a) => Math.round(a.score))) : 0,
        attempts: lvlAttempts.length,
        recommended_duration_minutes: d.duration,
      };
    }

    return {
      key: sec.key,
      label: sec.label,
      description: sec.description,
      total_questions: secQuestions.length,
      attempts: secAttempts.length,
      best_score: bestScore,
      levels,
    };
  });

  return c.json({
    sections,
    total_aptitude_questions: questions.length,
    difficulty_descriptions: {
      easy: 'Foundational concepts and direct formula application',
      medium: 'Multi-step reasoning and placement-standard problems',
      hard: 'Competitive analytical & data interpretation problems',
    },
  });
});

testRoutes.get('/questions/:categoryName/', requireAuth, async (c) => {
  const categoryName = c.req.param('categoryName');
  const section = c.req.query('section') || '';
  const difficulty = c.req.query('difficulty') || '';
  const cat = await prisma.testCategory.findUnique({ where: { name: categoryName } });
  if (!cat) return c.json([]);

  const rows = await prisma.question.findMany({
    where: {
      categoryId: cat.id,
      isActive: true,
      ...(section ? { section } : {}),
      ...(difficulty ? { difficulty } : {}),
    },
    take: 50,
  });
  return c.json(rows.map((q) => serializeQuestion(q, false)));
});

testRoutes.post('/start/', requireAuth, async (c) => {
  const user = c.get('user');
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const catName = String(b.category || 'aptitude').toLowerCase();
  let cat = await prisma.testCategory.findFirst({
    where: isNaN(Number(catName)) ? { name: catName } : { id: Number(catName) },
  });
  if (!cat) {
    cat = await prisma.testCategory.create({ data: { name: catName } });
  }

  const sections: string[] = Array.isArray(b.sections)
    ? b.sections
    : b.section
      ? [String(b.section)]
      : [];
  const difficulties: string[] = Array.isArray(b.difficulties)
    ? b.difficulties
    : b.difficulty && b.difficulty !== 'mixed'
      ? [String(b.difficulty)]
      : [];

  const questionCount = Math.min(50, Math.max(1, Number(b.question_count || 15)));
  const durationMinutes = Math.min(180, Math.max(1, Number(b.duration_minutes || 20)));

  const companyId = b.company_id ? Number(b.company_id) : null;
  const roleId = b.role_id ? Number(b.role_id) : null;
  const [companyObj, roleObj] = await Promise.all([
    companyId ? prisma.company.findUnique({ where: { id: companyId } }) : null,
    roleId ? prisma.jobRole.findUnique({ where: { id: roleId } }) : null,
  ]);

  const pool = await prisma.question.findMany({
    where: {
      categoryId: cat.id,
      isActive: true,
      ...(sections.length ? { section: { in: sections } } : {}),
      ...(difficulties.length ? { difficulty: { in: difficulties } } : {}),
    },
  });

  // Prioritize company/role-matched questions first, then fill with remaining shuffled pool
  const prioritized = [...pool].sort((a, bq) => {
    const aMeta = (a.supportingData as Record<string, unknown>) || {};
    const bMeta = (bq.supportingData as Record<string, unknown>) || {};
    const aScore =
      (companyObj && aMeta.company === companyObj.name ? 2 : 0) +
      (roleObj && aMeta.role === roleObj.title ? 1 : 0);
    const bScore =
      (companyObj && bMeta.company === companyObj.name ? 2 : 0) +
      (roleObj && bMeta.role === roleObj.title ? 1 : 0);
    if (aScore !== bScore) return bScore - aScore;
    return Math.random() - 0.5;
  });

  const shuffled = prioritized.slice(0, questionCount);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + durationMinutes * 60 * 1000);

  const attempt = await prisma.testAttempt.create({
    data: {
      userId: user.id,
      categoryId: cat.id,
      status: 'in_progress',
      companyId: b.company_id ? Number(b.company_id) : null,
      roleId: b.role_id ? Number(b.role_id) : null,
      startedAt: now,
      expiresAt,
      durationMinutes,
      negativeMarking: Boolean(b.negative_marking),
      negativeMarkValue: Number(b.negative_mark_value ?? 0.25),
      totalQuestions: shuffled.length,
      maxMarks: shuffled.length,
      questionIds: shuffled.map((q) => q.id),
      sections,
      difficulty: String(b.difficulty || 'medium'),
    },
    include: { category: true },
  });

  return c.json(
    {
      attempt: serializeAttempt(attempt),
      questions: shuffled.map((q) => serializeQuestion(q, false)),
    },
    201
  );
});

const autosaveHandler = async (c: Context) => {
  const user = c.get('user');
  const attemptId = Number(c.req.param('attemptId'));
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));

  const attempt = await prisma.testAttempt.findFirst({
    where: { id: attemptId, userId: user.id },
  });
  if (!attempt) return c.json({ detail: 'Test attempt not found.' }, 404);

  const autosaveState = {
    answers: b.answers || {},
    marked_for_review: b.marked_for_review || [],
    time_spent: b.time_spent || {},
    current_index: b.current_index ?? 0,
  };

  await prisma.testAttempt.update({
    where: { id: attempt.id },
    data: {
      autosaveState,
      ...(b.duration_seconds !== undefined ? { durationSeconds: Number(b.duration_seconds) } : {}),
    },
  });

  return c.json({ saved: true, autosave_state: autosaveState });
};

testRoutes.patch('/attempt/:attemptId/autosave/', requireAuth, autosaveHandler);
testRoutes.post('/attempt/:attemptId/autosave/', requireAuth, autosaveHandler);

async function gradeAndFinalizeAttempt(params: {
  attemptId: number;
  userId: number;
  answersMap: Record<string, string>;
  markedForReview?: number[];
  timeSpent?: Record<string, number>;
  durationSeconds?: number;
  autoSubmitted?: boolean;
}) {
  const attempt = await prisma.testAttempt.findFirst({
    where: { id: params.attemptId, userId: params.userId },
    include: { category: true },
  });
  if (!attempt) return null;

  const qIds = Array.isArray(attempt.questionIds) ? (attempt.questionIds as number[]) : [];
  const questions = await prisma.question.findMany({ where: { id: { in: qIds } } });
  const qMap = new Map(questions.map((q) => [q.id, q]));

  await prisma.testAnswer.deleteMany({ where: { attemptId: attempt.id } });

  let correct = 0;
  let rawMarks = 0;
  const sectionStats: Record<string, { correct: number; total: number; marks: number }> = {};
  const diffStats: Record<string, { correct: number; total: number }> = {};
  const topicStats: Record<string, { correct: number; total: number }> = {};
  const markedSet = new Set(params.markedForReview || []);

  for (const qId of qIds) {
    const q = qMap.get(qId);
    if (!q) continue;
    const selected = String(params.answersMap[String(qId)] || '').trim().toUpperCase();
    const isCorrect = selected !== '' && selected === q.correctOption.toUpperCase();
    let marks = 0;
    if (isCorrect) {
      correct++;
      marks = 1;
    } else if (selected !== '' && attempt.negativeMarking) {
      marks = -attempt.negativeMarkValue;
    }
    rawMarks += marks;

    sectionStats[q.section] = sectionStats[q.section] || { correct: 0, total: 0, marks: 0 };
    sectionStats[q.section].total++;
    sectionStats[q.section].marks += marks;
    if (isCorrect) sectionStats[q.section].correct++;

    diffStats[q.difficulty] = diffStats[q.difficulty] || { correct: 0, total: 0 };
    diffStats[q.difficulty].total++;
    if (isCorrect) diffStats[q.difficulty].correct++;

    const topicKey = q.topic || q.section;
    topicStats[topicKey] = topicStats[topicKey] || { correct: 0, total: 0 };
    topicStats[topicKey].total++;
    if (isCorrect) topicStats[topicKey].correct++;

    await prisma.testAnswer.create({
      data: {
        attemptId: attempt.id,
        questionId: q.id,
        selectedOption: selected,
        isCorrect,
        markedForReview: markedSet.has(q.id),
        timeSpentSeconds: Number(params.timeSpent?.[String(qId)] || 0),
        marksAwarded: marks,
      },
    });
  }

  const total = qIds.length || questions.length;
  const maxMarks = total;
  const accuracy = total > 0 ? Number(((correct / total) * 100).toFixed(2)) : 0;
  const score = maxMarks > 0 ? Math.max(0, Number(((rawMarks / maxMarks) * 100).toFixed(2))) : 0;

  const sectionScores: Record<string, { accuracy: number; correct: number; total: number; marks: number }> = {};
  for (const [k, v] of Object.entries(sectionStats)) {
    sectionScores[k] = {
      accuracy: v.total > 0 ? Number(((v.correct / v.total) * 100).toFixed(2)) : 0,
      correct: v.correct,
      total: v.total,
      marks: Number(v.marks.toFixed(2)),
    };
  }
  const difficultyScores: Record<string, { accuracy: number; correct: number; total: number }> = {};
  for (const [k, v] of Object.entries(diffStats)) {
    difficultyScores[k] = {
      accuracy: v.total > 0 ? Number(((v.correct / v.total) * 100).toFixed(2)) : 0,
      correct: v.correct,
      total: v.total,
    };
  }
  const weakTopics = Object.entries(topicStats)
    .filter(([, v]) => v.total > 0 && v.correct / v.total < 0.6)
    .map(([k]) => k);

  const updated = await prisma.testAttempt.update({
    where: { id: attempt.id },
    data: {
      status: params.autoSubmitted ? 'auto_submitted' : 'completed',
      submittedAt: new Date(),
      durationSeconds: params.durationSeconds ?? attempt.durationSeconds,
      score,
      rawMarks: Number(rawMarks.toFixed(2)),
      maxMarks,
      accuracy,
      totalQuestions: total,
      correctAnswers: correct,
      sectionScores,
      difficultyScores,
      weakTopics,
    },
    include: { category: true },
  });

  // Lazily populate missing explanations for reviewed questions
  const answersWithQ = await prisma.testAnswer.findMany({
    where: { attemptId: updated.id },
    include: { question: true },
  });

  for (const ans of answersWithQ.slice(0, 5)) {
    if (!ans.question.explanation) {
      const cacheKey = makePublicCacheKey('mcq_exp', { qId: ans.question.id });
      const cached = await getCachedValue<string>(cacheKey);
      if (cached) {
        await prisma.question.update({ where: { id: ans.question.id }, data: { explanation: cached } });
      } else {
        try {
          const expRes = await callLLMJson({
            systemPrompt: 'Explain why the correct MCQ option is right in 2-3 concise sentences. Return JSON: {"explanation": string}.',
            userPrompt: `Question: ${ans.question.text}\nA: ${ans.question.optionA}\nB: ${ans.question.optionB}\nC: ${ans.question.optionC}\nD: ${ans.question.optionD}\nCorrect: ${ans.question.correctOption}`,
            schema: z.object({ explanation: z.string() }),
            feature: 'aptitude_explanation',
            userId: params.userId,
            maxTokens: 200,
          });
          await setCachedValue(cacheKey, expRes.data.explanation, 86400 * 7);
          await prisma.question.update({
            where: { id: ans.question.id },
            data: { explanation: expRes.data.explanation },
          });
        } catch {
          // ignore lazy explanation failure
        }
      }
    }
  }

  return serializeAttempt(updated);
}

testRoutes.post('/attempt/:attemptId/submit/', requireAuth, async (c) => {
  const user = c.get('user');
  const attemptId = Number(c.req.param('attemptId'));
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));

  const existing = await prisma.testAttempt.findFirst({ where: { id: attemptId, userId: user.id } });
  if (!existing) return c.json({ detail: 'Test attempt not found.' }, 404);

  const savedAnswers = (existing.autosaveState as { answers?: Record<string, string> })?.answers || {};
  const answersMap = b.answers || savedAnswers;

  const result = await gradeAndFinalizeAttempt({
    attemptId,
    userId: user.id,
    answersMap,
    markedForReview: b.marked_for_review,
    timeSpent: b.time_spent,
    durationSeconds: b.duration_seconds,
    autoSubmitted: Boolean(b.auto_submitted),
  });
  return c.json(result);
});

testRoutes.post('/submit/', requireAuth, async (c) => {
  const user = c.get('user');
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const catName = String(b.category || 'aptitude').toLowerCase();
  let cat = await prisma.testCategory.findUnique({ where: { name: catName } });
  if (!cat) cat = await prisma.testCategory.create({ data: { name: catName } });

  const answersMap: Record<string, string> = b.answers || {};
  const qIds = Object.keys(answersMap).map(Number).filter((n) => !isNaN(n));
  const attempt = await prisma.testAttempt.create({
    data: {
      userId: user.id,
      categoryId: cat.id,
      questionIds: qIds,
      totalQuestions: qIds.length,
      maxMarks: qIds.length,
      durationSeconds: Number(b.duration_seconds || 0),
    },
  });

  const result = await gradeAndFinalizeAttempt({
    attemptId: attempt.id,
    userId: user.id,
    answersMap,
    durationSeconds: Number(b.duration_seconds || 0),
  });
  return c.json(result, 201);
});

testRoutes.get('/my-attempts/', requireAuth, async (c) => {
  const user = c.get('user');
  const attempts = await prisma.testAttempt.findMany({
    where: { userId: user.id },
    include: { category: true },
    orderBy: { startedAt: 'desc' },
  });
  return c.json(attempts.map(serializeAttempt));
});

testRoutes.get('/attempt/:attemptId/', requireAuth, async (c) => {
  const user = c.get('user');
  const attemptId = Number(c.req.param('attemptId'));
  const attempt = await prisma.testAttempt.findFirst({
    where: { id: attemptId, userId: user.id },
    include: { category: true, answers: { include: { question: true } } },
  });
  if (!attempt) return c.json({ detail: 'Test attempt not found.' }, 404);

  const qIds = Array.isArray(attempt.questionIds) ? (attempt.questionIds as number[]) : [];
  const questions = await prisma.question.findMany({ where: { id: { in: qIds } } });
  const includeAnswer = attempt.status !== 'in_progress';
  const remainingSeconds =
    attempt.status === 'in_progress' && attempt.expiresAt
      ? Math.max(0, Math.floor((attempt.expiresAt.getTime() - Date.now()) / 1000))
      : 0;

  return c.json({
    ...serializeAttempt(attempt),
    remaining_seconds: remainingSeconds,
    questions: questions.map((q) => serializeQuestion(q, includeAnswer)),
    answers: attempt.answers.map((a) => ({
      id: a.id,
      question_id: a.questionId,
      selected_option: a.selectedOption,
      is_correct: a.isCorrect,
      marked_for_review: a.markedForReview,
      marks_awarded: a.marksAwarded,
      time_spent_seconds: a.timeSpentSeconds,
      question_detail: serializeQuestion(a.question, includeAnswer),
    })),
  });
});

testRoutes.delete('/attempt/:attemptId/', requireAuth, async (c) => {
  const user = c.get('user');
  const attemptId = Number(c.req.param('attemptId'));
  const attempt = await prisma.testAttempt.findFirst({ where: { id: attemptId, userId: user.id } });
  if (!attempt) return c.json({ detail: 'Test attempt not found.' }, 404);
  await prisma.testAttempt.delete({ where: { id: attempt.id } });
  return c.json({ deleted: true });
});
