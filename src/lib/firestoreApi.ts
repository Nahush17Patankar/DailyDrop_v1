import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_PREFERENCES,
  type FetchRunRecord,
  type GroundingSource,
  type MassHiringRow,
  type SelectedJobItem,
  type SeparateHiringRow,
  type TrackedJobRecord,
  type TrackStatus,
  type UserPreferencesRecord,
} from '../types';

function clamp(val: string | undefined | null, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function toMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number') return value;
  return Date.now();
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}/private/profile`;
  const ref = doc(db, 'users', user.uid, 'private', 'profile');
  try {
    const snap = await getDoc(ref);
    const email = clamp(user.email, 256, 'unknown@example.com');
    const displayName = clamp(user.displayName, 120, email.split('@')[0] || 'Student');
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      if (existing.displayName !== displayName || existing.email !== email) {
        await updateDoc(ref, {
          displayName,
          email,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadPreferences(uid: string): Promise<UserPreferencesRecord> {
  const path = `users/${uid}/settings/preferences`;
  const ref = doc(db, 'users', uid, 'settings', 'preferences');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return { ...DEFAULT_PREFERENCES };
    }
    const data = snap.data();
    return {
      batches: Array.isArray(data.batches)
        ? data.batches.filter((x): x is string => typeof x === 'string').slice(0, 6)
        : DEFAULT_PREFERENCES.batches,
      roleTypes: Array.isArray(data.roleTypes)
        ? data.roleTypes.filter((x): x is string => typeof x === 'string').slice(0, 10)
        : DEFAULT_PREFERENCES.roleTypes,
      minLpa: typeof data.minLpa === 'number' ? data.minLpa : DEFAULT_PREFERENCES.minLpa,
      excludeFees: typeof data.excludeFees === 'boolean' ? data.excludeFees : true,
      includeStartups: typeof data.includeStartups === 'boolean' ? data.includeStartups : true,
      updatedAtMs: toMs(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePreferences(
  uid: string,
  prefs: Omit<UserPreferencesRecord, 'updatedAtMs'>,
): Promise<UserPreferencesRecord> {
  const path = `users/${uid}/settings/preferences`;
  const ref = doc(db, 'users', uid, 'settings', 'preferences');
  const payload = {
    ownerId: uid,
    batches: prefs.batches.slice(0, 6).map((b) => clamp(b, 16)),
    roleTypes: prefs.roleTypes.slice(0, 10).map((r) => clamp(r, 40)),
    minLpa: Math.max(0, Math.min(100, Number(prefs.minLpa) || 8)),
    excludeFees: Boolean(prefs.excludeFees),
    includeStartups: Boolean(prefs.includeStartups),
    updatedAt: serverTimestamp(),
  };
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, {
        batches: payload.batches,
        roleTypes: payload.roleTypes,
        minLpa: payload.minLpa,
        excludeFees: payload.excludeFees,
        includeStartups: payload.includeStartups,
        updatedAt: serverTimestamp(),
      });
    }
    return {
      batches: payload.batches,
      roleTypes: payload.roleTypes,
      minLpa: payload.minLpa,
      excludeFees: payload.excludeFees,
      includeStartups: payload.includeStartups,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadFetchRuns(uid: string): Promise<FetchRunRecord[]> {
  const path = `users/${uid}/fetchRuns`;
  try {
    const q = query(
      collection(db, 'users', uid, 'fetchRuns'),
      where('ownerId', '==', uid),
      orderBy('fetchedAt', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        dateKey: String(data.dateKey ?? ''),
        dateLabel: String(data.dateLabel ?? ''),
        scopeLabel: String(data.scopeLabel ?? ''),
        massHirings: Array.isArray(data.massHirings) ? (data.massHirings as MassHiringRow[]) : [],
        separateHirings: Array.isArray(data.separateHirings) ? (data.separateHirings as SeparateHiringRow[]) : [],
        checkBeforeApplying: Array.isArray(data.checkBeforeApplying)
          ? (data.checkBeforeApplying as string[])
          : [],
        sources: Array.isArray(data.sources) ? (data.sources as GroundingSource[]) : [],
        massCount: Number(data.massCount ?? 0),
        separateCount: Number(data.separateCount ?? 0),
        fetchedAtMs: toMs(data.fetchedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveFetchRun(
  uid: string,
  input: {
    dateKey: string;
    dateLabel: string;
    scopeLabel: string;
    massHirings: MassHiringRow[];
    separateHirings: SeparateHiringRow[];
    checkBeforeApplying: string[];
    sources: GroundingSource[];
  },
): Promise<FetchRunRecord> {
  const runId = `run_${input.dateKey.replace(/-/g, '')}_${Date.now()}`;
  const path = `users/${uid}/fetchRuns/${runId}`;
  const ref = doc(db, 'users', uid, 'fetchRuns', runId);

  const massHirings = input.massHirings.slice(0, 10);
  const separateHirings = input.separateHirings.slice(0, 10);
  const checkBeforeApplying = input.checkBeforeApplying.slice(0, 3).map((s) => clamp(s, 400));
  const sources = input.sources.slice(0, 30);

  const payload = {
    ownerId: uid,
    dateKey: clamp(input.dateKey, 10, '2026-01-01'),
    dateLabel: clamp(input.dateLabel, 64, input.dateKey),
    scopeLabel: clamp(input.scopeLabel, 200, ''),
    massHirings,
    separateHirings,
    checkBeforeApplying,
    sources,
    massCount: massHirings.length,
    separateCount: separateHirings.length,
    fetchedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return {
      id: runId,
      ownerId: uid,
      dateKey: payload.dateKey,
      dateLabel: payload.dateLabel,
      scopeLabel: payload.scopeLabel,
      massHirings,
      separateHirings,
      checkBeforeApplying,
      sources,
      massCount: payload.massCount,
      separateCount: payload.separateCount,
      fetchedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteFetchRun(uid: string, runId: string): Promise<void> {
  const path = `users/${uid}/fetchRuns/${runId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'fetchRuns', runId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadTrackedJobs(uid: string): Promise<TrackedJobRecord[]> {
  const path = `users/${uid}/trackedJobs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'trackedJobs'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(150),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        section: data.section === 'separate' ? 'separate' : 'mass',
        company: String(data.company ?? ''),
        companyType: String(data.companyType ?? ''),
        role: String(data.role ?? ''),
        roleType: String(data.roleType ?? ''),
        eligibleBatch: String(data.eligibleBatch ?? ''),
        experience: String(data.experience ?? ''),
        packageLpa: String(data.packageLpa ?? ''),
        location: String(data.location ?? ''),
        statusAndDeadline: String(data.statusAndDeadline ?? ''),
        confidence: String(data.confidence ?? ''),
        packageBasis: String(data.packageBasis ?? ''),
        sourceDateKey: String(data.sourceDateKey ?? ''),
        status: (['saved', 'applied', 'interviewing', 'skipped'].includes(data.status)
          ? data.status
          : 'saved') as TrackStatus,
        notes: String(data.notes ?? ''),
        createdAtMs: toMs(data.createdAt),
        updatedAtMs: toMs(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertTrackedJob(
  uid: string,
  item: SelectedJobItem,
  status: TrackStatus,
  notes: string,
  existsAlready: boolean,
  existingCreatedAtMs?: number,
): Promise<TrackedJobRecord> {
  const jobId = item.jobKey;
  const path = `users/${uid}/trackedJobs/${jobId}`;
  const ref = doc(db, 'users', uid, 'trackedJobs', jobId);
  const safeNotes = clamp(notes, 2000, '');

  try {
    if (!existsAlready) {
      await setDoc(ref, {
        ownerId: uid,
        section: item.section,
        company: clamp(item.company, 120, 'Unknown'),
        companyType: clamp(item.companyType, 40, ''),
        role: clamp(item.role, 220, 'Not stated'),
        roleType: clamp(item.roleType, 120, 'Not stated'),
        eligibleBatch: clamp(item.eligibleBatch, 80, 'Not stated'),
        experience: clamp(item.experience, 80, 'Not stated'),
        packageLpa: clamp(item.packageLpa, 160, 'Not stated'),
        location: clamp(item.location, 120, 'Not stated'),
        statusAndDeadline: clamp(item.statusAndDeadline, 180, 'Not stated'),
        confidence: clamp(item.confidence, 60, 'Medium'),
        packageBasis: clamp(item.packageBasis, 40, ''),
        sourceDateKey: clamp(item.sourceDateKey, 10, '2026-01-01'),
        status,
        notes: safeNotes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        status,
        notes: safeNotes,
        updatedAt: serverTimestamp(),
      });
    }
    const now = Date.now();
    return {
      id: jobId,
      ownerId: uid,
      section: item.section,
      company: clamp(item.company, 120, 'Unknown'),
      companyType: clamp(item.companyType, 40, ''),
      role: clamp(item.role, 220, 'Not stated'),
      roleType: clamp(item.roleType, 120, 'Not stated'),
      eligibleBatch: clamp(item.eligibleBatch, 80, 'Not stated'),
      experience: clamp(item.experience, 80, 'Not stated'),
      packageLpa: clamp(item.packageLpa, 160, 'Not stated'),
      location: clamp(item.location, 120, 'Not stated'),
      statusAndDeadline: clamp(item.statusAndDeadline, 180, 'Not stated'),
      confidence: clamp(item.confidence, 60, 'Medium'),
      packageBasis: clamp(item.packageBasis, 40, ''),
      sourceDateKey: clamp(item.sourceDateKey, 10, '2026-01-01'),
      status,
      notes: safeNotes,
      createdAtMs: existingCreatedAtMs ?? now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, existsAlready ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function removeTrackedJob(uid: string, jobId: string): Promise<void> {
  const path = `users/${uid}/trackedJobs/${jobId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'trackedJobs', jobId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
