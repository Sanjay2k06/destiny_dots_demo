if (!process.env.DATABASE_URL) {
  try {
    process.loadEnvFile('.env');
  } catch {
    // .env optional
  }
}

import { prisma } from '../src/db/prisma.js';

interface GeneratedQ {
  section: 'quantitative' | 'logical' | 'verbal' | 'data_interpretation';
  topic: string;
  difficulty: 'easy' | 'medium' | 'hard';
  text: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  supportingData: Record<string, unknown>;
}

const COMPANIES = ['Google', 'Amazon', 'Microsoft', 'TCS / Infosys', 'Startup / Product'];
const ROLES = [
  'Software Engineer',
  'Full Stack Developer',
  'AI / ML Engineer',
  'Data Analyst',
  'Embedded / IoT Engineer',
];

function tagMeta(idx: number, difficulty: 'easy' | 'medium' | 'hard') {
  const level = difficulty === 'easy' ? 'Level 1' : difficulty === 'medium' ? 'Level 2' : 'Level 3';
  return {
    level,
    company: COMPANIES[idx % COMPANIES.length],
    role: ROLES[idx % ROLES.length],
  };
}

function rotateOptions(
  correctVal: string,
  wrong1: string,
  wrong2: string,
  wrong3: string,
  idx: number
): { optionA: string; optionB: string; optionC: string; optionD: string; correctOption: 'A' | 'B' | 'C' | 'D' } {
  const slots: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
  const correctPos = idx % 4;
  const wrongs = [wrong1, wrong2, wrong3];
  const arr = new Array<string>(4);
  let wi = 0;
  for (let i = 0; i < 4; i++) {
    arr[i] = i === correctPos ? correctVal : wrongs[wi++];
  }
  return {
    optionA: arr[0],
    optionB: arr[1],
    optionC: arr[2],
    optionD: arr[3],
    correctOption: slots[correctPos],
  };
}

function generateQuantitative(count: number): GeneratedQ[] {
  const out: GeneratedQ[] = [];
  for (let i = 0; i < count; i++) {
    const difficulty: 'easy' | 'medium' | 'hard' = i < 84 ? 'easy' : i < 167 ? 'medium' : 'hard';
    const meta = tagMeta(i, difficulty);

    if (difficulty === 'easy') {
      const variant = i % 3;
      if (variant === 0) {
        const base = 200 + (i % 20) * 50;
        const pct = 10 + (i % 7) * 5;
        const ans = (base * pct) / 100;
        const opts = rotateOptions(`${ans}`, `${ans + 15}`, `${ans - 10}`, `${ans + 25}`, i);
        out.push({
          section: 'quantitative',
          topic: 'Percentages',
          difficulty,
          text: `[${meta.company} Â· ${meta.role}] What is ${pct}% of ${base}?`,
          ...opts,
          explanation: `${pct}% of ${base} = (${pct} / 100) Ã— ${base} = ${ans}.`,
          supportingData: meta,
        });
      } else if (variant === 1) {
        const cp = 400 + (i % 15) * 40;
        const profitPct = 10 + (i % 5) * 5;
        const sp = cp + (cp * profitPct) / 100;
        const opts = rotateOptions(`$${sp}`, `$${sp + 20}`, `$${sp - 20}`, `$${sp + 45}`, i);
        out.push({
          section: 'quantitative',
          topic: 'Profit & Loss',
          difficulty,
          text: `[${meta.company} Â· ${meta.role}] An item bought for $${cp} is sold at a ${profitPct}% profit. Find the selling price.`,
          ...opts,
          explanation: `SP = ${cp} Ã— (1 + ${profitPct}/100) = $${sp}.`,
          supportingData: meta,
        });
      } else {
        const p = 1000 + (i % 10) * 500;
        const r = 4 + (i % 5) * 2;
        const t = 2 + (i % 3);
        const si = (p * r * t) / 100;
        const opts = rotateOptions(`$${si}`, `$${si + 50}`, `$${si - 40}`, `$${si + 120}`, i);
        out.push({
          section: 'quantitative',
          topic: 'Simple Interest',
          difficulty,
          text: `[${meta.company} Â· ${meta.role}] Find the simple interest on $${p} at ${r}% per annum for ${t} years.`,
          ...opts,
          explanation: `SI = (${p} Ã— ${r} Ã— ${t}) / 100 = $${si}.`,
          supportingData: meta,
        });
      }
    } else if (difficulty === 'medium') {
      const variant = i % 2;
      if (variant === 0) {
        const speed = 40 + (i % 8) * 10;
        const hours = 2 + (i % 4);
        const dist = speed * hours;
        const opts = rotateOptions(`${dist} km`, `${dist + 20} km`, `${dist - 15} km`, `${dist + 40} km`, i);
        out.push({
          section: 'quantitative',
          topic: 'Speed, Time & Distance',
          difficulty,
          text: `[${meta.company} Â· ${meta.role}] A server courier travels at ${speed} km/h for ${hours} hours. What distance does it cover?`,
          ...opts,
          explanation: `Distance = Speed Ã— Time = ${speed} Ã— ${hours} = ${dist} km.`,
          supportingData: meta,
        });
      } else {
        const a = 6 + (i % 6) * 2;
        const b = 12 + (i % 5) * 3;
        const combined = Number(((a * b) / (a + b)).toFixed(2));
        const opts = rotateOptions(
          `${combined} days`,
          `${Number((combined + 1.5).toFixed(2))} days`,
          `${Number((combined + 3).toFixed(2))} days`,
          `${Math.max(1, Number((combined - 1.2).toFixed(2)))} days`,
          i
        );
        out.push({
          section: 'quantitative',
          topic: 'Time & Work',
          difficulty,
          text: `[${meta.company} Â· ${meta.role}] Engineer A finishes a module in ${a} days and Engineer B in ${b} days. Working together, how many days will they take?`,
          ...opts,
          explanation: `Combined time = (${a} Ã— ${b}) / (${a} + ${b}) = ${combined} days.`,
          supportingData: meta,
        });
      }
    } else {
      const n = 5 + (i % 5);
      const r = 2 + (i % 2);
      const fact = (x: number): number => (x <= 1 ? 1 : x * fact(x - 1));
      const comb = fact(n) / (fact(r) * fact(n - r));
      const opts = rotateOptions(`${comb}`, `${comb + 4}`, `${comb * 2}`, `${Math.max(1, comb - 3)}`, i);
      out.push({
        section: 'quantitative',
        topic: 'Permutations & Combinations',
        difficulty,
        text: `[${meta.company} Â· ${meta.role}] In how many ways can a team of ${r} engineers be chosen from ${n} candidates? (Case #${i + 1})`,
        ...opts,
        explanation: `C(${n}, ${r}) = ${n}! / (${r}! Ã— ${n - r}!) = ${comb}.`,
        supportingData: meta,
      });
    }
  }
  return out;
}

function generateLogical(count: number): GeneratedQ[] {
  const out: GeneratedQ[] = [];
  for (let i = 0; i < count; i++) {
    const difficulty: 'easy' | 'medium' | 'hard' = i < 84 ? 'easy' : i < 167 ? 'medium' : 'hard';
    const meta = tagMeta(i, difficulty);

    if (difficulty === 'easy') {
      const start = 2 + (i % 9);
      const step = 3 + (i % 7);
      const seq = [start, start + step, start + 2 * step, start + 3 * step, start + 4 * step];
      const ans = start + 5 * step;
      const opts = rotateOptions(`${ans}`, `${ans + step}`, `${ans - 2}`, `${ans + 4}`, i);
      out.push({
        section: 'logical',
        topic: 'Number Series',
        difficulty,
        text: `[${meta.company} Â· ${meta.role}] Find the next term in the series: ${seq.join(', ')}, ?`,
        ...opts,
        explanation: `Each term increases by ${step}. Next term = ${seq[4]} + ${step} = ${ans}.`,
        supportingData: meta,
      });
    } else if (difficulty === 'medium') {
      const k = 2 + (i % 5);
      const t1 = 1 + (i % 4);
      const seq = [t1, t1 + k, t1 + 3 * k, t1 + 6 * k, t1 + 10 * k];
      const ans = t1 + 15 * k;
      const opts = rotateOptions(`${ans}`, `${ans + k}`, `${ans - k}`, `${ans + 2 * k}`, i);
      out.push({
        section: 'logical',
        topic: 'Pattern Recognition',
        difficulty,
        text: `[${meta.company} Â· ${meta.role}] Identify the missing number: ${seq.join(', ')}, ?`,
        ...opts,
        explanation: `Differences increase by ${k} each step (+${k}, +${2 * k}, +${3 * k}, +${4 * k}, +${5 * k}). Answer = ${ans}.`,
        supportingData: meta,
      });
    } else {
      const total = 15 + (i % 15);
      const leftRank = 4 + (i % 7);
      const rightRank = total - leftRank + 1;
      const opts = rotateOptions(`${rightRank}`, `${rightRank + 1}`, `${rightRank - 1}`, `${rightRank + 2}`, i);
      out.push({
        section: 'logical',
        topic: 'Ranking & Order',
        difficulty,
        text: `[${meta.company} Â· ${meta.role}] In a queue of ${total} candidates, Priya is ${leftRank}th from the front. What is her position from the back?`,
        ...opts,
        explanation: `Position from back = ${total} - ${leftRank} + 1 = ${rightRank}.`,
        supportingData: meta,
      });
    }
  }
  return out;
}

function generateVerbal(count: number): GeneratedQ[] {
  const vocabPairs: Array<[string, string, string, string, string]> = [
    ['PRAGMATIC', 'Practical', 'Idealistic', 'Vague', 'Stubborn'],
    ['RESILIENT', 'Adaptable', 'Fragile', 'Rigid', 'Indifferent'],
    ['CONCISE', 'Brief', 'Verbose', 'Ambiguous', 'Redundant'],
    ['MITIGATE', 'Alleviate', 'Aggravate', 'Ignore', 'Postpone'],
    ['UBIQUITOUS', 'Omnipresent', 'Rare', 'Hidden', 'Temporary'],
    ['ELOQUENT', 'Articulate', 'Hesitant', 'Silent', 'Confused'],
    ['SCRUTINIZE', 'Examine closely', 'Overlook', 'Guess', 'Abandon'],
    ['INNOVATIVE', 'Original', 'Conventional', 'Outdated', 'Repetitive'],
    ['COLLABORATE', 'Cooperate', 'Compete', 'Isolate', 'Disrupt'],
    ['METICULOUS', 'Thorough', 'Careless', 'Hasty', 'Superficial'],
  ];

  const out: GeneratedQ[] = [];
  for (let i = 0; i < count; i++) {
    const difficulty: 'easy' | 'medium' | 'hard' = i < 84 ? 'easy' : i < 167 ? 'medium' : 'hard';
    const meta = tagMeta(i, difficulty);
    const [word, syn, w1, w2, w3] = vocabPairs[i % vocabPairs.length];

    if (difficulty === 'easy') {
      const opts = rotateOptions(syn, w1, w2, w3, i);
      out.push({
        section: 'verbal',
        topic: 'Synonyms',
        difficulty,
        text: `[${meta.company} Â· ${meta.role}] Choose the word closest in meaning to "${word}" (Set #${i + 1}):`,
        ...opts,
        explanation: `"${word}" means "${syn}".`,
        supportingData: meta,
      });
    } else if (difficulty === 'medium') {
      const singularSubjects = ['Each of the microservices', 'Neither of the deployments', 'Every engineer on the squad', 'One of the APIs'];
      const subj = singularSubjects[i % singularSubjects.length];
      const opts = rotateOptions(
        `${subj} is configured properly.`,
        `${subj} are configured properly.`,
        `${subj} were configured properly.`,
        `${subj} have configured properly.`,
        i
      );
      out.push({
        section: 'verbal',
        topic: 'Grammar & Usage',
        difficulty,
        text: `[${meta.company} Â· ${meta.role}] Select the grammatically accurate sentence (Set #${i + 1}):`,
        ...opts,
        explanation: `"${subj}" takes a singular verb ("is").`,
        supportingData: meta,
      });
    } else {
      const pct = 20 + (i % 6) * 5;
      const opts = rotateOptions(
        'Total user traffic remained stable during the measurement window.',
        'The engineering team uses TypeScript.',
        'Competitors launched a different color theme.',
        'The office relocated to another city.',
        i
      );
      out.push({
        section: 'verbal',
        topic: 'Critical Reasoning',
        difficulty,
        text: `[${meta.company} Â· ${meta.role}] After deploying an automated triage bot, support backlog fell by ${pct}%. Which assumption is necessary to credit the bot? (Case #${i + 1})`,
        ...opts,
        explanation: `Without stable incoming traffic, a ${pct}% drop could simply reflect lower usage rather than bot effectiveness.`,
        supportingData: meta,
      });
    }
  }
  return out;
}

function generateDataInterpretation(count: number): GeneratedQ[] {
  const out: GeneratedQ[] = [];
  for (let i = 0; i < count; i++) {
    const difficulty: 'easy' | 'medium' | 'hard' = i < 84 ? 'easy' : i < 167 ? 'medium' : 'hard';
    const meta = tagMeta(i, difficulty);

    const q1 = 100 + (i % 10) * 20;
    const q2 = q1 + 40;
    const q3 = q2 + 40;
    const q4 = q3 + 40;
    const tableData = {
      ...meta,
      title: `Quarterly Metrics (Case #${i + 1})`,
      headers: ['Quarter', 'Users (k)', 'Revenue ($k)'],
      rows: [
        ['Q1', q1, q1 * 2],
        ['Q2', q2, q2 * 2],
        ['Q3', q3, q3 * 2],
        ['Q4', q4, q4 * 2],
      ],
    };

    if (difficulty === 'easy') {
      const avg = (q1 + q2 + q3 + q4) / 4;
      const opts = rotateOptions(`${avg}k`, `${avg + 15}k`, `${avg - 15}k`, `${avg + 30}k`, i);
      out.push({
        section: 'data_interpretation',
        topic: 'Table Averages',
        difficulty,
        text: `[${meta.company} Â· ${meta.role}] Based on the quarterly table (Users: ${q1}k, ${q2}k, ${q3}k, ${q4}k), what is the average quarterly user count?`,
        ...opts,
        explanation: `Average = (${q1} + ${q2} + ${q3} + ${q4}) / 4 = ${avg}k.`,
        supportingData: tableData,
      });
    } else if (difficulty === 'medium') {
      const growthPct = Number((((q2 - q1) / q1) * 100).toFixed(2));
      const opts = rotateOptions(
        `${growthPct}%`,
        `${Number((growthPct + 5).toFixed(2))}%`,
        `${Math.max(1, Number((growthPct - 4).toFixed(2)))}%`,
        `${Number((growthPct + 10).toFixed(2))}%`,
        i
      );
      out.push({
        section: 'data_interpretation',
        topic: 'Percentage Growth',
        difficulty,
        text: `[${meta.company} Â· ${meta.role}] Revenue grew from $${q1 * 2}k in Q1 to $${q2 * 2}k in Q2. What is the percentage growth?`,
        ...opts,
        explanation: `Growth = ((${q2 * 2} - ${q1 * 2}) / ${q1 * 2}) Ã— 100 = ${growthPct}%.`,
        supportingData: tableData,
      });
    } else {
      const totalRev = (q1 + q2 + q3 + q4) * 2;
      const q4Share = Number((((q4 * 2) / totalRev) * 100).toFixed(2));
      const opts = rotateOptions(
        `${q4Share}%`,
        `${Number((q4Share + 3.5).toFixed(2))}%`,
        `${Number((q4Share - 3.5).toFixed(2))}%`,
        `${Number((q4Share + 7).toFixed(2))}%`,
        i
      );
      out.push({
        section: 'data_interpretation',
        topic: 'Revenue Share',
        difficulty,
        text: `[${meta.company} Â· ${meta.role}] What percentage of total annual revenue ($${totalRev}k) was generated in Q4 ($${q4 * 2}k)?`,
        ...opts,
        explanation: `Q4 share = (${q4 * 2} / ${totalRev}) Ã— 100 = ${q4Share}%.`,
        supportingData: tableData,
      });
    }
  }
  return out;
}

async function main() {
  const aptitudeCat = await prisma.testCategory.upsert({
    where: { name: 'aptitude' },
    update: {},
    create: { name: 'aptitude', description: 'APTITUDE assessment category' },
  });

  const allQuestions: GeneratedQ[] = [
    ...generateQuantitative(250),
    ...generateLogical(250),
    ...generateVerbal(250),
    ...generateDataInterpretation(250),
  ];

  await prisma.question.deleteMany({ where: { categoryId: aptitudeCat.id } });

  const batchSize = 200;
  for (let i = 0; i < allQuestions.length; i += batchSize) {
    const slice = allQuestions.slice(i, i + batchSize);
    await prisma.question.createMany({
      data: slice.map((q) => ({
        categoryId: aptitudeCat.id,
        section: q.section,
        topic: q.topic,
        text: q.text,
        optionA: q.optionA,
        optionB: q.optionB,
        optionC: q.optionC,
        optionD: q.optionD,
        correctOption: q.correctOption,
        explanation: q.explanation,
        supportingData: q.supportingData as object,
        difficulty: q.difficulty,
        isActive: true,
      })),
    });
  }

  const finalCount = await prisma.question.count({ where: { categoryId: aptitudeCat.id } });
  console.log(`Seeded ${finalCount} aptitude questions across quantitative, logical, verbal, and data_interpretation!`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

