import { env } from '../config/env.js';

const LANGUAGE_IDS: Record<string, number> = {
  python: 71,      // Python 3.8.1
  javascript: 63,  // Node.js 12.14.0
  java: 62,        // OpenJDK 13.0.1
  cpp: 54,         // GCC 9.2.0
};

export interface TestCaseInput {
  id: number;
  inputData: string;
  expectedOutput: string;
  isSample: boolean;
  points: number;
}

export interface TestCaseResult {
  test_case_id: number;
  is_sample: boolean;
  passed: boolean;
  status: string;
  stdout: string;
  stderr: string;
  expected_output: string;
  runtime_ms: number;
  memory_kb: number;
  points: number;
}

export async function runJudge0TestCases(params: {
  language: string;
  sourceCode: string;
  testCases: TestCaseInput[];
  timeLimitSeconds?: number;
  memoryLimitKb?: number;
}): Promise<{
  verdict: string;
  passedCases: number;
  totalCases: number;
  score: number;
  runtimeMs: number;
  memoryKb: number;
  resultsDetail: TestCaseResult[];
}> {
  const langId = LANGUAGE_IDS[params.language.toLowerCase()] ?? 71;
  const resultsDetail: TestCaseResult[] = [];
  let passedCases = 0;
  let totalPoints = 0;
  let earnedPoints = 0;
  let maxRuntimeMs = 0;
  let maxMemoryKb = 0;
  let firstNonAcceptedVerdict = 'Accepted';

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (env.JUDGE0_API_KEY) {
    headers['X-RapidAPI-Key'] = env.JUDGE0_API_KEY;
    headers['X-Auth-Token'] = env.JUDGE0_API_KEY;
  }

  for (const tc of params.testCases) {
    totalPoints += tc.points || 1;
    try {
      const res = await fetch(`${env.JUDGE0_API_URL}/submissions?base64_encoded=false&wait=true`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          source_code: params.sourceCode,
          language_id: langId,
          stdin: tc.inputData || '',
          expected_output: tc.expectedOutput || '',
          cpu_time_limit: params.timeLimitSeconds || 2.0,
          memory_limit: params.memoryLimitKb || 262144,
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        resultsDetail.push({
          test_case_id: tc.id,
          is_sample: tc.isSample,
          passed: false,
          status: `Judge0 Error (${res.status})`,
          stdout: '',
          stderr: errText.slice(0, 300),
          expected_output: tc.isSample ? tc.expectedOutput : '[hidden]',
          runtime_ms: 0,
          memory_kb: 0,
          points: 0,
        });
        if (firstNonAcceptedVerdict === 'Accepted') firstNonAcceptedVerdict = 'Runtime Error';
        continue;
      }

      const data = (await res.json()) as {
        status?: { id?: number; description?: string };
        stdout?: string | null;
        stderr?: string | null;
        compile_output?: string | null;
        time?: string | null;
        memory?: number | null;
      };

      const statusDesc = data.status?.description || 'Unknown';
      const stdout = (data.stdout || '').trim();
      const expected = (tc.expectedOutput || '').trim();
      const stderr = (data.stderr || data.compile_output || '').trim();
      const runtimeMs = Math.round(parseFloat(data.time || '0') * 1000);
      const memoryKb = data.memory || 0;

      maxRuntimeMs = Math.max(maxRuntimeMs, runtimeMs);
      maxMemoryKb = Math.max(maxMemoryKb, memoryKb);

      const passed = data.status?.id === 3 || (stdout === expected && !stderr);
      if (passed) {
        passedCases++;
        earnedPoints += tc.points || 1;
      } else if (firstNonAcceptedVerdict === 'Accepted') {
        firstNonAcceptedVerdict = statusDesc;
      }

      resultsDetail.push({
        test_case_id: tc.id,
        is_sample: tc.isSample,
        passed,
        status: passed ? 'Accepted' : statusDesc,
        stdout: tc.isSample ? stdout : passed ? '[hidden]' : stdout.slice(0, 200),
        stderr: stderr.slice(0, 500),
        expected_output: tc.isSample ? expected : '[hidden]',
        runtime_ms: runtimeMs,
        memory_kb: memoryKb,
        points: passed ? tc.points || 1 : 0,
      });
    } catch (err) {
      if (firstNonAcceptedVerdict === 'Accepted') firstNonAcceptedVerdict = 'Execution Error';
      resultsDetail.push({
        test_case_id: tc.id,
        is_sample: tc.isSample,
        passed: false,
        status: 'Execution Error',
        stdout: '',
        stderr: err instanceof Error ? err.message : String(err),
        expected_output: tc.isSample ? tc.expectedOutput : '[hidden]',
        runtime_ms: 0,
        memory_kb: 0,
        points: 0,
      });
    }
  }

  const totalCases = params.testCases.length;
  const score = totalPoints > 0 ? Number(((earnedPoints / totalPoints) * 100).toFixed(2)) : 0;
  const verdict = totalCases > 0 && passedCases === totalCases ? 'Accepted' : firstNonAcceptedVerdict;

  return {
    verdict,
    passedCases,
    totalCases,
    score,
    runtimeMs: maxRuntimeMs,
    memoryKb: maxMemoryKb,
    resultsDetail,
  };
}
