import { Hono } from 'hono';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';

export const analyticsRoutes = new Hono();

analyticsRoutes.get('/overview/', requireAuth, async (c) => {
  const user = c.get('user');
  const [tests, interviews, codings, resumes] = await Promise.all([
    prisma.testAttempt.findMany({
      where: { userId: user.id, status: { in: ['completed', 'auto_submitted'] } },
      include: { category: true },
      orderBy: { startedAt: 'asc' },
    }),
    prisma.interview.findMany({
      where: { userId: user.id, status: { in: ['completed', 'partial'] } },
      orderBy: { startedAt: 'asc' },
    }),
    prisma.codingSession.findMany({
      where: { userId: user.id, status: { in: ['completed', 'auto_submitted'] } },
      orderBy: { startedAt: 'asc' },
    }),
    prisma.resume.count({ where: { userId: user.id } }),
  ]);

  const categoryAgg: Record<string, { sum: number; count: number }> = {};
  for (const t of tests) {
    const cat = t.category.name;
    categoryAgg[cat] = categoryAgg[cat] || { sum: 0, count: 0 };
    categoryAgg[cat].sum += t.score;
    categoryAgg[cat].count += 1;
  }

  const interviewTypeCounts: Record<string, number> = {};
  for (const i of interviews) {
    const label = i.interviewType.toUpperCase();
    interviewTypeCounts[label] = (interviewTypeCounts[label] || 0) + 1;
  }

  return c.json({
    total_interviews_completed: interviews.length,
    total_tests_taken: tests.length,
    total_coding_completed: codings.length,
    totals: {
      tests: tests.length,
      interviews: interviews.length,
      coding_sessions: codings.length,
      resumes,
    },
    interview_score_trend: interviews.map((i) => ({
      date: i.startedAt.toISOString().slice(0, 10),
      score: i.overallScore,
    })),
    communication_trend: interviews.map((i) => ({
      date: i.startedAt.toISOString().slice(0, 10),
      score: i.communicationScore,
    })),
    technical_trend: interviews.map((i) => ({
      date: i.startedAt.toISOString().slice(0, 10),
      score: i.technicalScore,
    })),
    test_score_trend: tests.map((t) => ({
      date: t.startedAt.toISOString().slice(0, 10),
      score: t.score,
    })),
    coding_score_trend: codings.map((cs) => ({
      date: cs.startedAt.toISOString().slice(0, 10),
      score: cs.totalScore,
    })),
    category_pie: Object.entries(categoryAgg).map(([category, v]) => ({
      category: category.toUpperCase(),
      average_score: v.count ? Number((v.sum / v.count).toFixed(2)) : 0,
      count: v.count,
    })),
    interview_type_pie: Object.entries(interviewTypeCounts).map(([type, count]) => ({
      type,
      count,
    })),
  });
});
