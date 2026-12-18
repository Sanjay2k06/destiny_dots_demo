import crypto from 'node:crypto';
import { prisma } from '../../db/prisma';
import { env } from '../../config/env';
import { embedTexts } from './embeddings';

export function cleanText(text: string): string {
  if (!text) return '';
  return text
    .replace(/\x00/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function chunkText(text: string, chunkSize = 500, overlap = 80): string[] {
  const cleaned = cleanText(text);
  if (!cleaned) return [];
  if (cleaned.length <= chunkSize) return [cleaned];

  const chunks: string[] = [];
  let start = 0;
  const len = cleaned.length;

  while (start < len) {
    let end = Math.min(start + chunkSize, len);
    if (end < len) {
      const half = start + Math.floor(chunkSize / 2);
      const boundary = Math.max(
        cleaned.lastIndexOf('\n', end),
        cleaned.lastIndexOf('. ', end),
        cleaned.lastIndexOf(' ', end)
      );
      if (boundary > half) {
        end = boundary + 1;
      }
    }
    const chunk = cleaned.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= len) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

export function computeHash(text: string): string {
  return crypto.createHash('sha256').update(cleanText(text), 'utf8').digest('hex');
}

export interface IndexDocumentParams {
  title: string;
  content: string;
  documentType: string;
  sourceType?: string;
  sourceRefId?: string;
  studentId?: number | null;
  resumeId?: number | null;
  company?: string;
  role?: string;
  topic?: string;
  forceReindex?: boolean;
}

export async function indexDocument(params: IndexDocumentParams) {
  const cleaned = cleanText(params.content);
  const contentHash = computeHash(cleaned);
  const sourceType = params.sourceType || 'platform';
  const sourceRefId = String(params.sourceRefId || '');
  const embeddingModel = env.EMBEDDING_MODEL;

  let doc = await prisma.rAGDocument.findFirst({
    where: {
      documentType: params.documentType,
      sourceType,
      sourceRefId,
      studentId: params.studentId ?? null,
    },
  });

  if (doc && !params.forceReindex && doc.contentHash === contentHash && doc.status === 'indexed') {
    return doc;
  }

  if (!doc) {
    doc = await prisma.rAGDocument.create({
      data: {
        title: params.title.slice(0, 255),
        documentType: params.documentType,
        sourceType,
        sourceRefId,
        studentId: params.studentId ?? null,
        resumeId: params.resumeId ?? null,
        company: params.company || '',
        role: params.role || '',
        topic: (params.topic || '').slice(0, 120),
        contentHash,
        embeddingModel,
        status: 'pending',
      },
    });
  } else {
    doc = await prisma.rAGDocument.update({
      where: { id: doc.id },
      data: {
        title: params.title.slice(0, 255),
        resumeId: params.resumeId ?? doc.resumeId,
        company: params.company ?? doc.company,
        role: params.role ?? doc.role,
        topic: (params.topic || doc.topic).slice(0, 120),
        contentHash,
        embeddingModel,
        status: 'pending',
        errorMessage: '',
      },
    });
  }

  try {
    await prisma.rAGChunk.deleteMany({ where: { documentId: doc.id } });

    const chunks = chunkText(cleaned);
    if (chunks.length === 0) {
      return await prisma.rAGDocument.update({
        where: { id: doc.id },
        data: { chunkCount: 0, status: 'indexed', indexedAt: new Date() },
      });
    }

    const embeddings = await embedTexts(chunks);
    const isPublic = params.studentId == null;
    const nowIso = new Date().toISOString();

    await prisma.rAGChunk.createMany({
      data: chunks.map((text, idx) => ({
        documentId: doc!.id,
        chromaId: `doc_${doc!.id}_chunk_${idx}_${crypto.randomBytes(4).toString('hex')}`,
        chunkIndex: idx,
        text,
        metadata: {
          document_id: doc!.id,
          document_type: params.documentType,
          source_type: sourceType,
          student_id: params.studentId != null ? String(params.studentId) : '',
          resume_id: params.resumeId != null ? String(params.resumeId) : '',
          company: params.company || '',
          role: params.role || '',
          topic: params.topic || '',
          is_public: isPublic,
          created_at: nowIso,
        },
        embedding: embeddings[idx] || [],
      })),
    });

    return await prisma.rAGDocument.update({
      where: { id: doc.id },
      data: {
        chunkCount: chunks.length,
        status: 'indexed',
        indexedAt: new Date(),
      },
    });
  } catch (err) {
    console.error('RAG indexing failed for document', doc.id, err);
    return await prisma.rAGDocument.update({
      where: { id: doc.id },
      data: {
        status: 'failed',
        errorMessage: (err instanceof Error ? err.message : String(err)).slice(0, 500),
      },
    });
  }
}

export async function deleteResumeVectors(resumeId: number) {
  await prisma.rAGDocument.deleteMany({ where: { resumeId } });
}

export async function indexResumeForRag(
  resume: {
    id: number;
    userId: number;
    rawText: string;
    extractedSkills: string;
    extractedProjects: string;
  },
  user: { id: number; username: string },
  parsedData?: {
    professionalSummary?: string;
    education?: unknown;
    workExperience?: unknown;
    internships?: unknown;
    certifications?: unknown;
    achievements?: unknown;
    positionsOfResponsibility?: unknown;
    projects?: unknown;
    technicalSkills?: unknown;
    programmingLanguages?: unknown;
    frameworks?: unknown;
    technologies?: unknown;
  } | null
) {
  const tasks: Array<Promise<Awaited<ReturnType<typeof indexDocument>>>> = [];

  // 1. Core resume overview
  const parts: string[] = [];
  if (parsedData) {
    if (parsedData.professionalSummary) parts.push(`Professional Summary: ${parsedData.professionalSummary}`);
    if (parsedData.education && JSON.stringify(parsedData.education) !== '[]')
      parts.push(`Education: ${JSON.stringify(parsedData.education)}`);
    if (parsedData.workExperience && JSON.stringify(parsedData.workExperience) !== '[]')
      parts.push(`Work Experience: ${JSON.stringify(parsedData.workExperience)}`);
    if (parsedData.internships && JSON.stringify(parsedData.internships) !== '[]')
      parts.push(`Internships: ${JSON.stringify(parsedData.internships)}`);
    if (parsedData.certifications && JSON.stringify(parsedData.certifications) !== '[]')
      parts.push(`Certifications: ${JSON.stringify(parsedData.certifications)}`);
    if (parsedData.achievements && JSON.stringify(parsedData.achievements) !== '[]')
      parts.push(`Achievements & Hackathons: ${JSON.stringify(parsedData.achievements)}`);
    if (parsedData.positionsOfResponsibility && JSON.stringify(parsedData.positionsOfResponsibility) !== '[]')
      parts.push(`Positions of Responsibility: ${JSON.stringify(parsedData.positionsOfResponsibility)}`);
  }
  const resumeOverview = parts.join('\n\n') || resume.rawText;
  if (resumeOverview.trim()) {
    tasks.push(
      indexDocument({
        title: `Resume Overview - ${user.username}`,
        content: resumeOverview,
        documentType: 'resume',
        sourceType: 'student_resume',
        sourceRefId: `resume:${resume.id}`,
        studentId: user.id,
        resumeId: resume.id,
        topic: 'resume_overview',
        forceReindex: true,
      })
    );
  }

  // 2. Projects
  let projectsText = '';
  if (parsedData?.projects && JSON.stringify(parsedData.projects) !== '[]') {
    projectsText = `Student Projects:\n${typeof parsedData.projects === 'string' ? parsedData.projects : JSON.stringify(parsedData.projects)}`;
  } else if (resume.extractedProjects) {
    projectsText = `Student Projects:\n${resume.extractedProjects}`;
  }
  if (projectsText.strip ? projectsText.trim() : projectsText.trim()) {
    tasks.push(
      indexDocument({
        title: `Projects - ${user.username}`,
        content: projectsText,
        documentType: 'student_project',
        sourceType: 'student_resume',
        sourceRefId: `resume:${resume.id}:projects`,
        studentId: user.id,
        resumeId: resume.id,
        topic: 'projects',
        forceReindex: true,
      })
    );
  }

  // 3. Skills
  const skillParts: string[] = [];
  if (parsedData?.technicalSkills && JSON.stringify(parsedData.technicalSkills) !== '[]')
    skillParts.push(`Technical Skills: ${JSON.stringify(parsedData.technicalSkills)}`);
  if (parsedData?.programmingLanguages && JSON.stringify(parsedData.programmingLanguages) !== '[]')
    skillParts.push(`Programming Languages: ${JSON.stringify(parsedData.programmingLanguages)}`);
  if (parsedData?.frameworks && JSON.stringify(parsedData.frameworks) !== '[]')
    skillParts.push(`Frameworks: ${JSON.stringify(parsedData.frameworks)}`);
  if (parsedData?.technologies && JSON.stringify(parsedData.technologies) !== '[]')
    skillParts.push(`Technologies: ${JSON.stringify(parsedData.technologies)}`);
  if (skillParts.length === 0 && resume.extractedSkills) {
    skillParts.push(`Skills: ${resume.extractedSkills}`);
  }
  if (skillParts.length > 0) {
    tasks.push(
      indexDocument({
        title: `Skills - ${user.username}`,
        content: skillParts.join('\n'),
        documentType: 'student_skill',
        sourceType: 'student_resume',
        sourceRefId: `resume:${resume.id}:skills`,
        studentId: user.id,
        resumeId: resume.id,
        topic: 'skills',
        forceReindex: true,
      })
    );
  }

  return Promise.all(tasks);
}
