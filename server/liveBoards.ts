import type { GroundingSource, MassHiringRow, SeparateHiringRow } from '../src/types';

interface FetchScope {
  dateKey: string;
  dateLabel: string;
  batches: string[];
  roleTypes: string[];
  minLpa: number;
  excludeFees: boolean;
  includeStartups: boolean;
}

interface RawPosting {
  company: string;
  companyType: 'Startup' | 'MNC' | 'Enterprise Services';
  section: 'mass' | 'separate';
  title: string;
  location: string;
  url: string;
  postedAtMs: number;
  postedLabel: string;
  packageLpa: string;
  packageBasis: string;
  hasOfficialPay: boolean;
  experience: string;
  eligibleBatch: string;
  roleType: string;
  description?: string;
}

const INDIA_RE =
  /\b(india|bengaluru|bangalore|hyderabad|pune|mumbai|delhi|new delhi|noida|gurugram|gurgaon|chennai|kolkata|ahmedabad|kochi|indore|jaipur|chandigarh|coimbatore|remote.*india|india.*remote|apc-in)\b/i;

const TECH_RE =
  /\b(software engineer|software developer|software development engineer|\bsde[\s-]?(?:i|1|ii)?\b|\bswe\b|ai engineer|ai developer|ml engineer|ml developer|machine learning|genai|generative ai|\bllm\b|applied scientist|research scientist|research engineer|data scientist|data engineer|mlops|devops|\bsre\b|site reliability|cloud engineer|security engineer|information security|cyber\s?security|appsec|backend engineer|frontend engineer|full[\s-]?stack|python developer|java developer|qa engineer|quality engineer|quality assurance engineer|test engineer|\bsdet\b|automation engineer|systems? engineer|platform engineer|application engineer|application developer|forward deployed|graduate engineer trainee|engineer trainee|campus[\s-]?trainee|associate software|associate engineer|associate system engineer|associate technical services|analyst.*(?:security|data|software|technology|tech|qa)|developer)\b/i;

const EXCLUDE_TITLE_RE =
  /\b(intern|internship|co-?op|apprentice|student|summer 202|sales|account executive|account director|account manager|recruiter|talent|people support|hr\b|human resources|marketing|brand|finance|accounting|\bca\b|chartered|industrial trainee|risk management|service operation|customer success|customer support|support associate|bpo|voice|telecaller|non-?tech|office manager|executive assistant|copywriter|content writer|designer|ux\b|product manager|product management|program manager|project manager|delivery manager|scrum master|legal|counsel|payroll|procurement|pre-?sales|field marketing|partner|contract|temporary|sap\b|workday\b|peoplesoft|servicenow|salesforce admin|oracle\b|mainframe|civil\b|mechanical\b|mechatronics|hunter\b|tax\b|audit\b|gst\b|actuar|compliance)\b/i;

const SENIOR_TITLE_RE =
  /\b(senior|sr\.?|staff|principal|lead|manager|director|vp\b|vice president|head of|chief|distinguished|architect|fellow|founding|engineering manager|specialist\b|\biii\b|\biv\b|\bl3\b|\bl4\b|\bl5\b|\bl6\b|\bl7\b|\bsde[\s-]?2\b|\bsde[\s-]?3\b|\bsde[\s-]?ii\b|\bsde[\s-]?iii\b|software engineer ii|software engineer iii|software engineer 2|software engineer 3|development engineer 2|development engineer 3|engineer ii|engineer iii|engineer 2|engineer 3|mts[\s-]?2|mts[\s-]?3|sr\b)\b/i;

const EARLY_CAREER_BOOST_RE =
  /\b(fresher|graduate|trainee|campus|get\b|entry|junior|jr\.?|associate|sde[\s-]?1\b|sde[\s-]?i\b|software engineer i\b|engineer i\b|developer i\b|developer l1\b|new grad|university|0-1|0-2|early career|2024|2025|2026|2027)\b/i;

const MAJOR_MASS_RECRUITER_RE =
  /^(tcs|infosys|wipro|hcltech|cognizant|capgemini|accenture|ibm|deloitte|ey|pwc|kpmg|tech mahindra|ltimindtree|hexaware)/i;

const AI_BOOST_RE =
  /\b(ai\b|ml\b|machine learning|genai|generative|llm|agent|applied scientist|mlops|data scien|deep learning|nlp|computer vision|rag\b)\b/i;

function classifyRoleType(title: string): string {
  const t = title.toLowerCase();
  if (/(genai|llm|generative|agentic|rag\b)/.test(t)) return 'GenAI/LLM';
  if (/(\bai\b|\bml\b|machine learning|applied scientist|deep learning|nlp|computer vision|mlops)/.test(t))
    return 'AI/ML';
  if (/(security|cyber|infosec|appsec|soc\b)/.test(t)) return 'Security';
  if (/(devops|sre|cloud|infrastructure|kubernetes|platform)/.test(t)) return 'DevOps/Cloud';
  if (/(data engineer|data scientist|analytics|big data|spark|bi\b)/.test(t)) return 'Data';
  if (/(\bqa\b|quality|sdet|test engineer|testing|automation engineer)/.test(t)) return 'Testing/QA';
  return 'Software Developer';
}

function matchesSelectedRoles(roleType: string, selected: string[]): boolean {
  if (selected.length === 0) return true;
  return selected.some((s) => s.toLowerCase() === roleType.toLowerCase());
}

function formatDateShort(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'Date not stated';
  return new Date(ms).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function parseTimestamp(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    const trimmed = val.trim();
    // Handle short US dates like "12/16/26" returned by SuccessFactors recruiting API
    const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (slashMatch) {
      const m = Number(slashMatch[1]) - 1;
      const d = Number(slashMatch[2]);
      let y = Number(slashMatch[3]);
      if (y < 100) y += 2000;
      const dt = new Date(Date.UTC(y, m, d));
      if (Number.isFinite(dt.getTime())) return dt.getTime();
    }
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function cleanText(val: unknown, maxLen: number, fallback = 'Not stated'): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

function extractInrLpaFromAshby(job: Record<string, unknown>): {
  text: string;
  basis: string;
  hasOfficial: boolean;
  minLpaVal: number | null;
} {
  const comp = job.compensation as Record<string, unknown> | undefined;
  const components = Array.isArray(comp?.summaryComponents)
    ? (comp?.summaryComponents as Array<Record<string, unknown>>)
    : [];
  const salaryComp = components.find(
    (c) =>
      String(c.compensationType || '').toLowerCase() === 'salary' &&
      String(c.currencyCode || '').toUpperCase() === 'INR' &&
      (typeof c.minValue === 'number' || typeof c.maxValue === 'number'),
  );
  if (!salaryComp) {
    return { text: 'Not stated', basis: 'unlisted', hasOfficial: false, minLpaVal: null };
  }
  const minVal = typeof salaryComp.minValue === 'number' ? salaryComp.minValue : null;
  const maxVal = typeof salaryComp.maxValue === 'number' ? salaryComp.maxValue : null;
  const minL = minVal !== null ? Math.round((minVal / 100000) * 10) / 10 : null;
  const maxL = maxVal !== null ? Math.round((maxVal / 100000) * 10) / 10 : null;
  const text =
    minL !== null && maxL !== null
      ? `${minL}–${maxL} LPA`
      : minL !== null
        ? `${minL}+ LPA`
        : `${maxL} LPA`;
  return {
    text,
    basis: 'official',
    hasOfficial: true,
    minLpaVal: minL ?? maxL,
  };
}

function extractExperienceHint(text: string): string {
  const m = text.match(/\b(\d+)\s*(?:-|to|–)\s*(\d+)\s*(?:\+\s*)?(?:years?|yrs?)\b/i);
  if (m) return `${m[1]}–${m[2]} yrs`;
  const m2 = text.match(/\b(0|1|2)\+?\s*(?:years?|yrs?)\b/i);
  if (m2) return `${m2[1]}+ yrs`;
  return 'Not stated';
}

const EXPERIENCED_YRS_RE =
  /(?:^|[^0-9])([3-9]|1\d)\s*(?:-|–|to|\+)\s*(?:\d+\s*)?(?:yrs?|years?)\b/i;

function isEarlyCareerTitle(title: string): boolean {
  if (EXCLUDE_TITLE_RE.test(title)) return false;
  if (SENIOR_TITLE_RE.test(title)) return false;
  if (EXPERIENCED_YRS_RE.test(title)) return false;
  return TECH_RE.test(title);
}

async function fetchJsonSafe(
  url: string,
  options?: RequestInit,
  timeoutMs = 9500,
): Promise<unknown | null> {
  try {
    const res = await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': 'Mozilla/5.0 FreshTrack/1.0',
        Accept: 'application/json',
        ...(options?.headers ?? {}),
      },
    });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text.trim().startsWith('{') && !text.trim().startsWith('[')) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function fetchAshbyBoard(
  company: string,
  slug: string,
  companyType: 'Startup' | 'MNC',
): Promise<RawPosting[]> {
  const data = (await fetchJsonSafe(
    `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`,
  )) as { jobs?: Array<Record<string, unknown>> } | null;
  if (!data?.jobs) return [];

  const out: RawPosting[] = [];
  for (const job of data.jobs) {
    const title = cleanText(job.title, 180, '');
    const location = cleanText(
      job.location ?? (Array.isArray(job.secondaryLocations) ? '' : ''),
      120,
      '',
    );
    const fullLoc = `${location} ${title}`;
    if (!title || !INDIA_RE.test(fullLoc)) continue;
    if (!isEarlyCareerTitle(title)) continue;

    const comp = extractInrLpaFromAshby(job);
    const postedAtMs = parseTimestamp(job.publishedAt);
    const jobUrl = typeof job.jobUrl === 'string' && /^https?:\/\//i.test(job.jobUrl) ? job.jobUrl : '';
    const desc = cleanText(job.descriptionPlain ?? job.descriptionHtml, 500, '');

    out.push({
      company,
      companyType,
      section: 'separate',
      title,
      location: location || 'India',
      url: jobUrl,
      postedAtMs,
      postedLabel: postedAtMs ? `Open (posted ${formatDateShort(postedAtMs)})` : 'Open (live listing)',
      packageLpa: comp.text,
      packageBasis: comp.basis,
      hasOfficialPay: comp.hasOfficial,
      experience: extractExperienceHint(`${title} ${desc}`),
      eligibleBatch: 'Not stated',
      roleType: classifyRoleType(title),
      description: desc,
    });
  }
  return out;
}

async function fetchGreenhouseBoard(
  company: string,
  slug: string,
  companyType: 'Startup' | 'MNC',
): Promise<RawPosting[]> {
  const data = (await fetchJsonSafe(
    `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`,
  )) as { jobs?: Array<Record<string, unknown>> } | null;
  if (!data?.jobs) return [];

  const out: RawPosting[] = [];
  for (const job of data.jobs) {
    const title = cleanText(job.title, 180, '');
    const locObj = job.location as { name?: string } | undefined;
    const location = cleanText(locObj?.name, 120, '');
    if (!title || !INDIA_RE.test(`${location} ${title}`)) continue;
    if (!isEarlyCareerTitle(title)) continue;

    const postedAtMs = parseTimestamp(job.first_published || job.updated_at);
    const url =
      typeof job.absolute_url === 'string' && /^https?:\/\//i.test(job.absolute_url)
        ? job.absolute_url
        : '';

    out.push({
      company,
      companyType,
      section: 'separate',
      title,
      location: location || 'India',
      url,
      postedAtMs,
      postedLabel: postedAtMs ? `Open (updated ${formatDateShort(postedAtMs)})` : 'Open (live listing)',
      packageLpa: 'Not stated',
      packageBasis: 'unlisted',
      hasOfficialPay: false,
      experience: extractExperienceHint(title),
      eligibleBatch: 'Not stated',
      roleType: classifyRoleType(title),
    });
  }
  return out;
}

async function fetchLeverBoard(
  company: string,
  slug: string,
  companyType: 'Startup' | 'MNC',
): Promise<RawPosting[]> {
  const data = (await fetchJsonSafe(
    `https://api.lever.co/v0/postings/${slug}?mode=json`,
  )) as Array<Record<string, unknown>> | null;
  if (!Array.isArray(data)) return [];

  const out: RawPosting[] = [];
  for (const job of data) {
    const title = cleanText(job.text, 180, '');
    const cat = job.categories as { location?: string; allLocations?: string[] } | undefined;
    const allLocs = Array.isArray(cat?.allLocations) ? cat.allLocations.join(', ') : '';
    const location = cleanText(cat?.location || allLocs, 120, '');
    if (!title || !INDIA_RE.test(`${location} ${allLocs} ${title}`)) continue;
    if (!isEarlyCareerTitle(title)) continue;

    const postedAtMs = parseTimestamp(job.createdAt);
    const url =
      typeof job.hostedUrl === 'string' && /^https?:\/\//i.test(job.hostedUrl)
        ? job.hostedUrl
        : '';

    out.push({
      company,
      companyType,
      section: 'separate',
      title,
      location: location || 'India',
      url,
      postedAtMs,
      postedLabel: postedAtMs ? `Open (posted ${formatDateShort(postedAtMs)})` : 'Open (live listing)',
      packageLpa: 'Not stated',
      packageBasis: 'unlisted',
      hasOfficialPay: false,
      experience: extractExperienceHint(title),
      eligibleBatch: 'Not stated',
      roleType: classifyRoleType(title),
    });
  }
  return out;
}

async function fetchAmazonJobs(): Promise<RawPosting[]> {
  const [recentRes, gradRes] = await Promise.all([
    fetchJsonSafe(
      'https://www.amazon.jobs/en/search.json?country%5B%5D=IND&category%5B%5D=software-development&sort=recent&result_limit=20',
    ),
    fetchJsonSafe(
      'https://www.amazon.jobs/en/search.json?country%5B%5D=IND&base_query=Software+Development+Engineer+2026&sort=recent&result_limit=10',
    ),
  ]);

  const seen = new Set<string>();
  const rawJobs = [
    ...(((recentRes as { jobs?: Array<Record<string, unknown>> } | null)?.jobs) ?? []),
    ...(((gradRes as { jobs?: Array<Record<string, unknown>> } | null)?.jobs) ?? []),
  ];

  const out: RawPosting[] = [];
  for (const job of rawJobs) {
    const id = String(job.id_icims ?? job.id ?? '');
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);

    const title = cleanText(job.title, 180, '');
    if (!title || !isEarlyCareerTitle(title)) continue;

    const city = cleanText(job.city, 60, '');
    const state = cleanText(job.state, 40, '');
    const countryCode = String(job.country_code || '').toUpperCase();
    const location = [city, state].filter((s) => s && s !== 'Not stated').join(', ') || 'India';
    if ((countryCode && countryCode !== 'IND') || /\(us\)|\(uk\)|\(eu\)|seattle|austin|san francisco|new york|toronto|vancouver/i.test(`${title} ${location}`)) {
      continue;
    }
    if (countryCode !== 'IND' && !INDIA_RE.test(location)) {
      continue;
    }
    const basicQuals = cleanText(job.basic_qualifications, 600, '');
    const postedDateStr = cleanText(job.posted_date, 40, '');
    const postedAtMs = parseTimestamp(postedDateStr);
    const jobPath = typeof job.job_path === 'string' ? job.job_path : '';
    const url = jobPath ? `https://www.amazon.jobs${jobPath}` : 'https://www.amazon.jobs/en/locations/india';

    const exp = extractExperienceHint(`${title} ${basicQuals}`);
    if (/\b([4-9]|1\d)\+?\s*(?:years?|yrs?)\b/i.test(basicQuals) && !EARLY_CAREER_BOOST_RE.test(title)) {
      continue;
    }

    out.push({
      company: 'Amazon',
      companyType: 'MNC',
      section: 'separate',
      title,
      location,
      url,
      postedAtMs,
      postedLabel: postedDateStr && postedDateStr !== 'Not stated'
        ? `Open (posted ${postedDateStr})`
        : 'Open (live listing)',
      packageLpa: 'Not stated',
      packageBasis: 'unlisted',
      hasOfficialPay: false,
      experience: exp,
      eligibleBatch: /2026/.test(title) ? '2026' : /2025/.test(title) ? '2025' : 'Not stated',
      roleType: classifyRoleType(title),
    });
  }
  return out;
}

async function fetchSmartRecruitersBoard(
  company: string,
  slug: string,
): Promise<RawPosting[]> {
  const data = (await fetchJsonSafe(
    `https://api.smartrecruiters.com/v1/companies/${slug}/postings?limit=40&country=in`,
  )) as { content?: Array<Record<string, unknown>> } | null;
  if (!data?.content) return [];

  const out: RawPosting[] = [];
  for (const job of data.content) {
    const title = cleanText(job.name, 180, '');
    if (!title || !isEarlyCareerTitle(title)) continue;

    const loc = job.location as { city?: string; region?: string; fullLocation?: string } | undefined;
    const location = cleanText(loc?.city || loc?.fullLocation, 100, 'India');
    const postedAtMs = parseTimestamp(job.releasedDate);
    const id = typeof job.id === 'string' ? job.id : '';
    const url = id ? `https://jobs.smartrecruiters.com/${slug}/${id}` : '';

    out.push({
      company,
      companyType: 'Enterprise Services',
      section: 'mass',
      title,
      location,
      url,
      postedAtMs,
      postedLabel: postedAtMs ? `Open (posted ${formatDateShort(postedAtMs)})` : 'Open (live listing)',
      packageLpa: 'Not stated',
      packageBasis: '',
      hasOfficialPay: false,
      experience: extractExperienceHint(title),
      eligibleBatch: 'Not stated',
      roleType: classifyRoleType(title),
    });
  }
  return out;
}

async function fetchWorkdayBoard(
  company: string,
  host: string,
  tenant: string,
  site: string,
): Promise<RawPosting[]> {
  const data = (await fetchJsonSafe(
    `https://${host}/wday/cxs/${tenant}/${site}/jobs`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appliedFacets: {},
        limit: 20,
        offset: 0,
        searchText: 'India engineer',
      }),
    },
  )) as { jobPostings?: Array<Record<string, unknown>> } | null;
  if (!data?.jobPostings) return [];

  const out: RawPosting[] = [];
  for (const job of data.jobPostings) {
    const title = cleanText(job.title, 180, '');
    const location = cleanText(job.locationsText, 120, 'India');
    if (!title || !INDIA_RE.test(`${location} ${title}`)) continue;
    if (!isEarlyCareerTitle(title)) continue;

    const postedOn = cleanText(job.postedOn, 60, '');
    const extPath = typeof job.externalPath === 'string' ? job.externalPath : '';
    const url = extPath ? `https://${host}/en-US/${site}${extPath}` : '';

    // Estimate sort timestamp from relative text like "Posted Today", "Posted 3 Days Ago"
    let postedAtMs = 0;
    const lowerPosted = postedOn.toLowerCase();
    if (lowerPosted.includes('today')) {
      postedAtMs = Date.now();
    } else if (lowerPosted.includes('yesterday')) {
      postedAtMs = Date.now() - 86_400_000;
    } else {
      const m = lowerPosted.match(/(\d+)\s+day/);
      if (m) postedAtMs = Date.now() - Number(m[1]) * 86_400_000;
    }

    out.push({
      company,
      companyType: 'Enterprise Services',
      section: 'mass',
      title,
      location,
      url,
      postedAtMs,
      postedLabel: postedOn && postedOn !== 'Not stated' ? `Open (${postedOn})` : 'Open (live listing)',
      packageLpa: 'Not stated',
      packageBasis: '',
      hasOfficialPay: false,
      experience: extractExperienceHint(title),
      eligibleBatch: 'Not stated',
      roleType: classifyRoleType(title),
    });
  }
  return out;
}

async function fetchIbmCareers(): Promise<RawPosting[]> {
  const queryTerms = [
    { match: { field_keyword_18: 'Entry Level' } },
    { match: { title: 'Associate OR Graduate OR Junior OR Developer OR Engineer' } },
  ];

  const results = await Promise.all(
    queryTerms.map((qClause, idx) =>
      fetchJsonSafe('https://www-api.ibm.com/search/api/v2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appId: 'careers',
          scopes: ['careers2'],
          query: {
            bool: {
              must: [{ match: { field_keyword_05: 'India' } }, qClause],
            },
          },
          ...(idx === 1
            ? { post_filter: { bool: { must: [{ match: { field_keyword_08: 'Software Engineering' } }] } } }
            : {}),
          _source: [
            'title',
            'url',
            'field_keyword_05',
            'field_keyword_08',
            'field_keyword_17',
            'field_keyword_18',
            'field_keyword_19',
          ],
          size: idx === 0 ? 15 : 20,
          from: 0,
        }),
      }),
    ),
  );

  const seen = new Set<string>();
  const out: RawPosting[] = [];
  for (const res of results) {
    const hits = ((res as { hits?: { hits?: Array<{ _id?: string; _source?: Record<string, unknown> }> } } | null)
      ?.hits?.hits) ?? [];
    for (const hit of hits) {
      const src = hit._source;
      if (!src) continue;
      const url = typeof src.url === 'string' && /^https?:\/\//i.test(src.url) ? src.url : '';
      const key = url || String(hit._id || '');
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);

      const title = cleanText(src.title, 180, '');
      if (!title || !isEarlyCareerTitle(title)) continue;
      const location = cleanText(src.field_keyword_19, 100, 'India');
      const level = cleanText(src.field_keyword_18, 40, '');
      const isEntry = /entry/i.test(level);

      out.push({
        company: 'IBM',
        companyType: 'Enterprise Services',
        section: 'mass',
        title,
        location: location.replace(/,\s*IN$/i, '') || 'India',
        url,
        postedAtMs: 0,
        postedLabel: isEntry ? 'Open (Entry Level)' : 'Open (live listing)',
        packageLpa: 'Not stated',
        packageBasis: '',
        hasOfficialPay: false,
        experience: isEntry ? '0–2 yrs / Entry Level' : extractExperienceHint(title),
        eligibleBatch: 'Not stated',
        roleType: classifyRoleType(title),
      });
    }
  }
  return out;
}

interface SfRecruitingConfig {
  company: string;
  baseUrl: string;
  queries: string[];
  includeLocationParam: boolean;
}

async function fetchSuccessFactorsApiBoard(cfg: SfRecruitingConfig): Promise<RawPosting[]> {
  const responses = await Promise.all(
    cfg.queries.map((keywords) =>
      fetchJsonSafe(`${cfg.baseUrl}/services/recruiting/v1/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keywords,
          locale: 'en_US',
          ...(cfg.includeLocationParam ? { location: 'India' } : {}),
          pageNumber: 0,
          sortBy: 'recent',
        }),
      }),
    ),
  );

  const seen = new Set<string>();
  const out: RawPosting[] = [];
  for (const data of responses) {
    const list =
      ((data as { jobSearchResult?: Array<{ response?: Record<string, unknown> }> } | null)
        ?.jobSearchResult) ?? [];
    for (const entry of list) {
      const item = entry?.response;
      if (!item) continue;
      const id = String(item.id ?? '');
      if (id && seen.has(id)) continue;
      if (id) seen.add(id);

      const title = cleanText(item.unifiedStandardTitle ?? item.title, 180, '');
      if (!title || !isEarlyCareerTitle(title)) continue;

      const countries = Array.isArray(item.custCountryRegion)
        ? item.custCountryRegion.map(String)
        : Array.isArray(item.jobLocationCountry)
          ? item.jobLocationCountry.map(String)
          : [];
      const isIndia =
        countries.length === 0
          ? cfg.includeLocationParam
          : countries.some((c) => /india/i.test(c));
      if (!isIndia) continue;

      const cityRaw = Array.isArray(item.sfstd_jobLocation_obj)
        ? item.sfstd_jobLocation_obj[0]
        : item.custprimecity ?? 'India';
      const location = cleanText(cityRaw, 80, 'India');
      const postedAtMs = parseTimestamp(item.unifiedStandardStart);
      const closesAtMs = parseTimestamp(item.unifiedStandardEnd);

      let postedLabel = 'Open (live listing)';
      if (postedAtMs && closesAtMs) {
        postedLabel = `Open (posted ${formatDateShort(postedAtMs)}, closes ${formatDateShort(closesAtMs)})`;
      } else if (postedAtMs) {
        postedLabel = `Open (posted ${formatDateShort(postedAtMs)})`;
      } else if (closesAtMs) {
        postedLabel = `Open (closes ${formatDateShort(closesAtMs)})`;
      }

      const searchQuery = encodeURIComponent(id || title);
      const url = `${cfg.baseUrl}/search/?q=${searchQuery}&locationsearch=India`;

      out.push({
        company: cfg.company,
        companyType: 'Enterprise Services',
        section: 'mass',
        title,
        location,
        url,
        postedAtMs,
        postedLabel,
        packageLpa: 'Not stated',
        packageBasis: '',
        hasOfficialPay: false,
        experience: /campus[\s-]?trainee|trainee/i.test(title)
          ? 'Fresher / Trainee'
          : extractExperienceHint(title),
        eligibleBatch: 'Not stated',
        roleType: classifyRoleType(title),
      });
    }
  }
  return out;
}

async function fetchSuccessFactorsHtmlBoard(
  company: string,
  baseUrl: string,
  queryPath: string,
): Promise<RawPosting[]> {
  try {
    const res = await fetch(`${baseUrl}${queryPath}`, {
      signal: AbortSignal.timeout(9500),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    if (!html || !/\/job\//i.test(html)) return [];

    // Parse SuccessFactors job rows so title, href, location, and posted date stay aligned
    const rowBlocks = html.match(/<tr[^>]*class="[^"]*data-row[^"]*"[\s\S]*?<\/tr>/gi) ?? [];
    const seen = new Set<string>();
    const out: RawPosting[] = [];

    for (const row of rowBlocks) {
      const linkMatch = row.match(/class="jobTitle-link"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
      if (!linkMatch) continue;
      const href = linkMatch[1].replace(/&amp;/g, '&').trim();
      const title = cleanText(linkMatch[2], 180, '');
      if (!title || !isEarlyCareerTitle(title)) continue;

      const url = href.startsWith('http') ? href : `${baseUrl}${href.startsWith('/') ? '' : '/'}${href}`;
      if (seen.has(url)) continue;
      seen.add(url);

      const locMatch = row.match(/class="jobLocation[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
      const rawLoc = locMatch ? cleanText(locMatch[1].replace(/&hellip;/g, '').replace(/\+\d+\s*more/gi, ''), 100, 'India') : 'India';
      if (!INDIA_RE.test(`${rawLoc} ${url}`) && !/\bIN\b/.test(rawLoc)) continue;
      const location = rawLoc.replace(/,\s*IN\b.*$/i, '').trim() || 'India';

      const dateMatch = row.match(/class="jobDate[^"]*"[^>]*>([^<]+)</i);
      const postedAtMs = dateMatch ? parseTimestamp(dateMatch[1]) : 0;

      out.push({
        company,
        companyType: 'Enterprise Services',
        section: 'mass',
        title,
        location,
        url,
        postedAtMs,
        postedLabel: postedAtMs ? `Open (posted ${formatDateShort(postedAtMs)})` : 'Open (live listing)',
        packageLpa: 'Not stated',
        packageBasis: '',
        hasOfficialPay: false,
        experience: extractExperienceHint(title),
        eligibleBatch: 'Not stated',
        roleType: classifyRoleType(title),
      });
    }

    return out;
  } catch {
    return [];
  }
}

function scorePosting(p: RawPosting): number {
  let score = 0;
  if (p.hasOfficialPay) score += 50;
  if (EARLY_CAREER_BOOST_RE.test(p.title)) score += 35;
  if (AI_BOOST_RE.test(p.title)) score += 25;
  if (p.section === 'mass' && MAJOR_MASS_RECRUITER_RE.test(p.company)) score += 22;
  const ageDays = p.postedAtMs > 0 ? (Date.now() - p.postedAtMs) / 86_400_000 : 999;
  if (ageDays <= 7) score += 20;
  else if (ageDays <= 30) score += 12;
  else if (ageDays <= 90) score += 4;
  return score;
}

function dedupeAndPick(items: RawPosting[], maxRows: number, maxPerCompany = 2): RawPosting[] {
  const sorted = [...items].sort((a, b) => {
    const diff = scorePosting(b) - scorePosting(a);
    if (diff !== 0) return diff;
    return b.postedAtMs - a.postedAtMs;
  });

  const picked: RawPosting[] = [];
  const perCompany = new Map<string, number>();
  const seenKey = new Set<string>();

  for (const item of sorted) {
    const key = `${item.company.toLowerCase()}::${item.title.toLowerCase()}`;
    if (seenKey.has(key)) continue;
    const count = perCompany.get(item.company) ?? 0;
    if (count >= maxPerCompany) continue;

    seenKey.add(key);
    perCompany.set(item.company, count + 1);
    picked.push(item);
    if (picked.length >= maxRows) break;
  }

  return picked;
}

export interface LiveBoardsResult {
  dateKey: string;
  dateLabel: string;
  scopeLabel: string;
  massHirings: MassHiringRow[];
  separateHirings: SeparateHiringRow[];
  checkBeforeApplying: string[];
  sources: GroundingSource[];
  sourceMode: string;
}

export async function fetchFromLiveBoards(
  scope: FetchScope,
  fallbackReason?: string,
): Promise<LiveBoardsResult> {
  const tasks: Array<Promise<RawPosting[]>> = [
    // Major Indian IT services & Big 4 official live portals (Section 1)
    fetchSuccessFactorsApiBoard({
      company: 'HCLTech',
      baseUrl: 'https://careers.hcltech.com',
      queries: ['Campus-Trainee', 'AI Developer', 'Developer'],
      includeLocationParam: false,
    }),
    fetchSuccessFactorsApiBoard({
      company: 'Wipro',
      baseUrl: 'https://careers.wipro.com',
      queries: ['Software Engineer', 'Developer', 'AI'],
      includeLocationParam: true,
    }),
    fetchIbmCareers(),
    fetchSuccessFactorsHtmlBoard(
      'Deloitte',
      'https://southasiacareers.deloitte.com',
      '/search/?q=engineer&sortColumn=referencedate&sortDirection=desc',
    ),
    fetchSuccessFactorsHtmlBoard(
      'Capgemini',
      'https://careers.capgemini.com',
      '/search/?q=developer&locationsearch=India&sortColumn=referencedate&sortDirection=desc',
    ),
    fetchSuccessFactorsHtmlBoard(
      'EY',
      'https://careers.ey.com',
      '/search/?q=software&locationsearch=India&sortColumn=referencedate&sortDirection=desc',
    ),
    fetchSuccessFactorsHtmlBoard(
      'LTIMindtree',
      'https://careers.ltm.com',
      '/search/?q=engineer&locationsearch=India&sortColumn=referencedate&sortDirection=desc',
    ),

    // Additional enterprise services & global IT boards (Section 1)
    fetchSmartRecruitersBoard('Bosch Global Software', 'BoschGroup'),
    fetchSmartRecruitersBoard('Experian India', 'Experian'),
    fetchSmartRecruitersBoard('Sutherland', 'Sutherland'),
    fetchSmartRecruitersBoard('Eurofins IT Solutions', 'Eurofins'),
    fetchSmartRecruitersBoard('NielsenIQ', 'NielsenIQ'),
    fetchSmartRecruitersBoard('Continental', 'Continental'),
    fetchSmartRecruitersBoard('Western Digital', 'WesternDigital'),
    fetchWorkdayBoard('Cisco', 'cisco.wd5.myworkdayjobs.com', 'cisco', 'Cisco_Careers'),
    fetchWorkdayBoard('Adobe', 'adobe.wd5.myworkdayjobs.com', 'adobe', 'external_experienced'),
    fetchWorkdayBoard('Salesforce', 'salesforce.wd12.myworkdayjobs.com', 'salesforce', 'External_Career_Site'),

    // MNC & product engineering boards (Section 2)
    fetchAmazonJobs(),
    fetchGreenhouseBoard('Databricks', 'databricks', 'MNC'),
    fetchGreenhouseBoard('Razorpay', 'razorpaysoftwareprivatelimited', 'MNC'),
    fetchGreenhouseBoard('Rubrik', 'rubrik', 'MNC'),
    fetchGreenhouseBoard('Stripe', 'stripe', 'MNC'),
    fetchGreenhouseBoard('Glean', 'gleanwork', 'MNC'),
    fetchGreenhouseBoard('MongoDB', 'mongodb', 'MNC'),
    fetchGreenhouseBoard('Cloudflare', 'cloudflare', 'MNC'),
    fetchGreenhouseBoard('Elastic', 'elastic', 'MNC'),
    fetchGreenhouseBoard('Harness', 'harnessinc', 'MNC'),
    fetchGreenhouseBoard('InMobi', 'inmobi', 'MNC'),
    fetchGreenhouseBoard('Twilio', 'twilio', 'MNC'),
    fetchGreenhouseBoard('Speechify', 'speechify', 'MNC'),
    fetchGreenhouseBoard('Airbnb', 'airbnb', 'MNC'),
    fetchGreenhouseBoard('Coinbase', 'coinbase', 'MNC'),
    fetchLeverBoard('Paytm', 'paytm', 'MNC'),
  ];

  if (scope.includeStartups) {
    tasks.push(
      fetchAshbyBoard('AiPrise', 'aiprise', 'Startup'),
      fetchAshbyBoard('Sarvam AI', 'sarvam', 'Startup'),
      fetchAshbyBoard('Composio', 'composio', 'Startup'),
      fetchAshbyBoard('Level AI', 'level-ai', 'Startup'),
      fetchAshbyBoard('Build AI', 'build-ai', 'Startup'),
      fetchAshbyBoard('Linear', 'linear', 'Startup'),
      fetchAshbyBoard('Vapi', 'vapi', 'Startup'),
      fetchAshbyBoard('Cognition', 'cognition', 'Startup'),
      fetchLeverBoard('Hevo Data', 'hevodata', 'Startup'),
    );
  }

  const settled = await Promise.all(tasks);
  const allPostings = settled.flat().filter((p) => matchesSelectedRoles(p.roleType, scope.roleTypes));

  // Filter out clearly stale items (> 30 days) when we have enough fresher ones
  const cutoff30 = Date.now() - 30 * 86_400_000;
  const massPool = allPostings.filter((p) => p.section === 'mass');
  const sepPool = allPostings.filter((p) => p.section === 'separate');

  const recentMass = massPool.filter((p) => p.postedAtMs === 0 || p.postedAtMs >= cutoff30);
  const recentSep = sepPool.filter(
    (p) => p.hasOfficialPay || p.postedAtMs === 0 || p.postedAtMs >= cutoff30,
  );

  const massCandidatePool = recentMass.length >= 6 ? recentMass : massPool;
  const uniqueMassCompanies = new Set(massCandidatePool.map((p) => p.company)).size;
  const chosenMass = dedupeAndPick(massCandidatePool, 10, uniqueMassCompanies >= 8 ? 1 : 2);
  const chosenSep = dedupeAndPick(recentSep.length >= 4 ? recentSep : sepPool, 10, 2);

  const massHirings: MassHiringRow[] = chosenMass.map((p) => ({
    company: p.company,
    roles: p.title,
    roleType: p.roleType,
    eligibleBatch: p.eligibleBatch,
    packageLpa: p.packageLpa,
    statusAndDeadline: `${p.postedLabel} · ${p.location}`,
    confidence: 'High',
    ...(p.url && /^https?:\/\//i.test(p.url) ? { applyUrl: p.url.slice(0, 400) } : {}),
  }));

  const separateHirings: SeparateHiringRow[] = chosenSep.map((p) => ({
    company: p.company,
    companyType: p.companyType,
    role: p.title,
    roleType: p.roleType,
    eligibleBatch: p.eligibleBatch,
    experience: p.experience,
    packageLpa: p.packageLpa,
    location: p.location,
    statusAndDeadline: p.postedLabel,
    confidence: 'High',
    packageBasis: p.packageBasis,
    ...(p.url && /^https?:\/\//i.test(p.url) ? { applyUrl: p.url.slice(0, 400) } : {}),
  }));

  const sourcesByUrl = new Map<string, GroundingSource>();
  for (const p of [...chosenMass, ...chosenSep]) {
    if (p.url && /^https?:\/\//i.test(p.url) && !sourcesByUrl.has(p.url)) {
      sourcesByUrl.set(p.url, {
        title: `${p.company} — ${p.title}`.slice(0, 120),
        url: p.url.slice(0, 400),
      });
    }
  }

  const unlistedCount = chosenSep.filter((p) => !p.hasOfficialPay).length;
  const checkBeforeApplying: string[] = [
    unlistedCount > 0
      ? `${unlistedCount} of ${chosenSep.length} product/startup listings do not publish INR compensation in their public ATS feed ("Not stated"); verify ${scope.minLpa}+ LPA eligibility on the linked career page.`
      : 'All listed roles show compensation directly from the company’s official career feed; confirm fixed vs variable split.',
    'TCS NextStep, Infosys, Cognizant, Accenture, PwC, and KPMG block automated server fetches (login/bot protection); check those portals directly or retry Web Search later.',
    fallbackReason
      ? fallbackReason
      : 'Fetched live with zero rate limits from official HCLTech, Wipro, IBM, Deloitte, Capgemini, EY, LTIMindtree, Ashby, Greenhouse, Lever, SmartRecruiters, and Amazon Jobs feeds.',
  ].slice(0, 3);

  return {
    dateKey: scope.dateKey,
    dateLabel: scope.dateLabel,
    scopeLabel: `Live Official Boards · Batches ${scope.batches.join(', ')} · ${scope.minLpa}+ LPA`,
    massHirings,
    separateHirings,
    checkBeforeApplying,
    sources: Array.from(sourcesByUrl.values()).slice(0, 30),
    sourceMode: fallbackReason ? 'Live Official Boards (auto-fallback)' : 'Live Official Boards',
  };
}
