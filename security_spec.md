# FreshTrack Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}/...` belongs strictly to `userId` (`request.auth.uid == userId`).
2. Every write requires an authenticated user with `request.auth.token.email_verified == true`.
3. `uid` / `ownerId` fields are immutable and must equal `request.auth.uid` on create and update.
4. `createdAt` and `fetchedAt` are server-validated (`request.time`) and immutable on update.
5. `fetchRuns` snapshots are immutable records once stored (create, read, delete only — no client tampering updates).
6. All bounded arrays enforce strict `.size()` caps: `batches <= 6`, `roleTypes <= 10`, `massHirings <= 10`, `separateHirings <= 10`, `checkBeforeApplying <= 3`, `sources <= 30`.
7. PII (`email`, `displayName`) lives exclusively in `/users/{userId}/private/profile` with owner-only read/write.
8. All document IDs (`userId`, `runId`, `jobId`) pass `isValidId()`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/users/alice/fetchRuns`.
2. Unverified email user writing `/users/alice/trackedJobs/job_1`.
3. Cross-user read: `bob` reading `/users/alice/private/profile`.
4. Cross-user list: `bob` listing `/users/alice/trackedJobs`.
5. Identity spoof: `alice` creating `/users/alice/trackedJobs/job_2` with `ownerId: "bob"`.
6. Shadow field injection: `alice` adding `isVerified: true` to `/users/alice/trackedJobs/job_3`.
7. Oversized ID poisoning: `alice` creating `/users/alice/trackedJobs/<200-char-id>`.
8. Oversized string DoW: `alice` setting `notes` to 5,000 characters on a tracked job.
9. Invalid status enum: `alice` setting `status: "hired_admin"` on a tracked job.
10. Array overflow: `alice` saving a `FetchRun` with 11 items in `massHirings`.
11. Timestamp tampering: `alice` creating a `TrackedJob` with backdated `createdAt`.
12. Mutating immutable field: `alice` updating `ownerId` or `createdAt` on an existing `TrackedJob`.
