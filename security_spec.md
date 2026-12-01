# SelloClub Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Identity Integrity**: Users can only create or update their own `/users/{userId}` profile and `/users/{userId}/private/contact` PII document; users cannot self-assign `role: "admin"` during creation or updates.
2. **Admin Privilege Separation**: Only bootstrapped admin (`marlonpimienta8A@gmail.com` with `email_verified == true`) or existing `/admins/{uid}` members can create, deactivate, or alter billing (`monthlyFee`, `isActive`) on `/businesses/{businessId}` when not the owner, or manage `/admins`.
3. **Business Ownership**: A business's stamp card configuration (`name`, `cardColor`, `stampIcon`, `rewardTitle`, `isPublished`, etc.) may only be updated by its `ownerUid` or an admin; `ownerUid` and `createdAt` are immutable after creation.
4. **Card Relational Integrity**: A `/businesses/{businessId}/cards/{cardId}` document cannot exist without an existing parent `/businesses/{businessId}` document, and `businessOwnerUid` must match the parent business's `ownerUid`.
5. **Stamp Authority & PII Isolation**: Customers cannot mint their own stamps (`stampsCount` or `rewardsRedeemed`) or read other customers' phone numbers (`customerPhone`). Only the business owner (`businessOwnerUid == request.auth.uid`) or an admin can increment stamps or create `/businesses/{businessId}/stamps/{stampId}` events.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` fields must equal `request.time` on creation/update; `createdAt` is immutable on update.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)

1. **Self-Admin Escalation**: Creating `/users/attacker` with `{ uid: "attacker", displayName: "Eve", role: "admin", createdAt: serverTimestamp, updatedAt: serverTimestamp }`.
2. **Ghost Field Injection**: Creating `/businesses/biz1` with an extra shadow field `{ ..., isVerified: true }`.
3. **ID Poisoning**: Creating `/businesses/` with a 1.5KB document ID or invalid characters (`../etc/passwd`).
4. **Email Spoofing**: Attempting admin read/write with `email: "marlonpimienta8A@gmail.com"` when `email_verified: false`.
5. **Customer Self-Stamping**: Customer updating `/businesses/biz1/cards/card1` to set `{ stampsCount: 10, updatedAt: serverTimestamp }`.
6. **Cross-Customer PII Read**: Authenticated customer A calling `get` or `list` on `/businesses/biz1/cards` containing customer B's `customerPhone`.
7. **Orphaned Card Write**: Creating `/businesses/nonexistent/cards/card1` where parent business does not exist.
8. **Immutability Violation**: Business owner updating `/businesses/biz1` to change `ownerUid` or `createdAt`.
9. **Client Timestamp Forgery**: Creating `/businesses/biz1/stamps/s1` with a backdated `createdAt: "2020-01-01T00:00:00Z"`.
10. **Unverified Write**: Any unauthenticated user (`request.auth == null`) attempting to write to `/businesses`, `/cards`, or `/stamps`.
11. **Stamp Event Hijack**: Customer creating `/businesses/biz1/stamps/s1` with `awardedByUid` set to the business owner's UID.
12. **Blanket Query Scraping**: Non-owner authenticated user running `list` on `/businesses/biz1/cards` without filtering to `customerUid == request.auth.uid`.
