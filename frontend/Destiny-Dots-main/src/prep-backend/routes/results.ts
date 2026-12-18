import { Hono, type Context } from 'hono';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';

export const resultsRoutes = new Hono();

export const resultsHandler = async (c: Context) => {
  const user = c.get('user');
  const [tests, interviews, codings] = await Promise.all([
    prisma.testAttempt.findMany({
      where: { userId: user.id, status: { in: ['completed', 'auto_submitted'] } },
      include: { category: true },
      orderBy: { startedAt: 'desc' },
    }),
    prisma.interview.findMany({
      where: { userId: user.id, status: { in: ['completed', 'partial'] } },
      include: { company: true, role: true },
      orderBy: { startedAt: 'desc' },
    }),
    prisma.codingSession.findMany({
      where: { userId: user.id, status: { in: ['completed', 'auto_submitted'] } },
      include: { problems: { select: { id: true } }, submissions: { select: { id: true } } },
      orderBy: { startedAt: 'desc' },
    }),
  ]);

  return c.json({
    test_results: tests.map((t) => ({
      id: t.id,
      category_name: t.category.name,
      status: t.status,
      difficulty: t.difficulty,
      sections: t.sections,
      score: t.score,
      accuracy: t.accuracy,
      total_questions: t.totalQuestions,
      correct_answers: t.correctAnswers,
      weak_topics: t.weakTopics,
      started_at: t.startedAt.toISOString(),
      submitted_at: t.submittedAt?.toISOString() || null,
    })),
    interview_results: interviews.map((i) => ({
      id: i.id,
      interview_type: i.interviewType,
      company_name: i.company?.name || i.customCompany,
      role_title: i.role?.title || i.customRole,
      overall_score: i.overallScore,
      communication_score: i.communicationScore,
      technical_score: i.technicalScore,
      confidence_score: i.confidenceScore,
      started_at: i.startedAt.toISOString(),
    })),
    coding_results: codings.map((cs) => ({
      id: cs.id,
      difficulty: cs.difficulty,
      total_score: cs.totalScore,
      status: cs.status,
      problems: cs.problems,
      submissions: cs.submissions,
      started_at: cs.startedAt.toISOString(),
      submitted_at: cs.submittedAt?.toISOString() || null,
    })),
  });
};

resultsRoutes.get('/', requireAuth, resultsHandler);

resultsRoutes.get('/summary/', requireAuth, async (c) => {
  const user = c.get('user');
  const [tests, interviews, codings, resources] = await Promise.all([
    prisma.testAttempt.findMany({
      where: { userId: user.id, status: { in: ['completed', 'auto_submitted'] } },
      include: { category: true },
    }),
    prisma.interview.findMany({
      where: { userId: user.id, status: { in: ['completed', 'partial'] } },
    }),
    prisma.codingSession.findMany({
      where: { userId: user.id, status: { in: ['completed', 'auto_submitted'] } },
    }),
    prisma.platformResource.findMany({ where: { isActive: true }, take: 6 }),
  ]);

  const avg = (nums: number[]) =>
    nums.length ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2)) : 0;

  const testScores = tests.map((t) => t.score);
  const intScores = interviews.map((i) => i.overallScore);
  const codingScores = codings.map((cs) => cs.totalScore);

  const weakTopicCounts: Record<string, number> = {};
  for (const t of tests) {
    const wt = Array.isArray(t.weakTopics) ? (t.weakTopics as string[]) : [];
    for (const topic of wt) {
      weakTopicCounts[topic] = (weakTopicCounts[topic] || 0) + 1;
    }
  }
  const weakTopics = Object.entries(weakTopicCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([topic]) => topic);

  return c.json({
    total_tests: tests.length,
    total_interviews: interviews.length,
    total_coding_sessions: codings.length,
    average_test_score: avg(testScores),
    average_interview_score: avg(intScores),
    average_coding_score: avg(codingScores),
    highest_test_score: testScores.length ? Math.max(...testScores) : 0,
    highest_interview_score: intScores.length ? Math.max(...intScores) : 0,
    round_progress: {
      aptitude: avg(tests.filter((t) => t.category.name === 'aptitude').map((t) => t.score)),
      technical: avg(interviews.filter((i) => i.interviewType === 'technical').map((i) => i.overallScore)),
      hr: avg(interviews.filter((i) => i.interviewType === 'hr' || i.interviewType === 'behavioral').map((i) => i.overallScore)),
      coding: avg(codingScores),
    },
    weak_topics: weakTopics,
    recommended_resources: resources.map((r) => ({
      id: r.id,
      title: r.title,
      topic: r.topic,
      url: r.url,
    })),
  });
});
