import { Hono, type Context } from 'hono';
import { prisma } from '../db/prisma';
import { requireAdmin, requireAuth, serializeUser } from '../middleware/auth';
import { ensureUserSubscription, getActiveAIConfig, testGroqConnectivity } from '../services/llm/index';
import { indexDocument } from '../services/rag/ingestion';
import { fetchStoredFileBuffer } from '../services/storage';

export const platformRoutes = new Hono();

function serializeCompany(c: {
  id: number;
  name: string;
  industry: string;
  description: string;
  interviewStyle: string;
  isActive: boolean;
  isCustom: boolean;
  createdAt: Date;
}) {
  return {
    id: c.id,
    name: c.name,
    industry: c.industry,
    description: c.description,
    interview_style: c.interviewStyle,
    is_active: c.isActive,
    is_custom: c.isCustom,
    created_at: c.createdAt.toISOString(),
  };
}

function serializeRole(r: {
  id: number;
  title: string;
  description: string;
  keySkills: string;
  experienceLevels: string;
  isActive: boolean;
  createdAt: Date;
}) {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    key_skills: r.keySkills,
    experience_levels: r.experienceLevels,
    is_active: r.isActive,
    created_at: r.createdAt.toISOString(),
  };
}

function serializeTemplate(t: {
  id: number;
  name: string;
  roundType: string;
  questionCount: number;
  durationMinutes: number;
  difficulty: string;
  sections: unknown;
  negativeMarking: boolean;
  negativeMarkValue: number;
  isActive: boolean;
}) {
  return {
    id: t.id,
    name: t.name,
    round_type: t.roundType,
    question_count: t.questionCount,
    duration_minutes: t.durationMinutes,
    difficulty: t.difficulty,
    sections: t.sections,
    negative_marking: t.negativeMarking,
    negative_mark_value: t.negativeMarkValue,
    is_active: t.isActive,
  };
}

function serializePref(p: {
  id: number;
  roundType: string;
  companyId: number | null;
  customCompany: string;
  roleId: number | null;
  customRole: string;
  experienceLevel: string;
  difficulty: string;
  questionCount: number;
  durationMinutes: number;
}) {
  return {
    id: p.id,
    round_type: p.roundType,
    company: p.companyId,
    custom_company: p.customCompany,
    role: p.roleId,
    custom_role: p.customRole,
    experience_level: p.experienceLevel,
    difficulty: p.difficulty,
    question_count: p.questionCount,
    duration_minutes: p.durationMinutes,
  };
}

// ---------- Student / Shared Endpoints ----------

platformRoutes.get('/setup-options/', requireAuth, async (c) => {
  const user = c.get('user');
  const [companies, roles, templates, aiCfg] = await Promise.all([
    prisma.company.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } }),
    prisma.jobRole.findMany({ where: { isActive: true }, orderBy: { title: 'asc' } }),
    prisma.testTemplate.findMany({ where: { isActive: true }, orderBy: { id: 'asc' } }),
    getActiveAIConfig(),
  ]);

  let pref = await prisma.interviewSetupPreference.findUnique({ where: { userId: user.id } });
  if (!pref) {
    pref = await prisma.interviewSetupPreference.create({ data: { userId: user.id } });
  }

  return c.json({
    companies: companies.map(serializeCompany),
    roles: roles.map(serializeRole),
    templates: templates.map(serializeTemplate),
    preferences: serializePref(pref),
    defaults: {
      max_questions: aiCfg.maxQuestions,
      session_duration_minutes: aiCfg.sessionDurationMinutes,
    },
  });
});

platformRoutes.get('/setup-preferences/', requireAuth, async (c) => {
  const user = c.get('user');
  let pref = await prisma.interviewSetupPreference.findUnique({ where: { userId: user.id } });
  if (!pref) pref = await prisma.interviewSetupPreference.create({ data: { userId: user.id } });
  return c.json(serializePref(pref));
});

const updatePrefHandler = async (c: Context) => {
  const user = c.get('user');
  const body = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  await prisma.interviewSetupPreference.upsert({
    where: { userId: user.id },
    update: {
      ...(body.round_type !== undefined ? { roundType: String(body.round_type) } : {}),
      ...(body.company !== undefined ? { companyId: body.company ? Number(body.company) : null } : {}),
      ...(body.custom_company !== undefined ? { customCompany: String(body.custom_company || '') } : {}),
      ...(body.role !== undefined ? { roleId: body.role ? Number(body.role) : null } : {}),
      ...(body.custom_role !== undefined ? { customRole: String(body.custom_role || '') } : {}),
      ...(body.experience_level !== undefined ? { experienceLevel: String(body.experience_level) } : {}),
      ...(body.difficulty !== undefined ? { difficulty: String(body.difficulty) } : {}),
      ...(body.question_count !== undefined ? { questionCount: Number(body.question_count) } : {}),
      ...(body.duration_minutes !== undefined ? { durationMinutes: Number(body.duration_minutes) } : {}),
    },
    create: {
      userId: user.id,
      roundType: String(body.round_type || 'technical'),
      companyId: body.company ? Number(body.company) : null,
      customCompany: String(body.custom_company || ''),
      roleId: body.role ? Number(body.role) : null,
      customRole: String(body.custom_role || ''),
      experienceLevel: String(body.experience_level || 'fresher'),
      difficulty: String(body.difficulty || 'medium'),
      questionCount: Number(body.question_count || 5),
      durationMinutes: Number(body.duration_minutes || 20),
    },
  });
  const pref = await prisma.interviewSetupPreference.findUniqueOrThrow({ where: { userId: user.id } });
  return c.json(serializePref(pref));
};

platformRoutes.put('/setup-preferences/', requireAuth, updatePrefHandler);
platformRoutes.patch('/setup-preferences/', requireAuth, updatePrefHandler);

platformRoutes.get('/usage/me/', requireAuth, async (c) => {
  const user = c.get('user');
  const sub = await ensureUserSubscription(user.id);
  const now = new Date();
  const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  const [dailyAiRequests, monthlyTokenAgg, monthlyInterviews, dailySessions] = await Promise.all([
    prisma.usageRecord.count({ where: { userId: user.id, createdAt: { gte: startOfDay } } }),
    prisma.usageRecord.aggregate({ where: { userId: user.id, createdAt: { gte: startOfMonth } }, _sum: { totalTokens: true } }),
    prisma.interview.count({ where: { userId: user.id, startedAt: { gte: startOfMonth } } }),
    prisma.interview.count({ where: { userId: user.id, startedAt: { gte: startOfDay } } }),
  ]);

  return c.json({
    subscription: {
      plan_name: sub.planName,
      monthly_interview_limit: sub.monthlyInterviewLimit,
      daily_session_limit: sub.dailySessionLimit,
      daily_ai_request_limit: sub.dailyAiRequestLimit,
      monthly_token_limit: sub.monthlyTokenLimit,
      is_active: sub.isActive,
    },
    usage: {
      daily_ai_requests: dailyAiRequests,
      monthly_tokens: monthlyTokenAgg._sum.totalTokens || 0,
      monthly_interviews: monthlyInterviews,
      daily_sessions: dailySessions,
    },
  });
});

platformRoutes.get('/resources/', requireAuth, async (c) => {
  const topic = c.req.query('topic') || '';
  const roundType = c.req.query('round_type') || '';
  const rows = await prisma.platformResource.findMany({
    where: {
      isActive: true,
      ...(topic ? { topic: { contains: topic, mode: 'insensitive' } } : {}),
      ...(roundType ? { roundType: { equals: roundType, mode: 'insensitive' } } : {}),
    },
    orderBy: { id: 'asc' },
  });
  return c.json(
    rows.map((r) => ({
      id: r.id,
      title: r.title,
      topic: r.topic,
      round_type: r.roundType,
      company: r.company,
      role: r.role,
      url: r.url,
      content: r.content,
      is_active: r.isActive,
    }))
  );
});

// ---------- Admin Endpoints ----------

platformRoutes.get('/admin/groq-test/', requireAuth, requireAdmin, async (c) => {
  const model = c.req.query('model') || undefined;
  return c.json(await testGroqConnectivity(model));
});

platformRoutes.post('/admin/groq-test/', requireAuth, requireAdmin, async (c) => {
  const body = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  return c.json(await testGroqConnectivity(body.model));
});

platformRoutes.get('/admin/companies/', requireAuth, requireAdmin, async (c) => {
  const rows = await prisma.company.findMany({ orderBy: { id: 'asc' } });
  return c.json(rows.map(serializeCompany));
});

platformRoutes.post('/admin/companies/', requireAuth, requireAdmin, async (c) => {
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const comp = await prisma.company.create({
    data: {
      name: String(b.name || '').trim(),
      industry: String(b.industry || ''),
      description: String(b.description || ''),
      interviewStyle: String(b.interview_style || ''),
      isActive: b.is_active ?? true,
      isCustom: b.is_custom ?? false,
    },
  });
  await indexDocument({
    title: `Company Profile: ${comp.name}`,
    content: `Company: ${comp.name}\nIndustry: ${comp.industry}\nDescription: ${comp.description}\nInterview Style: ${comp.interviewStyle}`,
    documentType: 'company_guide',
    sourceType: 'admin',
    sourceRefId: `company:${comp.id}`,
    company: comp.name,
  });
  return c.json(serializeCompany(comp), 201);
});

const updateCompany = async (c: Context) => {
  const pk = Number(c.req.param('pk'));
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const comp = await prisma.company.update({
    where: { id: pk },
    data: {
      ...(b.name !== undefined ? { name: String(b.name) } : {}),
      ...(b.industry !== undefined ? { industry: String(b.industry) } : {}),
      ...(b.description !== undefined ? { description: String(b.description) } : {}),
      ...(b.interview_style !== undefined ? { interviewStyle: String(b.interview_style) } : {}),
      ...(b.is_active !== undefined ? { isActive: Boolean(b.is_active) } : {}),
    },
  });
  return c.json(serializeCompany(comp));
};

platformRoutes.put('/admin/companies/:pk/', requireAuth, requireAdmin, updateCompany);
platformRoutes.patch('/admin/companies/:pk/', requireAuth, requireAdmin, updateCompany);
platformRoutes.delete('/admin/companies/:pk/', requireAuth, requireAdmin, async (c) => {
  await prisma.company.delete({ where: { id: Number(c.req.param('pk')) } });
  return c.json({ deleted: true });
});

platformRoutes.get('/admin/roles/', requireAuth, requireAdmin, async (c) => {
  const rows = await prisma.jobRole.findMany({ orderBy: { id: 'asc' } });
  return c.json(rows.map(serializeRole));
});

platformRoutes.post('/admin/roles/', requireAuth, requireAdmin, async (c) => {
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const role = await prisma.jobRole.create({
    data: {
      title: String(b.title || '').trim(),
      description: String(b.description || ''),
      keySkills: String(b.key_skills || ''),
      experienceLevels: String(b.experience_levels || 'fresher,junior,mid,senior'),
      isActive: b.is_active ?? true,
    },
  });
  await indexDocument({
    title: `Role Guide: ${role.title}`,
    content: `Role: ${role.title}\nSkills: ${role.keySkills}\nDescription: ${role.description}`,
    documentType: 'role_guide',
    sourceType: 'admin',
    sourceRefId: `role:${role.id}`,
    role: role.title,
  });
  return c.json(serializeRole(role), 201);
});

const updateRole = async (c: Context) => {
  const pk = Number(c.req.param('pk'));
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const role = await prisma.jobRole.update({
    where: { id: pk },
    data: {
      ...(b.title !== undefined ? { title: String(b.title) } : {}),
      ...(b.description !== undefined ? { description: String(b.description) } : {}),
      ...(b.key_skills !== undefined ? { keySkills: String(b.key_skills) } : {}),
      ...(b.experience_levels !== undefined ? { experienceLevels: String(b.experience_levels) } : {}),
      ...(b.is_active !== undefined ? { isActive: Boolean(b.is_active) } : {}),
    },
  });
  return c.json(serializeRole(role));
};

platformRoutes.put('/admin/roles/:pk/', requireAuth, requireAdmin, updateRole);
platformRoutes.patch('/admin/roles/:pk/', requireAuth, requireAdmin, updateRole);
platformRoutes.delete('/admin/roles/:pk/', requireAuth, requireAdmin, async (c) => {
  await prisma.jobRole.delete({ where: { id: Number(c.req.param('pk')) } });
  return c.json({ deleted: true });
});

platformRoutes.get('/admin/questions/', requireAuth, requireAdmin, async (c) => {
  const category = c.req.query('category') || '';
  const section = c.req.query('section') || '';
  const difficulty = c.req.query('difficulty') || '';
  const search = c.req.query('search') || '';

  const rows = await prisma.question.findMany({
    where: {
      ...(category ? { category: { name: category } } : {}),
      ...(section ? { section } : {}),
      ...(difficulty ? { difficulty } : {}),
      ...(search ? { text: { contains: search, mode: 'insensitive' } } : {}),
    },
    include: { category: true },
    orderBy: { id: 'desc' },
    take: 200,
  });
  return c.json(
    rows.map((q) => ({
      id: q.id,
      category: q.categoryId,
      category_name: q.category.name,
      section: q.section,
      topic: q.topic,
      text: q.text,
      option_a: q.optionA,
      option_b: q.optionB,
      option_c: q.optionC,
      option_d: q.optionD,
      correct_option: q.correctOption,
      explanation: q.explanation,
      difficulty: q.difficulty,
      is_active: q.isActive,
    }))
  );
});

platformRoutes.post('/admin/questions/', requireAuth, requireAdmin, async (c) => {
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const catName = String(b.category_name || b.category || 'aptitude');
  let cat = await prisma.testCategory.findFirst({
    where: isNaN(Number(catName)) ? { name: catName } : { id: Number(catName) },
  });
  if (!cat) {
    cat = await prisma.testCategory.create({ data: { name: catName } });
  }
  const q = await prisma.question.create({
    data: {
      categoryId: cat.id,
      section: String(b.section || 'general'),
      topic: String(b.topic || ''),
      text: String(b.text || ''),
      optionA: String(b.option_a || ''),
      optionB: String(b.option_b || ''),
      optionC: String(b.option_c || ''),
      optionD: String(b.option_d || ''),
      correctOption: String(b.correct_option || 'A'),
      explanation: String(b.explanation || ''),
      difficulty: String(b.difficulty || 'medium'),
      isActive: b.is_active ?? true,
    },
  });
  return c.json({ id: q.id, text: q.text }, 201);
});

const updateQuestion = async (c: Context) => {
  const pk = Number(c.req.param('pk'));
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const q = await prisma.question.update({
    where: { id: pk },
    data: {
      ...(b.section !== undefined ? { section: String(b.section) } : {}),
      ...(b.topic !== undefined ? { topic: String(b.topic) } : {}),
      ...(b.text !== undefined ? { text: String(b.text) } : {}),
      ...(b.option_a !== undefined ? { optionA: String(b.option_a) } : {}),
      ...(b.option_b !== undefined ? { optionB: String(b.option_b) } : {}),
      ...(b.option_c !== undefined ? { optionC: String(b.option_c) } : {}),
      ...(b.option_d !== undefined ? { optionD: String(b.option_d) } : {}),
      ...(b.correct_option !== undefined ? { correctOption: String(b.correct_option) } : {}),
      ...(b.explanation !== undefined ? { explanation: String(b.explanation) } : {}),
      ...(b.difficulty !== undefined ? { difficulty: String(b.difficulty) } : {}),
      ...(b.is_active !== undefined ? { isActive: Boolean(b.is_active) } : {}),
    },
  });
  return c.json({ id: q.id, text: q.text });
};

platformRoutes.put('/admin/questions/:pk/', requireAuth, requireAdmin, updateQuestion);
platformRoutes.patch('/admin/questions/:pk/', requireAuth, requireAdmin, updateQuestion);
platformRoutes.delete('/admin/questions/:pk/', requireAuth, requireAdmin, async (c) => {
  await prisma.question.delete({ where: { id: Number(c.req.param('pk')) } });
  return c.json({ deleted: true });
});

platformRoutes.post('/admin/questions/bulk-upload/', requireAuth, requireAdmin, async (c) => {
  const body = await c.req.parseBody();
  const file = body['file'];
  if (!(file instanceof File)) {
    return c.json({ detail: 'CSV or XLSX file is required.' }, 400);
  }
  const XLSX = await import('xlsx');
  const ab = await file.arrayBuffer();
  const wb = XLSX.read(Buffer.from(ab), { type: 'buffer' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

  let created = 0;
  for (const r of rows) {
    const catName = String(r.category || 'aptitude').toLowerCase();
    let cat = await prisma.testCategory.findUnique({ where: { name: catName } });
    if (!cat) cat = await prisma.testCategory.create({ data: { name: catName } });
    const text = String(r.text || r.question || '').trim();
    if (!text) continue;

    await prisma.question.create({
      data: {
        categoryId: cat.id,
        section: String(r.section || 'general'),
        topic: String(r.topic || ''),
        text,
        optionA: String(r.option_a || ''),
        optionB: String(r.option_b || ''),
        optionC: String(r.option_c || ''),
        optionD: String(r.option_d || ''),
        correctOption: String(r.correct_option || 'A').toUpperCase(),
        explanation: String(r.explanation || ''),
        difficulty: String(r.difficulty || 'medium').toLowerCase(),
      },
    });
    created++;
  }
  return c.json({ created });
});

platformRoutes.get('/admin/interview-questions/', requireAuth, requireAdmin, async (c) => {
  const rows = await prisma.interviewQuestionBank.findMany({ orderBy: { id: 'desc' } });
  return c.json(
    rows.map((q) => ({
      id: q.id,
      interview_type: q.interviewType,
      text: q.text,
      difficulty: q.difficulty,
      topic: q.topic,
      is_active: q.isActive,
    }))
  );
});

platformRoutes.post('/admin/interview-questions/', requireAuth, requireAdmin, async (c) => {
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const q = await prisma.interviewQuestionBank.create({
    data: {
      interviewType: String(b.interview_type || 'technical'),
      text: String(b.text || ''),
      difficulty: String(b.difficulty || 'medium'),
      topic: String(b.topic || ''),
      isActive: b.is_active ?? true,
    },
  });
  return c.json({ id: q.id, interview_type: q.interviewType, text: q.text, difficulty: q.difficulty, topic: q.topic, is_active: q.isActive }, 201);
});

platformRoutes.patch('/admin/interview-questions/:pk/', requireAuth, requireAdmin, async (c) => {
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const q = await prisma.interviewQuestionBank.update({
    where: { id: Number(c.req.param('pk')) },
    data: {
      ...(b.interview_type !== undefined ? { interviewType: String(b.interview_type) } : {}),
      ...(b.text !== undefined ? { text: String(b.text) } : {}),
      ...(b.difficulty !== undefined ? { difficulty: String(b.difficulty) } : {}),
      ...(b.topic !== undefined ? { topic: String(b.topic) } : {}),
      ...(b.is_active !== undefined ? { isActive: Boolean(b.is_active) } : {}),
    },
  });
  return c.json({ id: q.id, interview_type: q.interviewType, text: q.text, difficulty: q.difficulty, topic: q.topic, is_active: q.isActive });
});

platformRoutes.delete('/admin/interview-questions/:pk/', requireAuth, requireAdmin, async (c) => {
  await prisma.interviewQuestionBank.delete({ where: { id: Number(c.req.param('pk')) } });
  return c.json({ deleted: true });
});

platformRoutes.get('/admin/coding-problems/', requireAuth, requireAdmin, async (c) => {
  const rows = await prisma.codingProblem.findMany({ orderBy: { id: 'desc' } });
  return c.json(
    rows.map((p) => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      difficulty: p.difficulty,
      topic: p.topic,
      statement: p.statement,
      is_active: p.isActive,
    }))
  );
});

platformRoutes.post('/admin/coding-problems/', requireAuth, requireAdmin, async (c) => {
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const title = String(b.title || 'Untitled Problem');
  const slug = String(b.slug || `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`);
  const p = await prisma.codingProblem.create({
    data: {
      title,
      slug,
      difficulty: String(b.difficulty || 'easy'),
      topic: String(b.topic || 'Arrays'),
      statement: String(b.statement || ''),
      constraints: String(b.constraints || ''),
      inputFormat: String(b.input_format || ''),
      outputFormat: String(b.output_format || ''),
      sampleInput: String(b.sample_input || ''),
      sampleOutput: String(b.sample_output || ''),
      starterCode: b.starter_code || {},
      hint1: String(b.hint_1 || ''),
      hint2: String(b.hint_2 || ''),
      hint3: String(b.hint_3 || ''),
      isActive: b.is_active ?? true,
    },
  });
  return c.json({ id: p.id, title: p.title, slug: p.slug }, 201);
});

platformRoutes.patch('/admin/coding-problems/:pk/', requireAuth, requireAdmin, async (c) => {
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const p = await prisma.codingProblem.update({
    where: { id: Number(c.req.param('pk')) },
    data: {
      ...(b.title !== undefined ? { title: String(b.title) } : {}),
      ...(b.difficulty !== undefined ? { difficulty: String(b.difficulty) } : {}),
      ...(b.topic !== undefined ? { topic: String(b.topic) } : {}),
      ...(b.statement !== undefined ? { statement: String(b.statement) } : {}),
      ...(b.is_active !== undefined ? { isActive: Boolean(b.is_active) } : {}),
    },
  });
  return c.json({ id: p.id, title: p.title });
});

platformRoutes.delete('/admin/coding-problems/:pk/', requireAuth, requireAdmin, async (c) => {
  await prisma.codingProblem.delete({ where: { id: Number(c.req.param('pk')) } });
  return c.json({ deleted: true });
});

platformRoutes.get('/admin/question-bank-summary/', requireAuth, requireAdmin, async (c) => {
  const [codingCount, aptitudeCount] = await Promise.all([
    prisma.codingProblem.count({ where: { isActive: true } }),
    prisma.question.count({ where: { isActive: true } }),
  ]);
  return c.json({
    coding: { total: codingCount },
    aptitude: { total: aptitudeCount },
  });
});

platformRoutes.get('/admin/test-templates/', requireAuth, requireAdmin, async (c) => {
  const rows = await prisma.testTemplate.findMany({ orderBy: { id: 'asc' } });
  return c.json(rows.map(serializeTemplate));
});

platformRoutes.post('/admin/test-templates/', requireAuth, requireAdmin, async (c) => {
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const t = await prisma.testTemplate.create({
    data: {
      name: String(b.name || 'New Template'),
      roundType: String(b.round_type || 'aptitude'),
      questionCount: Number(b.question_count || 15),
      durationMinutes: Number(b.duration_minutes || 20),
      difficulty: String(b.difficulty || 'medium'),
      sections: b.sections || [],
      negativeMarking: Boolean(b.negative_marking),
      negativeMarkValue: Number(b.negative_mark_value ?? 0.25),
      isActive: b.is_active ?? true,
    },
  });
  return c.json(serializeTemplate(t), 201);
});

platformRoutes.patch('/admin/test-templates/:pk/', requireAuth, requireAdmin, async (c) => {
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const t = await prisma.testTemplate.update({
    where: { id: Number(c.req.param('pk')) },
    data: {
      ...(b.name !== undefined ? { name: String(b.name) } : {}),
      ...(b.question_count !== undefined ? { questionCount: Number(b.question_count) } : {}),
      ...(b.duration_minutes !== undefined ? { durationMinutes: Number(b.duration_minutes) } : {}),
      ...(b.difficulty !== undefined ? { difficulty: String(b.difficulty) } : {}),
      ...(b.is_active !== undefined ? { isActive: Boolean(b.is_active) } : {}),
    },
  });
  return c.json(serializeTemplate(t));
});

platformRoutes.delete('/admin/test-templates/:pk/', requireAuth, requireAdmin, async (c) => {
  await prisma.testTemplate.delete({ where: { id: Number(c.req.param('pk')) } });
  return c.json({ deleted: true });
});

platformRoutes.get('/admin/ai-config/', requireAuth, requireAdmin, async (c) => {
  const cfg = await getActiveAIConfig();
  return c.json({
    id: cfg.id,
    provider: cfg.provider,
    model: cfg.model,
    max_questions: cfg.maxQuestions,
    session_duration_minutes: cfg.sessionDurationMinutes,
    max_tokens_per_call: cfg.maxTokensPerCall,
    session_recovery_hours: cfg.sessionRecoveryHours,
    rubric_version: cfg.rubricVersion,
    prompt_versions: cfg.promptVersions,
    prompt_templates: cfg.promptTemplates,
    technical_rubric_weights: cfg.technicalRubricWeights,
    hr_rubric_weights: cfg.hrRubricWeights,
    is_active: cfg.isActive,
  });
});

const updateAiConfig = async (c: Context) => {
  const cfg = await getActiveAIConfig();
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const updated = await prisma.aIConfig.update({
    where: { id: cfg.id },
    data: {
      ...(b.provider !== undefined ? { provider: String(b.provider) } : {}),
      ...(b.model !== undefined ? { model: String(b.model) } : {}),
      ...(b.max_questions !== undefined ? { maxQuestions: Number(b.max_questions) } : {}),
      ...(b.session_duration_minutes !== undefined ? { sessionDurationMinutes: Number(b.session_duration_minutes) } : {}),
      ...(b.max_tokens_per_call !== undefined ? { maxTokensPerCall: Number(b.max_tokens_per_call) } : {}),
      ...(b.session_recovery_hours !== undefined ? { sessionRecoveryHours: Number(b.session_recovery_hours) } : {}),
      ...(b.rubric_version !== undefined ? { rubricVersion: String(b.rubric_version) } : {}),
    },
  });
  return c.json({
    id: updated.id,
    provider: updated.provider,
    model: updated.model,
    max_questions: updated.maxQuestions,
    session_duration_minutes: updated.sessionDurationMinutes,
    max_tokens_per_call: updated.maxTokensPerCall,
    session_recovery_hours: updated.sessionRecoveryHours,
    rubric_version: updated.rubricVersion,
  });
};

platformRoutes.put('/admin/ai-config/', requireAuth, requireAdmin, updateAiConfig);
platformRoutes.patch('/admin/ai-config/', requireAuth, requireAdmin, updateAiConfig);

platformRoutes.get('/admin/subscriptions/', requireAuth, requireAdmin, async (c) => {
  const subs = await prisma.subscription.findMany({ include: { user: true }, orderBy: { id: 'asc' } });
  return c.json(
    subs.map((s) => ({
      id: s.id,
      user: s.userId,
      username: s.user.username,
      email: s.user.email,
      plan_name: s.planName,
      monthly_interview_limit: s.monthlyInterviewLimit,
      daily_session_limit: s.dailySessionLimit,
      daily_ai_request_limit: s.dailyAiRequestLimit,
      monthly_token_limit: s.monthlyTokenLimit,
      is_active: s.isActive,
    }))
  );
});

platformRoutes.patch('/admin/subscriptions/:pk/', requireAuth, requireAdmin, async (c) => {
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const s = await prisma.subscription.update({
    where: { id: Number(c.req.param('pk')) },
    data: {
      ...(b.plan_name !== undefined ? { planName: String(b.plan_name) } : {}),
      ...(b.monthly_interview_limit !== undefined ? { monthlyInterviewLimit: Number(b.monthly_interview_limit) } : {}),
      ...(b.daily_session_limit !== undefined ? { dailySessionLimit: Number(b.daily_session_limit) } : {}),
      ...(b.daily_ai_request_limit !== undefined ? { dailyAiRequestLimit: Number(b.daily_ai_request_limit) } : {}),
      ...(b.monthly_token_limit !== undefined ? { monthlyTokenLimit: Number(b.monthly_token_limit) } : {}),
      ...(b.is_active !== undefined ? { isActive: Boolean(b.is_active) } : {}),
    },
  });
  return c.json({ id: s.id, plan_name: s.planName, is_active: s.isActive });
});

platformRoutes.get('/admin/rag-monitoring/', requireAuth, requireAdmin, async (c) => {
  const [docs, retrievals, totalChunks] = await Promise.all([
    prisma.rAGDocument.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
    prisma.rAGRetrievalLog.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.rAGChunk.count(),
  ]);
  const failedDocs = docs.filter((d) => d.status === 'failed');
  return c.json({
    summary: {
      total_documents: docs.length,
      indexed_documents: docs.filter((d) => d.status === 'indexed').length,
      failed_documents: failedDocs.length,
      total_chunks: totalChunks,
      recent_retrievals: retrievals.length,
    },
    documents: docs.map((d) => ({
      id: d.id,
      title: d.title,
      document_type: d.documentType,
      source_type: d.sourceType,
      company: d.company,
      role: d.role,
      topic: d.topic,
      chunk_count: d.chunkCount,
      status: d.status,
      error_message: d.errorMessage,
      indexed_at: d.indexedAt?.toISOString() || null,
    })),
    retrievals: retrievals.map((r) => ({
      id: r.id,
      query_text: r.queryText,
      retrieved_count: r.retrievedCount,
      top_score: r.topScore,
      latency_ms: r.latencyMs,
      error_message: r.errorMessage,
      created_at: r.createdAt.toISOString(),
    })),
    errors: failedDocs.map((d) => ({ id: d.id, title: d.title, error: d.errorMessage })),
  });
});

platformRoutes.post('/admin/rag-documents/', requireAuth, requireAdmin, async (c) => {
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const title = String(b.title || 'Platform Knowledge Document');
  const content = String(b.content || '');
  const resource = await prisma.platformResource.create({
    data: {
      title,
      topic: String(b.topic || ''),
      roundType: String(b.round_type || ''),
      company: String(b.company || ''),
      role: String(b.role || ''),
      url: String(b.url || ''),
      content,
    },
  });
  const doc = await indexDocument({
    title,
    content,
    documentType: String(b.document_type || 'resource'),
    sourceType: 'admin',
    sourceRefId: `resource:${resource.id}`,
    company: String(b.company || ''),
    role: String(b.role || ''),
    topic: String(b.topic || ''),
    forceReindex: true,
  });
  return c.json({ id: doc.id, title: doc.title, status: doc.status, chunk_count: doc.chunkCount }, 201);
});

platformRoutes.delete('/admin/rag-documents/:pk/', requireAuth, requireAdmin, async (c) => {
  await prisma.rAGDocument.delete({ where: { id: Number(c.req.param('pk')) } });
  return c.json({ deleted: true });
});

platformRoutes.get('/admin/analytics/', requireAuth, requireAdmin, async (c) => {
  const [totalUsers, totalInterviews, totalTests, totalCoding, usageAgg] = await Promise.all([
    prisma.user.count(),
    prisma.interview.count(),
    prisma.testAttempt.count(),
    prisma.codingSession.count(),
    prisma.usageRecord.aggregate({ _sum: { totalTokens: true, estimatedCostUsd: true }, _count: true }),
  ]);
  return c.json({
    total_users: totalUsers,
    total_interviews: totalInterviews,
    total_tests: totalTests,
    total_coding_sessions: totalCoding,
    total_ai_calls: usageAgg._count,
    total_tokens: usageAgg._sum.totalTokens || 0,
    estimated_cost_usd: Number((usageAgg._sum.estimatedCostUsd || 0).toFixed(4)),
  });
});

platformRoutes.get('/admin/users/', requireAuth, requireAdmin, async (c) => {
  const role = c.req.query('role') || '';
  const search = c.req.query('search') || '';
  const hasDocuments = c.req.query('has_documents') === 'true';
  const hasCompletedTests = c.req.query('has_completed_tests') === 'true';

  const users = await prisma.user.findMany({
    where: {
      ...(role ? { role } : {}),
      ...(search
        ? {
            OR: [
              { username: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { firstName: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: {
      resumes: { orderBy: { uploadedAt: 'desc' }, select: { id: true, originalFilename: true, resumeScore: true } },
      testAttempts: { where: { status: { in: ['completed', 'auto_submitted'] } }, select: { score: true } },
      interviews: { where: { status: { in: ['completed', 'partial'] } }, select: { overallScore: true } },
      codingSessions: { where: { status: { in: ['completed', 'auto_submitted'] } }, select: { id: true } },
    },
    orderBy: { dateJoined: 'desc' },
    take: 200,
  });

  const avg = (nums: number[]) => (nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : null);

  let mapped = users.map((u) => {
    const isAdmin = u.role === 'admin' || u.isStaff || u.isSuperuser;
    const fullName = `${u.firstName} ${u.lastName}`.trim() || u.username;
    return {
      ...serializeUser(u),
      full_name: fullName,
      is_admin: isAdmin,
      stats: {
        resumes_count: u.resumes.length,
        latest_resume_score: u.resumes[0] ? Math.round(u.resumes[0].resumeScore) : null,
        completed_tests_count: u.testAttempts.length,
        average_test_score: avg(u.testAttempts.map((t) => t.score)),
        completed_interviews_count: u.interviews.length,
        average_interview_score: avg(u.interviews.map((i) => i.overallScore)),
        coding_sessions_count: u.codingSessions.length,
      },
      resumes_preview: u.resumes.slice(0, 2).map((r) => ({
        id: r.id,
        original_filename: r.originalFilename,
        resume_score: r.resumeScore,
      })),
    };
  });

  if (hasDocuments) mapped = mapped.filter((u) => u.stats.resumes_count > 0);
  if (hasCompletedTests) mapped = mapped.filter((u) => u.stats.completed_tests_count > 0);

  return c.json({
    summary: {
      total_users: mapped.length,
      total_students: mapped.filter((u) => !u.is_admin).length,
      total_admins: mapped.filter((u) => u.is_admin).length,
      active_users: mapped.filter((u) => u.is_active).length,
      total_resumes: mapped.reduce((s, u) => s + u.stats.resumes_count, 0),
      total_completed_tests: mapped.reduce((s, u) => s + u.stats.completed_tests_count, 0),
      total_coding_sessions: mapped.reduce((s, u) => s + u.stats.coding_sessions_count, 0),
      total_completed_interviews: mapped.reduce((s, u) => s + u.stats.completed_interviews_count, 0),
    },
    users: mapped,
  });
});

platformRoutes.get('/admin/users/:userId/', requireAuth, requireAdmin, async (c) => {
  const userId = Number(c.req.param('userId'));
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      profile: true,
      resumes: { include: { parsedData: true }, orderBy: { uploadedAt: 'desc' } },
      testAttempts: { include: { category: true }, orderBy: { startedAt: 'desc' }, take: 30 },
      interviews: { include: { company: true, role: true }, orderBy: { startedAt: 'desc' }, take: 30 },
      codingSessions: { orderBy: { startedAt: 'desc' }, take: 30 },
    },
  });
  if (!user) return c.json({ detail: 'User not found.' }, 404);

  const ragDocs = await prisma.rAGDocument.findMany({
    where: { studentId: user.id, status: 'indexed' },
    select: { resumeId: true, chunkCount: true },
  });
  const vecMap = new Map<number, number>();
  for (const d of ragDocs) {
    if (d.resumeId) vecMap.set(d.resumeId, (vecMap.get(d.resumeId) || 0) + d.chunkCount);
  }

  const isAdmin = user.role === 'admin' || user.isStaff || user.isSuperuser;
  const fullName = `${user.firstName} ${user.lastName}`.trim() || user.username;

  return c.json({
    user: {
      ...serializeUser(user),
      full_name: fullName,
      is_admin: isAdmin,
      profile: user.profile,
    },
    profile: user.profile,
    resumes: user.resumes.map((r) => {
      const vecs = vecMap.get(r.id) || 0;
      return {
        id: r.id,
        original_filename: r.originalFilename,
        file_type: r.fileType,
        file_size_bytes: r.fileSizeBytes,
        resume_score: r.resumeScore,
        is_confirmed: r.isConfirmed,
        has_file: Boolean(r.fileUrl || r.fileData),
        extracted_name: r.extractedName,
        extracted_email: r.extractedEmail,
        extracted_skills: r.extractedSkills,
        extracted_education: r.extractedEducation,
        raw_text: r.rawText,
        uploaded_at: r.uploadedAt.toISOString(),
        rag_indexing: { retrieval_ready: vecs > 0, vector_count: vecs },
        parsed_data: r.parsedData
          ? {
              technical_skills: r.parsedData.technicalSkills,
              jd_analysis: r.parsedData.jdAnalysis,
              ats_analysis: r.parsedData.atsAnalysis,
            }
          : null,
      };
    }),
    completed_tests: user.testAttempts.map((t) => ({
      id: t.id,
      category_name: t.category.name,
      score: t.score,
      accuracy: t.accuracy,
      total_questions: t.totalQuestions,
      correct_answers: t.correctAnswers,
      status: t.status,
      started_at: t.startedAt.toISOString(),
    })),
    test_attempts: user.testAttempts.map((t) => ({
      id: t.id,
      category_name: t.category.name,
      score: t.score,
      status: t.status,
      started_at: t.startedAt.toISOString(),
    })),
    coding_sessions: user.codingSessions.map((cs) => ({
      id: cs.id,
      difficulty: cs.difficulty,
      total_score: cs.totalScore,
      status: cs.status,
      started_at: cs.startedAt.toISOString(),
    })),
    interviews: user.interviews.map((i) => ({
      id: i.id,
      interview_type: i.interviewType,
      company_name: i.company?.name || i.customCompany,
      role_title: i.role?.title || i.customRole,
      overall_score: i.overallScore,
      status: i.status,
      started_at: i.startedAt.toISOString(),
    })),
  });
});

platformRoutes.patch('/admin/users/:userId/', requireAuth, requireAdmin, async (c) => {
  const userId = Number(c.req.param('userId'));
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(b.is_active !== undefined ? { isActive: Boolean(b.is_active) } : {}),
      ...(b.role !== undefined ? { role: String(b.role) } : {}),
    },
  });
  return c.json(serializeUser(user));
});

platformRoutes.get('/admin/resumes/:resumeId/download/', requireAuth, requireAdmin, async (c) => {
  const resume = await prisma.resume.findUnique({ where: { id: Number(c.req.param('resumeId')) } });
  if (!resume) return c.json({ detail: 'Resume not found.' }, 404);
  const buf = await fetchStoredFileBuffer(resume.fileUrl, resume.fileData);
  if (!buf) return c.json({ detail: 'Resume file unavailable.' }, 404);
  const inline = c.req.query('inline') === '1';
  const mime = resume.fileType === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/pdf';
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': mime,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${resume.originalFilename || 'resume.pdf'}"`,
    },
  });
});

platformRoutes.get('/admin/test-attempts/:attemptId/', requireAuth, requireAdmin, async (c) => {
  const attempt = await prisma.testAttempt.findUnique({
    where: { id: Number(c.req.param('attemptId')) },
    include: { answers: { include: { question: true } }, category: true },
  });
  if (!attempt) return c.json({ detail: 'Test attempt not found.' }, 404);
  return c.json({
    attempt: {
      id: attempt.id,
      score: attempt.score,
      accuracy: attempt.accuracy,
      status: attempt.status,
      category_name: attempt.category.name,
    },
    answers: attempt.answers.map((a) => ({
      question_text: a.question.text,
      selected_option: a.selectedOption,
      correct_option: a.question.correctOption,
      is_correct: a.isCorrect,
    })),
  });
});

platformRoutes.get('/admin/flagged-interviews/', requireAuth, requireAdmin, async (c) => {
  const all = c.req.query('all') === 'true';
  const rows = await prisma.interview.findMany({
    where: all ? {} : { isFlagged: true },
    include: { user: true },
    orderBy: { startedAt: 'desc' },
    take: 100,
  });
  return c.json(
    rows.map((i) => ({
      id: i.id,
      username: i.user.username,
      interview_type: i.interviewType,
      overall_score: i.overallScore,
      is_flagged: i.isFlagged,
      flag_reason: i.flagReason,
      started_at: i.startedAt.toISOString(),
    }))
  );
});

platformRoutes.patch('/admin/interviews/:interviewId/flag/', requireAuth, requireAdmin, async (c) => {
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const updated = await prisma.interview.update({
    where: { id: Number(c.req.param('interviewId')) },
    data: {
      isFlagged: b.is_flagged ?? true,
      flagReason: String(b.flag_reason || ''),
    },
  });
  return c.json({ id: updated.id, is_flagged: updated.isFlagged, flag_reason: updated.flagReason });
});
