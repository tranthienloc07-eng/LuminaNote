# Security Specification: LuminaNote Firestore Rules

## 1. Data Invariants
1. Every document in `/users/{userId}` is strictly private PII owned by `userId` (`request.auth.uid == userId`), with zero public or cross-user list access.
2. Every document in `/notes/{noteId}` and `/events/{eventId}` MUST carry `ownerId == request.auth.uid` on creation and preserve `ownerId` and `createdAt` immutably on update.
3. All document IDs (`userId`, `noteId`, `eventId`) MUST match `^[a-zA-Z0-9_\-]+$` and stay within 128 characters.
4. All string fields enforce strict `.size()` limits, arrays (`tags`, `aiSuggestions`) are bounded (`<= 10` / `<= 8`), and unexpected/shadow keys are blocked via `keys().hasOnly(...)` on create and `diff(existing()).affectedKeys().hasOnly(...)` on update.
5. `createdAt` and `updatedAt` MUST equal `request.time` (server timestamp).

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/notes/n1` -> PERMISSION_DENIED.
2. Unauthenticated write on `/notes/n1` -> PERMISSION_DENIED.
3. Unverified email user creating `/notes/n2` (`email_verified: false`) -> PERMISSION_DENIED.
4. Identity spoofing: User A creating `/notes/n3` with `ownerId: "userB"` -> PERMISSION_DENIED.
5. Shadow field injection on create: `/notes/n4` includes extra key `isAdmin: true` -> PERMISSION_DENIED.
6. Oversized ID poisoning: `/notes/${'a'.repeat(200)}` -> PERMISSION_DENIED.
7. Invalid stage enum: `/notes/n5` with `stage: "hacked_stage"` -> PERMISSION_DENIED.
8. Oversized array poisoning: `/notes/n6` with 25 tags -> PERMISSION_DENIED.
9. Cross-user PII read: User A reading `/users/userB` -> PERMISSION_DENIED.
10. Cross-user list scraping: User A listing `/notes` without `ownerId == userA` filter -> PERMISSION_DENIED.
11. Immutable field tampering: User A updating `ownerId` or `createdAt` on `/notes/n1` -> PERMISSION_DENIED.
12. Fake client timestamp: User A creating `/events/e1` with `createdAt` != `request.time` -> PERMISSION_DENIED.
