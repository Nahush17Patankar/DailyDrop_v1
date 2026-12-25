import { Trash2 } from 'lucide-react';
import type { FetchRunRecord } from '../types';

interface HistoryViewProps {
  runs: FetchRunRecord[];
  activeRunId: string | null;
  onOpenRun: (runId: string) => void;
  onDeleteRun: (runId: string) => Promise<void>;
  onFetchNow: () => void;
  fetching: boolean;
}

export function HistoryView({
  runs,
  activeRunId,
  onOpenRun,
  onDeleteRun,
  onFetchNow,
  fetching,
}: HistoryViewProps) {
  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex items-baseline justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Fetch History</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Browse every saved daily snapshot and reopen any past briefing
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
          {runs.length} {runs.length === 1 ? 'run' : 'runs'}
        </span>
      </div>

      {runs.length === 0 ? (
        <div className="px-5 py-12 text-center">
          <p className="text-sm font-medium text-slate-900">No fetch history yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Run your first daily fetch to archive today&apos;s openings here.
          </p>
          <button
            type="button"
            disabled={fetching}
            onClick={onFetchNow}
            className="mt-5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {fetching ? 'Fetching...' : "Fetch Today's Jobs"}
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[700px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 pl-5 pr-3">Date</th>
                <th className="py-2.5 px-3">Fetched at</th>
                <th className="py-2.5 px-3">Scope</th>
                <th className="py-2.5 px-3 text-right">Mass</th>
                <th className="py-2.5 px-3 text-right">8–12+ LPA</th>
                <th className="py-2.5 px-3 text-right">Sources</th>
                <th className="py-2.5 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {runs.map((run) => {
                const isActive = run.id === activeRunId;
                const timeStr = new Date(run.fetchedAtMs).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <tr
                    key={run.id}
                    className={`transition-colors ${isActive ? 'bg-slate-50' : 'hover:bg-slate-50/70'}`}
                  >
                    <td className="py-3 pl-5 pr-3 font-medium text-slate-900 whitespace-nowrap">
                      {run.dateLabel}
                      {isActive ? <span className="ml-2 text-xs font-normal text-blue-700">Current</span> : null}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {timeStr}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">{run.scopeLabel}</td>
                    <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-800 text-right">
                      {run.massCount}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-800 text-right">
                      {run.separateCount}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-500 text-right">
                      {run.sources.length}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => onOpenRun(run.id)}
                          className="text-xs font-medium text-slate-900 hover:text-blue-700 transition-colors"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRun(run.id)}
                          className="text-slate-400 hover:text-red-700 transition-colors"
                          aria-label={`Delete run from ${run.dateLabel}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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
  );
}
