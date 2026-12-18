import { Hono, type Context } from 'hono';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';

export const historyRoutes = new Hono();

export const historyHandler = async (c: Context) => {
  const user = c.get('user');
  const typeFilter = c.req.query('type') || '';
  const roundFilter = c.req.query('round') || '';
  const statusFilter = c.req.query('status') || '';
  const companyId = c.req.query('company_id') ? Number(c.req.query('company_id')) : null;
  const roleId = c.req.query('role_id') ? Number(c.req.query('role_id')) : null;
  const search = (c.req.query('search') || '').toLowerCase();
  const dateFrom = c.req.query('date_from') ? new Date(c.req.query('date_from')!) : null;
  const dateTo = c.req.query('date_to') ? new Date(c.req.query('date_to')!) : null;

  const [tests, interviews, codings] = await Promise.all([
    !typeFilter || typeFilter === 'test'
      ? prisma.testAttempt.findMany({
          where: {
            userId: user.id,
            ...(statusFilter ? { status: statusFilter } : {}),
            ...(companyId ? { companyId } : {}),
            ...(roleId ? { roleId } : {}),
          },
          include: { category: true, company: true, role: true },
        })
      : [],
    !typeFilter || typeFilter === 'interview'
      ? prisma.interview.findMany({
          where: {
            userId: user.id,
            ...(statusFilter ? { status: statusFilter } : {}),
            ...(companyId ? { companyId } : {}),
            ...(roleId ? { roleId } : {}),
          },
          include: { company: true, role: true },
        })
      : [],
    !typeFilter || typeFilter === 'coding'
      ? prisma.codingSession.findMany({
          where: {
            userId: user.id,
            ...(statusFilter ? { status: statusFilter } : {}),
            ...(companyId ? { companyId } : {}),
            ...(roleId ? { roleId } : {}),
          },
          include: { company: true, role: true },
        })
      : [],
  ]);

  const items = [
    ...tests.map((t) => ({
      id: t.id,
      type: 'test',
      round_type: t.category.name,
      title: `${t.category.name.toUpperCase()} Test`,
      company_name: t.company?.name || '',
      role_title: t.role?.title || '',
      status: t.status,
      score: t.score,
      started_at: t.startedAt.toISOString(),
    })),
    ...interviews.map((i) => ({
      id: i.id,
      type: 'interview',
      round_type: i.interviewType,
      title: `${i.interviewType.toUpperCase()} Interview`,
      company_name: i.company?.name || i.customCompany,
      role_title: i.role?.title || i.customRole,
      status: i.status,
      score: i.overallScore,
      started_at: i.startedAt.toISOString(),
    })),
    ...codings.map((cs) => ({
      id: cs.id,
      type: 'coding',
      round_type: 'coding',
      title: `Coding Session (${cs.difficulty})`,
      company_name: cs.company?.name || '',
      role_title: cs.role?.title || '',
      status: cs.status,
      score: cs.totalScore,
      started_at: cs.startedAt.toISOString(),
    })),
  ]
    .filter((item) => {
      if (roundFilter && item.round_type !== roundFilter) return false;
      if (dateFrom && new Date(item.started_at) < dateFrom) return false;
      if (dateTo && new Date(item.started_at) > dateTo) return false;
      if (
        search &&
        !item.title.toLowerCase().includes(search) &&
        !item.company_name.toLowerCase().includes(search) &&
        !item.role_title.toLowerCase().includes(search)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime());

  return c.json(items);
};

historyRoutes.get('/', requireAuth, historyHandler);
