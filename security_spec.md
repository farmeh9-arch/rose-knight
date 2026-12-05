# Security Specification — The Rose Knight Firestore Rules

## 1. Data Invariants
- A `Lead` document must contain strictly validated `name` (1–80 chars), `birthdate` (2–80 chars), `phone` (8–24 chars matching `^[0-9+]+$`), `sessionId` (6–80 chars matching `^[a-zA-Z0-9_\-]+$`), optional `notes` (<= 240 chars), and `createdAt == request.time`.
- Visitors can append new `Lead` and `Completion` documents (`allow create`), but PII (`Lead` and `Completion` reads, lists, updates, and deletes) is strictly locked to verified Admins (`isAdmin()`).
- Document IDs on single-document operations must satisfy `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated `get` on `/leads/{leadId}` (PII leak attempt).
2. Unauthenticated `list` on `/leads` (bulk PII scraping attempt).
3. Signed-in non-admin user `list` on `/leads`.
4. Unverified email spoofing (`email == "farmeh9@gmail.com"`, `email_verified == false`) reading `/leads`.
5. Creating a `/leads/{leadId}` doc with a shadow field (`isAdmin: true`).
6. Creating a `/leads/{leadId}` doc with a forged past/future `createdAt` timestamp (`createdAt != request.time`).
7. Creating a `/leads/{leadId}` doc with a 200KB `name` string (resource exhaustion).
8. Creating a `/leads/{leadId}` doc with invalid `phone` format (`"<script>alert(1)</script>"`).
9. Creating a `/leads/{leadId}` doc with an invalid document ID containing spaces or slashes (`"bad id!"`).
10. Unauthenticated `update` on an existing `/leads/{leadId}` document.
11. Unauthenticated `delete` on an existing `/leads/{leadId}` document.
12. Non-admin `create` or `update` on `/admins/{uid}` (self-assigned privilege escalation).
