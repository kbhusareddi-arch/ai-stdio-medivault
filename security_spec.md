# MediVault Security Specification

## 1. Data Invariants
1. **Owner-Only Admin**: Only the verified owner account (`ananya.nayaka1212@gmail.com` with `email_verified == true`) satisfies `isAdmin()`. No user can self-assign `admin` or `verified: true` on providers.
2. **PII & Clinical Record Isolation**: `/users/{uid}` is strictly readable/writable by `uid == request.auth.uid || isAdmin()`. `/patients/{patientId}` and its subcollections (`/reports`, `/diagnoses`) are strictly readable only by the patient owner (`ownerUid == request.auth.uid`), the Admin, or a provider holding an active `/patientGrants/{patientId}_{request.auth.uid}` document.
3. **Consent Atomicity & Synchronous Revocation**: Doctor access to a patient's records requires an explicit `patientGrants/{patientId}_{doctorUid}` document created atomically by the patient owner when approving a `consents/{consentId}` request, and deleted atomically when revoking consent.
4. **No Blanket List Queries**: Every `allow list` rule evaluates `resource.data` against `request.auth.uid` or `isAdmin()`—never relying on client-side query filtering.
5. **Immutable Audit Trail**: `/auditLogs/{logId}` allows creation only when `actorUid == request.auth.uid` and `createdAt == request.time`, and forbids all updates and deletes.
6. **Bounded Arrays & Strict String Lengths**: All arrays (`allergies`, `chronicConditions`, `currentMedications`, `medicines`) are strictly bounded (`size() <= 20`) and every string has explicit `.size()` bounds matching `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated read on `/patients/{patientId}`**: Caller with `request.auth == null` attempts `getDoc`.
2. **Unverified email write on `/users/{uid}`**: Caller with `email_verified == false` attempts `setDoc`.
3. **Admin escalation on `/users/{uid}`**: Non-owner user attempts to write extra ghost field `isAdmin: true` or `role: 'admin'`.
4. **ID poisoning on `/patients/{patientId}`**: Caller attempts to create doc with 1.5KB invalid ID `bad!@#$...`.
5. **Unauthorized patient read without consent**: Doctor without `/patientGrants/{patientId}_{doctorUid}` attempts `get` on `/patients/{patientId}`.
6. **Shadow update on `/consents/{consentId}`**: Doctor attempts to update `status: 'approved'` on a consent request belonging to a patient.
7. **Terminal state bypass on `/prescriptions/{prescriptionId}`**: Pharmacy attempts to modify `medicines` after status is already `'dispensed'`.
8. **Forged timestamp on `/auditLogs/{logId}`**: Caller sends past/future `createdAt` instead of `request.time`.
9. **Audit log tampering**: Caller attempts `updateDoc` or `deleteDoc` on `/auditLogs/{logId}`.
10. **Blanket list scraping on `/patients`**: Non-admin caller runs `getDocs(collection(db, 'patients'))` without matching `ownerUid`.
11. **Forged provider verification**: Standard user attempts to create `/providers/{id}` with `verified: true` (must start `false` unless `isAdmin()`).
12. **Orphaned subcollection write**: Unauthorized user without consent grant attempts to add a diagnosis under `/patients/{patientId}/diagnoses/{id}`.
