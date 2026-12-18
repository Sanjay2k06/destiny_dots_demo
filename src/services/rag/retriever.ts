import { prisma } from '../../db/prisma.js';
import { cosineSimilarity, embedQuery } from './embeddings.js';

export interface RetrievedChunk {
  chunkId: string;
  text: string;
  score: number;
  documentType: string;
  sourceType: string;
  topic: string;
  metadata: Record<string, unknown>;
}

function keywordOverlapScore(query: string, text: string): number {
  const qTokens = new Set(query.toLowerCase().match(/[a-z0-9_+#.-]{2,}/g) || []);
  if (qTokens.size === 0) return 0;
  const tTokens = new Set(text.toLowerCase().match(/[a-z0-9_+#.-]{2,}/g) || []);
  let hits = 0;
  for (const t of qTokens) {
    if (tTokens.has(t)) hits++;
  }
  return hits / Math.max(qTokens.size, 1);
}

export async function retrieveContext(params: {
  query: string;
  userId?: number | null;
  sessionId?: number | null;
  resumeId?: number | null;
  companyName?: string;
  roleTitle?: string;
  documentTypes?: string[];
  includeStudentResume?: boolean;
  includePublicKb?: boolean;
  topK?: number;
  minScore?: number;
}): Promise<RetrievedChunk[]> {
  const start = Date.now();
  const query = (params.query || '').trim();
  const topK = params.topK ?? 5;
  const minScore = params.minScore ?? 0.22;
  const includeStudentResume = params.includeStudentResume ?? true;
  const includePublicKb = params.includePublicKb ?? true;

  const filtersUsed = {
    student_id: params.userId ?? null,
    resume_id: params.resumeId ?? null,
    company: params.companyName || null,
    role: params.roleTitle || null,
    document_types: params.documentTypes || [],
    min_score: minScore,
  };

  if (!query) return [];

  try {
    const queryVec = await embedQuery(query);
    const candidates: RetrievedChunk[] = [];

    // 1. Student-private slice (strictly isolated to userId and optional resumeId)
    if (includeStudentResume && params.userId != null) {
      const privateChunks = await prisma.rAGChunk.findMany({
        where: {
          document: {
            studentId: params.userId,
            status: 'indexed',
            ...(params.resumeId ? { resumeId: params.resumeId } : {}),
            ...(params.documentTypes?.length ? { documentType: { in: params.documentTypes } } : {}),
          },
        },
        include: { document: true },
      });

      for (const ch of privateChunks) {
        const cos = cosineSimilarity(queryVec, ch.embedding);
        const kw = keywordOverlapScore(query, ch.text);
        const combined = Number((0.82 * cos + 0.18 * kw).toFixed(4));
        candidates.push({
          chunkId: ch.chromaId,
          text: ch.text,
          score: combined,
          documentType: ch.document.documentType,
          sourceType: ch.document.sourceType,
          topic: ch.document.topic,
          metadata: (ch.metadata as Record<string, unknown>) || {},
        });
      }
    }

    // 2. Public KB slice (studentId == null)
    if (includePublicKb) {
      const publicChunks = await prisma.rAGChunk.findMany({
        where: {
          document: {
            studentId: null,
            status: 'indexed',
            ...(params.documentTypes?.length ? { documentType: { in: params.documentTypes } } : {}),
          },
        },
        include: { document: true },
      });

      for (const ch of publicChunks) {
        // Optional soft filtering by company / role
        if (params.companyName && ch.document.company && ch.document.company.toLowerCase() !== params.companyName.toLowerCase()) {
          continue;
        }
        if (params.roleTitle && ch.document.role && ch.document.role.toLowerCase() !== params.roleTitle.toLowerCase()) {
          continue;
        }
        const cos = cosineSimilarity(queryVec, ch.embedding);
        const kw = keywordOverlapScore(query, ch.text);
        const combined = Number((0.82 * cos + 0.18 * kw).toFixed(4));
        candidates.push({
          chunkId: ch.chromaId,
          text: ch.text,
          score: combined,
          documentType: ch.document.documentType,
          sourceType: ch.document.sourceType,
          topic: ch.document.topic,
          metadata: (ch.metadata as Record<string, unknown>) || {},
        });
      }
    }

    // Deduplicate, threshold, sort
    const seen = new Set<string>();
    const filtered = candidates
      .filter((c) => c.score >= minScore)
      .sort((a, b) => b.score - a.score)
      .filter((c) => {
        if (seen.has(c.chunkId)) return false;
        seen.add(c.chunkId);
        return true;
      })
      .slice(0, topK);

    const latencyMs = Date.now() - start;
    await prisma.rAGRetrievalLog.create({
      data: {
        userId: params.userId ?? null,
        sessionId: params.sessionId ?? null,
        queryText: query.slice(0, 1000),
        filtersUsed,
        retrievedCount: filtered.length,
        topScore: filtered[0]?.score ?? 0,
        chunkIds: filtered.map((c) => c.chunkId),
        latencyMs,
      },
    });

    return filtered;
  } catch (err) {
    const latencyMs = Date.now() - start;
    await prisma.rAGRetrievalLog
      .create({
        data: {
          userId: params.userId ?? null,
          sessionId: params.sessionId ?? null,
          queryText: query.slice(0, 1000),
          filtersUsed,
          retrievedCount: 0,
          topScore: 0,
          chunkIds: [],
          latencyMs,
          errorMessage: (err instanceof Error ? err.message : String(err)).slice(0, 500),
        },
      })
      .catch(() => {});
    return [];
  }
}
