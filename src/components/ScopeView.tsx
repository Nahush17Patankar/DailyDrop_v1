import { useEffect, useState } from 'react';
import {
  ALL_BATCHES,
  ALL_ROLE_TYPES,
  type UserPreferencesRecord,
} from '../types';

interface ScopeViewProps {
  preferences: UserPreferencesRecord;
  saving: boolean;
  onSave: (prefs: Omit<UserPreferencesRecord, 'updatedAtMs'>) => Promise<void>;
}

export function ScopeView({ preferences, saving, onSave }: ScopeViewProps) {
  const [batches, setBatches] = useState<string[]>(preferences.batches);
  const [roleTypes, setRoleTypes] = useState<string[]>(preferences.roleTypes);
  const [minLpa, setMinLpa] = useState<number>(preferences.minLpa);
  const [excludeFees, setExcludeFees] = useState<boolean>(preferences.excludeFees);
  const [includeStartups, setIncludeStartups] = useState<boolean>(preferences.includeStartups);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setBatches(preferences.batches);
    setRoleTypes(preferences.roleTypes);
    setMinLpa(preferences.minLpa);
    setExcludeFees(preferences.excludeFees);
    setIncludeStartups(preferences.includeStartups);
  }, [preferences]);

  const toggleItem = (list: string[], value: string, setter: (next: string[]) => void) => {
    if (list.includes(value)) {
      if (list.length === 1) return;
      setter(list.filter((item) => item !== value));
    } else {
      setter([...list, value]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await onSave({ batches, roleTypes, minLpa, excludeFees, includeStartups });
      setFeedback({ kind: 'ok', text: 'Scope saved. Next daily fetch will use these settings.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not save preferences.',
      });
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-3xl bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
      <div className="px-6 py-5">
        <h2 className="text-base font-semibold text-slate-900">Daily Fetch Scope & Rules</h2>
        <p className="mt-1 text-xs text-slate-500">
          These rules shape every live Google Search fetch. Internships, government jobs, BPO/voice roles, closed drives, and posts older than 30 days are always excluded.
        </p>
      </div>

      <div className="px-6 py-5 space-y-6">
        <div>
          <p className="text-xs font-medium text-slate-700 mb-2.5">Target graduation batches</p>
          <div className="flex flex-wrap gap-2">
            {ALL_BATCHES.map((batch) => {
              const active = batches.includes(batch);
              return (
                <button
                  key={batch}
                  type="button"
                  onClick={() => toggleItem(batches, batch, setBatches)}
                  className={`px-3.5 py-2 text-xs font-mono tabular-nums rounded-lg border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {batch}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-700 mb-2.5">Role types to search</p>
          <div className="flex flex-wrap gap-2">
            {ALL_ROLE_TYPES.map((role) => {
              const active = roleTypes.includes(role);
              return (
                <button
                  key={role}
                  type="button"
                  onClick={() => toggleItem(roleTypes, role, setRoleTypes)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {role}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-1">
          <div>
            <label htmlFor="min-lpa" className="block text-xs font-medium text-slate-700 mb-2">
              Section 2 minimum package (LPA)
            </label>
            <input
              id="min-lpa"
              type="number"
              min={3}
              max={50}
              value={minLpa}
              onChange={(e) => setMinLpa(Math.max(3, Math.min(50, Number(e.target.value) || 8)))}
              className="w-32 px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
            />
          </div>

          <div className="space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer text-sm text-slate-700">
              <input
                type="checkbox"
                checked={includeStartups}
                onChange={(e) => setIncludeStartups(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
              />
              <span>Include AI and tech startups in Section 2</span>
            </label>
            <label className="flex items-start gap-2.5 cursor-pointer text-sm text-slate-700">
              <input
                type="checkbox"
                checked={excludeFees}
                onChange={(e) => setExcludeFees(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
              />
              <span>Exclude paid exams, fees, deposits, and WhatsApp-only drives</span>
            </label>
          </div>
        </div>
      </div>

      <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50 rounded-b-xl">
        <div className="text-xs">
          {feedback ? (
            <span className={feedback.kind === 'ok' ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
              {feedback.text}
            </span>
          ) : (
            <span className="text-slate-500">Default rules match your original tracking prompt.</span>
          )}
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save Scope'}
        </button>
      </div>
    </form>
  );
}
