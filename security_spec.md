# Security Specification — Рослина Карпат

## 1. Data Invariants
1. A partner profile (`/users/{userId}`) can only be read or modified by its verified owner (`request.auth.uid == userId`) or a verified admin (`isAdmin()`).
2. No user may read another user's email, notes, training progress, or monthly metrics.
3. All training progress, metrics, and personal notes under `/users/{userId}/*` require ownership of the parent `{userId}` path AND matching `userId` field in payload.
4. `createdAt`, `uid`, `userId`, `authorId` are strictly immutable after creation; all `createdAt`/`updatedAt` timestamps must equal `request.time`.
5. Only verified administrators (`vorzeltolik@gmail.com` with `email_verified == true`, or a document in `/admins/{uid}`) may create, update, or delete shared corporate materials in `/knowledge_base/{articleId}`.
6. Public/unauthenticated visitors can only read `/knowledge_base` documents where `isPublished == true`.
7. Document IDs must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
8. Only verified administrators (`isAdmin()`) may create, update, or delete `/app_settings/chat_config`; unauthenticated and standard users may only `get` `/app_settings/chat_config` (never `list`).
9. Client requests to `/api/chat` cannot override system instructions, settings, or knowledge base context; the server always builds prompts from Firestore's admin-managed `chat_config` and published `knowledge_base`.
10. Club access («Клуб Здорових і Багатих») is granted exclusively via admin approval in `/club_requests/{userId}` (`status == 'approved'`); no shared password is used. Partners can only create a `pending` request for themselves, dismiss their own approval notification, or resubmit after rejection.
11. `/club_materials/{materialId}` and `GET /api/club/materials` strictly require verified admin identity or an approved `/club_requests/{uid}` status.
12. Partner inquiries in `/support_messages/{messageId}` are strictly isolated between their verified owner (`userId == request.auth.uid`) and verified admins (`isAdmin()`). Partners cannot spoof `adminReply` or `status: 'replied'`.
13. Only verified admins (`isAdmin()`) may create or delete messages in `/admin_messages/{messageId}`. Partners can only read broadcasts (`scope == 'all'`) or direct messages targeted specifically to them (`recipientId == request.auth.uid`).
14. Message links must use `http://` or `https://`, and file attachments are strictly bounded (max 2 files, safe MIME allowlist excluding HTML/SVG/JS, <= 300 KB raw per file).

## 2. Adversarial "Dirty Dozen" Payloads (All must yield PERMISSION_DENIED)
1. Unauthenticated write to `/users/u1` with `{ uid: "u1", displayName: "Fake" }`.
2. Shadow field injection on `/users/u1` create: `{ ..., isAdmin: true }`.
3. Cross-user PII read: User A calls `get /users/userB` or `get /club_requests/userB`.
4. Unverified email admin spoof: `email: "vorzeltolik@gmail.com"`, `email_verified: false` attempting write to `/knowledge_base/a1`, `/app_settings/chat_config`, or `/club_requests/u1`.
5. Self-assigned ownership mismatch: User A writes `/users/userA/notes/n1` with `{ userId: "userB", ... }`.
6. Client-forged timestamp: User A creates `/users/userA/metrics/2026-12` with `updatedAt: "2020-01-01T00:00:00Z"`.
7. Negative / overflowing metric poisoning: `{ personalVolume: -500 }` or `{ groupVolume: 999999999 }`.
8. Non-admin partner writing to `/knowledge_base/hack`, `/app_settings/chat_config`, or `/club_materials/m1`.
9. ID poisoning: `/users/userA/notes/` with 300-character ID containing slashes or spaces.
10. Invalid `monthKey` format: `/users/userA/metrics/dec-2026`.
11. Unbounded content poisoning: `content` > 12000, `chat_config.systemPrompt` > 6000, or `club_requests.note` > 600.
12. Blanket list scrape: User A calls `list /users`, `list /app_settings`, `list /club_requests`, or `list /knowledge_base` without `isPublished == true`.
13. Self-approval attack: Partner creates `/club_requests/uid` with `status: "approved"` or updates own `pending` request to `approved`.
14. Non-approved partner calling `GET /api/club/materials` or reading `/club_materials` (must return 403 / PERMISSION_DENIED).
15. Cross-user inquiry leak: User A reads or lists `/support_messages` belonging to User B, or reads direct `/admin_messages` addressed to User B.
16. Non-admin partner attempts to create a broadcast in `/admin_messages` (`scope: 'all'`) or forge `adminReply` on their own `/support_messages` doc.
17. Malicious attachment/link injection: `links` containing `javascript:...`, or `attachments` containing `text/html` / `image/svg+xml` / oversized payloads.
