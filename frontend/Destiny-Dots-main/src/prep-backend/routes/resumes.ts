import { Hono, type Context } from 'hono';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import {
  compareResumeWithJD,
  deterministicExtractFromText,
  extractStructuredResume,
  extractTextFromFile,
  generateAtsInsights,
  validateResumeFile,
} from '../services/resumeParser';
import { deleteResumeVectors, indexResumeForRag } from '../services/rag/ingestion';
import { retrieveContext } from '../services/rag/retriever';
import { deleteStoredFile, fetchStoredFileBuffer, storeFile } from '../services/storage';

export const resumeRoutes = new Hono();

function serializeResume(
  r: {
    id: number;
    originalFilename: string;
    fileType: string;
    fileSizeBytes: number;
    extractionMethod: string;
    aiConsent: boolean;
    isConfirmed: boolean;
    uploadedAt: Date;
    extractedName: string;
    extractedEmail: string;
    extractedPhone: string;
    extractedSkills: string;
    extractedEducation: string;
    extractedProjects: string;
    rawText: string;
    resumeScore: number;
    suggestions: string;
    parsedData?: {
      fullName: string;
      email: string;
      phone: string;
      location: string;
      professionalSummary: string;
      education: unknown;
      collegeUniversity: string;
      degree: string;
      graduationYear: string;
      technicalSkills: unknown;
      programmingLanguages: unknown;
      frameworks: unknown;
      technologies: unknown;
      projects: unknown;
      workExperience: unknown;
      internships: unknown;
      certifications: unknown;
      achievements: unknown;
      positionsOfResponsibility: unknown;
      structuredJson: unknown;
      atsAnalysis: unknown;
      jdAnalysis: unknown;
    } | null;
  },
  ragStats?: { chunkCount: number; documentCount: number }
) {
  const chunkCount = ragStats?.chunkCount ?? 0;
  const documentCount = ragStats?.documentCount ?? 0;
  return {
    id: r.id,
    original_filename: r.originalFilename,
    file_type: r.fileType,
    file_size_bytes: r.fileSizeBytes,
    extraction_method: r.extractionMethod,
    ai_consent: r.aiConsent,
    is_confirmed: r.isConfirmed,
    uploaded_at: r.uploadedAt.toISOString(),
    extracted_name: r.extractedName,
    extracted_email: r.extractedEmail,
    extracted_phone: r.extractedPhone,
    extracted_skills: r.extractedSkills,
    extracted_education: r.extractedEducation,
    extracted_projects: r.extractedProjects,
    raw_text: r.rawText,
    resume_score: r.resumeScore,
    suggestions: r.suggestions,
    rag_indexing: {
      retrieval_ready: chunkCount > 0,
      status: chunkCount > 0 ? 'indexed' : 'pending',
      chunk_count: chunkCount,
      vector_count: chunkCount,
      document_count: documentCount,
    },
    parsed_data: r.parsedData
      ? {
          full_name: r.parsedData.fullName,
          email: r.parsedData.email,
          phone: r.parsedData.phone,
          location: r.parsedData.location,
          professional_summary: r.parsedData.professionalSummary,
          education: r.parsedData.education,
          college_university: r.parsedData.collegeUniversity,
          degree: r.parsedData.degree,
          graduation_year: r.parsedData.graduationYear,
          technical_skills: r.parsedData.technicalSkills,
          programming_languages: r.parsedData.programmingLanguages,
          frameworks: r.parsedData.frameworks,
          technologies: r.parsedData.technologies,
          projects: r.parsedData.projects,
          work_experience: r.parsedData.workExperience,
          internships: r.parsedData.internships,
          certifications: r.parsedData.certifications,
          achievements: r.parsedData.achievements,
          positions_of_responsibility: r.parsedData.positionsOfResponsibility,
          structured_json: r.parsedData.structuredJson,
          ats_analysis: (() => {
            const raw = (r.parsedData?.atsAnalysis as Record<string, unknown>) || {};
            const bd = (raw.breakdown as Record<string, number>) || {};
            const clamp20 = (v: unknown) => {
              const n = Number(v || 0);
              return n > 20 ? Math.min(20, Math.round(n / 5)) : n;
            };
            return Object.keys(bd).length
              ? {
                  ...raw,
                  breakdown: {
                    section_completeness: clamp20(bd.section_completeness),
                    keyword_density: clamp20(bd.keyword_density),
                    impact_metrics: clamp20(bd.impact_metrics),
                  },
                }
              : raw;
          })(),
          jd_analysis: r.parsedData.jdAnalysis,
        }
      : null,
  };
}

async function getRagStatsForResume(resumeId: number) {
  const docs = await prisma.rAGDocument.findMany({
    where: { resumeId, status: 'indexed' },
    select: { chunkCount: true },
  });
  return {
    documentCount: docs.length,
    chunkCount: docs.reduce((s, d) => s + d.chunkCount, 0),
  };
}

async function processAndStoreResume(params: {
  user: { id: number; username: string };
  filename: string;
  buffer: Buffer;
  fileType: 'pdf' | 'docx';
  aiConsent: boolean;
  existingResumeId?: number;
}) {
  const { text: rawText, method } = await extractTextFromFile(params.buffer, params.fileType);
  const quickParsed = deterministicExtractFromText(rawText);
  const [structured, ats] = await Promise.all([
    extractStructuredResume(rawText, params.aiConsent, params.user.id),
    generateAtsInsights(rawText, quickParsed, params.aiConsent, params.user.id),
  ]);

  const mime =
    params.fileType === 'docx'
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : 'application/pdf';
  const stored = await storeFile(
    `resumes/user_${params.user.id}_${Date.now()}_${params.filename}`,
    params.buffer,
    mime
  );

  const skillsCsv = Array.isArray(structured.technical_skills) ? structured.technical_skills.join(', ') : '';
  const projectsText = Array.isArray(structured.projects) ? JSON.stringify(structured.projects) : '';
  const suggestionsText = Array.isArray(ats.suggestions) ? ats.suggestions.join('\n') : '';

  let resume;
  if (params.existingResumeId) {
    const old = await prisma.resume.findUnique({ where: { id: params.existingResumeId } });
    if (old?.fileUrl) await deleteStoredFile(old.fileUrl);
    await deleteResumeVectors(params.existingResumeId);

    resume = await prisma.resume.update({
      where: { id: params.existingResumeId },
      data: {
        fileUrl: stored.url,
        fileData: stored.data ? new Uint8Array(stored.data) : null,
        originalFilename: params.filename,
        fileType: params.fileType,
        fileSizeBytes: params.buffer.length,
        extractionMethod: method,
        aiConsent: params.aiConsent,
        extractedName: String(structured.full_name || ''),
        extractedEmail: String(structured.email || ''),
        extractedPhone: String(structured.phone || ''),
        extractedSkills: skillsCsv,
        extractedEducation: String(structured.degree || structured.college_university || ''),
        extractedProjects: projectsText,
        rawText,
        resumeScore: Number(ats.overall_score || 0),
        suggestions: suggestionsText,
      },
    });
  } else {
    resume = await prisma.resume.create({
      data: {
        userId: params.user.id,
        fileUrl: stored.url,
        fileData: stored.data ? new Uint8Array(stored.data) : null,
        originalFilename: params.filename,
        fileType: params.fileType,
        fileSizeBytes: params.buffer.length,
        extractionMethod: method,
        aiConsent: params.aiConsent,
        extractedName: String(structured.full_name || ''),
        extractedEmail: String(structured.email || ''),
        extractedPhone: String(structured.phone || ''),
        extractedSkills: skillsCsv,
        extractedEducation: String(structured.degree || structured.college_university || ''),
        extractedProjects: projectsText,
        rawText,
        resumeScore: Number(ats.overall_score || 0),
        suggestions: suggestionsText,
      },
    });
  }

  const parsedData = await prisma.resumeParsedData.upsert({
    where: { resumeId: resume.id },
    update: {
      fullName: String(structured.full_name || ''),
      email: String(structured.email || ''),
      phone: String(structured.phone || ''),
      location: String(structured.location || ''),
      professionalSummary: String(structured.professional_summary || ''),
      collegeUniversity: String(structured.college_university || ''),
      degree: String(structured.degree || ''),
      graduationYear: String(structured.graduation_year || ''),
      technicalSkills: structured.technical_skills || [],
      programmingLanguages: structured.programming_languages || [],
      frameworks: structured.frameworks || [],
      technologies: structured.technologies || [],
      projects: structured.projects || [],
      workExperience: structured.work_experience || [],
      internships: structured.internships || [],
      certifications: structured.certifications || [],
      achievements: structured.achievements || [],
      positionsOfResponsibility: structured.positions_of_responsibility || [],
      structuredJson: structured,
      atsAnalysis: ats,
    },
    create: {
      resumeId: resume.id,
      fullName: String(structured.full_name || ''),
      email: String(structured.email || ''),
      phone: String(structured.phone || ''),
      location: String(structured.location || ''),
      professionalSummary: String(structured.professional_summary || ''),
      collegeUniversity: String(structured.college_university || ''),
      degree: String(structured.degree || ''),
      graduationYear: String(structured.graduation_year || ''),
      technicalSkills: structured.technical_skills || [],
      programmingLanguages: structured.programming_languages || [],
      frameworks: structured.frameworks || [],
      technologies: structured.technologies || [],
      projects: structured.projects || [],
      workExperience: structured.work_experience || [],
      internships: structured.internships || [],
      certifications: structured.certifications || [],
      achievements: structured.achievements || [],
      positionsOfResponsibility: structured.positions_of_responsibility || [],
      structuredJson: structured,
      atsAnalysis: ats,
    },
  });

  await indexResumeForRag(resume, params.user, parsedData);
  const [full, ragStats] = await Promise.all([
    prisma.resume.findUniqueOrThrow({ where: { id: resume.id }, include: { parsedData: true } }),
    getRagStatsForResume(resume.id),
  ]);
  return serializeResume(full, ragStats);
}

resumeRoutes.post('/upload/', requireAuth, async (c) => {
  const user = c.get('user');
  const form = await c.req.parseBody();
  const file = form['file'];
  if (!(file instanceof File)) {
    return c.json({ detail: 'file is required.' }, 400);
  }
  const aiConsent = String(form['ai_consent'] ?? 'true').toLowerCase() !== 'false';
  const buffer = Buffer.from(await file.arrayBuffer());
  const validation = validateResumeFile(file.name, buffer);
  if (validation.error) {
    return c.json({ detail: validation.error }, 400);
  }

  const serialized = await processAndStoreResume({
    user,
    filename: file.name,
    buffer,
    fileType: validation.fileType,
    aiConsent,
  });
  return c.json(serialized, 201);
});

resumeRoutes.post('/manual/', requireAuth, async (c) => {
  const user = c.get('user');
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const fullName = String(b.full_name || user.username);
  const skills: string[] = Array.isArray(b.technical_skills)
    ? b.technical_skills
    : String(b.skills || '').split(',').map((s) => s.trim()).filter(Boolean);
  const projects = Array.isArray(b.projects) ? b.projects : b.projects ? [b.projects] : [];
  const rawText = [
    fullName,
    b.professional_summary || '',
    `Skills: ${skills.join(', ')}`,
    `Education: ${b.degree || ''} ${b.college_university || ''}`,
    `Projects: ${JSON.stringify(projects)}`,
  ].join('\n');

  const ats = await generateAtsInsights(rawText, { technical_skills: skills, projects, email: b.email, phone: b.phone }, true, user.id);

  const resume = await prisma.resume.create({
    data: {
      userId: user.id,
      originalFilename: String(b.title || `${fullName}_Manual_Resume`),
      fileType: 'manual',
      extractionMethod: 'manual',
      aiConsent: true,
      isConfirmed: true,
      extractedName: fullName,
      extractedEmail: String(b.email || user.email),
      extractedPhone: String(b.phone || ''),
      extractedSkills: skills.join(', '),
      extractedEducation: `${b.degree || ''} ${b.college_university || ''}`.trim(),
      extractedProjects: JSON.stringify(projects),
      rawText,
      resumeScore: Number(ats.overall_score || 60),
      suggestions: Array.isArray(ats.suggestions) ? ats.suggestions.join('\n') : '',
      parsedData: {
        create: {
          fullName,
          email: String(b.email || user.email),
          phone: String(b.phone || ''),
          location: String(b.location || ''),
          professionalSummary: String(b.professional_summary || ''),
          collegeUniversity: String(b.college_university || ''),
          degree: String(b.degree || ''),
          graduationYear: String(b.graduation_year || ''),
          technicalSkills: skills,
          projects,
          workExperience: Array.isArray(b.work_experience) ? b.work_experience : [],
          atsAnalysis: ats,
          structuredJson: b,
        },
      },
    },
    include: { parsedData: true },
  });

  await indexResumeForRag(resume, user, resume.parsedData);
  const ragStats = await getRagStatsForResume(resume.id);
  return c.json(serializeResume(resume, ragStats), 201);
});

resumeRoutes.post('/parse-jd-file/', requireAuth, async (c) => {
  const form = await c.req.parseBody();
  const file = (form['file'] || form['jd_file']) as File | undefined;
  if (!(file instanceof File)) {
    return c.json({ detail: 'JD file is required.' }, 400);
  }
  const lower = file.name.toLowerCase();
  const buf = Buffer.from(await file.arrayBuffer());
  const fileType: 'pdf' | 'docx' | 'txt' = lower.endsWith('.docx') ? 'docx' : lower.endsWith('.txt') ? 'txt' : 'pdf';
  const { text } = await extractTextFromFile(buf, fileType);
  return c.json({ filename: file.name, text });
});

resumeRoutes.get('/my-resumes/', requireAuth, async (c) => {
  const user = c.get('user');
  const rows = await prisma.resume.findMany({
    where: { userId: user.id },
    include: { parsedData: true },
    orderBy: { uploadedAt: 'desc' },
  });
  const statsList = await Promise.all(rows.map((r) => getRagStatsForResume(r.id)));
  return c.json(rows.map((r, idx) => serializeResume(r, statsList[idx])));
});

resumeRoutes.get('/latest/', requireAuth, async (c) => {
  const user = c.get('user');
  const latest = await prisma.resume.findFirst({
    where: { userId: user.id },
    include: { parsedData: true },
    orderBy: { uploadedAt: 'desc' },
  });
  if (!latest) return c.json({ detail: 'No resume uploaded yet.' }, 404);
  return c.json(serializeResume(latest, await getRagStatsForResume(latest.id)));
});

resumeRoutes.get('/:resumeId/', requireAuth, async (c) => {
  const user = c.get('user');
  const resume = await prisma.resume.findFirst({
    where: { id: Number(c.req.param('resumeId')), userId: user.id },
    include: { parsedData: true },
  });
  if (!resume) return c.json({ detail: 'Resume not found.' }, 404);
  return c.json(serializeResume(resume, await getRagStatsForResume(resume.id)));
});

resumeRoutes.patch('/:resumeId/', requireAuth, async (c) => {
  const user = c.get('user');
  const resumeId = Number(c.req.param('resumeId'));
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const existing = await prisma.resume.findFirst({ where: { id: resumeId, userId: user.id } });
  if (!existing) return c.json({ detail: 'Resume not found.' }, 404);

  const updated = await prisma.resume.update({
    where: { id: resumeId },
    data: {
      ...(b.original_filename !== undefined ? { originalFilename: String(b.original_filename) } : {}),
      ...(b.ai_consent !== undefined ? { aiConsent: Boolean(b.ai_consent) } : {}),
    },
    include: { parsedData: true },
  });
  return c.json(serializeResume(updated, await getRagStatsForResume(updated.id)));
});

resumeRoutes.delete('/:resumeId/', requireAuth, async (c) => {
  const user = c.get('user');
  const resumeId = Number(c.req.param('resumeId'));
  const existing = await prisma.resume.findFirst({ where: { id: resumeId, userId: user.id } });
  if (!existing) return c.json({ detail: 'Resume not found.' }, 404);
  if (existing.fileUrl) await deleteStoredFile(existing.fileUrl);
  await deleteResumeVectors(resumeId);
  await prisma.resume.delete({ where: { id: resumeId } });
  return c.json({ deleted: true });
});

const confirmHandler = async (c: Context) => {
  const user = c.get('user');
  const resumeId = Number(c.req.param('resumeId'));
  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const resume = await prisma.resume.findFirst({
    where: { id: resumeId, userId: user.id },
    include: { parsedData: true },
  });
  if (!resume) return c.json({ detail: 'Resume not found.' }, 404);

  const parsed = await prisma.resumeParsedData.upsert({
    where: { resumeId },
    update: {
      ...(b.full_name !== undefined ? { fullName: String(b.full_name) } : {}),
      ...(b.email !== undefined ? { email: String(b.email) } : {}),
      ...(b.phone !== undefined ? { phone: String(b.phone) } : {}),
      ...(b.location !== undefined ? { location: String(b.location) } : {}),
      ...(b.professional_summary !== undefined ? { professionalSummary: String(b.professional_summary) } : {}),
      ...(b.technical_skills !== undefined ? { technicalSkills: b.technical_skills } : {}),
      ...(b.projects !== undefined ? { projects: b.projects } : {}),
      ...(b.work_experience !== undefined ? { workExperience: b.work_experience } : {}),
    },
    create: {
      resumeId,
      fullName: String(b.full_name || ''),
      email: String(b.email || ''),
      phone: String(b.phone || ''),
      technicalSkills: b.technical_skills || [],
      projects: b.projects || [],
    },
  });

  const ats = await generateAtsInsights(resume.rawText, { ...parsed, technical_skills: parsed.technicalSkills, projects: parsed.projects }, resume.aiConsent, user.id);
  await prisma.resumeParsedData.update({ where: { resumeId }, data: { atsAnalysis: ats } });
  const updated = await prisma.resume.update({
    where: { id: resumeId },
    data: {
      isConfirmed: true,
      resumeScore: Number(ats.overall_score || resume.resumeScore),
      suggestions: Array.isArray(ats.suggestions) ? ats.suggestions.join('\n') : resume.suggestions,
    },
    include: { parsedData: true },
  });

  await indexResumeForRag(updated, user, updated.parsedData);
  return c.json(serializeResume(updated, await getRagStatsForResume(updated.id)));
};

resumeRoutes.patch('/:resumeId/confirm/', requireAuth, confirmHandler);
resumeRoutes.put('/:resumeId/confirm/', requireAuth, confirmHandler);

resumeRoutes.post('/:resumeId/analyze/', requireAuth, async (c) => {
  const user = c.get('user');
  const resumeId = Number(c.req.param('resumeId'));
  const resume = await prisma.resume.findFirst({
    where: { id: resumeId, userId: user.id },
    include: { parsedData: true },
  });
  if (!resume) return c.json({ detail: 'Resume not found.' }, 404);

  const ats = await generateAtsInsights(
    resume.rawText,
    {
      technical_skills: resume.parsedData?.technicalSkills || [],
      projects: resume.parsedData?.projects || [],
      email: resume.extractedEmail,
      phone: resume.extractedPhone,
    },
    resume.aiConsent,
    user.id
  );
  if (resume.parsedData) {
    await prisma.resumeParsedData.update({ where: { resumeId }, data: { atsAnalysis: ats } });
  }
  const updated = await prisma.resume.update({
    where: { id: resumeId },
    data: {
      resumeScore: Number(ats.overall_score || 0),
      suggestions: Array.isArray(ats.suggestions) ? ats.suggestions.join('\n') : '',
    },
    include: { parsedData: true },
  });
  return c.json(serializeResume(updated, await getRagStatsForResume(updated.id)));
});

resumeRoutes.post('/:resumeId/compare-jd/', requireAuth, async (c) => {
  const user = c.get('user');
  const resumeId = Number(c.req.param('resumeId'));
  const resume = await prisma.resume.findFirst({
    where: { id: resumeId, userId: user.id },
    include: { parsedData: true },
  });
  if (!resume) return c.json({ detail: 'Resume not found.' }, 404);

  const b = await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>));
  const jdText = String(b.job_description || '').trim();
  const targetRole = String(b.target_role || '').trim();
  if (!jdText) {
    return c.json({ detail: 'job_description is required.' }, 400);
  }

  const ragChunks = await retrieveContext({
    query: `${targetRole} ${jdText.slice(0, 400)}`,
    userId: user.id,
    resumeId,
    includeStudentResume: true,
    includePublicKb: false,
    topK: 5,
    minScore: 0.12,
  });

  const jdAnalysis = await compareResumeWithJD({
    rawText: resume.rawText,
    jobDescription: jdText,
    targetRole,
    aiConsent: resume.aiConsent,
    userId: user.id,
    ragChunksUsed: ragChunks.length,
    ragContextText: ragChunks.map((ch) => ch.text).join('\n'),
  });

  if (resume.parsedData) {
    await prisma.resumeParsedData.update({ where: { resumeId }, data: { jdAnalysis } });
  }
  const updated = await prisma.resume.findUniqueOrThrow({ where: { id: resumeId }, include: { parsedData: true } });
  return c.json({ resume: serializeResume(updated), jd_analysis: jdAnalysis });
});

resumeRoutes.post('/:resumeId/reindex/', requireAuth, async (c) => {
  const user = c.get('user');
  const resumeId = Number(c.req.param('resumeId'));
  const resume = await prisma.resume.findFirst({
    where: { id: resumeId, userId: user.id },
    include: { parsedData: true },
  });
  if (!resume) return c.json({ detail: 'Resume not found.' }, 404);

  await deleteResumeVectors(resumeId);
  const docs = await indexResumeForRag(resume, user, resume.parsedData);
  const chunkCount = docs.reduce((s, d) => s + d.chunkCount, 0);
  return c.json({ reindexed: true, document_count: docs.length, chunk_count: chunkCount });
});

const ragPreviewHandler = async (c: Context) => {
  const user = c.get('user');
  const resumeId = Number(c.req.param('resumeId'));
  const resume = await prisma.resume.findFirst({
    where: { id: resumeId, userId: user.id },
    include: { parsedData: true },
  });
  if (!resume) return c.json({ detail: 'Resume not found.' }, 404);

  const b = c.req.method === 'POST' ? await c.req.json<Record<string, any>>().catch(() => ({} as Record<string, any>)) : {};
  const query = String(b.query || c.req.query('query') || 'projects technical skills experience');

  const storedChunkCount = await prisma.rAGChunk.count({
    where: { document: { resumeId, studentId: user.id } },
  });

  const retrieved = await retrieveContext({
    query,
    userId: user.id,
    resumeId,
    includeStudentResume: true,
    includePublicKb: false,
    topK: 5,
    minScore: 0.1,
  });

  return c.json({
    resume_id: resumeId,
    query,
    stored_chunk_count: storedChunkCount,
    retrieved_chunks: retrieved.map((ch) => ({
      chunk_id: ch.chunkId,
      text: ch.text,
      score: ch.score,
      document_type: ch.documentType,
      source_type: ch.sourceType,
      topic: ch.topic,
      metadata: ch.metadata,
    })),
    resume: serializeResume(resume, await getRagStatsForResume(resumeId)),
  });
};

resumeRoutes.post('/:resumeId/rag-preview/', requireAuth, ragPreviewHandler);
resumeRoutes.get('/:resumeId/rag-preview/', requireAuth, ragPreviewHandler);

const replaceHandler = async (c: Context) => {
  const user = c.get('user');
  const resumeId = Number(c.req.param('resumeId'));
  const existing = await prisma.resume.findFirst({ where: { id: resumeId, userId: user.id } });
  if (!existing) return c.json({ detail: 'Resume not found.' }, 404);

  const form = await c.req.parseBody();
  const file = form['file'];
  if (!(file instanceof File)) return c.json({ detail: 'file is required.' }, 400);
  const aiConsent = String(form['ai_consent'] ?? String(existing.aiConsent)).toLowerCase() !== 'false';
  const buffer = Buffer.from(await file.arrayBuffer());
  const validation = validateResumeFile(file.name, buffer);
  if (validation.error) return c.json({ detail: validation.error }, 400);

  const serialized = await processAndStoreResume({
    user,
    filename: file.name,
    buffer,
    fileType: validation.fileType,
    aiConsent,
    existingResumeId: resumeId,
  });
  return c.json(serialized);
};

resumeRoutes.post('/:resumeId/replace/', requireAuth, replaceHandler);
resumeRoutes.put('/:resumeId/replace/', requireAuth, replaceHandler);

resumeRoutes.get('/:resumeId/download/', requireAuth, async (c) => {
  const user = c.get('user');
  const resume = await prisma.resume.findFirst({
    where: { id: Number(c.req.param('resumeId')), userId: user.id },
  });
  if (!resume) return c.json({ detail: 'Resume not found.' }, 404);
  const buf = await fetchStoredFileBuffer(resume.fileUrl, resume.fileData);
  if (!buf) return c.json({ detail: 'Resume file unavailable.' }, 404);

  const mime =
    resume.fileType === 'docx'
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : 'application/pdf';
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': mime,
      'Content-Disposition': `attachment; filename="${resume.originalFilename || 'resume.pdf'}"`,
    },
  });
});
