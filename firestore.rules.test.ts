/**
 * Security Rule Verification Suite (Dirty Dozen Test Matrix)
 * Verifies every adversarial payload defined in security_spec.md against DRAFT_firestore.rules / firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'create' | 'update' | 'get' | 'list';
  expected: 'PERMISSION_DENIED';
  guardReason: string;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-Admin Escalation',
    path: '/users/attacker',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardReason: "incoming().role in ['negocio', 'cliente'] unless isAdmin()",
  },
  {
    id: 2,
    name: 'Ghost Field Injection',
    path: '/businesses/biz1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardReason: 'isValidBusiness enforces strict keys().hasOnly(...)',
  },
  {
    id: 3,
    name: 'ID Poisoning',
    path: '/businesses/invalid..id',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardReason: "isValidId enforces size <= 128 and regex '^[a-zA-Z0-9_\\\\-]+$'",
  },
  {
    id: 4,
    name: 'Email Spoofing',
    path: '/admins/spoof',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardReason: 'isAdmin() requires isVerifiedUser() (email_verified == true)',
  },
  {
    id: 5,
    name: 'Customer Self-Stamping',
    path: '/businesses/biz1/cards/card1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    guardReason: "customer update branch restricts affectedKeys().hasOnly(['customerName', 'customerPhone', 'updatedAt'])",
  },
  {
    id: 6,
    name: 'Cross-Customer PII Read',
    path: '/businesses/biz1/cards/card2',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    guardReason: 'Only card customerUid, business ownerUid, or admin can get cards containing customerPhone',
  },
  {
    id: 7,
    name: 'Orphaned Card Write',
    path: '/businesses/nonexistent/cards/card1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardReason: 'exists(/databases/$(database)/documents/businesses/$(businessId)) required on create',
  },
  {
    id: 8,
    name: 'Immutability Violation',
    path: '/businesses/biz1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    guardReason: 'incoming().ownerUid == existing().ownerUid and incoming().createdAt == existing().createdAt',
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery',
    path: '/businesses/biz1/stamps/s1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardReason: 'incoming().createdAt == request.time strictly enforced',
  },
  {
    id: 10,
    name: 'Unverified Write',
    path: '/businesses/biz1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardReason: 'isVerifiedUser() requires request.auth != null && email_verified == true',
  },
  {
    id: 11,
    name: 'Stamp Event Hijack',
    path: '/businesses/biz1/stamps/s1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardReason: 'incoming().awardedByUid == request.auth.uid and ownerUid check enforced',
  },
  {
    id: 12,
    name: 'Blanket Query Scraping',
    path: '/businesses/biz1/cards',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    guardReason: 'allow list requires customerUid == request.auth.uid or businessOwnerUid == request.auth.uid or isAdmin()',
  },
];
