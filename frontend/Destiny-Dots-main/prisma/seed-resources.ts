/**
 * Populates learning resources for every Dot that currently has 0 resources.
 * Safe and idempotent: skips any dot that already has at least one DotResource.
 *
 * Usage:
 *   npx tsx prisma/seed-resources.ts
 */
import "dotenv/config";
import crypto from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Level, type ResourceType } from "../src/generated/prisma/client";

const url = process.env.DATABASE_URL ?? "";
if (!url) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

const DOMAIN_LABELS: Record<string, string> = {
  cybersecurity: "Cybersecurity",
  "ethical-hacking": "Ethical Hacking",
  "ai-ml": "AI & Machine Learning",
  "data-engineering": "Data Engineering",
  "data-analysis": "Data Analytics",
};

function pickDocUrl(title: string, domainTag: string): string {
  const t = `${title} ${domainTag}`.toLowerCase();

  if (/\bpython\b/.test(t)) return `https://docs.python.org/3/search.html?q=${encodeURIComponent(title)}`;
  if (/\bsql\b|\bpostgres|\bpostgresql/.test(t)) return `https://www.postgresql.org/docs/current/`;
  if (/\bspark\b|\bpyspark/.test(t)) return `https://spark.apache.org/docs/latest/`;
  if (/\bkafka\b|\bstreaming\b/.test(t)) return `https://kafka.apache.org/documentation/`;
  if (/\bairflow\b/.test(t)) return `https://airflow.apache.org/docs/`;
  if (/\bdbt\b/.test(t)) return `https://docs.getdbt.com/docs/introduction`;
  if (/\bdatabricks\b|\bdelta\b|\blakehouse/.test(t)) return `https://docs.databricks.com/en/index.html`;
  if (/\btensorflow\b|\bkeras/.test(t)) return `https://www.tensorflow.org/tutorials`;
  if (/\bpytorch\b|\bneural|\bdeep learning|\btransformer|\bllm|\bnlp|\bvision/.test(t)) {
    return `https://pytorch.org/tutorials/`;
  }
  if (/\bscikit|\bmachine learning|\bregression|\bclassification|\bclustering/.test(t)) {
    return `https://scikit-learn.org/stable/user_guide.html`;
  }
  if (/\bpandas\b|\bnumpy\b/.test(t)) return `https://pandas.pydata.org/docs/user_guide/index.html`;
  if (/\bpower bi\b|\bdax\b/.test(t)) return `https://learn.microsoft.com/en-us/power-bi/`;
  if (/\btableau\b/.test(t)) return `https://help.tableau.com/current/pro/desktop/en-us/default.htm`;
  if (/\bowasp\b|\bxss\b|\bsqli\b|\bweb app|\bburp|\bpentest/.test(t)) return `https://portswigger.net/web-security`;
  if (/\bmitre\b|\batt&ck\b|\bthreat|\bhunt|\bsoc\b|\bsiem/.test(t)) return `https://attack.mitre.org/`;
  if (/\bnist\b|\bgrc\b|\biso\b|\bcompliance|\brisk|\bgovernance/.test(t)) {
    return `https://www.nist.gov/cyberframework`;
  }
  if (/\baws\b/.test(t)) return `https://docs.aws.amazon.com/`;
  if (/\bazure\b/.test(t)) return `https://learn.microsoft.com/en-us/azure/`;
  if (/\bgcp\b|\bgoogle cloud/.test(t)) return `https://cloud.google.com/docs`;
  if (/\bdocker\b|\bcontainer|\bkubernetes|\bk8s/.test(t)) return `https://docs.docker.com/get-started/`;
  if (/\blinux\b|\bbash\b|\bshell/.test(t)) return `https://tldp.org/LDP/intro-linux/html/`;
  if (/\bgit\b/.test(t)) return `https://git-scm.com/doc`;

  if (domainTag === "ethical-hacking") return `https://owasp.org/www-project-web-security-testing-guide/`;
  if (domainTag === "cybersecurity") return `https://csrc.nist.gov/glossary`;
  if (domainTag === "ai-ml") return `https://developers.google.com/machine-learning/crash-course`;
  if (domainTag === "data-engineering") return `https://roadmap.sh/data-engineer`;
  if (domainTag === "data-analysis") return `https://roadmap.sh/data-analyst`;

  return `https://www.geeksforgeeks.org/search/?q=${encodeURIComponent(title)}`;
}

function pickPracticeUrl(title: string, domainTag: string, pathTitle: string): string {
  const q = encodeURIComponent(`${title} ${DOMAIN_LABELS[domainTag] ?? pathTitle}`);
  if (domainTag === "ethical-hacking" || domainTag === "cybersecurity") {
    return `https://tryhackme.com/hacktivities?tab=search&query=${encodeURIComponent(title)}`;
  }
  if (domainTag === "ai-ml" || domainTag === "data-analysis") {
    return `https://www.kaggle.com/search?q=${q}`;
  }
  return `https://github.com/search?q=${q}&type=repositories`;
}

function levelForOrder(order: number, totalDots: number): Level {
  const ratio = totalDots > 0 ? order / totalDots : 0;
  if (ratio <= 0.35) return "BEGINNER";
  if (ratio <= 0.72) return "INTERMEDIATE";
  return "ADVANCED";
}

async function main() {
  const paths = await db.careerPath.findMany({
    select: {
      id: true,
      title: true,
      domainTag: true,
      dots: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          title: true,
          order: true,
          hours: true,
          _count: { select: { resources: true } },
        },
      },
    },
  });

  const resourceRows: Array<{
    id: string;
    title: string;
    url: string;
    type: ResourceType;
    duration: string;
    isPremium: boolean;
    domainTags: string[];
    topics: string[];
    level: Level;
    linkStatus: "OK";
    isSample: boolean;
  }> = [];

  const dotResourceRows: Array<{
    dotId: string;
    resourceId: string;
    order: number;
  }> = [];

  let dotsPopulated = 0;

  for (const path of paths) {
    const totalDots = path.dots.length;
    const domainLabel = DOMAIN_LABELS[path.domainTag] ?? path.domainTag;

    for (const dot of path.dots) {
      if (dot._count.resources > 0) continue;
      dotsPopulated++;

      const level = levelForOrder(dot.order, totalDots);
      const ytQuery = encodeURIComponent(`${dot.title} ${domainLabel} tutorial`);

      const items: Array<{
        title: string;
        url: string;
        type: ResourceType;
        duration: string;
      }> = [
        {
          title: `${dot.title} — Video Walkthrough`,
          url: `https://www.youtube.com/results?search_query=${ytQuery}`,
          type: "VIDEO",
          duration: `${Math.max(25, Math.min(90, dot.hours * 8))}m`,
        },
        {
          title: `${dot.title} — Reference Guide & Docs`,
          url: pickDocUrl(dot.title, path.domainTag),
          type: "DOC",
          duration: "30m read",
        },
        {
          title: `${dot.title} — Hands-on Lab & Practice`,
          url: pickPracticeUrl(dot.title, path.domainTag, path.title),
          type: "PROJECT",
          duration: `${Math.max(1, Math.round(dot.hours / 3))}h lab`,
        },
      ];

      items.forEach((item, idx) => {
        const resourceId = `res_${crypto.randomUUID().replace(/-/g, "")}`;
        resourceRows.push({
          id: resourceId,
          title: item.title,
          url: item.url,
          type: item.type,
          duration: item.duration,
          isPremium: false,
          domainTags: [path.domainTag],
          topics: [dot.title],
          level,
          linkStatus: "OK",
          isSample: false,
        });
        dotResourceRows.push({
          dotId: dot.id,
          resourceId,
          order: idx + 1,
        });
      });
    }
  }

  console.log(`Found ${dotsPopulated} dots without resources. Preparing to insert ${resourceRows.length} resources...`);

  const BATCH_SIZE = 500;
  for (let i = 0; i < resourceRows.length; i += BATCH_SIZE) {
    const resBatch = resourceRows.slice(i, i + BATCH_SIZE);
    const drBatch = dotResourceRows.slice(i, i + BATCH_SIZE);
    await db.resource.createMany({ data: resBatch, skipDuplicates: true });
    await db.dotResource.createMany({ data: drBatch, skipDuplicates: true });
    console.log(`Inserted ${Math.min(i + BATCH_SIZE, resourceRows.length)} / ${resourceRows.length} resources...`);
  }

  // Also link certification guides that have 0 resources
  const guides = await db.certificationGuide.findMany({
    include: { _count: { select: { resources: true } } },
  });
  let linkedCerts = 0;
  for (const g of guides) {
    if (g._count.resources > 0 || g.domainTags.length === 0) continue;
    const pool = await db.resource.findMany({
      where: { domainTags: { hasSome: g.domainTags } },
      take: 4,
    });
    if (pool.length === 0) continue;
    await db.certificationResource.createMany({
      data: pool.map((r, i) => ({ certificationId: g.id, resourceId: r.id, order: i + 1 })),
      skipDuplicates: true,
    });
    linkedCerts++;
  }

  console.log(`Done! Populated ${dotsPopulated} dots (${resourceRows.length} resources) and linked ${linkedCerts} certification guides.`);
  await db.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
