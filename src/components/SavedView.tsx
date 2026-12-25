import { useMemo, useState } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import { findApplyUrl, type GroundingSource, type SelectedJobItem, type TrackedJobRecord, type TrackStatus } from '../types';

interface SavedViewProps {
  jobs: TrackedJobRecord[];
  sources: GroundingSource[];
  onSelectJob: (item: SelectedJobItem) => void;
  onQuickStatus: (job: TrackedJobRecord, status: TrackStatus) => Promise<void>;
}

const STATUS_TABS: Array<{ value: 'all' | TrackStatus; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'saved', label: 'Saved' },
  { value: 'applied', label: 'Applied' },
  { value: 'interviewing', label: 'Interviewing' },
  { value: 'skipped', label: 'Skipped' },
];

export function SavedView({ jobs, sources, onSelectJob, onQuickStatus }: SavedViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | TrackStatus>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobs.filter((job) => {
      if (statusFilter !== 'all' && job.status !== statusFilter) return false;
      if (!q) return true;
      return (
        job.company.toLowerCase().includes(q) ||
        job.role.toLowerCase().includes(q) ||
        job.location.toLowerCase().includes(q) ||
        job.notes.toLowerCase().includes(q)
      );
    });
  }, [jobs, statusFilter, query]);

  const toSelected = (job: TrackedJobRecord): SelectedJobItem => ({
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
    applyUrl: findApplyUrl(job.company, job.role, undefined, sources),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setStatusFilter(tab.value)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab.value
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900 border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter saved openings..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
          />
        </div>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-baseline justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Saved & Applied Pipeline</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Track progress and notes across every daily fetch
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
            {filtered.length} {filtered.length === 1 ? 'role' : 'roles'}
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">No tracked roles here yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Click any opening in Daily Fetch to save it, change status, or add personal notes.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pl-5 pr-3">Company</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Section</th>
                  <th className="py-2.5 px-3">Package</th>
                  <th className="py-2.5 px-3">Fetched</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Notes</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Apply</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {filtered.map((job) => {
                  const applyUrl = findApplyUrl(job.company, job.role, undefined, sources);
                  return (
                  <tr
                    key={job.id}
                    onClick={() => onSelectJob(toSelected(job))}
                    className="hover:bg-slate-50 transition-colors cursor-pointer align-top"
                  >
                    <td className="py-3 pl-5 pr-3 font-medium text-slate-900 whitespace-nowrap">
                      {job.company}
                    </td>
                    <td className="py-3 px-3 text-slate-700 max-w-[230px]">{job.role}</td>
                    <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">
                      {job.section === 'mass' ? 'Mass' : '8–12+ LPA'}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap">
                      {job.packageLpa}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {job.sourceDateKey}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <select
                        value={job.status}
                        aria-label={`Update status for ${job.company}`}
                        onChange={(e) => onQuickStatus(job, e.target.value as TrackStatus)}
                        className="text-xs bg-white border border-slate-200 rounded-md px-2 py-1 text-slate-800 focus:outline-none focus:border-slate-400"
                      >
                        <option value="saved">Saved</option>
                        <option value="applied">Applied</option>
                        <option value="interviewing">Interviewing</option>
                        <option value="skipped">Skipped</option>
                      </select>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-500 max-w-[220px] truncate">
                      {job.notes || '—'}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      {applyUrl ? (
                        <a
                          href={applyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 transition-colors"
                        >
                          Apply
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
