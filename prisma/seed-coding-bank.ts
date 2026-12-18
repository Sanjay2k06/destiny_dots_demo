if (!process.env.DATABASE_URL) {
  try {
    process.loadEnvFile('.env');
  } catch {
    // .env optional
  }
}

import { prisma } from '../src/db/prisma.js';

interface CodingSeedItem {
  title: string;
  slug: string;
  difficulty: 'easy' | 'medium' | 'hard';
  topic: string;
  statement: string;
  constraints: string;
  inputFormat: string;
  outputFormat: string;
  sampleInput: string;
  sampleOutput: string;
  starterCode: Record<string, string>;
  hint1: string;
  hint2: string;
  hint3?: string;
  cases: Array<{ inputData: string; expectedOutput: string; isSample: boolean; points: number; order: number }>;
}

const PROBLEMS: CodingSeedItem[] = [
  // ================= LEVEL 1: EASY (8 problems) =================
  {
    title: 'Two Sum',
    slug: 'two-sum',
    difficulty: 'easy',
    topic: 'Arrays & Hashing',
    statement: 'Given an array of integers nums and an integer target, print the 0-based indices of the two numbers such that they add up to target.',
    constraints: '2 <= nums.length <= 10^4',
    inputFormat: 'First line: n and target. Second line: n space-separated integers.',
    outputFormat: 'Two space-separated indices i j.',
    sampleInput: '4 9\n2 7 11 15',
    sampleOutput: '0 1',
    starterCode: {
      python: 'n, target = map(int, input().split())\nnums = list(map(int, input().split()))\n',
      javascript: 'const fs = require("fs");\nconst d = fs.readFileSync(0, "utf8").trim().split(/\\s+/).map(Number);\n',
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
    statement: 'Given a string s containing only (, ), {, }, [ and ], print true if valid, else false.',
    constraints: '1 <= s.length <= 10^4',
    inputFormat: 'Single line string s.',
    outputFormat: 'true or false',
    sampleInput: '()[]{}',
    sampleOutput: 'true',
    starterCode: { python: 's = input().strip()\n', javascript: 'const fs = require("fs");\nconst s = fs.readFileSync(0, "utf8").trim();\n' },
    hint1: 'Push opening brackets onto a stack.',
    hint2: 'Check matching top bracket on each closing bracket.',
    cases: [
      { inputData: '()[]{}', expectedOutput: 'true', isSample: true, points: 1, order: 1 },
      { inputData: '([)]', expectedOutput: 'false', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Reverse String',
    slug: 'reverse-string',
    difficulty: 'easy',
    topic: 'Strings',
    statement: 'Given a string s, print the string reversed.',
    constraints: '1 <= s.length <= 10^5',
    inputFormat: 'Single line string s.',
    outputFormat: 'Reversed string.',
    sampleInput: 'destiny',
    sampleOutput: 'ynitsed',
    starterCode: { python: 's = input().rstrip("\\n")\n', javascript: 'const fs = require("fs");\nconst s = fs.readFileSync(0, "utf8").trim();\n' },
    hint1: 'Use two pointers from start and end, or slicing.',
    hint2: 'In Python, s[::-1] reverses in O(n).',
    cases: [
      { inputData: 'destiny', expectedOutput: 'ynitsed', isSample: true, points: 1, order: 1 },
      { inputData: 'algorithm', expectedOutput: 'mhtirogla', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Palindrome Number',
    slug: 'palindrome-number',
    difficulty: 'easy',
    topic: 'Math',
    statement: 'Given an integer x, print true if x is a palindrome, and false otherwise.',
    constraints: '-2^31 <= x <= 2^31 - 1',
    inputFormat: 'Single integer x.',
    outputFormat: 'true or false',
    sampleInput: '121',
    sampleOutput: 'true',
    starterCode: { python: 'x = int(input())\n', javascript: 'const fs = require("fs");\nconst x = Number(fs.readFileSync(0, "utf8").trim());\n' },
    hint1: 'Negative numbers are never palindromes.',
    hint2: 'Reverse half of the digits and compare.',
    cases: [
      { inputData: '121', expectedOutput: 'true', isSample: true, points: 1, order: 1 },
      { inputData: '-121', expectedOutput: 'false', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Best Time to Buy and Sell Stock',
    slug: 'best-time-buy-sell-stock',
    difficulty: 'easy',
    topic: 'Arrays & Greedy',
    statement: 'Given an array prices where prices[i] is the price on day i, print the maximum profit achievable from one buy and one sell.',
    constraints: '1 <= n <= 10^5',
    inputFormat: 'First line: n. Second line: n integers.',
    outputFormat: 'Maximum profit integer.',
    sampleInput: '6\n7 1 5 3 6 4',
    sampleOutput: '5',
    starterCode: { python: 'n = int(input())\nprices = list(map(int, input().split()))\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Track the minimum price seen so far.',
    hint2: 'Update max_profit = max(max_profit, price - min_price).',
    cases: [
      { inputData: '6\n7 1 5 3 6 4', expectedOutput: '5', isSample: true, points: 1, order: 1 },
      { inputData: '5\n7 6 4 3 1', expectedOutput: '0', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Contains Duplicate',
    slug: 'contains-duplicate',
    difficulty: 'easy',
    topic: 'Arrays & Hashing',
    statement: 'Given an integer array nums, print true if any value appears at least twice, else false.',
    constraints: '1 <= n <= 10^5',
    inputFormat: 'First line: n. Second line: n integers.',
    outputFormat: 'true or false',
    sampleInput: '4\n1 2 3 1',
    sampleOutput: 'true',
    starterCode: { python: 'n = int(input())\nnums = list(map(int, input().split()))\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Insert elements into a Set.',
    hint2: 'Compare len(set(nums)) with len(nums).',
    cases: [
      { inputData: '4\n1 2 3 1', expectedOutput: 'true', isSample: true, points: 1, order: 1 },
      { inputData: '4\n1 2 3 4', expectedOutput: 'false', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Binary Search',
    slug: 'binary-search',
    difficulty: 'easy',
    topic: 'Binary Search',
    statement: 'Given a sorted array of n integers and a target, print the index of target or -1 if not found.',
    constraints: '1 <= n <= 10^4',
    inputFormat: 'First line: n target. Second line: n sorted integers.',
    outputFormat: 'Index or -1',
    sampleInput: '6 9\n-1 0 3 5 9 12',
    sampleOutput: '4',
    starterCode: { python: 'n, target = map(int, input().split())\nnums = list(map(int, input().split()))\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Use left and right pointers.',
    hint2: 'Halve the search space each iteration in O(log n).',
    cases: [
      { inputData: '6 9\n-1 0 3 5 9 12', expectedOutput: '4', isSample: true, points: 1, order: 1 },
      { inputData: '6 2\n-1 0 3 5 9 12', expectedOutput: '-1', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Climbing Stairs',
    slug: 'climbing-stairs',
    difficulty: 'easy',
    topic: 'Dynamic Programming',
    statement: 'You are climbing a staircase of n steps. Each time you can climb 1 or 2 steps. Print how many distinct ways you can reach the top.',
    constraints: '1 <= n <= 45',
    inputFormat: 'Single integer n.',
    outputFormat: 'Number of distinct ways.',
    sampleInput: '3',
    sampleOutput: '3',
    starterCode: { python: 'n = int(input())\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'This follows the Fibonacci recurrence: ways(n) = ways(n-1) + ways(n-2).',
    hint2: 'Compute iteratively in O(1) space.',
    cases: [
      { inputData: '3', expectedOutput: '3', isSample: true, points: 1, order: 1 },
      { inputData: '5', expectedOutput: '8', isSample: false, points: 2, order: 2 },
    ],
  },

  // ================= LEVEL 2: MEDIUM (8 problems) =================
  {
    title: 'Maximum Subarray Sum',
    slug: 'maximum-subarray-sum',
    difficulty: 'medium',
    topic: 'Dynamic Programming',
    statement: 'Given an integer array nums, find the contiguous subarray with the largest sum and print its sum.',
    constraints: '1 <= nums.length <= 10^5',
    inputFormat: 'First line: n. Second line: n space-separated integers.',
    outputFormat: 'Maximum subarray sum.',
    sampleInput: '9\n-2 1 -3 4 -1 2 1 -5 4',
    sampleOutput: '6',
    starterCode: { python: 'n = int(input())\nnums = list(map(int, input().split()))\n', javascript: 'const fs = require("fs");\n' },
    hint1: "Use Kadane's algorithm.",
    hint2: 'Maintain current_sum and best_sum.',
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
    starterCode: { python: 'n = int(input())\nintervals = [list(map(int, input().split())) for _ in range(n)]\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Sort intervals by start time.',
    hint2: 'Merge if current.start <= last.end.',
    cases: [
      { inputData: '4\n1 3\n2 6\n8 10\n15 18', expectedOutput: '1 6\n8 10\n15 18', isSample: true, points: 1, order: 1 },
      { inputData: '2\n1 4\n4 5', expectedOutput: '1 5', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: '3Sum',
    slug: 'three-sum',
    difficulty: 'medium',
    topic: 'Two Pointers',
    statement: 'Given an integer array nums, count the number of unique triplets [a, b, c] such that a + b + c == 0.',
    constraints: '3 <= n <= 3000',
    inputFormat: 'First line: n. Second line: n integers.',
    outputFormat: 'Count of unique zero-sum triplets.',
    sampleInput: '6\n-1 0 1 2 -1 -4',
    sampleOutput: '2',
    starterCode: { python: 'n = int(input())\nnums = list(map(int, input().split()))\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Sort the array first.',
    hint2: 'Fix i and use two pointers left/right while skipping duplicates.',
    cases: [
      { inputData: '6\n-1 0 1 2 -1 -4', expectedOutput: '2', isSample: true, points: 1, order: 1 },
      { inputData: '3\n0 0 0', expectedOutput: '1', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Container With Most Water',
    slug: 'container-with-most-water',
    difficulty: 'medium',
    topic: 'Two Pointers',
    statement: 'Given n vertical line heights, find two lines that together with the x-axis form a container holding the most water. Print the max area.',
    constraints: '2 <= n <= 10^5',
    inputFormat: 'First line: n. Second line: n heights.',
    outputFormat: 'Maximum water area.',
    sampleInput: '9\n1 8 6 2 5 4 8 3 7',
    sampleOutput: '49',
    starterCode: { python: 'n = int(input())\nh = list(map(int, input().split()))\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Start two pointers at 0 and n-1.',
    hint2: 'Move the pointer with the smaller height inward.',
    cases: [
      { inputData: '9\n1 8 6 2 5 4 8 3 7', expectedOutput: '49', isSample: true, points: 1, order: 1 },
      { inputData: '2\n1 1', expectedOutput: '1', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Longest Substring Without Repeating Characters',
    slug: 'longest-substring-no-repeat',
    difficulty: 'medium',
    topic: 'Sliding Window',
    statement: 'Given a string s, print the length of the longest substring without repeating characters.',
    constraints: '0 <= s.length <= 5*10^4',
    inputFormat: 'Single line string s.',
    outputFormat: 'Maximum length integer.',
    sampleInput: 'abcabcbb',
    sampleOutput: '3',
    starterCode: { python: 's = input().strip()\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Use a sliding window with a map of last seen character indices.',
    hint2: 'Advance left pointer to max(left, last_seen[ch] + 1).',
    cases: [
      { inputData: 'abcabcbb', expectedOutput: '3', isSample: true, points: 1, order: 1 },
      { inputData: 'bbbbb', expectedOutput: '1', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Product of Array Except Self',
    slug: 'product-except-self',
    difficulty: 'medium',
    topic: 'Prefix & Suffix',
    statement: 'Given an integer array nums, print an array where answer[i] is the product of all elements except nums[i], without using division.',
    constraints: '2 <= n <= 10^5',
    inputFormat: 'First line: n. Second line: n integers.',
    outputFormat: 'n space-separated integers.',
    sampleInput: '4\n1 2 3 4',
    sampleOutput: '24 12 8 6',
    starterCode: { python: 'n = int(input())\nnums = list(map(int, input().split()))\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Compute prefix products in a forward pass.',
    hint2: 'Multiply by suffix products in a backward pass.',
    cases: [
      { inputData: '4\n1 2 3 4', expectedOutput: '24 12 8 6', isSample: true, points: 1, order: 1 },
      { inputData: '5\n-1 1 0 -3 3', expectedOutput: '0 0 9 0 0', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Coin Change',
    slug: 'coin-change',
    difficulty: 'medium',
    topic: 'Dynamic Programming',
    statement: 'Given coin denominations and a target amount, print the fewest number of coins needed to make up that amount, or -1 if impossible.',
    constraints: '1 <= coins.length <= 12, 0 <= amount <= 10^4',
    inputFormat: 'First line: n amount. Second line: n coin values.',
    outputFormat: 'Minimum coins or -1.',
    sampleInput: '3 11\n1 2 5',
    sampleOutput: '3',
    starterCode: { python: 'n, amount = map(int, input().split())\ncoins = list(map(int, input().split()))\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Use bottom-up DP array dp[0..amount].',
    hint2: 'dp[x] = min(dp[x], dp[x - c] + 1) for each coin c.',
    cases: [
      { inputData: '3 11\n1 2 5', expectedOutput: '3', isSample: true, points: 1, order: 1 },
      { inputData: '1 3\n2', expectedOutput: '-1', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Top K Frequent Elements',
    slug: 'top-k-frequent',
    difficulty: 'medium',
    topic: 'Heap & Hashing',
    statement: 'Given an integer array nums and integer k, print the k most frequent elements in descending order of frequency.',
    constraints: '1 <= n <= 10^5',
    inputFormat: 'First line: n k. Second line: n integers.',
    outputFormat: 'k space-separated integers.',
    sampleInput: '6 2\n1 1 1 2 2 3',
    sampleOutput: '1 2',
    starterCode: { python: 'n, k = map(int, input().split())\nnums = list(map(int, input().split()))\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Count frequencies using a hash map.',
    hint2: 'Use bucket sort or a min-heap of size k.',
    cases: [
      { inputData: '6 2\n1 1 1 2 2 3', expectedOutput: '1 2', isSample: true, points: 1, order: 1 },
      { inputData: '1 1\n1', expectedOutput: '1', isSample: false, points: 2, order: 2 },
    ],
  },

  // ================= LEVEL 3: HARD (6 problems) =================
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
    starterCode: { python: 'n = int(input())\nnums = list(map(int, input().split()))\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Maintain a tails array of smallest ending elements.',
    hint2: 'Use bisect_left to achieve O(n log n).',
    cases: [
      { inputData: '8\n10 9 2 5 3 7 101 18', expectedOutput: '4', isSample: true, points: 1, order: 1 },
      { inputData: '6\n0 1 0 3 2 3', expectedOutput: '4', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Trapping Rain Water',
    slug: 'trapping-rain-water',
    difficulty: 'hard',
    topic: 'Two Pointers & Stack',
    statement: 'Given n non-negative integers representing an elevation map where width of each bar is 1, compute how much water it can trap after raining.',
    constraints: '1 <= n <= 2*10^4',
    inputFormat: 'First line: n. Second line: n heights.',
    outputFormat: 'Total trapped water.',
    sampleInput: '12\n0 1 0 2 1 0 1 3 2 1 2 1',
    sampleOutput: '6',
    starterCode: { python: 'n = int(input())\nh = list(map(int, input().split()))\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Water at i depends on min(maxLeft[i], maxRight[i]) - height[i].',
    hint2: 'Optimize to O(1) space using left/right pointers.',
    cases: [
      { inputData: '12\n0 1 0 2 1 0 1 3 2 1 2 1', expectedOutput: '6', isSample: true, points: 1, order: 1 },
      { inputData: '6\n4 2 0 3 2 5', expectedOutput: '9', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Edit Distance',
    slug: 'edit-distance',
    difficulty: 'hard',
    topic: 'Dynamic Programming',
    statement: 'Given two strings word1 and word2, print the minimum number of operations (insert, delete, replace) required to convert word1 to word2.',
    constraints: '0 <= len <= 500',
    inputFormat: 'Two lines: word1 and word2.',
    outputFormat: 'Minimum edit distance integer.',
    sampleInput: 'horse\nros',
    sampleOutput: '3',
    starterCode: { python: 'w1 = input().strip()\nw2 = input().strip()\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Define dp[i][j] as edit distance between w1[:i] and w2[:j].',
    hint2: 'If chars match, dp[i][j] = dp[i-1][j-1]; else 1 + min of 3 transitions.',
    cases: [
      { inputData: 'horse\nros', expectedOutput: '3', isSample: true, points: 1, order: 1 },
      { inputData: 'intention\nexecution', expectedOutput: '5', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Median of Two Sorted Arrays',
    slug: 'median-two-sorted-arrays',
    difficulty: 'hard',
    topic: 'Binary Search',
    statement: 'Given two sorted arrays nums1 and nums2, print the median of the two sorted arrays formatted to 1 decimal place.',
    constraints: '1 <= m + n <= 2000',
    inputFormat: 'Line 1: m n. Line 2: m sorted ints. Line 3: n sorted ints.',
    outputFormat: 'Median with 1 decimal place.',
    sampleInput: '2 1\n1 3\n2',
    sampleOutput: '2.0',
    starterCode: { python: 'm, n = map(int, input().split())\na = list(map(int, input().split()))\nb = list(map(int, input().split()))\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Binary search on the partition of the smaller array.',
    hint2: 'Ensure maxLeftA <= minRightB and maxLeftB <= minRightA.',
    cases: [
      { inputData: '2 1\n1 3\n2', expectedOutput: '2.0', isSample: true, points: 1, order: 1 },
      { inputData: '2 2\n1 2\n3 4', expectedOutput: '2.5', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Word Ladder Length',
    slug: 'word-ladder-length',
    difficulty: 'hard',
    topic: 'Graphs & BFS',
    statement: 'Given beginWord, endWord, and a dictionary of words, print the length of the shortest transformation sequence changing 1 letter at a time, or 0 if impossible.',
    constraints: '1 <= wordList.length <= 5000',
    inputFormat: 'Line 1: beginWord endWord. Line 2: n. Line 3: n space-separated words.',
    outputFormat: 'Shortest sequence length or 0.',
    sampleInput: 'hit cog\n6\nhot dot dog lot log cog',
    sampleOutput: '5',
    starterCode: { python: 'begin, end = input().split()\nn = int(input())\nwords = set(input().split())\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Model words as graph nodes and run BFS from beginWord.',
    hint2: 'Generate single-character neighbors and remove visited words from the set.',
    cases: [
      { inputData: 'hit cog\n6\nhot dot dog lot log cog', expectedOutput: '5', isSample: true, points: 1, order: 1 },
      { inputData: 'hit cog\n5\nhot dot dog lot log', expectedOutput: '0', isSample: false, points: 2, order: 2 },
    ],
  },
  {
    title: 'Largest Rectangle in Histogram',
    slug: 'largest-rectangle-histogram',
    difficulty: 'hard',
    topic: 'Monotonic Stack',
    statement: 'Given an array of integers heights representing histogram bar heights of width 1, print the area of the largest rectangle in the histogram.',
    constraints: '1 <= n <= 10^5',
    inputFormat: 'First line: n. Second line: n heights.',
    outputFormat: 'Maximum rectangle area.',
    sampleInput: '6\n2 1 5 6 2 3',
    sampleOutput: '10',
    starterCode: { python: 'n = int(input())\nh = list(map(int, input().split()))\n', javascript: 'const fs = require("fs");\n' },
    hint1: 'Use a monotonic increasing stack of indices.',
    hint2: 'When a shorter bar arrives, pop and compute area with popped height.',
    cases: [
      { inputData: '6\n2 1 5 6 2 3', expectedOutput: '10', isSample: true, points: 1, order: 1 },
      { inputData: '2\n2 4', expectedOutput: '4', isSample: false, points: 2, order: 2 },
    ],
  },
];

async function main() {
  for (const item of PROBLEMS) {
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
  const counts = await prisma.codingProblem.groupBy({ by: ['difficulty'], _count: { _all: true } });
  console.log('Coding problems by level:', counts);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
