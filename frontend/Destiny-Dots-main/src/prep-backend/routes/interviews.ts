import { Hono } from 'hono';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { evaluateAndSaveInterviewReport } from '../services/aiFeedback.js';
import { generateNextQuestion } from '../services/interviewEngine.js';
import { checkUserQuota, getActiveAIConfig } from '../services/llm/index.js';
import { generateInterviewReportPdf } from '../services/pdfReport.js';

export const interviewRoutes = new Hono();

function serializeInterview(i: {
  id: number;
  interviewType: string;
  status: string;
  companyId: number | null;
  company?: { name: string } | null;
  customCompany: string;
  roleId: number | null;
  role?: { title: string } | null;
  customRole: string;
  resumeId: number | null;
  experienceLevel: string;
  difficulty: string;
  maxQuestions: number;
  durationMinutes: number;
  currentStage: string;
  isInteractive: boolean;
  startedAt: Date;
  lastActivityAt: Date;
  expiresAt: Date | null;
  completedAt: Date | null;
  durationSeconds: number;
  overallScore: number;
  communicationScore: number;
  technicalScore: number;
  confidenceScore: number;
  feedback: string;
  strengths: string;
  weaknesses: string;
  suggestions: string;
  isFlagged: boolean;
  flagReason: string;
  responses?: Array<{
    id: number;
    questionText: string;
    answerText: string;
    answerDurationSeconds: number;
    order: number;
    stage: string;
    isFollowUp: boolean;
    difficulty: string;
    retrievedContextSummary: string;
  }>;
  messages?: Array<{
    id: number;
    role: string;
    content: string;
    stage: string;
    isFollowUp: boolean;
    retrievedChunkIds: unknown;
    createdAt: Date;
  }>;
  report?: {
    rubricVersion: string;
    promptVersion: string;
    overallScore: number;
    ratingBand: string;
    dimensionScores: unknown;
    strengths: unknown;
    weaknesses: unknown;
    questionBreakdown: unknown;
    improvementPlan: unknown;
    recommendedTopics: unknown;
    resourceLinks: unknown;
    summaryStatement: string;
    previousAttemptScore: number | null;
    scoreDelta: number | null;
    isPartial: boolean;
  } | null;
}) {
  return {
    id: i.id,
    interview_type: i.interviewType,
    status: i.status,
    company: i.companyId,
    company_name: i.company?.name || i.customCompany || '',
    custom_company: i.customCompany,
    role: i.roleId,
    role_title: i.role?.title || i.customRole || '',
    custom_role: i.customRole,
    resume: i.resumeId,
    experience_level: i.experienceLevel,
    difficulty: i.difficulty,
    max_questions: i.maxQuestions,
    duration_minutes: i.durationMinutes,
    current_stage: i.currentStage,
    is_interactive: i.isInteractive,
    started_at: i.startedAt.toISOString(),
    last_activity_at: i.lastActivityAt.toISOString(),
    expires_at: i.expiresAt?.toISOString() || null,
    completed_at: i.completedAt?.toISOString() || null,
    duration_seconds: i.durationSeconds,
    overall_score: i.overallScore,
    communication_score: i.communicationScore,
    technical_score: i.technicalScore,
    confidence_score: i.confidenceScore,
    feedback: i.feedback,
    strengths: i.strengths,
    weaknesses: i.weaknesses,
    suggestions: i.suggestions,
    is_flagged: i.isFlagged,
    flag_reason: i.flagReason,
    responses: (i.responses || []).map((r) => ({
      id: r.id,
      question_text: r.questionText,
      answer_text: r.answerText,
      answer_duration_seconds: r.answerDurationSeconds,
      order: r.order,
      stage: r.stage,
      is_follow_up: r.isFollowUp,
      difficulty: r.difficulty,
      retrieved_context_summary: r.retrievedContextSummary,
    })),
    messages: (i.messages || []).map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      stage: m.stage,
      is_follow_up: m.isFollowUp,
      retrieved_chunk_ids: m.retrievedChunkIds,
      created_at: m.createdAt.toISOString(),
    })),
    report: i.report
      ? {
          rubric_version: i.report.rubricVersion,
          prompt_version: i.report.promptVersion,
          overall_score: i.report.overallScore,
          rating_band: i.report.ratingBand,
          dimension_scores: i.report.dimensionScores,
          strengths: i.report.strengths,
          weaknesses: i.report.weaknesses,
          question_breakdown: i.report.questionBreakdown,
          improvement_plan: i.report.improvementPlan,
          recommended_topics: i.report.recommendedTopics,
          resource_links: i.report.resourceLinks,
          summary_statement: i.report.summaryStatement,
          previous_attempt_score: i.report.previousAttemptScore,
          score_delta: i.report.scoreDelta,
          is_partial: i.report.isPartial,
        }
      : null,
  };
}

interviewRoutes.post('/start/', requireAuth, async (c) => {
  const user = c.get('user');
  const quota = await checkUserQuota(user.id, 'interview_start');
  if (!quota.allowed) {
    return c.json({ detail: quota.reason || 'Interview quota exceeded.' }, 429);
  }

  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const cfg = await getActiveAIConfig();
  const interviewType = String(b.interview_type || 'technical');
  const companyId = b.company_id ? Number(b.company_id) : null;
  const roleId = b.role_id ? Number(b.role_id) : null;
  const customCompany = String(b.custom_company || '');
  const customRole = String(b.custom_role || '');
  const resumeId = b.resume_id ? Number(b.resume_id) : null;
  const experienceLevel = String(b.experience_level || 'fresher');
  const difficulty = String(b.difficulty || 'medium');
  const maxQuestions = Math.min(12, Math.max(1, Number(b.question_count || cfg.maxQuestions || 5)));
  const durationMinutes = Math.min(90, Math.max(5, Number(b.duration_minutes || cfg.sessionDurationMinutes || 20)));
  const isInteractive = b.interactive !== false;

  const [company, role] = await Promise.all([
    companyId ? prisma.company.findUnique({ where: { id: companyId } }) : null,
    roleId ? prisma.jobRole.findUnique({ where: { id: roleId } }) : null,
  ]);

  const now = new Date();
  const expiresAt = new Date(now.getTime() + durationMinutes * 60 * 1000);

  const interview = await prisma.interview.create({
    data: {
      userId: user.id,
      interviewType,
      status: 'in_progress',
      companyId: company?.id ?? null,
      customCompany,
      roleId: role?.id ?? null,
      customRole,
      resumeId,
      experienceLevel,
      difficulty,
      maxQuestions,
      durationMinutes,
      currentStage: 'warm_up',
      isInteractive,
      startedAt: now,
      expiresAt,
    },
  });

  const firstQ = await generateNextQuestion({
    interviewId: interview.id,
    userId: user.id,
    interviewType,
    companyName: company?.name || customCompany,
    roleTitle: role?.title || customRole,
    experienceLevel,
    difficulty,
    maxQuestions,
    turnNumber: 1,
    resumeId,
    previousQuestions: [],
  });

  await prisma.$transaction([
    prisma.interviewResponse.create({
      data: {
        interviewId: interview.id,
        questionText: firstQ.questionText,
        order: 1,
        stage: firstQ.stage,
        isFollowUp: firstQ.isFollowUp,
        difficulty: firstQ.difficulty,
        retrievedContextSummary: firstQ.retrievedContextSummary,
      },
    }),
    prisma.sessionMessage.create({
      data: {
        interviewId: interview.id,
        role: 'interviewer',
        content: firstQ.questionText,
        stage: firstQ.stage,
        isFollowUp: firstQ.isFollowUp,
        retrievedChunkIds: firstQ.retrievedChunkIds,
      },
    }),
  ]);

  const full = await prisma.interview.findUniqueOrThrow({
    where: { id: interview.id },
    include: {
      company: true,
      role: true,
      responses: { orderBy: { order: 'asc' } },
      messages: { orderBy: { id: 'asc' } },
      report: true,
    },
  });

  return c.json(serializeInterview(full), 201);
});

interviewRoutes.post('/:interviewId/turn/', requireAuth, async (c) => {
  const user = c.get('user');
  const interviewId = Number(c.req.param('interviewId'));
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const answerText = String(b.answer_text || '').trim();
  const durationSeconds = Number(b.duration_seconds || 0);

  const interview = await prisma.interview.findFirst({
    where: { id: interviewId, userId: user.id },
    include: {
      company: true,
      role: true,
      responses: { orderBy: { order: 'asc' } },
    },
  });
  if (!interview) return c.json({ detail: 'Interview not found.' }, 404);

  const targetResp = b.response_id
    ? interview.responses.find((r) => r.id === Number(b.response_id))
    : interview.responses[interview.responses.length - 1];

  if (targetResp) {
    await prisma.interviewResponse.update({
      where: { id: targetResp.id },
      data: {
        answerText,
        answerDurationSeconds: durationSeconds,
      },
    });
  }

  await prisma.sessionMessage.create({
    data: {
      interviewId: interview.id,
      role: 'student',
      content: answerText,
      stage: interview.currentStage,
    },
  });

  const currentCount = interview.responses.length;
  const readyToComplete = currentCount >= interview.maxQuestions;

  if (!readyToComplete) {
    const nextTurn = currentCount + 1;
    const prevQuestions = interview.responses.map((r) => r.questionText);
    const nextQ = await generateNextQuestion({
      interviewId: interview.id,
      userId: user.id,
      interviewType: interview.interviewType,
      companyName: interview.company?.name || interview.customCompany,
      roleTitle: interview.role?.title || interview.customRole,
      experienceLevel: interview.experienceLevel,
      difficulty: interview.difficulty,
      maxQuestions: interview.maxQuestions,
      turnNumber: nextTurn,
      resumeId: interview.resumeId,
      lastAnswerText: answerText,
      previousQuestions: prevQuestions,
    });

    await prisma.$transaction([
      prisma.interview.update({
        where: { id: interview.id },
        data: { currentStage: nextQ.stage },
      }),
      prisma.interviewResponse.create({
        data: {
          interviewId: interview.id,
          questionText: nextQ.questionText,
          order: nextTurn,
          stage: nextQ.stage,
          isFollowUp: nextQ.isFollowUp,
          difficulty: nextQ.difficulty,
          retrievedContextSummary: nextQ.retrievedContextSummary,
        },
      }),
      prisma.sessionMessage.create({
        data: {
          interviewId: interview.id,
          role: 'interviewer',
          content: nextQ.questionText,
          stage: nextQ.stage,
          isFollowUp: nextQ.isFollowUp,
          retrievedChunkIds: nextQ.retrievedChunkIds,
        },
      }),
    ]);
  }

  const updated = await prisma.interview.findUniqueOrThrow({
    where: { id: interview.id },
    include: {
      company: true,
      role: true,
      responses: { orderBy: { order: 'asc' } },
      messages: { orderBy: { id: 'asc' } },
      report: true,
    },
  });

  return c.json({
    interview: serializeInterview(updated),
    ready_to_complete: readyToComplete,
  });
});

interviewRoutes.post('/:interviewId/respond/', requireAuth, async (c) => {
  const user = c.get('user');
  const interviewId = Number(c.req.param('interviewId'));
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const interview = await prisma.interview.findFirst({
    where: { id: interviewId, userId: user.id },
    include: { responses: { orderBy: { order: 'asc' } } },
  });
  if (!interview) return c.json({ detail: 'Interview not found.' }, 404);

  const answers: Array<{ response_id?: number; question_text?: string; answer_text?: string }> =
    Array.isArray(b.answers) ? b.answers : [b];

  for (const item of answers) {
    if (item.response_id) {
      await prisma.interviewResponse.update({
        where: { id: Number(item.response_id) },
        data: { answerText: String(item.answer_text || '') },
      });
    } else if (interview.responses.length > 0) {
      const last = interview.responses[interview.responses.length - 1];
      await prisma.interviewResponse.update({
        where: { id: last.id },
        data: { answerText: String(item.answer_text || '') },
      });
    }
  }

  const updated = await prisma.interview.findUniqueOrThrow({
    where: { id: interview.id },
    include: {
      company: true,
      role: true,
      responses: { orderBy: { order: 'asc' } },
      messages: { orderBy: { id: 'asc' } },
      report: true,
    },
  });
  return c.json(serializeInterview(updated));
});

interviewRoutes.post('/:interviewId/complete/', requireAuth, async (c) => {
  const user = c.get('user');
  const interviewId = Number(c.req.param('interviewId'));
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));

  const existing = await prisma.interview.findFirst({ where: { id: interviewId, userId: user.id } });
  if (!existing) return c.json({ detail: 'Interview not found.' }, 404);

  if (b.duration_seconds !== undefined) {
    await prisma.interview.update({
      where: { id: interviewId },
      data: { durationSeconds: Number(b.duration_seconds) },
    });
  }

  await evaluateAndSaveInterviewReport({
    interviewId,
    isPartial: Boolean(b.early_termination),
  });

  const full = await prisma.interview.findUniqueOrThrow({
    where: { id: interviewId },
    include: {
      company: true,
      role: true,
      responses: { orderBy: { order: 'asc' } },
      messages: { orderBy: { id: 'asc' } },
      report: true,
    },
  });
  return c.json(serializeInterview(full));
});

interviewRoutes.get('/:interviewId/report/pdf/', requireAuth, async (c) => {
  const user = c.get('user');
  const interviewId = Number(c.req.param('interviewId'));
  const interview = await prisma.interview.findFirst({
    where: { id: interviewId, userId: user.id },
    include: {
      company: true,
      role: true,
      responses: { orderBy: { order: 'asc' } },
      report: true,
    },
  });
  if (!interview) return c.json({ detail: 'Interview not found.' }, 404);

  const pdfBuffer = await generateInterviewReportPdf({
    candidateName: `${user.firstName} ${user.lastName}`.trim() || user.username,
    interviewType: interview.interviewType,
    companyName: interview.company?.name || interview.customCompany,
    roleTitle: interview.role?.title || interview.customRole,
    dateStr: interview.startedAt.toISOString().slice(0, 10),
    overallScore: interview.overallScore,
    communicationScore: interview.communicationScore,
    technicalScore: interview.technicalScore,
    confidenceScore: interview.confidenceScore,
    ratingBand: interview.report?.ratingBand || 'Evaluated',
    summaryStatement: interview.report?.summaryStatement || interview.feedback,
    strengths: Array.isArray(interview.report?.strengths) ? (interview.report!.strengths as string[]) : [],
    weaknesses: Array.isArray(interview.report?.weaknesses) ? (interview.report!.weaknesses as string[]) : [],
    improvementPlan: Array.isArray(interview.report?.improvementPlan)
      ? (interview.report!.improvementPlan as string[])
      : [],
    responses: interview.responses.map((r) => ({
      order: r.order,
      questionText: r.questionText,
      answerText: r.answerText,
    })),
  });

  return new Response(new Uint8Array(pdfBuffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="interview_report_${interview.id}.pdf"`,
    },
  });
});

interviewRoutes.get('/my-interviews/', requireAuth, async (c) => {
  const user = c.get('user');
  const rows = await prisma.interview.findMany({
    where: { userId: user.id },
    include: {
      company: true,
      role: true,
      report: true,
    },
    orderBy: { startedAt: 'desc' },
  });
  return c.json(rows.map(serializeInterview));
});

interviewRoutes.get('/:interviewId/', requireAuth, async (c) => {
  const user = c.get('user');
  const interviewId = Number(c.req.param('interviewId'));
  const interview = await prisma.interview.findFirst({
    where: { id: interviewId, userId: user.id },
    include: {
      company: true,
      role: true,
      responses: { orderBy: { order: 'asc' } },
      messages: { orderBy: { id: 'asc' } },
      report: true,
    },
  });
  if (!interview) return c.json({ detail: 'Interview not found.' }, 404);

  const canResume =
    interview.status === 'in_progress' &&
    (!interview.expiresAt || interview.expiresAt.getTime() > Date.now());

  return c.json({
    ...serializeInterview(interview),
    can_resume: canResume,
  });
});

interviewRoutes.delete('/:interviewId/', requireAuth, async (c) => {
  const user = c.get('user');
  const interviewId = Number(c.req.param('interviewId'));
  const existing = await prisma.interview.findFirst({ where: { id: interviewId, userId: user.id } });
  if (!existing) return c.json({ detail: 'Interview not found.' }, 404);
  await prisma.interview.delete({ where: { id: interviewId } });
  return c.json({ deleted: true });
});
