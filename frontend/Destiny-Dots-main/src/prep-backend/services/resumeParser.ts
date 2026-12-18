import { z } from 'zod';
import { callLLMJson } from './llm/index';
import { SECURITY_PREAMBLE, wrapUntrustedData } from './llm/prompts';

export const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5MB

export function validateResumeFile(filename: string, buffer: Buffer): { fileType: 'pdf' | 'docx'; error?: string } {
  if (buffer.length === 0) {
    return { fileType: 'pdf', error: 'Uploaded file is empty.' };
  }
  if (buffer.length > MAX_RESUME_BYTES) {
    return { fileType: 'pdf', error: 'File size exceeds 5 MB limit.' };
  }

  const lower = filename.toLowerCase();
  const isPdfMagic = buffer.slice(0, 4).toString('utf8') === '%PDF';
  const isZipMagic = buffer.slice(0, 2).toString('utf8') === 'PK';

  if (lower.endsWith('.pdf')) {
    if (!isPdfMagic) return { fileType: 'pdf', error: 'Invalid PDF file header.' };
    return { fileType: 'pdf' };
  }
  if (lower.endsWith('.docx')) {
    if (!isZipMagic) return { fileType: 'docx', error: 'Invalid DOCX file header.' };
    return { fileType: 'docx' };
  }
  return { fileType: 'pdf', error: 'Only PDF and DOCX files are supported.' };
}

export async function extractTextFromFile(buffer: Buffer, fileType: 'pdf' | 'docx' | 'txt'): Promise<{ text: string; method: string }> {
  if (fileType === 'txt') {
    return { text: buffer.toString('utf8').trim(), method: 'native' };
  }
  if (fileType === 'docx') {
    const mammoth = (await import('mammoth')).default;
    const res = await mammoth.extractRawText({ buffer });
    return { text: (res.value || '').trim(), method: 'docx' };
  }
  // PDF
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  const data = await parser.getText();
  await parser.destroy().catch(() => {});
  return { text: (data.text || '').trim(), method: 'native' };
}

export function deterministicExtractFromText(rawText: string) {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const emailMatch = rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const phoneMatch = rawText.match(/(?:\+?\d{1,3}[\s-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/);
  const fullName = lines[0] && lines[0].length < 60 && !lines[0].includes('@') ? lines[0] : '';

  const skillKeywords = [
    'Python', 'Java', 'JavaScript', 'TypeScript', 'C++', 'C', 'React', 'Node.js', 'Django',
    'Express', 'Next.js', 'SQL', 'PostgreSQL', 'MongoDB', 'Docker', 'Kubernetes', 'AWS',
    'Git', 'TensorFlow', 'PyTorch', 'Machine Learning', 'REST API', 'HTML', 'CSS', 'Tailwind',
  ];
  const lower = rawText.toLowerCase();
  const matchedSkills = skillKeywords.filter((s) => lower.includes(s.toLowerCase()));

  return {
    full_name: fullName,
    email: emailMatch ? emailMatch[0] : '',
    phone: phoneMatch ? phoneMatch[0] : '',
    location: '',
    professional_summary: lines.slice(1, 4).join(' ').slice(0, 400),
    education: [],
    college_university: '',
    degree: '',
    graduation_year: '',
    technical_skills: matchedSkills,
    programming_languages: matchedSkills.filter((s) => ['Python', 'Java', 'JavaScript', 'TypeScript', 'C++', 'C', 'SQL'].includes(s)),
    frameworks: matchedSkills.filter((s) => ['React', 'Node.js', 'Django', 'Express', 'Next.js', 'Tailwind', 'TensorFlow', 'PyTorch'].includes(s)),
    technologies: matchedSkills.filter((s) => ['PostgreSQL', 'MongoDB', 'Docker', 'Kubernetes', 'AWS', 'Git', 'REST API'].includes(s)),
    projects: [],
    work_experience: [],
    internships: [],
    certifications: [],
    achievements: [],
    positions_of_responsibility: [],
  };
}

const StructuredResumeSchema = z.object({
  full_name: z.string().default(''),
  email: z.string().default(''),
  phone: z.string().default(''),
  location: z.string().default(''),
  professional_summary: z.string().default(''),
  college_university: z.string().default(''),
  degree: z.string().default(''),
  graduation_year: z.string().default(''),
  technical_skills: z.array(z.string()).default([]),
  programming_languages: z.array(z.string()).default([]),
  frameworks: z.array(z.string()).default([]),
  technologies: z.array(z.string()).default([]),
  projects: z.array(z.any()).default([]),
  work_experience: z.array(z.any()).default([]),
  internships: z.array(z.any()).default([]),
  certifications: z.array(z.string()).default([]),
  achievements: z.array(z.string()).default([]),
  positions_of_responsibility: z.array(z.string()).default([]),
});

export async function extractStructuredResume(rawText: string, aiConsent: boolean, userId?: number) {
  const fallback = deterministicExtractFromText(rawText);
  if (!aiConsent || !rawText.trim()) return fallback;

  try {
    const res = await callLLMJson({
      systemPrompt:
        `${SECURITY_PREAMBLE}\nExtract structured resume data into JSON with keys: ` +
        `full_name, email, phone, location, professional_summary, college_university, degree, graduation_year, ` +
        `technical_skills (string[]), programming_languages (string[]), frameworks (string[]), technologies (string[]), ` +
        `projects (array of {name, description, tech_stack}), work_experience (array), internships (array), ` +
        `certifications (string[]), achievements (string[]), positions_of_responsibility (string[]).`,
      userPrompt: wrapUntrustedData('untrusted_resume', rawText, 9000),
      schema: StructuredResumeSchema,
      feature: 'resume_extraction',
      userId,
      maxTokens: 1200,
    });
    return {
      ...fallback,
      ...res.data,
      email: res.data.email || fallback.email,
      phone: res.data.phone || fallback.phone,
      full_name: res.data.full_name || fallback.full_name,
    };
  } catch {
    return fallback;
  }
}

const ATSInsightsSchema = z.object({
  overall_score: z.number().min(0).max(100),
  section_completeness: z.number().min(0).max(20).default(14),
  keyword_density: z.number().min(0).max(20).default(14),
  impact_metrics: z.number().min(0).max(20).default(12),
  strengths: z.array(z.string()).default([]),
  missing_items: z.array(z.string()).default([]),
  improvement_suggestions: z.array(z.string()).default([]),
  preferred_jobs: z
    .array(
      z.union([
        z.string(),
        z.object({
          role_title: z.string(),
          fit_percentage: z.number().min(0).max(100).default(75),
          why_it_fits: z.string().default(''),
          missing_for_role: z.array(z.string()).default([]),
        }),
      ])
    )
    .default([]),
  industry_trends_to_learn: z
    .array(
      z.union([
        z.string(),
        z.object({
          skill: z.string(),
          why_trending: z.string().default(''),
          how_to_start: z.string().default(''),
        }),
      ])
    )
    .default([]),
  must_have_in_resume: z
    .array(
      z.union([
        z.string(),
        z.object({
          requirement: z.string(),
          reason: z.string().default(''),
          example: z.string().default(''),
        }),
      ])
    )
    .default([]),
});

export function deterministicAtsAnalysis(rawText: string, parsed: Record<string, unknown>) {
  const skills = Array.isArray(parsed.technical_skills) ? parsed.technical_skills : [];
  const projects = Array.isArray(parsed.projects) ? parsed.projects : [];
  const hasMetrics = /\d+%|\d+x|\$\d+|\d+\+/i.test(rawText);
  let score = 45;
  if (parsed.email) score += 8;
  if (parsed.phone) score += 7;
  if (skills.length >= 4) score += 15;
  if (projects.length >= 1) score += 12;
  if (hasMetrics) score += 10;
  score = Math.min(96, score);

  const missingItems: string[] = [];
  if (!hasMetrics) missingItems.push('Quantified impact metrics (percentages, latency/cost reductions, user scale).');
  if (projects.length === 0) missingItems.push('Detailed technical projects with architecture & outcomes.');
  if (!/github|linkedin|portfolio/i.test(rawText)) missingItems.push('Clickable GitHub, LinkedIn, or live portfolio links.');

  const improvements: string[] = [];
  if (!hasMetrics) improvements.push('Add measurable impact metrics (e.g., improved latency by 30%, served 5k users).');
  if (skills.length < 5) improvements.push('List more specific technical skills, frameworks, and tools.');
  improvements.push('Tailor project bullets with strong action verbs and system architecture trade-offs.');

  const secScore = Math.min(20, Math.max(8, Math.round((score + 5) / 5)));
  const kwScore = Math.min(20, Math.max(6, Math.round((skills.length * 10 + 30) / 5)));
  const impScore = hasMetrics ? 16 : 9;

  return {
    ats_score: score,
    overall_score: score,
    section_completeness: secScore,
    keyword_density: kwScore,
    impact_metrics: impScore,
    breakdown: {
      section_completeness: secScore,
      keyword_density: kwScore,
      impact_metrics: impScore,
    },
    strengths: [
      skills.length ? `Includes ${skills.length} identifiable technical skills.` : 'Clear basic resume structure.',
    ],
    missing_items: missingItems,
    missing_sections: missingItems,
    improvement_suggestions: improvements,
    suggestions: improvements,
    preferred_jobs: [
      {
        role_title: 'Software Engineer',
        fit_percentage: Math.min(90, score + 10),
        why_it_fits: 'Matches your core programming languages and problem-solving background.',
        missing_for_role: ['Quantified system performance metrics', 'Automated unit/integration tests', 'CI/CD deployment links'],
      },
      {
        role_title: 'Full Stack Developer',
        fit_percentage: Math.min(85, score + 5),
        why_it_fits: 'Aligns with your web development and database skills.',
        missing_for_role: ['TypeScript / React production project', 'REST API with JWT auth', 'Docker containerization'],
      },
      {
        role_title: 'Junior Backend Developer',
        fit_percentage: Math.min(85, score + 6),
        why_it_fits: 'Fits your server-side scripting and database experience.',
        missing_for_role: ['SQL/PostgreSQL query optimization', 'API rate limiting & caching', 'Cloud hosting URL'],
      },
    ],
    industry_trends_to_learn: [
      {
        skill: 'TypeScript & Next.js / React 19',
        why_trending: 'Standard stack for modern full-stack product engineering.',
        how_to_start: 'Migrate one existing web project to TypeScript and deploy on Vercel.',
      },
      {
        skill: 'AI / LLM Engineering (RAG & Structured Outputs)',
        why_trending: 'High hiring demand for engineers who can integrate LLMs reliably with vector search.',
        how_to_start: 'Build a document Q&A or interview assistant using Groq/OpenAI + Postgres pgvector.',
      },
      {
        skill: 'Docker, CI/CD & Cloud Serverless Deployment',
        why_trending: 'Companies expect freshers to know how code ships to production.',
        how_to_start: 'Add a Dockerfile and GitHub Actions test workflow to your top repository.',
      },
    ],
    must_have_in_resume: [
      {
        requirement: 'Clickable GitHub, LinkedIn & Live Project Links (https://)',
        reason: 'Recruiters verify code quality and deployed demos within 15 seconds.',
        example: 'https://github.com/username/project-name | Live Demo',
      },
      {
        requirement: '2â€“3 Projects with Architecture & Measurable Impact',
        reason: 'Shows real engineering ownership rather than tutorial clones.',
        example: 'Built REST API with JWT & PostgreSQL caching, reducing response time by 35%.',
      },
      {
        requirement: 'Categorized Technical Skills Section',
        reason: 'ATS scanners match exact keywords across Languages, Frameworks, Databases, and Cloud.',
        example: 'Languages: Python, TypeScript | Frameworks: React, Node.js | DB: PostgreSQL, MongoDB',
      },
    ],
  };
}

export async function generateAtsInsights(rawText: string, parsed: Record<string, unknown>, aiConsent: boolean, userId?: number) {
  const fallback = deterministicAtsAnalysis(rawText, parsed);
  if (!aiConsent || !rawText.trim()) return fallback;

  try {
    const res = await callLLMJson({
      systemPrompt:
        `${SECURITY_PREAMBLE}\nEvaluate this resume thoroughly for ATS readiness and current 2025-2026 tech industry alignment. Return JSON with:\n` +
        `- overall_score (0-100)\n` +
        `- section_completeness (0-20), keyword_density (0-20), impact_metrics (0-20) â€” EACH strictly out of 20\n` +
        `- strengths (5-6 specific verified strengths from the resume)\n` +
        `- missing_items (5-7 specific missing items, gaps, links, or metrics)\n` +
        `- improvement_suggestions (5-7 actionable, concrete improvements with examples)\n` +
        `- preferred_jobs: 3-4 objects [{role_title, fit_percentage (0-100), why_it_fits, missing_for_role (string[] of 2-4 specific skills/items missing for that exact job)}]\n` +
        `- industry_trends_to_learn: 3-4 objects [{skill, why_trending, how_to_start}]\n` +
        `- must_have_in_resume: 3-4 objects [{requirement, reason, example}].`,
      userPrompt: wrapUntrustedData('untrusted_resume', rawText, 7000),
      schema: ATSInsightsSchema,
      feature: 'resume_ats',
      userId,
      maxTokens: 1800,
    });
    const sec = Math.min(20, Math.max(0, Math.round(res.data.section_completeness ?? 14)));
    const kw = Math.min(20, Math.max(0, Math.round(res.data.keyword_density ?? 14)));
    const imp = Math.min(20, Math.max(0, Math.round(res.data.impact_metrics ?? 12)));
    return {
      ...res.data,
      ats_score: res.data.overall_score,
      section_completeness: sec,
      keyword_density: kw,
      impact_metrics: imp,
      breakdown: {
        section_completeness: sec,
        keyword_density: kw,
        impact_metrics: imp,
      },
      missing_items: res.data.missing_items?.length ? res.data.missing_items : fallback.missing_items,
      missing_sections: res.data.missing_items?.length ? res.data.missing_items : fallback.missing_items,
      improvement_suggestions: res.data.improvement_suggestions?.length
        ? res.data.improvement_suggestions
        : fallback.improvement_suggestions,
      suggestions: res.data.improvement_suggestions?.length
        ? res.data.improvement_suggestions
        : fallback.improvement_suggestions,
      preferred_jobs: res.data.preferred_jobs?.length ? res.data.preferred_jobs : fallback.preferred_jobs,
      industry_trends_to_learn: res.data.industry_trends_to_learn?.length
        ? res.data.industry_trends_to_learn
        : fallback.industry_trends_to_learn,
      must_have_in_resume: res.data.must_have_in_resume?.length
        ? res.data.must_have_in_resume
        : fallback.must_have_in_resume,
    };
  } catch {
    return fallback;
  }
}

const JDCompareSchema = z.object({
  match_percentage: z.number().min(0).max(100),
  target_role_title: z.string().default('Target Job Match'),
  readiness_label: z.string().default('Moderate Fit'),
  plain_english_summary: z.string().default(''),
  matched_skills: z.array(z.string()).default([]),
  matched_experience_highlights: z.array(z.string()).default([]),
  missing_must_have_skills: z.array(z.string()).default([]),
  missing_good_to_have_skills: z.array(z.string()).default([]),
  what_you_still_require: z.array(z.string()).default([]),
  skills_to_upgrade: z
    .array(
      z.object({
        skill_name: z.string(),
        current_level: z.string().default('Missing'),
        estimated_time: z.string().default('1 week'),
        priority: z.string().default('High'),
        simple_explanation: z.string().default(''),
        what_you_still_need: z.string().default(''),
        how_to_learn_steps: z.array(z.string()).default([]),
      })
    )
    .default([]),
  adaptable_jobs: z
    .array(
      z.object({
        role_title: z.string(),
        fit_percentage: z.number().min(0).max(100).default(70),
        reason: z.string().default(''),
        skills_matched: z.array(z.string()).default([]),
        skills_to_add: z.array(z.string()).default([]),
      })
    )
    .default([]),
  resume_action_tips: z.array(z.string()).default([]),
});

export async function compareResumeWithJD(params: {
  rawText: string;
  jobDescription: string;
  targetRole?: string;
  aiConsent: boolean;
  userId?: number;
  ragChunksUsed?: number;
  ragContextText?: string;
}) {
  const resumeTokens = new Set((params.rawText.toLowerCase().match(/[a-z0-9_+#.-]{3,}/g) || []));
  const jdTokens = Array.from(new Set(params.jobDescription.toLowerCase().match(/[a-z0-9_+#.-]{3,}/g) || [])).slice(0, 60);
  const matched = jdTokens.filter((t) => resumeTokens.has(t)).slice(0, 12);
  const missing = jdTokens.filter((t) => !resumeTokens.has(t)).slice(0, 8);
  const fallbackScore = jdTokens.length > 0 ? Math.min(95, Math.max(25, Math.round((matched.length / Math.min(jdTokens.length, 20)) * 100))) : 50;

  const fallback = {
    match_percentage: fallbackScore,
    target_role_title: params.targetRole || 'Target Job Match',
    readiness_label: fallbackScore >= 75 ? 'Strong Fit' : fallbackScore >= 50 ? 'Moderate Fit' : 'Needs Upskilling',
    plain_english_summary: `Your resume matches ${fallbackScore}% of the key requirements for ${params.targetRole || 'this role'}.`,
    ai_mode: 'local',
    rag_chunks_used: params.ragChunksUsed ?? 0,
    matched_skills: matched,
    matched_experience_highlights: [],
    missing_must_have_skills: missing.slice(0, 4),
    missing_good_to_have_skills: missing.slice(4, 8),
    what_you_still_require: missing.slice(0, 4).map((m) => `Gain hands-on experience and add a project demonstrating ${m}.`),
    skills_to_upgrade: [],
    adaptable_jobs: [],
    resume_action_tips: ['Mirror key technical terms from the JD in your Skills and Projects sections.'],
  };

  if (!params.aiConsent) return fallback;

  try {
    const res = await callLLMJson({
      systemPrompt:
        `${SECURITY_PREAMBLE}\nCompare the candidate resume (and retrieved RAG chunks) against the job description for "${params.targetRole || 'Target Role'}".\n` +
        `Return JSON with:\n` +
        `- match_percentage (0-100)\n` +
        `- target_role_title (string), readiness_label ("Strong Fit"|"Moderate Fit"|"Developing Fit"), plain_english_summary (string)\n` +
        `- matched_skills (string[]), matched_experience_highlights (string[])\n` +
        `- missing_must_have_skills (string[]), missing_good_to_have_skills (string[]), what_you_still_require (string[])\n` +
        `- skills_to_upgrade: [{skill_name, current_level, estimated_time, priority, simple_explanation, what_you_still_need, how_to_learn_steps (string[])}]\n` +
        `- adaptable_jobs: [{role_title, fit_percentage, reason, skills_matched (string[]), skills_to_add (string[])}]\n` +
        `- resume_action_tips (string[]).`,
      userPrompt:
        `${wrapUntrustedData('untrusted_resume', params.rawText, 4500)}\n\n` +
        (params.ragContextText ? `${wrapUntrustedData('untrusted_context', params.ragContextText, 2000)}\n\n` : '') +
        `${wrapUntrustedData('untrusted_job_description', params.jobDescription, 3500)}`,
      schema: JDCompareSchema,
      feature: 'resume_jd_comparison',
      userId: params.userId,
      maxTokens: 1200,
    });
    return {
      ...res.data,
      ai_mode: 'groq',
      rag_chunks_used: params.ragChunksUsed ?? 0,
    };
  } catch {
    return fallback;
  }
}
