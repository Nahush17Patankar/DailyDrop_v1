import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  Bookmark,
  Calendar,
  Download,
  History,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { auth, googleProvider, testConnection } from './lib/firebase';
import {
  deleteFetchRun,
  ensureUserProfile,
  loadFetchRuns,
  loadPreferences,
  loadTrackedJobs,
  removeTrackedJob,
  saveFetchRun,
  savePreferences,
  upsertTrackedJob,
} from './lib/firestoreApi';
import {
  ALL_BATCHES,
  DEFAULT_PREFERENCES,
  getTodayDateInfo,
  type FetchRunRecord,
  type SelectedJobItem,
  type TrackedJobRecord,
  type TrackStatus,
  type UserPreferencesRecord,
} from './types';
import { JobTables } from './components/JobTables';
import { SavedView } from './components/SavedView';
import { HistoryView } from './components/HistoryView';
import { ScopeView } from './components/ScopeView';
import { JobDrawer } from './components/JobDrawer';

type NavView = 'daily' | 'saved' | 'history' | 'scope';

const NAV_ITEMS: Array<{ id: NavView; label: string; icon: typeof Calendar }> = [
  { id: 'daily', label: 'Daily Fetch', icon: Calendar },
  { id: 'saved', label: 'Saved & Applied', icon: Bookmark },
  { id: 'history', label: 'Fetch History', icon: History },
  { id: 'scope', label: 'Scope & Rules', icon: SlidersHorizontal },
];

const ROLE_FILTER_OPTIONS = [
  'All',
  'AI/ML',
  'GenAI/LLM',
  'Software',
  'Data',
  'Cloud',
  'QA',
  'Security',
];

function csvCell(value: string): string {
  const escaped = value.replace(/"/g, '""');
  return `"${escaped}"`;
}

function downloadRunCsv(run: FetchRunRecord): void {
  const lines: string[] = [
    'Section,Company,Type,Role,Role Type,Eligible Batch,Experience,Package (LPA),Location,Status & Last Date,Confidence,Package Basis',
  ];

  for (const r of run.massHirings) {
    lines.push(
      [
        'Mass Hiring',
        r.company,
        'Mass Recruiter',
        r.roles,
        r.roleType,
        r.eligibleBatch,
        '0-2 yrs / fresher',
        r.packageLpa,
        'Not stated',
        r.statusAndDeadline,
        r.confidence,
        '',
      ]
        .map(csvCell)
        .join(','),
    );
  }

  for (const r of run.separateHirings) {
    lines.push(
      [
        'Separate 8-12+ LPA',
        r.company,
        r.companyType,
        r.role,
        r.roleType,
        r.eligibleBatch,
        r.experience,
        r.packageLpa,
        r.location,
        r.statusAndDeadline,
        r.confidence,
        r.packageBasis,
      ]
        .map(csvCell)
        .join(','),
    );
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `freshtrack-${run.dateKey}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [view, setView] = useState<NavView>('daily');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [preferences, setPreferences] = useState<UserPreferencesRecord>(DEFAULT_PREFERENCES);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [runs, setRuns] = useState<FetchRunRecord[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);

  const [trackedJobs, setTrackedJobs] = useState<TrackedJobRecord[]>([]);
  const [selectedJob, setSelectedJob] = useState<SelectedJobItem | null>(null);
  const [savingJob, setSavingJob] = useState(false);

  const [fetchingJobs, setFetchingJobs] = useState(false);
  const [fetchMode, setFetchMode] = useState<'auto' | 'boards'>('boards');
  const [sourceNotice, setSourceNotice] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Filters for Daily Fetch view
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [batchFilter, setBatchFilter] = useState('all');
  const [confidenceFilter, setConfidenceFilter] = useState('all');

  useEffect(() => {
    void testConnection();
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const loadWorkspace = useCallback(async (signedInUser: User) => {
    setDataLoading(true);
    setDataError(null);
    try {
      await ensureUserProfile(signedInUser);
      const [prefs, runList, tracked] = await Promise.all([
        loadPreferences(signedInUser.uid),
        loadFetchRuns(signedInUser.uid),
        loadTrackedJobs(signedInUser.uid),
      ]);
      setPreferences(prefs);
      setRuns(runList);
      setActiveRunId((prev) => {
        if (prev && runList.some((r) => r.id === prev)) return prev;
        return runList[0]?.id ?? null;
      });
      setTrackedJobs(tracked);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load workspace data.');
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setRuns([]);
      setTrackedJobs([]);
      setActiveRunId(null);
      setPreferences(DEFAULT_PREFERENCES);
      return;
    }
    void loadWorkspace(user);
  }, [authReady, user, loadWorkspace]);

  const handleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in failed. Please allow pop-ups and try again.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setView('daily');
    setSelectedJob(null);
  };

  const activeRun = useMemo(
    () => runs.find((r) => r.id === activeRunId) ?? runs[0] ?? null,
    [runs, activeRunId],
  );

  const trackedMap = useMemo(() => {
    const map = new Map<string, TrackedJobRecord>();
    for (const j of trackedJobs) {
      map.set(j.id, j);
    }
    return map;
  }, [trackedJobs]);

  const todayInfo = useMemo(() => getTodayDateInfo(), []);

  const handleFetchToday = async () => {
    if (!user || fetchingJobs) return;
    setFetchError(null);
    setSourceNotice(null);
    setFetchingJobs(true);
    setView('daily');

    try {
      const { dateKey, dateLabel } = getTodayDateInfo();
      const response = await fetch('/api/fetch-jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dateKey,
          dateLabel,
          batches: preferences.batches,
          roleTypes: preferences.roleTypes,
          minLpa: preferences.minLpa,
          excludeFees: preferences.excludeFees,
          includeStartups: preferences.includeStartups,
          mode: fetchMode,
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || `Request failed with status ${response.status}`);
      }

      if (typeof payload.notice === 'string' && payload.notice.trim()) {
        setSourceNotice(payload.notice.trim());
      }

      const savedRun = await saveFetchRun(user.uid, {
        dateKey: payload.dateKey || dateKey,
        dateLabel: payload.dateLabel || dateLabel,
        scopeLabel: payload.scopeLabel || `Batches ${preferences.batches.join(', ')} · ${preferences.minLpa}+ LPA`,
        massHirings: Array.isArray(payload.massHirings) ? payload.massHirings : [],
        separateHirings: Array.isArray(payload.separateHirings) ? payload.separateHirings : [],
        checkBeforeApplying: Array.isArray(payload.checkBeforeApplying) ? payload.checkBeforeApplying : [],
        sources: Array.isArray(payload.sources) ? payload.sources : [],
      });

      setRuns((prev) => [savedRun, ...prev]);
      setActiveRunId(savedRun.id);
      const sourceLabel = typeof payload.sourceMode === 'string' ? ` via ${payload.sourceMode}` : '';
      setToastMessage(
        `Saved ${savedRun.massCount} mass hirings and ${savedRun.separateCount} separate roles${sourceLabel}.`,
      );
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Could not fetch today’s openings.');
    } finally {
      setFetchingJobs(false);
    }
  };

  const handleSaveJob = async (item: SelectedJobItem, status: TrackStatus, notes: string) => {
    if (!user) return;
    setSavingJob(true);
    try {
      const existing = trackedMap.get(item.jobKey);
      const saved = await upsertTrackedJob(
        user.uid,
        item,
        status,
        notes,
        Boolean(existing),
        existing?.createdAtMs,
      );
      setTrackedJobs((prev) => {
        const rest = prev.filter((j) => j.id !== saved.id);
        return [saved, ...rest];
      });
      setToastMessage(`Updated ${saved.company} (${saved.status}).`);
    } finally {
      setSavingJob(false);
    }
  };

  const handleQuickStatus = async (job: TrackedJobRecord, status: TrackStatus) => {
    if (!user) return;
    const item: SelectedJobItem = {
      jobKey: job.id,
      section: job.section,
      company: job.company,
      companyType: job.companyType,
      role: job.role,
      roleType: job.roleType,
      eligibleBatch: job.eligibleBatch,
      experience: job.experience,
      packageLpa: job.packageLpa,
      location: job.location,
      statusAndDeadline: job.statusAndDeadline,
      confidence: job.confidence,
      packageBasis: job.packageBasis,
      sourceDateKey: job.sourceDateKey,
    };
    await handleSaveJob(item, status, job.notes);
  };

  const handleRemoveJob = async (jobId: string) => {
    if (!user) return;
    setSavingJob(true);
    try {
      await removeTrackedJob(user.uid, jobId);
      setTrackedJobs((prev) => prev.filter((j) => j.id !== jobId));
      setToastMessage('Removed from your saved pipeline.');
    } finally {
      setSavingJob(false);
    }
  };

  const handleDeleteRun = async (runId: string) => {
    if (!user) return;
    try {
      await deleteFetchRun(user.uid, runId);
      setRuns((prev) => {
        const next = prev.filter((r) => r.id !== runId);
        if (activeRunId === runId) {
          setActiveRunId(next[0]?.id ?? null);
        }
        return next;
      });
      setToastMessage('Removed fetch snapshot.');
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Could not delete fetch snapshot.');
    }
  };

  const handleSavePreferences = async (next: Omit<UserPreferencesRecord, 'updatedAtMs'>) => {
    if (!user) return;
    setSavingPrefs(true);
    try {
      const saved = await savePreferences(user.uid, next);
      setPreferences(saved);
    } finally {
      setSavingPrefs(false);
    }
  };

  const filteredMass = useMemo(() => {
    if (!activeRun) return [];
    const q = searchQuery.trim().toLowerCase();
    return activeRun.massHirings.filter((row) => {
      if (roleFilter !== 'All' && !row.roleType.toLowerCase().includes(roleFilter.toLowerCase())) {
        return false;
      }
      if (batchFilter !== 'all' && !row.eligibleBatch.includes(batchFilter)) {
        return false;
      }
      if (confidenceFilter !== 'all' && !row.confidence.toLowerCase().includes(confidenceFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        row.company.toLowerCase().includes(q) ||
        row.roles.toLowerCase().includes(q) ||
        row.roleType.toLowerCase().includes(q) ||
        row.packageLpa.toLowerCase().includes(q) ||
        row.statusAndDeadline.toLowerCase().includes(q)
      );
    });
  }, [activeRun, searchQuery, roleFilter, batchFilter, confidenceFilter]);

  const filteredSeparate = useMemo(() => {
    if (!activeRun) return [];
    const q = searchQuery.trim().toLowerCase();
    return activeRun.separateHirings.filter((row) => {
      if (roleFilter !== 'All' && !row.roleType.toLowerCase().includes(roleFilter.toLowerCase())) {
        return false;
      }
      if (batchFilter !== 'all' && !row.eligibleBatch.includes(batchFilter)) {
        return false;
      }
      if (confidenceFilter !== 'all' && !row.confidence.toLowerCase().includes(confidenceFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        row.company.toLowerCase().includes(q) ||
        row.companyType.toLowerCase().includes(q) ||
        row.role.toLowerCase().includes(q) ||
        row.roleType.toLowerCase().includes(q) ||
        row.location.toLowerCase().includes(q) ||
        row.packageLpa.toLowerCase().includes(q)
      );
    });
  }, [activeRun, searchQuery, roleFilter, batchFilter, confidenceFilter]);

  const appliedCount = useMemo(
    () => trackedJobs.filter((j) => j.status === 'applied' || j.status === 'interviewing').length,
    [trackedJobs],
  );

  const allSources = useMemo(() => {
    const out: Array<{ title: string; url: string }> = [];
    for (const run of runs) {
      for (const src of run.sources) {
        out.push(src);
      }
      for (const row of run.massHirings) {
        if (row.applyUrl) out.push({ title: `${row.company} — ${row.roles}`, url: row.applyUrl });
      }
      for (const row of run.separateHirings) {
        if (row.applyUrl) out.push({ title: `${row.company} — ${row.role}`, url: row.applyUrl });
      }
    }
    return out;
  }, [runs]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm text-slate-500">Loading FreshTrack...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-8 border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            FreshTrack
          </span>
          <button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {signingIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7">
            <p className="text-xs text-slate-500">
              India · CS/IT Graduates · Batches 2024–2027
            </p>
            <h1 className="mt-3 font-display text-4xl lg:text-5xl font-semibold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
              Daily fresher and AI job briefings in one clean workspace.
            </h1>
            <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-xl">
              Run a live search every day for active mass hiring drives and 8–12+ LPA startup and product roles. Save every daily snapshot, flag uncertain listings, and track your applications without spreadsheets.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={handleSignIn}
                disabled={signingIn}
                className="px-5 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {signingIn ? 'Opening Google sign-in...' : 'Continue with Google'}
              </button>
              <span className="text-xs text-slate-500">
                Saves your daily fetch history and application notes privately.
              </span>
            </div>
            {authError && (
              <p className="mt-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 max-w-md">
                {authError}
              </p>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            <div className="px-6 py-5">
              <h2 className="text-sm font-semibold text-slate-900">01. Mass Hirings</h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Tracks TCS, Infosys, HCLTech, Wipro, IBM, Deloitte, EY, Capgemini, Accenture, and similar IT services drives while skipping paid tests and closed windows.
              </p>
            </div>
            <div className="px-6 py-5">
              <h2 className="text-sm font-semibold text-slate-900">02. Separate 8–12+ LPA Roles</h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Prioritizes AI/ML, GenAI/LLM, Data, and SWE roles across Indian startups and MNCs with official or credibly reported compensation labels.
              </p>
            </div>
            <div className="px-6 py-5">
              <h2 className="text-sm font-semibold text-slate-900">03. Check Before Applying</h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Every daily fetch flags the least certain rows, separates reported vs official pay, and preserves your application status and notes across days.
              </p>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const pageTitle =
    view === 'daily'
      ? `Daily Fetch / ${activeRun ? activeRun.dateLabel : todayInfo.dateLabel}`
      : view === 'saved'
        ? 'Saved & Applied'
        : view === 'history'
          ? 'Fetch History'
          : 'Scope & Rules';

  const hasFilters =
    searchQuery.trim() !== '' ||
    roleFilter !== 'All' ||
    batchFilter !== 'all' ||
    confidenceFilter !== 'all';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 bg-white border-r border-slate-200 shrink-0 sticky top-0 h-screen">
        <div className="px-6 py-5 border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            FreshTrack
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Workspace navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-100 text-slate-900 font-medium'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'saved' && trackedJobs.length > 0 ? (
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    {trackedJobs.length}
                  </span>
                ) : item.id === 'history' && runs.length > 0 ? (
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    {runs.length}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="px-4 py-4 border-t border-slate-200">
          <div className="px-2">
            <p className="text-xs font-medium text-slate-900 truncate">
              {user.displayName || 'Student'}
            </p>
            <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-3 w-full flex items-center gap-2 px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] bg-white border-r border-slate-200 h-full flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display text-lg font-bold tracking-tight text-slate-900">
                FreshTrack
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
                aria-label="Close navigation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setView(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-100 text-slate-900 font-medium'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="px-4 py-4 border-t border-slate-200">
              <p className="text-xs font-medium text-slate-900 truncate px-2">
                {user.displayName || user.email}
              </p>
              <button
                type="button"
                onClick={handleSignOut}
                className="mt-2 w-full flex items-center gap-2 px-2 py-2 text-xs text-slate-600 hover:text-slate-900 rounded-md"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm font-semibold text-slate-900 truncate">{pageTitle}</h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {view === 'daily' && activeRun && (
              <button
                type="button"
                onClick={() => downloadRunCsv(activeRun)}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
            <button
              type="button"
              onClick={handleFetchToday}
              disabled={fetchingJobs}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${fetchingJobs ? 'animate-spin' : ''}`} />
              <span>{fetchingJobs ? 'Fetching...' : "Fetch Today's Jobs"}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1280px] w-full mx-auto space-y-6">
          {toastMessage && (
            <div className="bg-slate-900 text-white text-xs px-4 py-2.5 rounded-lg flex items-center justify-between gap-4">
              <span>{toastMessage}</span>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="text-slate-300 hover:text-white"
                aria-label="Dismiss message"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {sourceNotice && (
            <div className="bg-slate-100 border border-slate-200 text-slate-700 text-xs px-4 py-2.5 rounded-lg flex items-center justify-between gap-4">
              <span>{sourceNotice}</span>
              <button
                type="button"
                onClick={() => setSourceNotice(null)}
                className="text-slate-500 hover:text-slate-900 shrink-0"
                aria-label="Dismiss notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {fetchError && (
            <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-3 rounded-lg flex items-center justify-between gap-4">
              <span>{fetchError}</span>
              <button
                type="button"
                onClick={() => setFetchError(null)}
                className="text-red-600 hover:text-red-900"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {dataError && (
            <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-3 rounded-lg">
              {dataError}
            </div>
          )}

          {/* Compact Summary Strip */}
          {view === 'daily' && (
            <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
              <div className="px-5 py-4">
                <p className="text-xs text-slate-500">Mass hirings</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                  {activeRun ? activeRun.massCount : 0}
                </p>
              </div>
              <div className="px-5 py-4">
                <p className="text-xs text-slate-500">Separate {preferences.minLpa}+ LPA</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                  {activeRun ? activeRun.separateCount : 0}
                </p>
              </div>
              <div className="px-5 py-4">
                <p className="text-xs text-slate-500">Saved / Applied</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                  {trackedJobs.length}
                  <span className="ml-1.5 text-xs font-normal text-slate-500">
                    ({appliedCount} applied)
                  </span>
                </p>
              </div>
              <div className="px-5 py-4">
                <p className="text-xs text-slate-500">Last fetched</p>
                <p className="mt-1 font-mono text-sm font-medium tabular-nums text-slate-900">
                  {activeRun
                    ? new Date(activeRun.fetchedAtMs).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Not fetched yet'}
                </p>
              </div>
            </div>
          )}

          {view === 'daily' && (
            <>
              {!dataLoading && !activeRun && !fetchingJobs ? (
                <section className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center">
                  <h2 className="font-display text-xl font-semibold text-slate-900">
                    Ready for your first daily briefing
                  </h2>
                  <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                    Click below to search live job portals and career pages for open CS/IT mass hirings and {preferences.minLpa}+ LPA roles matching batches {preferences.batches.join(', ')}.
                  </p>
                  <button
                    type="button"
                    onClick={handleFetchToday}
                    disabled={fetchingJobs}
                    className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Fetch Today&apos;s Jobs
                  </button>
                  <div className="mt-4 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <span>Source:</span>
                    <select
                      aria-label="Fetch source mode"
                      value={fetchMode}
                      onChange={(e) => setFetchMode(e.target.value as 'auto' | 'boards')}
                      className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:border-slate-400"
                    >
                      <option value="boards">Live Official Boards (No caps)</option>
                      <option value="auto">Web Search + Auto Fallback</option>
                    </select>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    Pulls directly from official company career boards with zero daily limits or API quotas.
                  </p>
                </section>
              ) : (
                <>
                  {/* Interactive Filter Toolbar */}
                  {activeRun && !fetchingJobs && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                          {ROLE_FILTER_OPTIONS.map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setRoleFilter(opt)}
                              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                                roleFilter === opt
                                  ? 'bg-white text-slate-900 border border-slate-200'
                                  : 'text-slate-600 hover:text-slate-900 border border-transparent'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                          <div className="relative flex-1 sm:w-56">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="text"
                              value={searchQuery}
                              onChange={(e) => setSearchQuery(e.target.value)}
                              placeholder="Search company or role..."
                              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                            />
                          </div>

                          <select
                            aria-label="Filter by batch"
                            value={batchFilter}
                            onChange={(e) => setBatchFilter(e.target.value)}
                            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-slate-400"
                          >
                            <option value="all">All batches</option>
                            {ALL_BATCHES.map((b) => (
                              <option key={b} value={b}>
                                Batch {b}
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label="Filter by confidence"
                            value={confidenceFilter}
                            onChange={(e) => setConfidenceFilter(e.target.value)}
                            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-slate-400"
                          >
                            <option value="all">All confidence</option>
                            <option value="high">High only</option>
                            <option value="medium">Medium only</option>
                          </select>

                          {hasFilters && (
                            <button
                              type="button"
                              onClick={() => {
                                setSearchQuery('');
                                setRoleFilter('All');
                                setBatchFilter('all');
                                setConfidenceFilter('all');
                              }}
                              className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <div className="flex flex-wrap items-center gap-2">
                          {runs.length > 1 && (
                            <>
                              <span>Snapshot:</span>
                              <select
                                aria-label="Switch fetch date"
                                value={activeRun.id}
                                onChange={(e) => setActiveRunId(e.target.value)}
                                className="px-2 py-1 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-slate-400"
                              >
                                {runs.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.dateLabel} ({r.massCount + r.separateCount} roles)
                                  </option>
                                ))}
                              </select>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span>{activeRun.scopeLabel}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span>Fetch source:</span>
                          <select
                            aria-label="Fetch source mode"
                            value={fetchMode}
                            onChange={(e) => setFetchMode(e.target.value as 'auto' | 'boards')}
                            className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:border-slate-400"
                          >
                            <option value="boards">Live Official Boards (No caps)</option>
                            <option value="auto">Web Search + Auto Fallback</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  )}

                  <JobTables
                    dateKey={activeRun?.dateKey ?? todayInfo.dateKey}
                    massHirings={filteredMass}
                    separateHirings={filteredSeparate}
                    checkBeforeApplying={activeRun?.checkBeforeApplying ?? []}
                    sources={activeRun?.sources ?? []}
                    trackedMap={trackedMap}
                    minLpa={preferences.minLpa}
                    loading={dataLoading || fetchingJobs}
                    onSelectJob={setSelectedJob}
                  />
                </>
              )}
            </>
          )}

          {view === 'saved' && (
            <SavedView
              jobs={trackedJobs}
              sources={allSources}
              onSelectJob={setSelectedJob}
              onQuickStatus={handleQuickStatus}
            />
          )}

          {view === 'history' && (
            <HistoryView
              runs={runs}
              activeRunId={activeRun?.id ?? null}
              onOpenRun={(runId) => {
                setActiveRunId(runId);
                setView('daily');
              }}
              onDeleteRun={handleDeleteRun}
              onFetchNow={handleFetchToday}
              fetching={fetchingJobs}
            />
          )}

          {view === 'scope' && (
            <ScopeView
              preferences={preferences}
              saving={savingPrefs}
              onSave={handleSavePreferences}
            />
          )}
        </main>
      </div>

      <JobDrawer
        job={selectedJob}
        tracked={selectedJob ? (trackedMap.get(selectedJob.jobKey) ?? null) : null}
        saving={savingJob}
        onClose={() => setSelectedJob(null)}
        onSave={handleSaveJob}
        onRemove={handleRemoveJob}
      />
    </div>
  );
}
