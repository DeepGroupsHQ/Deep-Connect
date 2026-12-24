# Firestore Security Specification (Deep Connect)

## 1. Data Invariants
1. **Default Deny**: Any path not explicitly matched (`/ai_artifacts/{artifactId}`, `/arcade_scores/{scoreId}`) is denied for all reads and writes.
2. **Ownership Isolation**: Every document in `ai_artifacts` and `arcade_scores` belongs to a single verified Firebase Auth user (`ownerId == request.auth.uid`). Non-owners cannot `get`, `list`, `update`, or `delete` another user's records (except verified bootstrapped admin `navadeepnaik2@gmail.com`).
3. **Strict Schema & Size Bounds**: Every document enforces exact key allowlists (`hasAll` + `hasOnly`), string length limits matching `firebase-blueprint.json`, regex-hardened IDs (`^[a-zA-Z0-9_\-]+$`, max 128 chars), and server-generated `createdAt == request.time`.
4. **Immutability**: `ownerId` and `createdAt` are immutable after creation; `arcade_scores` documents are strictly append-only (`allow update: if false`).
5. **Query Enforcement**: `allow list` strictly checks `resource.data.ownerId == request.auth.uid || isAdmin()` so unauthenticated or unscoped collection scraping is rejected by Firestore itself.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Write**: Creating `/ai_artifacts/art_1` with `request.auth == null`.
2. **Unverified Email Write**: Creating `/ai_artifacts/art_2` with `email_verified == false`.
3. **Identity Spoofing on Create**: Creating `/ai_artifacts/art_3` where `ownerId != request.auth.uid`.
4. **Shadow Field Injection**: Creating `/ai_artifacts/art_4` with extra field `isAdmin: true`.
5. **Document ID Poisoning**: Creating `/ai_artifacts/bad..id!@#` or >128-char ID.
6. **Client-Forged Timestamp**: Creating `/ai_artifacts/art_5` with `createdAt != request.time`.
7. **Denial-of-Wallet Oversized String**: Creating `/ai_artifacts/art_6` with 10KB `summary` (>4000 chars).
8. **Invalid Enum Kind**: Creating `/ai_artifacts/art_7` with `kind: "arbitrary_script"`.
9. **Immutable Owner Transfer**: Updating `/ai_artifacts/art_1` to change `ownerId` or `createdAt`.
10. **Admin Email Spoofing**: Reading/deleting another user's doc using admin email with `email_verified: false`.
11. **Score Tampering (Update)**: Attempting to update `/arcade_scores/score_1` to inflate `score`.
12. **Unscoped Collection Scraping**: Running `list` on `/ai_artifacts` or `/arcade_scores` without `where('ownerId', '==', uid)` as a non-admin.
