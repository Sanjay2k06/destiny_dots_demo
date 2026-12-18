import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { callLLMJson } from './llm/index.js';
import { SECURITY_PREAMBLE, wrapUntrustedData } from './llm/prompts.js';
import { retrieveContext } from './rag/retriever.js';

const NextQuestionSchema = z.object({
  question: z.string().min(5),
  stage: z.enum(['warm_up', 'core', 'follow_up', 'closing']).default('core'),
  is_follow_up: z.boolean().default(false),
  difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
  rationale: z.string().default(''),
});

export function determineStage(turnNumber: number, maxQuestions: number): 'warm_up' | 'core' | 'follow_up' | 'closing' {
  if (turnNumber <= 1) return 'warm_up';
  if (turnNumber >= maxQuestions) return 'closing';
  return turnNumber % 2 === 1 ? 'follow_up' : 'core';
}

export async function generateNextQuestion(params: {
  interviewId: number;
  userId: number;
  interviewType: string;
  companyName: string;
  roleTitle: string;
  experienceLevel: string;
  difficulty: string;
  maxQuestions: number;
  turnNumber: number;
  resumeId?: number | null;
  lastAnswerText?: string;
  previousQuestions: string[];
}): Promise<{
  questionText: string;
  stage: string;
  isFollowUp: boolean;
  difficulty: string;
  retrievedContextSummary: string;
  retrievedChunkIds: string[];
}> {
  const stage = determineStage(params.turnNumber, params.maxQuestions);
  const query = [
    params.roleTitle,
    params.companyName,
    params.interviewType,
    params.lastAnswerText ? params.lastAnswerText.slice(0, 300) : '',
  ]
    .filter(Boolean)
    .join(' ');

  const chunks = await retrieveContext({
    query: query || `${params.interviewType} interview questions`,
    userId: params.userId,
    sessionId: params.interviewId,
    resumeId: params.resumeId,
    companyName: params.companyName,
    roleTitle: params.roleTitle,
    topK: 5,
    minScore: 0.18,
  });

  const contextBlock = chunks
    .map((c, idx) => `[${idx + 1}] (${c.documentType}/${c.topic || 'general'}, score=${c.score}): ${c.text}`)
    .join('\n');
  const retrievedChunkIds = chunks.map((c) => c.chunkId);
  const retrievedContextSummary = chunks
    .slice(0, 3)
    .map((c) => `${c.documentType}:${c.topic || 'general'}(${c.score})`)
    .join(', ');

  try {
    const systemPrompt =
      `${SECURITY_PREAMBLE}\n` +
      `You are an expert ${params.interviewType.toUpperCase()} interviewer` +
      `${params.companyName ? ` for ${params.companyName}` : ''}` +
      `${params.roleTitle ? ` hiring for ${params.roleTitle}` : ''} (${params.experienceLevel} level, ${params.difficulty} difficulty).\n` +
      `Current interview stage: ${stage} (question ${params.turnNumber} of ${params.maxQuestions}).\n` +
      `Ask ONE clear, concise, non-repetitive interview question grounded in the candidate's resume/projects or role context when available.\n` +
      `Return JSON: { "question": string, "stage": "${stage}", "is_follow_up": boolean, "difficulty": "easy"|"medium"|"hard", "rationale": string }.`;

    const userPrompt = [
      `Previous questions asked:\n${params.previousQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n') || 'None yet'}`,
      params.lastAnswerText
        ? `Candidate's latest answer:\n${wrapUntrustedData('untrusted_answer', params.lastAnswerText, 2500)}`
        : 'This is the opening question of the interview.',
      contextBlock
        ? `Retrieved RAG Context:\n${wrapUntrustedData('untrusted_context', contextBlock, 3500)}`
        : 'No extra RAG context retrieved.',
    ].join('\n\n');

    const res = await callLLMJson({
      systemPrompt,
      userPrompt,
      schema: NextQuestionSchema,
      feature: `interview_question_${params.interviewType}`,
      userId: params.userId,
      sessionId: params.interviewId,
      maxTokens: 400,
      temperature: 0.4,
    });

    return {
      questionText: res.data.question,
      stage: res.data.stage || stage,
      isFollowUp: res.data.is_follow_up || stage === 'follow_up',
      difficulty: res.data.difficulty || params.difficulty,
      retrievedContextSummary,
      retrievedChunkIds,
    };
  } catch {
    // DB Question Bank fallback -> Static fallback
    const bankQuestions = await prisma.interviewQuestionBank.findMany({
      where: {
        isActive: true,
        interviewType: params.interviewType,
      },
      take: 20,
    });

    const unusedFromBank = bankQuestions.find((q) => !params.previousQuestions.includes(q.text));
    if (unusedFromBank) {
      return {
        questionText: unusedFromBank.text,
        stage,
        isFollowUp: false,
        difficulty: unusedFromBank.difficulty || params.difficulty,
        retrievedContextSummary,
        retrievedChunkIds,
      };
    }

    const fallbackPool =
      params.interviewType === 'hr' || params.interviewType === 'behavioral'
        ? [
            'Tell me about yourself and what motivates you to pursue this role.',
            'Describe a challenging team conflict you resolved and what you learned.',
            'Tell me about a time you took ownership of a difficult problem under a tight deadline.',
            'How do you prioritize tasks when multiple stakeholders have urgent requests?',
            'Where do you see your career growing over the next 2 to 3 years?',
          ]
        : [
            `Walk me through your most impactful project${params.roleTitle ? ` relevant to ${params.roleTitle}` : ''} and its architecture.`,
            'Explain a difficult technical bug you debugged recently and how you isolated the root cause.',
            'How do you design an API or database schema to remain scalable and maintainable under load?',
            'What trade-offs do you consider when choosing between caching, indexing, and async processing?',
            'How do you ensure code quality, testing, and security in your projects?',
          ];

    const fallbackQuestion =
      fallbackPool.find((q) => !params.previousQuestions.includes(q)) ||
      fallbackPool[(params.turnNumber - 1) % fallbackPool.length];

    return {
      questionText: fallbackQuestion,
      stage,
      isFollowUp: false,
      difficulty: params.difficulty,
      retrievedContextSummary,
      retrievedChunkIds,
    };
  }
}
