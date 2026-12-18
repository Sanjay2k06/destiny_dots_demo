if (!process.env.DATABASE_URL) {
  try {
    process.loadEnvFile('.env');
  } catch {
    // .env is optional
  }
}

import bcrypt from 'bcryptjs';
import { prisma } from '../src/db/prisma.js';
import { indexDocument } from '../src/services/rag/ingestion.js';

async function main() {
  console.log('Seeding PostgreSQL database & RAG knowledge base...');

  // 1. Default Admin
  const adminEmail = 'admin@mockprep.local';
  const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!existingAdmin) {
    await prisma.user.create({
      data: {
        username: 'admin',
        email: adminEmail,
        password: await bcrypt.hash('admin123', 10),
        firstName: 'Platform',
        lastName: 'Admin',
        role: 'admin',
        isStaff: true,
        isSuperuser: true,
        profile: { create: {} },
        subscription: {
          create: {
            planName: 'enterprise',
            monthlyInterviewLimit: 1000,
            dailySessionLimit: 100,
            dailyAiRequestLimit: 1000,
            monthlyTokenLimit: 5000000,
          },
        },
      },
    });
  }

  // 2. Companies
  const companiesData = [
    {
      name: 'Google',
      industry: 'Technology',
      description: 'Search, Cloud, AI, and large-scale distributed systems.',
      interviewStyle:
        'Focuses on algorithms, system scalability, clean coding, edge cases, and Googleyness behavioral signals.',
    },
    {
      name: 'Amazon',
      industry: 'Cloud & E-Commerce',
      description: 'AWS cloud infrastructure, retail platforms, and logistics.',
      interviewStyle:
        'Heavily emphasizes Amazon Leadership Principles (Customer Obsession, Ownership, Dive Deep) using STAR stories plus scalable backend design.',
    },
    {
      name: 'Microsoft',
      industry: 'Enterprise & Cloud',
      description: 'Azure, developer tools, productivity software, and AI.',
      interviewStyle:
        'Evaluates collaborative problem solving, growth mindset, data structures, and maintainable object-oriented design.',
    },
    {
      name: 'TCS / Infosys',
      industry: 'IT Services',
      description: 'Enterprise consulting, software engineering, and digital transformation.',
      interviewStyle:
        'Evaluates core CS fundamentals (DBMS, SQL, OOP, OS), aptitude, project explanation, and adaptability.',
    },
    {
      name: 'Startup / Product',
      industry: 'High-Growth Tech',
      description: 'Fast-paced product engineering teams.',
      interviewStyle:
        'Evaluates practical full-stack ownership, trade-offs, shipping speed, debugging, and end-to-end project depth.',
    },
  ];

  const companies = [];
  for (const c of companiesData) {
    const comp = await prisma.company.upsert({
      where: { name: c.name },
      update: { ...c, isActive: true },
      create: { ...c, isActive: true },
    });
    companies.push(comp);
    await indexDocument({
      title: `Company Profile: ${comp.name}`,
      content: `Company: ${comp.name}\nIndustry: ${comp.industry}\nDescription: ${comp.description}\nInterview Style: ${comp.interviewStyle}`,
      documentType: 'company_guide',
      sourceType: 'seed',
      sourceRefId: `company:${comp.id}`,
      company: comp.name,
      topic: 'company_interview_style',
    });
  }

  // 3. Roles
  const rolesData = [
    {
      title: 'Software Engineer',
      keySkills: 'Python, Java, Data Structures, Algorithms, REST APIs, SQL, System Design',
      description: 'Build and scale backend/full-stack services, APIs, and distributed applications.',
    },
    {
      title: 'Full Stack Developer',
      keySkills: 'React, JavaScript, TypeScript, Node.js, PostgreSQL, Docker',
      description: 'Design responsive frontend interfaces and reliable REST/GraphQL backends.',
    },
    {
      title: 'AI / ML Engineer',
      keySkills: 'Python, PyTorch, NLP, RAG, Vector Databases, Scikit-Learn, LLM Evaluation',
      description: 'Develop machine learning pipelines, retrieval-augmented generation, and model evaluation.',
    },
    {
      title: 'Data Analyst',
      keySkills: 'SQL, Python, Pandas, Data Interpretation, Statistics, Visualization',
      description: 'Analyze structured datasets, build KPI dashboards, and communicate actionable insights.',
    },
    {
      title: 'Embedded / IoT Engineer',
      keySkills: 'C, C++, ESP32, Microcontrollers, Sensors, MQTT, I2C, SPI',
      description: 'Architect firmware, sensor integration, telemetry, and hardware-software debugging.',
    },
  ];

  for (const r of rolesData) {
    const role = await prisma.jobRole.upsert({
      where: { title: r.title },
      update: { ...r, isActive: true, companies: { set: companies.map((c) => ({ id: c.id })) } },
      create: { ...r, isActive: true, companies: { connect: companies.map((c) => ({ id: c.id })) } },
    });
    await indexDocument({
      title: `Role Guide: ${role.title}`,
      content: `Role: ${role.title}\nKey Skills: ${role.keySkills}\nDescription: ${role.description}`,
      documentType: 'role_guide',
      sourceType: 'seed',
      sourceRefId: `role:${role.id}`,
      role: role.title,
      topic: 'role_expectations',
    });
  }

  // 4. Test Templates
  const templates = [
    {
      name: 'Standard Placement Aptitude',
      roundType: 'aptitude',
      questionCount: 15,
      durationMinutes: 20,
      difficulty: 'medium',
      sections: ['quantitative', 'logical', 'verbal'],
    },
    {
      name: 'Technical Fundamentals Quiz',
      roundType: 'technical',
      questionCount: 10,
      durationMinutes: 15,
      difficulty: 'medium',
      sections: ['general'],
    },
  ];
  for (const t of templates) {
    await prisma.testTemplate.upsert({
      where: { name: t.name },
      update: t,
      create: t,
    });
  }

  // 5. Test Categories & Sample Aptitude Questions
  const catNames = ['aptitude', 'technical', 'hr', 'coding'];
  const catMap: Record<string, number> = {};
  for (const name of catNames) {
    const cat = await prisma.testCategory.upsert({
      where: { name },
      update: {},
      create: { name, description: `${name.toUpperCase()} assessment category` },
    });
    catMap[name] = cat.id;
  }

  const seedQuestions = [
    // Quantitative
    {
      section: 'quantitative',
      topic: 'Percentages',
      difficulty: 'easy',
      text: 'If the price of an item increases by 20% and then decreases by 20%, what is the net percentage change?',
      optionA: '0% change',
      optionB: '4% decrease',
      optionC: '4% increase',
      optionD: '2% decrease',
      correctOption: 'B',
      explanation: 'Net change = 20 - 20 - (20*20)/100 = -4%, so a 4% decrease.',
    },
    {
      section: 'quantitative',
      topic: 'Time & Work',
      difficulty: 'medium',
      text: 'A can finish a task in 12 days and B in 18 days. If they work together for 4 days, what fraction of work remains?',
      optionA: '4/9',
      optionB: '5/9',
      optionC: '1/3',
      optionD: '2/9',
      correctOption: 'A',
      explanation: 'Combined rate = 1/12 + 1/18 = 5/36 per day. In 4 days they complete 20/36 = 5/9, leaving 4/9.',
    },
    {
      section: 'quantitative',
      topic: 'Probability',
      difficulty: 'hard',
      text: 'Two fair dice are rolled. What is the probability that the sum is a prime number?',
      optionA: '5/12',
      optionB: '7/18',
      optionC: '1/2',
      optionD: '13/36',
      correctOption: 'A',
      explanation: 'Prime sums (2,3,5,7,11) occur in 1+2+4+6+2 = 15 out of 36 outcomes = 15/36 = 5/12.',
    },
    // Logical
    {
      section: 'logical',
      topic: 'Number Series',
      difficulty: 'easy',
      text: 'Find the next number in the series: 2, 6, 12, 20, 30, ?',
      optionA: '40',
      optionB: '42',
      optionC: '44',
      optionD: '38',
      correctOption: 'B',
      explanation: 'Differences are 4, 6, 8, 10, so next difference is 12 -> 30 + 12 = 42.',
    },
    {
      section: 'logical',
      topic: 'Coding-Decoding',
      difficulty: 'medium',
      text: 'In a code, SYSTEM is written as SYSMET. How is NEARER written in that code?',
      optionA: 'AENRER',
      optionB: 'REAREN',
      optionC: 'AENRRE',
      optionD: 'NEEARR',
      correctOption: 'A',
      explanation: 'Each half of 6 letters is reversed: NEA -> AEN, RER -> RER -> AENRER.',
    },
    {
      section: 'logical',
      topic: 'Seating Arrangement',
      difficulty: 'hard',
      text: 'Five friends A, B, C, D, E sit in a row facing north. B is to the immediate left of C. A is at one end. D is between A and E. Who sits in the middle?',
      optionA: 'E',
      optionB: 'D',
      optionC: 'B',
      optionD: 'C',
      correctOption: 'A',
      explanation: 'Order from left: A, D, E, B, C (or C, B, E, D, A). In both valid layouts, E is in the middle.',
    },
    // Verbal
    {
      section: 'verbal',
      topic: 'Synonyms',
      difficulty: 'easy',
      text: 'Choose the word most similar in meaning to "PRAGMATIC":',
      optionA: 'Idealistic',
      optionB: 'Practical',
      optionC: 'Vague',
      optionD: 'Stubborn',
      correctOption: 'B',
      explanation: 'Pragmatic means dealing with things sensibly and realistically (practical).',
    },
    {
      section: 'verbal',
      topic: 'Grammar',
      difficulty: 'medium',
      text: 'Identify the grammatically correct sentence:',
      optionA: 'Neither of the candidates have submitted their form.',
      optionB: 'Neither of the candidates has submitted his or her form.',
      optionC: 'Neither of the candidate has submitted their form.',
      optionD: 'Neither of the candidates are ready.',
      correctOption: 'B',
      explanation: '"Neither" is singular and takes the singular verb "has".',
    },
    {
      section: 'verbal',
      topic: 'Critical Reasoning',
      difficulty: 'hard',
      text: 'A company saw support tickets drop 30% after adding an AI search bar. Which assumption is required to conclude the AI search caused the drop?',
      optionA: 'Total active users did not fall sharply during the same period.',
      optionB: 'The AI search bar was built in Python.',
      optionC: 'Support agents worked fewer hours.',
      optionD: 'All users prefer chat over email.',
      correctOption: 'A',
      explanation: 'If active users dropped sharply, fewer tickets could be due to lower traffic rather than AI search.',
    },
    // Data Interpretation
    {
      section: 'data_interpretation',
      topic: 'Averages',
      difficulty: 'easy',
      text: 'A team scored 70, 80, 90, and 100 in 4 sprints. What is their average score?',
      optionA: '80',
      optionB: '85',
      optionC: '88',
      optionD: '90',
      correctOption: 'B',
      explanation: '(70 + 80 + 90 + 100) / 4 = 340 / 4 = 85.',
    },
    {
      section: 'data_interpretation',
      topic: 'Growth Rate',
      difficulty: 'medium',
      text: 'Revenue grew from $400k in Q1 to $500k in Q2 and $650k in Q3. Which quarter had the higher percentage growth?',
      optionA: 'Q2 (25%) vs Q3 (30%) -> Q3',
      optionB: 'Q2 (25%) vs Q3 (20%) -> Q2',
      optionC: 'Both had 25% growth',
      optionD: 'Q2 (30%) vs Q3 (25%) -> Q2',
      correctOption: 'A',
      explanation: 'Q2 growth = 100/400 = 25%. Q3 growth = 150/500 = 30%.',
    },
    {
      section: 'data_interpretation',
      topic: 'Ratios & Margins',
      difficulty: 'hard',
      text: 'Product X has revenue $120k with 25% margin; Product Y has revenue $80k with 50% margin. What is the blended profit margin?',
      optionA: '35%',
      optionB: '37.5%',
      optionC: '40%',
      optionD: '32.5%',
      correctOption: 'A',
      explanation: 'Total profit = 30k + 40k = 70k on total revenue 200k -> 70/200 = 35%.',
    },
  ];

  for (const q of seedQuestions) {
    const exists = await prisma.question.findFirst({ where: { text: q.text } });
    if (!exists) {
      await prisma.question.create({
        data: { categoryId: catMap.aptitude, ...q },
      });
    }
  }

  // 6. Coding Problems (Easy, Medium, Hard)
  const seedCoding = [
    {
      title: 'Two Sum',
      slug: 'two-sum',
      difficulty: 'easy',
      topic: 'Arrays & Hashing',
      statement:
        'Given an array of integers nums and an integer target, print the 0-based indices of the two numbers such that they add up to target.',
      constraints: '2 <= nums.length <= 10^4',
      inputFormat: 'First line: n and target. Second line: n space-separated integers.',
      outputFormat: 'Two space-separated indices i j.',
      sampleInput: '4 9\n2 7 11 15',
      sampleOutput: '0 1',
      starterCode: {
        python: 'n, target = map(int, input().split())\nnums = list(map(int, input().split()))\n# Write your solution\n',
        javascript: 'const fs = require("fs");\nconst data = fs.readFileSync(0, "utf8").trim().split(/\\s+/).map(Number);\n',
      },
      hint1: 'Use a hash map to store seen numbers and their indices.',
      hint2: 'For each x, check if (target - x) already exists in the map.',
      cases: [
        { inputData: '4 9\n2 7 11 15', expectedOutput: '0 1', isSample: true, points: 1, order: 1 },
        { inputData: '3 6\n3 2 4', expectedOutput: '1 2', isSample: false, points: 2, order: 2 },
      ],
    },
    {
      title: 'Valid Parentheses',
      slug: 'valid-parentheses',
      difficulty: 'easy',
      topic: 'Stack',
      statement: 'Given a string s containing just the characters (, ), {, }, [ and ], print true if the input string is valid, else false.',
      constraints: '1 <= s.length <= 10^4',
      inputFormat: 'A single line string s.',
      outputFormat: 'true or false',
      sampleInput: '()[]{}',
      sampleOutput: 'true',
      starterCode: {
        python: 's = input().strip()\n# Write your solution\n',
        javascript: 'const fs = require("fs");\nconst s = fs.readFileSync(0, "utf8").trim();\n',
      },
      hint1: 'Use a stack to push opening brackets.',
      hint2: 'When encountering a closing bracket, verify it matches the top of the stack.',
      cases: [
        { inputData: '()[]{}', expectedOutput: 'true', isSample: true, points: 1, order: 1 },
        { inputData: '([)]', expectedOutput: 'false', isSample: false, points: 2, order: 2 },
      ],
    },
    {
      title: 'Maximum Subarray Sum',
      slug: 'maximum-subarray-sum',
      difficulty: 'medium',
      topic: 'Dynamic Programming',
      statement: 'Given an integer array nums, find the contiguous subarray with the largest sum and print its sum.',
      constraints: '1 <= nums.length <= 10^5',
      inputFormat: 'First line: n. Second line: n space-separated integers.',
      outputFormat: 'Single integer representing the maximum subarray sum.',
      sampleInput: '9\n-2 1 -3 4 -1 2 1 -5 4',
      sampleOutput: '6',
      starterCode: {
        python: 'n = int(input())\nnums = list(map(int, input().split()))\n# Write your solution\n',
        javascript: 'const fs = require("fs");\nconst data = fs.readFileSync(0, "utf8").trim().split(/\\s+/).map(Number);\n',
      },
      hint1: "Use Kadane's algorithm to track the best subarray ending at index i.",
      hint2: 'Reset current sum to nums[i] whenever current_sum + nums[i] < nums[i].',
      cases: [
        { inputData: '9\n-2 1 -3 4 -1 2 1 -5 4', expectedOutput: '6', isSample: true, points: 1, order: 1 },
        { inputData: '5\n5 4 -1 7 8', expectedOutput: '23', isSample: false, points: 2, order: 2 },
      ],
    },
    {
      title: 'Merge Intervals',
      slug: 'merge-intervals',
      difficulty: 'medium',
      topic: 'Sorting & Intervals',
      statement: 'Given n intervals [start, end], merge all overlapping intervals and print each merged interval on a new line.',
      constraints: '1 <= n <= 10^4',
      inputFormat: 'First line: n. Next n lines: start end.',
      outputFormat: 'Each merged interval as "start end" per line.',
      sampleInput: '4\n1 3\n2 6\n8 10\n15 18',
      sampleOutput: '1 6\n8 10\n15 18',
      starterCode: {
        python: 'n = int(input())\nintervals = [list(map(int, input().split())) for _ in range(n)]\n',
        javascript: 'const fs = require("fs");\nconst lines = fs.readFileSync(0, "utf8").trim().split(/\\r?\\n/);\n',
      },
      hint1: 'Sort intervals by their start time first.',
      hint2: 'Compare the current interval start with the last merged interval end.',
      cases: [
        { inputData: '4\n1 3\n2 6\n8 10\n15 18', expectedOutput: '1 6\n8 10\n15 18', isSample: true, points: 1, order: 1 },
        { inputData: '2\n1 4\n4 5', expectedOutput: '1 5', isSample: false, points: 2, order: 2 },
      ],
    },
    {
      title: 'Longest Increasing Subsequence',
      slug: 'longest-increasing-subsequence',
      difficulty: 'hard',
      topic: 'Binary Search & DP',
      statement: 'Given an integer array nums, print the length of the longest strictly increasing subsequence.',
      constraints: '1 <= nums.length <= 2500',
      inputFormat: 'First line: n. Second line: n space-separated integers.',
      outputFormat: 'Single integer length.',
      sampleInput: '8\n10 9 2 5 3 7 101 18',
      sampleOutput: '4',
      starterCode: {
        python: 'n = int(input())\nnums = list(map(int, input().split()))\n',
        javascript: 'const fs = require("fs");\nconst data = fs.readFileSync(0, "utf8").trim().split(/\\s+/).map(Number);\n',
      },
      hint1: 'Maintain a tails array where tails[k] is the smallest tail of an increasing subsequence of length k+1.',
      hint2: 'Use binary search (bisect_left) to update tails in O(n log n).',
      cases: [
        { inputData: '8\n10 9 2 5 3 7 101 18', expectedOutput: '4', isSample: true, points: 1, order: 1 },
        { inputData: '6\n0 1 0 3 2 3', expectedOutput: '4', isSample: false, points: 2, order: 2 },
      ],
    },
  ];

  for (const item of seedCoding) {
    const existing = await prisma.codingProblem.findUnique({ where: { slug: item.slug } });
    if (!existing) {
      const { cases, ...probData } = item;
      await prisma.codingProblem.create({
        data: {
          ...probData,
          testCases: { create: cases },
        },
      });
    }
  }

  // 7. Interview Question Bank & Platform Resources
  if ((await prisma.interviewQuestionBank.count()) === 0) {
    await prisma.interviewQuestionBank.createMany({
      data: [
        { interviewType: 'technical', text: 'Explain how indexing works in relational databases and when it can hurt write performance.', difficulty: 'medium', topic: 'Databases' },
        { interviewType: 'technical', text: 'What is the difference between REST and GraphQL, and when would you choose each?', difficulty: 'medium', topic: 'APIs' },
        { interviewType: 'hr', text: 'Tell me about a time you received critical feedback and how you acted on it.', difficulty: 'easy', topic: 'Growth Mindset' },
        { interviewType: 'behavioral', text: 'Describe a situation where you had to make a decision with incomplete information.', difficulty: 'medium', topic: 'Ownership' },
      ],
    });
  }

  if ((await prisma.platformResource.count()) === 0) {
    const res = await prisma.platformResource.create({
      data: {
        title: 'STAR Method & System Design Checklist',
        topic: 'Interview Preparation',
        roundType: 'technical',
        url: 'https://roadmap.sh/system-design',
        content:
          'Structure behavioral answers with Situation, Task, Action, Result. For system design, clarify functional/non-functional requirements, capacity estimates, APIs, data model, and bottlenecks.',
      },
    });
    await indexDocument({
      title: res.title,
      content: res.content,
      documentType: 'resource',
      sourceType: 'seed',
      sourceRefId: `resource:${res.id}`,
      topic: res.topic,
    });
  }

  console.log('Database seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
