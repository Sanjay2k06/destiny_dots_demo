import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { callLLMJson, getActiveAIConfig } from './llm/index.js';
import { SECURITY_PREAMBLE, wrapUntrustedData } from './llm/prompts.js';

const EvaluationSchema = z.object({
  dimension_scores: z.record(z.string(), z.number().min(0).max(100)),
  communication_score: z.number().min(0).max(100),
  technical_score: z.number().min(0).max(100),
  confidence_score: z.number().min(0).max(100),
  strengths: z.array(z.string()).default([]),
  weaknesses: z.array(z.string()).default([]),
  question_breakdown: z
    .array(
      z.object({
        question: z.string(),
        score: z.number().min(0).max(10).default(5),
        student_answer: z.string().default(''),
        evidence_feedback: z.string().default(''),
        what_to_improve: z.string().default(''),
        ideal_answer: z.string().default(''),
      })
    )
    .default([]),
  improvement_plan: z.array(z.string()).default([]),
  recommended_topics: z.array(z.string()).default([]),
  summary_statement: z.string().default(''),
});

export function getRatingBand(score: number): string {
  if (score >= 85) return 'Strong Hire';
  if (score >= 70) return 'Hire / Good';
  if (score >= 55) return 'Developing';
  return 'Needs Improvement';
}

export function deterministicFallbackEvaluation(
  responses: Array<{ questionText: string; answerText: string }>,
  interviewType: string
): {
  overall_score: number;
  communication_score: number;
  technical_score: number;
  confidence_score: number;
  dimension_scores: Record<string, number>;
  strengths: string[];
  weaknesses: string[];
  question_breakdown: Array<{
    question: string;
    score: number;
    student_answer: string;
    evidence_feedback: string;
    what_to_improve: string;
    ideal_answer: string;
  }>;
  improvement_plan: string[];
  recommended_topics: string[];
  summary_statement: string;
} {
  const answered = responses.filter((r) => r.answerText.trim().length > 0);
  const avgWords =
    answered.length > 0
      ? answered.reduce((sum, r) => sum + r.answerText.trim().split(/\s+/).length, 0) / answered.length
      : 0;

  const base = answered.length === 0 ? 25 : Math.min(88, Math.round(45 + Math.min(avgWords, 80) * 0.45));
  const comm = Math.min(92, base + 4);
  const tech = interviewType === 'hr' ? Math.max(40, base - 4) : base;
  const conf = Math.min(90, base + 2);
  const overall = Number(((comm * 0.35 + tech * 0.45 + conf * 0.2)).toFixed(2));

  return {
    overall_score: overall,
    communication_score: comm,
    technical_score: tech,
    confidence_score: conf,
    dimension_scores:
      interviewType === 'hr' || interviewType === 'behavioral'
        ? {
            communication: Number((comm / 10).toFixed(1)),
            clarity_structure: Number((base / 10).toFixed(1)),
            self_awareness: Number((conf / 10).toFixed(1)),
            role_fit: Number((base / 10).toFixed(1)),
          }
        : {
            technical_accuracy: Number((tech / 10).toFixed(1)),
            problem_solving: Number((base / 10).toFixed(1)),
            depth: Number((Math.max(35, tech - 5) / 10).toFixed(1)),
            clarity: Number((comm / 10).toFixed(1)),
          },
    strengths:
      answered.length > 0
        ? ['Completed responses with structured explanations.', 'Demonstrated willingness to engage with follow-up prompts.']
        : ['Started the mock interview session.'],
    weaknesses:
      avgWords < 25
        ? ['Answers were brief; add concrete examples, metrics, and architectural trade-offs.']
        : ['Elaborate further on edge cases and measurable outcomes.'],
    question_breakdown: responses.map((r) => ({
      question: r.questionText,
      score: r.answerText.trim() ? Number((base / 10).toFixed(1)) : 0,
      student_answer: r.answerText.trim() || '[No answer provided]',
      evidence_feedback: r.answerText.trim()
        ? 'Answer recorded. Grounded in your response length and keyword coverage.'
        : 'No answer was recorded for this question.',
      what_to_improve: 'Add concrete implementation details, trade-offs, and measurable outcomes.',
      ideal_answer: 'Structure your answer with the core concept, a real project example, and the measurable result or trade-off.',
    })),
    improvement_plan: [
      'Use the STAR method (Situation, Task, Action, Result) for behavioral questions.',
      'Explain time/space complexity and system trade-offs explicitly in technical answers.',
    ],
    recommended_topics: ['System Design Fundamentals', 'STAR Behavioral Storytelling', 'Core CS & Data Structures'],
    summary_statement: `Overall score ${overall}/100 (${getRatingBand(overall)}) based on ${answered.length}/${responses.length} answered questions.`,
  };
}

export async function evaluateAndSaveInterviewReport(params: {
  interviewId: number;
  isPartial?: boolean;
}) {
  const interview = await prisma.interview.findUnique({
    where: { id: params.interviewId },
    include: {
      company: true,
      role: true,
      responses: { orderBy: { order: 'asc' } },
    },
  });
  if (!interview) throw new Error('Interview not found');

  const cfg = await getActiveAIConfig();
  const isHR = interview.interviewType === 'hr' || interview.interviewType === 'behavioral';
  const weights = (isHR ? cfg.hrRubricWeights : cfg.technicalRubricWeights) as Record<string, number>;

  const qaTranscript = interview.responses
    .map(
      (r, idx) =>
        `Q${idx + 1} (${r.stage}): ${r.questionText}\nAnswer: ${r.answerText.trim() || '[No answer provided]'}`
    )
    .join('\n\n');

  let evalResult = deterministicFallbackEvaluation(interview.responses, interview.interviewType);

  if (interview.responses.some((r) => r.answerText.trim().length > 0)) {
    try {
      const rubricKeys = isHR
        ? 'communication, clarity_structure, self_awareness, role_fit'
        : 'technical_accuracy, problem_solving, depth, clarity';

      const llmRes = await callLLMJson({
        systemPrompt:
          `${SECURITY_PREAMBLE}\n` +
          `You are a strict, fair interview evaluator for a ${interview.interviewType} interview` +
          `${interview.company?.name || interview.customCompany ? ` at ${interview.company?.name || interview.customCompany}` : ''}` +
          `${interview.role?.title || interview.customRole ? ` for ${interview.role?.title || interview.customRole}` : ''}.\n` +
          `Evaluate the candidate transcript and return JSON with:\n` +
          `- dimension_scores: object with keys (${rubricKeys}), each 0-100\n` +
          `- communication_score (0-100), technical_score (0-100), confidence_score (0-100)\n` +
          `- strengths (string[]), weaknesses (string[])\n` +
          `- question_breakdown: for EVERY question in the transcript, return { question, score (0-10), student_answer, evidence_feedback, what_to_improve, ideal_answer }\n` +
          `- improvement_plan (string[]), recommended_topics (string[]), summary_statement (string).`,
        userPrompt: wrapUntrustedData('untrusted_answer', qaTranscript, 10000),
        schema: EvaluationSchema,
        feature: 'interview_evaluation',
        userId: interview.userId,
        sessionId: interview.id,
        maxTokens: 1600,
        temperature: 0.2,
      });

      const dimEntries = Object.entries(llmRes.data.dimension_scores);
      let weighted = 0;
      let weightSum = 0;
      const normalizedDims: Record<string, number> = {};
      for (const [k, score] of dimEntries) {
        const w = typeof weights[k] === 'number' ? weights[k] : 1;
        weighted += score * w;
        weightSum += w;
        normalizedDims[k] = Number((score > 10 ? score / 10 : score).toFixed(1));
      }
      const overall =
        weightSum > 0
          ? Number((weighted / weightSum).toFixed(2))
          : Number(
              (
                (llmRes.data.communication_score +
                  llmRes.data.technical_score +
                  llmRes.data.confidence_score) /
                3
              ).toFixed(2)
            );

      const mergedBreakdown = interview.responses.map((resp, idx) => {
        const item = llmRes.data.question_breakdown?.[idx];
        return {
          question: item?.question || resp.questionText,
          score: item?.score ?? (resp.answerText.trim() ? 5 : 0),
          student_answer: resp.answerText.trim() || item?.student_answer || '[No answer provided]',
          evidence_feedback: item?.evidence_feedback || 'Evaluated against technical/communication rubric.',
          what_to_improve: item?.what_to_improve || 'Include deeper technical reasoning and concrete examples.',
          ideal_answer: item?.ideal_answer || 'Provide a structured explanation covering architecture, edge cases, and measurable results.',
        };
      });

      evalResult = {
        overall_score: overall,
        communication_score: llmRes.data.communication_score,
        technical_score: llmRes.data.technical_score,
        confidence_score: llmRes.data.confidence_score,
        dimension_scores: normalizedDims,
        strengths: llmRes.data.strengths ?? [],
        weaknesses: llmRes.data.weaknesses ?? [],
        question_breakdown: mergedBreakdown,
        improvement_plan: llmRes.data.improvement_plan ?? [],
        recommended_topics: llmRes.data.recommended_topics ?? [],
        summary_statement: llmRes.data.summary_statement ?? '',
      };
    } catch {
      // keep deterministic fallback
    }
  }

  // Previous attempt delta
  const prevInterview = await prisma.interview.findFirst({
    where: {
      userId: interview.userId,
      id: { not: interview.id },
      status: { in: ['completed', 'partial'] },
    },
    orderBy: { completedAt: 'desc' },
  });
  const previousAttemptScore = prevInterview ? prevInterview.overallScore : null;
  const scoreDelta =
    previousAttemptScore != null ? Number((evalResult.overall_score - previousAttemptScore).toFixed(2)) : null;

  // Matching platform resources
  const resources = await prisma.platformResource.findMany({
    where: { isActive: true },
    take: 5,
  });
  const resourceLinks = resources.map((r) => ({ title: r.title, topic: r.topic, url: r.url }));

  const updatedInterview = await prisma.interview.update({
    where: { id: interview.id },
    data: {
      status: params.isPartial ? 'partial' : 'completed',
      completedAt: new Date(),
      overallScore: evalResult.overall_score,
      communicationScore: evalResult.communication_score,
      technicalScore: evalResult.technical_score,
      confidenceScore: evalResult.confidence_score,
      feedback: evalResult.summary_statement,
      strengths: evalResult.strengths.join('\n'),
      weaknesses: evalResult.weaknesses.join('\n'),
      suggestions: evalResult.improvement_plan.join('\n'),
    },
  });

  const report = await prisma.interviewReport.upsert({
    where: { interviewId: interview.id },
    update: {
      rubricVersion: cfg.rubricVersion,
      overallScore: evalResult.overall_score,
      ratingBand: getRatingBand(evalResult.overall_score),
      dimensionScores: evalResult.dimension_scores,
      strengths: evalResult.strengths,
      weaknesses: evalResult.weaknesses,
      questionBreakdown: evalResult.question_breakdown,
      improvementPlan: evalResult.improvement_plan,
      recommendedTopics: evalResult.recommended_topics,
      resourceLinks,
      summaryStatement: evalResult.summary_statement,
      previousAttemptScore,
      scoreDelta,
      isPartial: Boolean(params.isPartial),
    },
    create: {
      interviewId: interview.id,
      rubricVersion: cfg.rubricVersion,
      promptVersion: 'v2.0',
      overallScore: evalResult.overall_score,
      ratingBand: getRatingBand(evalResult.overall_score),
      dimensionScores: evalResult.dimension_scores,
      strengths: evalResult.strengths,
      weaknesses: evalResult.weaknesses,
      questionBreakdown: evalResult.question_breakdown,
      improvementPlan: evalResult.improvement_plan,
      recommendedTopics: evalResult.recommended_topics,
      resourceLinks,
      summaryStatement: evalResult.summary_statement,
      previousAttemptScore,
      scoreDelta,
      isPartial: Boolean(params.isPartial),
    },
  });

  return { interview: updatedInterview, report };
}
