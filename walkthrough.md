# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Cross-Business Access & Wallet Pass Forgery | `server.ts`, `src/context/LoyaltyContext.tsx`, `src/components/ui/customer-wallet.tsx` | `server.ts:729-779`, `1147-1242`, `1552-2293` | Mutating cashier routes trusted client-supplied `businessOwnerUid` without checking Firestore ownership, and `/api/wallet/prepare-pass`, `/api/notifications`, `/api/coupons`, and `/api/referrals/stats` allowed unauthorized requests or client-tampered stamp counts. | Critical | Fixed | Added `verifyBusinessOwnership` against Firestore REST for business routes, signed per-card HMAC-SHA256 `cardAccessToken` (`sct1.*`) verified with constant-time comparison for guest wallet calls, and enforced authoritative server stamp/reward counts. |
| Untrusted Customer Registration Fields | `server.ts` | `1309-1404` | `/api/customers/register` accepted client-supplied `businessOwnerUid`, `totalStampsRequired`, and `customerUid` without validating business ownership or existence in Firestore. | High | Fixed | Server now fetches authoritative `ownerUid` and `totalStamps` from Firestore, generates `customerUid` server-side, and returns `cardAccessToken` only for newly registered cards (`created: true`). |
| Missing HTTP Security Headers, Strict CORS & Config Exposure Shield | `server.ts` | `1034-1127` | The Express server did not emit CSP, `X-Content-Type-Options`, `Referrer-Policy`, or HSTS headers, lacked explicit `/api` CORS origin validation, and relied on middleware order to avoid exposing `.env*`, `.git*`, or config files. | High | Fixed | Added global security headers, disabled `x-powered-by`, added strict `/api` CORS origin checks (returning `403` on untrusted origins), and blocked sensitive file paths (`BLOCKED_PATH_RE`) with `404`. |
| Missing Rate Limiting on Authenticated Routes & Unhandled Error Leaks | `server.ts` | `1131-1135`, `2296-2303` | Authenticated endpoints lacked rate limiting and Express had no terminal error handler to normalize malformed JSON or unexpected errors. | Medium | Fixed | Applied `authReadLimiter` and `authWriteLimiter` across all authenticated API routes and added a terminal error handler returning generic messages. |
| Missing Client Login Throttling & Auth Persistence Binding | `src/components/ui/sign-in-3.tsx`, `src/lib/firebase.ts` | `sign-in-3.tsx:64-156`, `firebase.ts:18-24` | The sign-in form allowed unlimited consecutive failed password attempts and the "Keep signed in" checkbox did not configure Firebase Auth persistence. | Medium | Fixed | Added a 30-second client lockout after 5 consecutive credential failures and wired `applyAuthPersistence(rememberSession)` using `browserLocalPersistence` / `browserSessionPersistence`. |
| Inline Event Handler & Missing `SESSION_SECRET` Placeholder | `landing/index.html`, `.env.example` | `landing/index.html:88`, `.env.example:11` | `landing/index.html` used an inline `onclick` attribute incompatible with stricter CSP policies, and `.env.example` lacked a placeholder for the server signing secret. | Low | Fixed | Replaced inline `onclick` with an `addEventListener` hook (`brand-home-btn`) and added an empty `SESSION_SECRET=` entry to `.env.example`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Firebase Admin & Database Rules | `firestore.rules` | Enforces default-deny, strict field allow-lists (`hasOnly`), ID format validation (`^[a-zA-Z0-9_-]{1,128}$`), owner/createdAt immutability, verified-email admin checks, and server-timestamp enforcement. |
| Secret Management & `.gitignore` | `.gitignore`, `.env.example` | Excludes `.env*`, `firebase-applet-config.json`, `.wallet-passes.json`, `.wallet-data.json`, and private key files (`*.pem`, `*.key`) from version control; `.env.example` holds empty placeholders only. |
| Cryptographic ID & Coupon Generation | `src/lib/utils.ts`, `server.ts` | Uses `crypto.getRandomValues` in the browser (`createSafeId`, `generateCouponCode`) and Node `crypto.randomBytes`/`crypto.createHmac` on the server instead of `Math.random()`. |
| Safe URL & File Handling | `src/lib/utils.ts`, `server.ts` | Rejects non-HTTPS external image URLs (`http:` blocked), validates MIME/extension and 10 MB upload cap before canvas compression, and caps logo payloads under 62 KB. |
| Safe UI Rendering & Error Handling | `src/lib/firebase.ts`, `src/` | React renders text safely without `dangerouslySetInnerHTML`, `innerHTML`, or `eval`; `handleFirestoreError` strips user identity fields before logging/throwing. |

## PoC Verification

### Unauthenticated Google Wallet Pass Preparation & Stamp Tampering
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Authorization & Client-Controlled Pass Balance |
| Impact | Critical |
| Affected File | `server.ts:1147-1242` |
| Test Scenario | `POST /api/wallet/prepare-pass` sent without `x-card-token` or `Authorization`, and again with a valid `x-card-token` while tampering `stampsCount: 99` in the request body. |

#### How It Was Fixed
The endpoint now requires either a valid HMAC-signed `x-card-token` matching `(cardId, businessId)` or a verified Firebase `Bearer` token belonging to the business owner, and overrides client-supplied stamp/redeemed counters with authoritative values stored on the server.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request arrives at `POST /api/wallet/prepare-pass` (`server.ts:1147`) | Passes `SAFE_ID_RE` format check (`server.ts:1152`) |
| 2 | `verifyCardAccessToken` & `tryOptionalFirebaseAuth` evaluate credentials (`server.ts:1157-1166`) | Unauthenticated / forged token request is rejected with `401` |
| 3 | With valid `x-card-token`, server reads `serverCard.stampsCount` (`server.ts:1185-1194`) | Tampered `stampsCount: 99` is ignored; authoritative server count (`0`) is persisted |

#### Conclusion
**Fix Verified** - Neither unauthenticated callers nor valid cardholders can forge or inflate loyalty stamp counts in Google Wallet passes.

### Sensitive Config File Exposure via Static/Vite Middleware
#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Configuration & Source Exposure |
| Impact | High |
| Affected File | `server.ts:1119-1127` |
| Test Scenario | Direct HTTP requests to `GET /firebase-applet-config.json`, `GET /.env.example`, and `GET /server.ts`. |

#### How It Was Fixed
Added an early path-blocking middleware (`BLOCKED_PATH_RE`) in `server.ts` ahead of both Vite development middleware and production static file serving.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `GET /firebase-applet-config.json` or `GET /server.ts` hits Express middleware (`server.ts:1121`) | Evaluated before `vite.middlewares` / `express.static` |
| 2 | `BLOCKED_PATH_RE.test(req.path)` matches (`server.ts:1122`) | Immediately terminates response with HTTP `404` (`server.ts:1123`) |

#### Conclusion
**Fix Verified** - Sensitive configuration files, environment files, and backend source files cannot be retrieved over HTTP in development or production.

### Cross-Business IDOR on Cashier Stamp & Notification Endpoints
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Business Ownership Verification (IDOR) |
| Impact | Critical |
| Affected File | `server.ts:729-779`, `1552-1600`, `2090-2196` |
| Test Scenario | Authenticated non-owner sends `POST /api/stamps/scan` targeting another business's `businessId`, or unauthenticated client calls `GET /api/notifications?businessId=biz_cafe_bruma`. |

#### How It Was Fixed
Every cashier/business endpoint resolves the target `businesses/{businessId}` document from Firestore REST and verifies `ownerUid === authUser.uid` (or verified Firestore admin), while customer read/mark-read notification routes require either verified business ownership or a valid `x-card-token` scoped to that `cardId`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `GET /api/notifications` receives request without token/auth (`server.ts:2090`) | `isBusinessOwner` and `isCardOwner` evaluate to `false` -> returns `401` (`server.ts:2109`) |
| 2 | `POST /api/stamps/scan` receives request for foreign `businessId` (`server.ts:1594`) | `verifyBusinessOwnership` checks Firestore `ownerUid` mismatch -> returns `403` (`server.ts:757-761`) |

#### Conclusion
**Fix Verified** - Attackers cannot read customer notifications or issue stamps/referrals/coupons for businesses they do not own.
