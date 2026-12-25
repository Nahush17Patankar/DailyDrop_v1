export interface MassHiringRow {
  company: string;
  roles: string;
  roleType: string;
  eligibleBatch: string;
  packageLpa: string;
  statusAndDeadline: string;
  confidence: string;
  applyUrl?: string;
}

export interface SeparateHiringRow {
  company: string;
  companyType: string;
  role: string;
  roleType: string;
  eligibleBatch: string;
  experience: string;
  packageLpa: string;
  location: string;
  statusAndDeadline: string;
  confidence: string;
  packageBasis: string;
  applyUrl?: string;
}

export interface GroundingSource {
  title: string;
  url: string;
}

export interface FetchRunRecord {
  id: string;
  ownerId: string;
  dateKey: string;
  dateLabel: string;
  scopeLabel: string;
  massHirings: MassHiringRow[];
  separateHirings: SeparateHiringRow[];
  checkBeforeApplying: string[];
  sources: GroundingSource[];
  massCount: number;
  separateCount: number;
  fetchedAtMs: number;
}

export type TrackStatus = 'saved' | 'applied' | 'interviewing' | 'skipped';

export interface TrackedJobRecord {
  id: string;
  ownerId: string;
  section: 'mass' | 'separate';
  company: string;
  companyType: string;
  role: string;
  roleType: string;
  eligibleBatch: string;
  experience: string;
  packageLpa: string;
  location: string;
  statusAndDeadline: string;
  confidence: string;
  packageBasis: string;
  sourceDateKey: string;
  status: TrackStatus;
  notes: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface UserPreferencesRecord {
  batches: string[];
  roleTypes: string[];
  minLpa: number;
  excludeFees: boolean;
  includeStartups: boolean;
  updatedAtMs: number;
}

export interface SelectedJobItem {
  jobKey: string;
  section: 'mass' | 'separate';
  company: string;
  companyType: string;
  role: string;
  roleType: string;
  eligibleBatch: string;
  experience: string;
  packageLpa: string;
  location: string;
  statusAndDeadline: string;
  confidence: string;
  packageBasis: string;
  sourceDateKey: string;
  applyUrl?: string;
}

export const ALL_BATCHES = ['2024', '2025', '2026', '2027'] as const;

export const ALL_ROLE_TYPES = [
  'AI/ML',
  'GenAI/LLM',
  'Data',
  'DevOps/Cloud',
  'Software Developer',
  'Testing/QA',
  'Security',
] as const;

export const DEFAULT_PREFERENCES: UserPreferencesRecord = {
  batches: ['2024', '2025', '2026', '2027'],
  roleTypes: [...ALL_ROLE_TYPES],
  minLpa: 8,
  excludeFees: true,
  includeStartups: true,
  updatedAtMs: 0,
};

export function makeJobKey(section: 'mass' | 'separate', company: string, role: string): string {
  const raw = `${section}_${company}_${role}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return raw.slice(0, 120) || 'job_item';
}

export function safeExternalUrl(url?: string | null): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return undefined;
  return trimmed;
}

export function findApplyUrl(
  company: string,
  role: string,
  explicitUrl: string | undefined,
  sources: GroundingSource[],
): string | undefined {
  const direct = safeExternalUrl(explicitUrl);
  if (direct) return direct;
  const c = company.trim().toLowerCase();
  const r = role.trim().toLowerCase();
  const exactPrefix = `${c} — ${r}`;
  const exact = sources.find((s) => {
    const t = s.title.trim().toLowerCase();
    return t === exactPrefix || (exactPrefix.length > 8 && t.startsWith(exactPrefix.slice(0, 80)));
  });
  if (exact) return safeExternalUrl(exact.url);
  const rShort = r.slice(0, 28);
  const partial = sources.find((s) => {
    const t = s.title.trim().toLowerCase();
    return c.length > 1 && rShort.length > 4 && t.includes(c) && t.includes(rShort);
  });
  return partial ? safeExternalUrl(partial.url) : undefined;
}

export function getTodayDateInfo(): { dateKey: string; dateLabel: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const dateKey = `${year}-${month}-${day}`;
  const dateLabel = now.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return { dateKey, dateLabel };
}
