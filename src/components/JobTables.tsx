import { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import type {
  GroundingSource,
  MassHiringRow,
  SelectedJobItem,
  SeparateHiringRow,
  TrackedJobRecord,
} from '../types';
import { findApplyUrl, makeJobKey } from '../types';

interface JobTablesProps {
  dateKey: string;
  massHirings: MassHiringRow[];
  separateHirings: SeparateHiringRow[];
  checkBeforeApplying: string[];
  sources: GroundingSource[];
  trackedMap: Map<string, TrackedJobRecord>;
  minLpa: number;
  loading: boolean;
  onSelectJob: (item: SelectedJobItem) => void;
}

function confidenceColorClass(confidence: string): string {
  const lower = confidence.toLowerCase();
  if (lower.includes('high')) return 'text-emerald-700 font-medium';
  if (lower.includes('low')) return 'text-red-700 font-medium';
  return 'text-amber-700 font-medium';
}

function statusLabel(status?: string): { text: string; className: string } {
  switch (status) {
    case 'applied':
      return { text: 'Applied', className: 'text-emerald-700 font-medium' };
    case 'interviewing':
      return { text: 'Interviewing', className: 'text-blue-700 font-medium' };
    case 'skipped':
      return { text: 'Skipped', className: 'text-slate-400' };
    case 'saved':
      return { text: 'Saved', className: 'text-slate-900 font-medium' };
    default:
      return { text: 'Track', className: 'text-slate-500 hover:text-slate-900' };
  }
}

export function JobTablesSkeleton() {
  return (
    <div className="space-y-8 animate-pulse" aria-busy="true" aria-label="Fetching live job openings">
      {[0, 1].map((idx) => (
        <section key={idx} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="h-5 w-56 bg-slate-200 rounded" />
            <div className="h-4 w-20 bg-slate-100 rounded" />
          </div>
          <div className="divide-y divide-slate-100">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="px-5 py-3.5 grid grid-cols-12 gap-4 items-center">
                <div className="col-span-1 h-4 bg-slate-100 rounded" />
                <div className="col-span-2 h-4 bg-slate-200 rounded" />
                <div className="col-span-4 h-4 bg-slate-100 rounded" />
                <div className="col-span-2 h-4 bg-slate-100 rounded" />
                <div className="col-span-2 h-4 bg-slate-100 rounded" />
                <div className="col-span-1 h-4 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function JobTables({
  dateKey,
  massHirings,
  separateHirings,
  checkBeforeApplying,
  sources,
  trackedMap,
  minLpa,
  loading,
  onSelectJob,
}: JobTablesProps) {
  const [showSources, setShowSources] = useState(false);

  if (loading) {
    return <JobTablesSkeleton />;
  }

  return (
    <div className="space-y-8">
      {/* Section 1: Mass Hirings */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Section 1: Mass Hirings
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Large-volume IT services and consulting drives open for CS/IT graduates (max 10 rows)
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
            {massHirings.length} {massHirings.length === 1 ? 'opening' : 'openings'}
          </span>
        </div>

        {massHirings.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            No mass hiring drives match the current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pl-5 pr-3 w-10">#</th>
                  <th className="py-2.5 px-3">Company</th>
                  <th className="py-2.5 px-3">Role(s)</th>
                  <th className="py-2.5 px-3">Role type</th>
                  <th className="py-2.5 px-3">Batch</th>
                  <th className="py-2.5 px-3">Package (LPA)</th>
                  <th className="py-2.5 px-3">Status and last date</th>
                  <th className="py-2.5 px-3">Confidence</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {massHirings.map((row, idx) => {
                  const key = makeJobKey('mass', row.company, row.roles);
                  const tracked = trackedMap.get(key);
                  const st = statusLabel(tracked?.status);
                  const applyUrl = findApplyUrl(row.company, row.roles, row.applyUrl, sources);
                  const selectedItem: SelectedJobItem = {
                    jobKey: key,
                    section: 'mass',
                    company: row.company,
                    companyType: 'Mass recruiter',
                    role: row.roles,
                    roleType: row.roleType,
                    eligibleBatch: row.eligibleBatch,
                    experience: '0–2 yrs / fresher',
                    packageLpa: row.packageLpa,
                    location: 'Not stated',
                    statusAndDeadline: row.statusAndDeadline,
                    confidence: row.confidence,
                    packageBasis: '',
                    sourceDateKey: dateKey,
                    applyUrl,
                  };
                  return (
                    <tr
                      key={`${key}_${idx}`}
                      onClick={() => onSelectJob(selectedItem)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer align-top"
                    >
                      <td className="py-3 pl-5 pr-3 font-mono text-xs tabular-nums text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-900 whitespace-nowrap">
                        {row.company}
                      </td>
                      <td className="py-3 px-3 text-slate-700 max-w-[240px]">
                        {row.roles}
                      </td>
                      <td className="py-3 px-3 text-slate-600">{row.roleType}</td>
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-700">
                        {row.eligibleBatch}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-800 max-w-[180px]">
                        {row.packageLpa}
                      </td>
                      <td className="py-3 px-3 text-slate-600 max-w-[190px]">
                        {row.statusAndDeadline}
                      </td>
                      <td className={`py-3 px-3 text-xs whitespace-nowrap ${confidenceColorClass(row.confidence)}`}>
                        {row.confidence}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-3">
                          {applyUrl && (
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
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectJob(selectedItem);
                            }}
                            className={`text-xs transition-colors ${st.className}`}
                          >
                            {st.text}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section 2: Separate Hirings */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Section 2: Separate Hirings, {minLpa}+ LPA
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Individual startup and MNC/product openings with AI/ML priority and stated or reported pay (max 10 rows)
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
            {separateHirings.length} {separateHirings.length === 1 ? 'opening' : 'openings'}
          </span>
        </div>

        {separateHirings.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            No {minLpa}+ LPA separate openings match the current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[980px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pl-5 pr-3 w-10">#</th>
                  <th className="py-2.5 px-3">Company</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Role type</th>
                  <th className="py-2.5 px-3">Batch</th>
                  <th className="py-2.5 px-3">Exp</th>
                  <th className="py-2.5 px-3">Package (LPA)</th>
                  <th className="py-2.5 px-3">Location</th>
                  <th className="py-2.5 px-3">Status and last date</th>
                  <th className="py-2.5 px-3">Confidence</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {separateHirings.map((row, idx) => {
                  const key = makeJobKey('separate', row.company, row.role);
                  const tracked = trackedMap.get(key);
                  const st = statusLabel(tracked?.status);
                  const applyUrl = findApplyUrl(row.company, row.role, row.applyUrl, sources);
                  const selectedItem: SelectedJobItem = {
                    jobKey: key,
                    section: 'separate',
                    company: row.company,
                    companyType: row.companyType,
                    role: row.role,
                    roleType: row.roleType,
                    eligibleBatch: row.eligibleBatch,
                    experience: row.experience,
                    packageLpa: row.packageLpa,
                    location: row.location,
                    statusAndDeadline: row.statusAndDeadline,
                    confidence: row.confidence,
                    packageBasis: row.packageBasis,
                    sourceDateKey: dateKey,
                    applyUrl,
                  };
                  return (
                    <tr
                      key={`${key}_${idx}`}
                      onClick={() => onSelectJob(selectedItem)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer align-top"
                    >
                      <td className="py-3 pl-5 pr-3 font-mono text-xs tabular-nums text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-900 whitespace-nowrap">
                        {row.company}
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        {row.companyType}
                      </td>
                      <td className="py-3 px-3 text-slate-700 max-w-[210px]">
                        {row.role}
                      </td>
                      <td className="py-3 px-3 text-slate-600">{row.roleType}</td>
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-700">
                        {row.eligibleBatch}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {row.experience}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap">
                        {row.packageLpa}
                      </td>
                      <td className="py-3 px-3 text-slate-600">{row.location}</td>
                      <td className="py-3 px-3 text-slate-600 max-w-[170px]">
                        {row.statusAndDeadline}
                      </td>
                      <td className={`py-3 px-3 text-xs whitespace-nowrap ${confidenceColorClass(row.confidence)}`}>
                        {row.confidence}
                        {row.packageBasis ? (
                          <span className="text-slate-500 font-normal"> · {row.packageBasis}</span>
                        ) : null}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-3">
                          {applyUrl && (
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
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectJob(selectedItem);
                            }}
                            className={`text-xs transition-colors ${st.className}`}
                          >
                            {st.text}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Check Before Applying */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="text-sm font-semibold text-slate-900">Check before applying</h3>
        {checkBeforeApplying.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">
            Verify exact batch eligibility, pay breakdown, and closing dates on each official career portal before submitting.
          </p>
        ) : (
          <ul className="mt-2.5 space-y-2 text-sm text-slate-700 leading-relaxed">
            {checkBeforeApplying.slice(0, 3).map((line, i) => (
              <li key={i} className="flex gap-3">
                <span className="font-mono text-xs text-slate-400 tabular-nums pt-0.5 shrink-0">
                  {i + 1}.
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        )}

        {sources.length > 0 && (
          <div className="mt-5 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowSources((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
            >
              {showSources ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>
                {showSources ? 'Hide' : 'Show'} search sources ({sources.length})
              </span>
            </button>
            {showSources && (
              <ul className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2">
                {sources.map((src, i) => (
                  <li key={`${src.url}_${i}`} className="min-w-0">
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-blue-700 transition-colors max-w-full"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{src.title || src.url}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
