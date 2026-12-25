import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { fetchFromLiveBoards } from './server/liveBoards';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Short-lived cache for grounded search responses to prevent double-click quota burn
const GEMINI_CACHE_TTL_MS = 10 * 60 * 1000;
const GEMINI_COOLDOWN_MS = 15 * 60 * 1000;
const geminiCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();
let geminiCooldownUntil = 0;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function clampStr(val: unknown, maxLen: number, fallback = 'Not stated'): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim().replace(/\s+/g, ' ');
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function isQuotaError(message: string): boolean {
  return (
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('429') ||
    /quota|rate limit/i.test(message)
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

interface FetchRequestBody {
  dateKey?: string;
  dateLabel?: string;
  batches?: string[];
  roleTypes?: string[];
  minLpa?: number;
  excludeFees?: boolean;
  includeStartups?: boolean;
  mode?: 'auto' | 'boards' | 'search';
}

const JOB_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    massHirings: {
      type: 'array',
      description: 'Up to 10 active mass hiring drives from major IT services and consulting firms.',
      items: {
        type: 'object',
        properties: {
          company: { type: 'string' },
          roles: { type: 'string' },
          roleType: { type: 'string' },
          eligibleBatch: { type: 'string' },
          packageLpa: { type: 'string' },
          statusAndDeadline: { type: 'string' },
          confidence: { type: 'string' },
        },
        required: [
          'company',
          'roles',
          'roleType',
          'eligibleBatch',
          'packageLpa',
          'statusAndDeadline',
          'confidence',
        ],
      },
    },
    separateHirings: {
      type: 'array',
      description: 'Up to 10 active individual openings paying >= minLpa with AI priority.',
      items: {
        type: 'object',
        properties: {
          company: { type: 'string' },
          companyType: { type: 'string' },
          role: { type: 'string' },
          roleType: { type: 'string' },
          eligibleBatch: { type: 'string' },
          experience: { type: 'string' },
          packageLpa: { type: 'string' },
          location: { type: 'string' },
          statusAndDeadline: { type: 'string' },
          confidence: { type: 'string' },
          packageBasis: { type: 'string' },
        },
        required: [
          'company',
          'companyType',
          'role',
          'roleType',
          'eligibleBatch',
          'experience',
          'packageLpa',
          'location',
          'statusAndDeadline',
          'confidence',
          'packageBasis',
        ],
      },
    },
    checkBeforeApplying: {
      type: 'array',
      description: 'At most 3 concise verification notes covering the least certain items.',
      items: { type: 'string' },
    },
  },
  required: ['massHirings', 'separateHirings', 'checkBeforeApplying'],
};

async function runGeminiSearch(params: {
  dateKey: string;
  dateLabel: string;
  batches: string[];
  roleTypes: string[];
  minLpa: number;
  excludeFees: boolean;
  includeStartups: boolean;
}): Promise<Record<string, unknown>> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }

  const prompt = `You are a job-tracking assistant for an Indian CS/IT engineering student. Today's date is ${params.dateLabel} (${params.dateKey}). Use Google Search to find openings that are open RIGHT NOW. Prefer official company career pages and recruitment notices first, then reputable job-news sites.

SCOPE
- Only full-time fresher or early-career (0-2 years) roles for engineering graduates, mainly CS/IT.
- Role types to cover: ${params.roleTypes.join(', ')}.
- Batches: ${params.batches.join(', ')}.
- Exclude internships, government jobs, rumours, BPO/voice/non-technical roles and anything older than 30 days.
${params.excludeFees ? '- Skip anything that asks candidates for a fee, deposit (including paid exams like TCS iON NQT), or WhatsApp/Telegram-only contact, and skip closed drives.' : '- Skip closed drives.'}

SECTION 1: massHirings (maximum 10 rows)
Large-volume drives from companies such as TCS, Cognizant, Infosys, Wipro, Capgemini, HCLTech, Accenture, IBM, Deloitte, EY, PwC, KPMG, Tech Mahindra, LTIMindtree, Hexaware and similar.
Fields per row: company, roles, roleType, eligibleBatch, packageLpa, statusAndDeadline, confidence.

SECTION 2: separateHirings (maximum 10 rows)
Individual openings from ${params.includeStartups ? 'startups AND MNCs/product companies' : 'MNCs and product companies'} (Google, Microsoft, Amazon, Adobe, Flipkart, Razorpay, AI startups, etc.) with a stated or credibly reported package of ${params.minLpa} LPA or more.
- Give priority to AI-related roles: AI/ML Engineer, GenAI/LLM Engineer, Applied Scientist, MLOps, Data Scientist, AI Platform.
${params.includeStartups ? '- Include startups that are hiring for AI roles, and set companyType to "Startup" or "MNC".' : '- Set companyType to "MNC".'}
Fields per row: company, companyType, role, roleType, eligibleBatch, experience, packageLpa, location, statusAndDeadline, confidence, packageBasis ("official" or "reported").

RULES
1. Never guess. If something is not in a source, write "Not stated". Do not invent packages, batches or dates.
2. For separateHirings, include a role only if the package is stated or credibly reported (>= ${params.minLpa} LPA). Set packageBasis to "official" or "reported".
3. Confidence values: "High" (official career page or notice), "Medium" (reputable news only), "Low" (single unverified source). Exclude Low-confidence rows unless nothing else exists.
4. If sources disagree on a date or deadline, show both and write "Conflicting dates".
5. If fewer than 10 real results exist, return fewer. Never pad.
6. Keep each field short and in plain words. Do not put URLs inside field values.
7. checkBeforeApplying: at most 3 short plain lines flagging the least certain items in the tables.`;

  // Single fast grounded attempt with a hard timeout so quota errors never stall the UI
  const interaction = await withTimeout(
    ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'Return strictly factual, grounded JSON matching the provided schema using live Google Search results. Never invent salaries, batch years, or deadlines.',
      tools: [{ type: 'google_search' }],
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: JOB_RESPONSE_SCHEMA,
      },
      store: false,
    }),
    15_000,
    'Web Search',
  );

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Empty response received from Gemini Search.');
  }

  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned) as Record<string, unknown>;

  const rawMass = Array.isArray(parsed.massHirings) ? parsed.massHirings : [];
  const massHirings = rawMass
    .slice(0, 10)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      company: clampStr(item.company, 120, ''),
      roles: clampStr(item.roles, 220, 'Not stated'),
      roleType: clampStr(item.roleType, 120, 'Not stated'),
      eligibleBatch: clampStr(item.eligibleBatch, 80, 'Not stated'),
      packageLpa: clampStr(item.packageLpa, 160, 'Not stated'),
      statusAndDeadline: clampStr(item.statusAndDeadline, 180, 'Not stated'),
      confidence: clampStr(item.confidence, 40, 'Medium'),
    }))
    .filter((row) => row.company.length > 0);

  const rawSeparate = Array.isArray(parsed.separateHirings) ? parsed.separateHirings : [];
  const separateHirings = rawSeparate
    .slice(0, 10)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      company: clampStr(item.company, 120, ''),
      companyType: clampStr(item.companyType, 40, 'Not stated'),
      role: clampStr(item.role, 220, 'Not stated'),
      roleType: clampStr(item.roleType, 120, 'Not stated'),
      eligibleBatch: clampStr(item.eligibleBatch, 80, 'Not stated'),
      experience: clampStr(item.experience, 80, 'Not stated'),
      packageLpa: clampStr(item.packageLpa, 160, 'Not stated'),
      location: clampStr(item.location, 120, 'Not stated'),
      statusAndDeadline: clampStr(item.statusAndDeadline, 180, 'Not stated'),
      confidence: clampStr(item.confidence, 40, 'Medium'),
      packageBasis:
        typeof item.packageBasis === 'string' && item.packageBasis.toLowerCase().includes('official')
          ? 'official'
          : 'reported',
    }))
    .filter((row) => row.company.length > 0);

  const rawChecks = Array.isArray(parsed.checkBeforeApplying) ? parsed.checkBeforeApplying : [];
  const checkBeforeApplying = rawChecks
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .slice(0, 3)
    .map((line) => clampStr(line, 380, ''));

  const sourcesByUrl = new Map<string, { title: string; url: string }>();
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url && /^https?:\/\//i.test(ann.url)) {
              if (!sourcesByUrl.has(ann.url)) {
                sourcesByUrl.set(ann.url, {
                  title: clampStr(ann.title, 120, ann.url),
                  url: ann.url.slice(0, 400),
                });
              }
            }
          }
        }
      }
    }
  }

  return {
    dateKey: params.dateKey,
    dateLabel: params.dateLabel,
    scopeLabel: `Google Search · Batches ${params.batches.join(', ')} · ${params.minLpa}+ LPA`,
    massHirings,
    separateHirings,
    checkBeforeApplying,
    sources: Array.from(sourcesByUrl.values()).slice(0, 30),
    sourceMode: 'Google Search (gemini-helium)',
  };
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
});

app.post('/api/fetch-jobs', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as FetchRequestBody;

  const now = new Date();
  const fallbackDateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const fallbackDateLabel = now.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const dateKey =
    typeof body.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dateKey)
      ? body.dateKey
      : fallbackDateKey;
  const dateLabel = clampStr(body.dateLabel, 64, fallbackDateLabel);

  const allowedBatches = ['2024', '2025', '2026', '2027'];
  const batches = Array.isArray(body.batches)
    ? body.batches.filter((b): b is string => typeof b === 'string' && allowedBatches.includes(b)).slice(0, 6)
    : allowedBatches;
  const safeBatches = batches.length > 0 ? batches : allowedBatches;

  const allowedRoles = [
    'AI/ML',
    'GenAI/LLM',
    'Data',
    'DevOps/Cloud',
    'Software Developer',
    'Testing/QA',
    'Security',
  ];
  const roleTypes = Array.isArray(body.roleTypes)
    ? body.roleTypes.filter((r): r is string => typeof r === 'string' && allowedRoles.includes(r)).slice(0, 10)
    : allowedRoles;
  const safeRoles = roleTypes.length > 0 ? roleTypes : allowedRoles;

  const minLpa =
    typeof body.minLpa === 'number' && Number.isFinite(body.minLpa) && body.minLpa >= 3 && body.minLpa <= 50
      ? Math.round(body.minLpa)
      : 8;
  const excludeFees = body.excludeFees !== false;
  const includeStartups = body.includeStartups !== false;
  const mode = body.mode === 'auto' || body.mode === 'search' ? body.mode : 'boards';

  const scope = {
    dateKey,
    dateLabel,
    batches: safeBatches,
    roleTypes: safeRoles,
    minLpa,
    excludeFees,
    includeStartups,
  };

  // Default zero-cap Live Official Boards mode (no API key, no quota, no rate limits, ~4s)
  if (mode === 'boards') {
    const boardsResult = await fetchFromLiveBoards(scope);
    res.json(boardsResult);
    return;
  }

  // Check short-lived cache for grounded Google Search
  const cacheKey = JSON.stringify(scope);
  const cached = geminiCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json(cached.payload);
    return;
  }

  // Circuit breaker: skip calling Gemini during cooldown so fetches return immediately
  if (Date.now() < geminiCooldownUntil) {
    const reason =
      'Served immediately from live official career boards (unlimited, zero caps) while web search quota resets.';
    const boardsResult = await fetchFromLiveBoards(scope, reason);
    res.json({
      ...boardsResult,
      notice: reason,
    });
    return;
  }

  try {
    const geminiResult = await runGeminiSearch(scope);
    geminiCache.set(cacheKey, {
      expiresAt: Date.now() + GEMINI_CACHE_TTL_MS,
      payload: geminiResult,
    });
    res.json(geminiResult);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('Gemini search unavailable, serving live official boards:', message);

    const quotaHit = isQuotaError(message);
    geminiCooldownUntil = Date.now() + (quotaHit ? GEMINI_COOLDOWN_MS : 5 * 60 * 1000);

    const reason = quotaHit
      ? 'Served live results directly from official career boards (no caps or rate limits) because web search quota is reached on this key.'
      : 'Served live results directly from official career boards because web search was temporarily unavailable.';

    try {
      const boardsResult = await fetchFromLiveBoards(scope, reason);
      res.json({
        ...boardsResult,
        notice: reason,
      });
    } catch (boardErr: unknown) {
      const boardMsg = boardErr instanceof Error ? boardErr.message : String(boardErr);
      res.status(502).json({
        error: `Could not fetch openings right now: ${boardMsg}`,
      });
    }
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FreshTrack server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
