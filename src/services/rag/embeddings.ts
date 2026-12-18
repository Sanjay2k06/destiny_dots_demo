import { env } from '../../config/env.js';

const FALLBACK_DIM = 384;

/**
 * Deterministic 384-dim feature-hashing embedding (normalized L2).
 * Used automatically when no external embedding API key is configured,
 * ensuring RAG vector + hybrid retrieval works reliably in serverless.
 */
export function deterministicEmbedding(text: string, dim = FALLBACK_DIM): number[] {
  const vec = new Float64Array(dim);
  const normalized = (text || '').toLowerCase().trim();
  if (!normalized) {
    return Array.from(vec);
  }

  const tokens = normalized.match(/[a-z0-9_+#.-]{2,}/g) || [];
  for (const token of tokens) {
    addTokenToVec(vec, token, 1.0, dim);
    // Add character 3-grams for fuzzy subword matching
    if (token.length >= 4) {
      for (let i = 0; i <= token.length - 3; i++) {
        addTokenToVec(vec, token.slice(i, i + 3), 0.35, dim);
      }
    }
  }

  // L2 normalize
  let norm = 0;
  for (let i = 0; i < dim; i++) {
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm) || 1;
  const out = new Array<number>(dim);
  for (let i = 0; i < dim; i++) {
    out[i] = Number((vec[i] / norm).toFixed(6));
  }
  return out;
}

function addTokenToVec(vec: Float64Array, token: string, weight: number, dim: number) {
  let h1 = 2166136261;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    const c = token.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 ^= c * (i + 1);
    h2 = Math.imul(h2, 16777619);
  }
  const idx = (h1 >>> 0) % dim;
  const sign = (h2 & 1) === 0 ? 1 : -1;
  vec[idx] += sign * weight;
}

function l2Normalize(arr: number[]): number[] {
  let norm = 0;
  for (const v of arr) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  return arr.map((v) => v / norm);
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const cleaned = texts.map((t) => (t || '').trim() || ' ');

  // 1. HuggingFace Inference API (e.g., sentence-transformers/all-MiniLM-L6-v2)
  if (env.HF_API_KEY) {
    try {
      const model = env.EMBEDDING_MODEL.includes('/')
        ? env.EMBEDDING_MODEL
        : `sentence-transformers/${env.EMBEDDING_MODEL}`;
      const res = await fetch(
        `https://router.huggingface.co/hf-inference/models/${model}/pipeline/feature-extraction`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.HF_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ inputs: cleaned, options: { wait_for_model: true } }),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as number[][] | number[][][];
        if (Array.isArray(data) && data.length === cleaned.length) {
          return data.map((item) => {
            if (Array.isArray(item[0])) {
              // Mean pool token embeddings
              const rows = item as number[][];
              const dims = rows[0].length;
              const pooled = new Array<number>(dims).fill(0);
              for (const row of rows) {
                for (let d = 0; d < dims; d++) pooled[d] += row[d];
              }
              return l2Normalize(pooled.map((v) => v / rows.length));
            }
            return l2Normalize(item as number[]);
          });
        }
      }
    } catch (err) {
      console.warn('HF embedding API failed, falling back:', err);
    }
  }

  // 2. OpenAI Embeddings API
  if (env.OPENAI_EMBEDDING_API_KEY) {
    try {
      const res = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.OPENAI_EMBEDDING_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'text-embedding-3-small',
          input: cleaned,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: { embedding: number[] }[] };
        if (json.data && json.data.length === cleaned.length) {
          return json.data.map((d) => l2Normalize(d.embedding));
        }
      }
    } catch (err) {
      console.warn('OpenAI embedding API failed, falling back:', err);
    }
  }

  // 3. Gemini Embeddings API
  if (env.GEMINI_API_KEY) {
    try {
      const out: number[][] = [];
      for (const text of cleaned) {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${env.GEMINI_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: 'models/text-embedding-004',
              content: { parts: [{ text }] },
            }),
          }
        );
        if (!res.ok) throw new Error(`Gemini embed error ${res.status}`);
        const json = (await res.json()) as { embedding?: { values?: number[] } };
        if (!json.embedding?.values) throw new Error('Missing Gemini embedding values');
        out.push(l2Normalize(json.embedding.values));
      }
      return out;
    } catch (err) {
      console.warn('Gemini embedding API failed, falling back:', err);
    }
  }

  // 4. Deterministic local fallback (zero external dependencies)
  return cleaned.map((t) => deterministicEmbedding(t));
}

export async function embedQuery(query: string): Promise<number[]> {
  const res = await embedTexts([query]);
  return res[0] || deterministicEmbedding(query);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? Math.max(0, dot / denom) : 0;
}
