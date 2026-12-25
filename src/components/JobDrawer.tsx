import { useEffect, useState } from 'react';
import { ExternalLink, Trash2, X } from 'lucide-react';
import { safeExternalUrl, type SelectedJobItem, type TrackedJobRecord, type TrackStatus } from '../types';

interface JobDrawerProps {
  job: SelectedJobItem | null;
  tracked: TrackedJobRecord | null;
  saving: boolean;
  onClose: () => void;
  onSave: (job: SelectedJobItem, status: TrackStatus, notes: string) => Promise<void>;
  onRemove: (jobId: string) => Promise<void>;
}

const STATUS_OPTIONS: Array<{ value: TrackStatus; label: string }> = [
  { value: 'saved', label: 'Saved' },
  { value: 'applied', label: 'Applied' },
  { value: 'interviewing', label: 'Interviewing' },
  { value: 'skipped', label: 'Skipped' },
];

export function JobDrawer({ job, tracked, saving, onClose, onSave, onRemove }: JobDrawerProps) {
  const [status, setStatus] = useState<TrackStatus>(tracked?.status ?? 'saved');
  const [notes, setNotes] = useState<string>(tracked?.notes ?? '');
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setStatus(tracked?.status ?? 'saved');
    setNotes(tracked?.notes ?? '');
    setSaveError(null);
  }, [job?.jobKey, tracked?.status, tracked?.notes]);

  useEffect(() => {
    if (!job) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [job, onClose]);

  if (!job) return null;

  const handleSave = async () => {
    setSaveError(null);
    try {
      await onSave(job, status, notes);
      onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save changes.');
    }
  };

  const handleRemove = async () => {
    if (!tracked) return;
    setSaveError(null);
    try {
      await onRemove(tracked.id);
      onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to remove entry.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Job details">
      <div
        className="fixed inset-0 bg-slate-900/25 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative w-full max-w-md bg-white border-l border-slate-200 h-full flex flex-col">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200">
          <div className="min-w-0">
            <p className="text-xs text-slate-500">
              {job.section === 'mass' ? 'Mass hiring' : 'Separate hiring'}
              {job.companyType && job.companyType !== 'Not stated' ? ` · ${job.companyType}` : ''}
              {job.sourceDateKey ? ` · ${job.sourceDateKey}` : ''}
            </p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900 leading-snug">
              {job.company}
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">{job.role}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors shrink-0"
            aria-label="Close details"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {safeExternalUrl(job.applyUrl) && (
            <a
              href={safeExternalUrl(job.applyUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
            >
              <span>Apply on official site</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>
          )}
          <dl className="divide-y divide-slate-100 text-sm">
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 shrink-0">Package</dt>
              <dd className="text-slate-900 font-mono text-xs tabular-nums text-right">
                {job.packageLpa}
                {job.packageBasis ? ` (${job.packageBasis})` : ''}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 shrink-0">Role type</dt>
              <dd className="text-slate-900 text-right">{job.roleType}</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 shrink-0">Eligible batch</dt>
              <dd className="text-slate-900 font-mono text-xs tabular-nums text-right">
                {job.eligibleBatch}
              </dd>
            </div>
            {job.section === 'separate' && (
              <>
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-slate-500 shrink-0">Experience</dt>
                  <dd className="text-slate-900 font-mono text-xs tabular-nums text-right">
                    {job.experience}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-slate-500 shrink-0">Location</dt>
                  <dd className="text-slate-900 text-right">{job.location}</dd>
                </div>
              </>
            )}
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 shrink-0">Status & deadline</dt>
              <dd className="text-slate-900 text-right">{job.statusAndDeadline}</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 shrink-0">Confidence</dt>
              <dd className="text-slate-900 text-right">{job.confidence}</dd>
            </div>
          </dl>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Application status
            </label>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
              {STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatus(opt.value)}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    status === opt.value
                      ? 'bg-white text-slate-900 border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900 border border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="job-notes" className="block text-xs font-medium text-slate-700 mb-2">
              Personal notes
            </label>
            <textarea
              id="job-notes"
              rows={5}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Referral contact, assessment date, portal ID, or checklist items..."
              className="w-full px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 resize-none"
            />
            <p className="mt-1 text-right text-xs text-slate-400 font-mono tabular-nums">
              {notes.length}/2000
            </p>
          </div>

          {saveError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {saveError}
            </p>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-3">
          {tracked ? (
            <button
              type="button"
              disabled={saving}
              onClick={handleRemove}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove
            </button>
          ) : (
            <span className="text-xs text-slate-400">Not saved yet</span>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {saving ? 'Saving...' : tracked ? 'Update Tracker' : 'Save to Tracker'}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
