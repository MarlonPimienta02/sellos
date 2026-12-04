import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';

dotenv.config();

interface PassRecord {
  cardId: string;
  businessId: string;
  businessName: string;
  businessCategory: string;
  customerName: string;
  customerPhone: string;
  qrToken: string;
  stampsCount: number;
  totalStampsRequired: number;
  rewardsRedeemed: number;
  rewardTitle: string;
  cardColor: string;
  logoUrl?: string;
  updatedAtMs: number;
}

interface ServerCard {
  id: string;
  businessId: string;
  businessOwnerUid: string;
  customerUid: string;
  customerName: string;
  customerPhone: string;
  qrToken: string;
  stampsCount: number;
  totalStampsRequired: number;
  rewardsRedeemed: number;
  referralCode?: string;
  referredByCardId?: string;
  referredByCode?: string;
  lastStampAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface ServerStampEvent {
  id: string;
  businessId: string;
  businessOwnerUid: string;
  cardId: string;
  customerUid: string;
  customerName: string;
  type: 'stamp' | 'redeem';
  source?: 'visit' | 'referral' | 'redeem';
  visitKey?: string;
  note?: string;
  dayOfWeek: number;
  hourOfDay: number;
  awardedByUid: string;
  createdAt: string;
}

interface ServerReferral {
  id: string;
  businessId: string;
  businessOwnerUid: string;
  referrerCardId: string;
  referrerName: string;
  referredCardId: string;
  referredName: string;
  referralCode: string;
  referredCreatedAt: string;
  bonusStampsAwarded: number;
  status: 'pending' | 'completed';
  completedAt?: string;
  createdAt: string;
}

interface ServerNotification {
  id: string;
  businessId: string;
  cardId: string;
  customerName: string;
  title: string;
  message: string;
  type: 'almost_full' | 'reward_ready' | 'referral';
  isRead: boolean;
  createdAt: string;
}

interface ServerCoupon {
  id: string;
  code: string;
  businessId: string;
  businessOwnerUid: string;
  cardId: string;
  customerName: string;
  customerPhone: string;
  rewardTitle: string;
  status: 'pending' | 'used';
  redeemedAt?: string;
  validatedByUid?: string;
  createdAt: string;
}

interface PersistedAppStore {
  cards: ServerCard[];
  stamps: ServerStampEvent[];
  referrals: ServerReferral[];
  notifications: ServerNotification[];
  coupons: ServerCoupon[];
  processedOps: Record<string, string>;
  lastScanByCard: Record<string, number>;
}

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const ROOT_DIR = import.meta.dirname;
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');
const PASSES_CACHE_FILE = path.resolve(ROOT_DIR, '.wallet-passes.json');
const APP_DATA_CACHE_FILE = path.resolve(ROOT_DIR, '.wallet-data.json');

let FIREBASE_PROJECT_ID = '';
let FIRESTORE_DB_ID = '(default)';
try {
  const fbConfigRaw = fs.readFileSync(
    path.resolve(ROOT_DIR, 'firebase-applet-config.json'),
    'utf8'
  );
  const fbConfig = JSON.parse(fbConfigRaw) as {
    projectId?: string;
    firestoreDatabaseId?: string;
  };
  FIREBASE_PROJECT_ID = fbConfig.projectId || '';
  FIRESTORE_DB_ID = fbConfig.firestoreDatabaseId || '(default)';
} catch {
  FIREBASE_PROJECT_ID = '';
  FIRESTORE_DB_ID = '(default)';
}

const SERVER_HMAC_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

function signCardAccessToken(cardId: string, businessId: string): string {
  const sig = crypto
    .createHmac('sha256', SERVER_HMAC_SECRET)
    .update(`${businessId}:${cardId}`)
    .digest('base64url');
  return `sct1.${sig}`;
}

function verifyCardAccessToken(
  token: string | undefined,
  cardId: string,
  businessId: string
): boolean {
  if (!token || !SAFE_ID_RE.test(cardId) || !SAFE_ID_RE.test(businessId)) return false;
  const expected = signCardAccessToken(cardId, businessId);
  const a = Buffer.from(token.trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const SAMPLE_BUSINESS_IDS = new Set([
  'biz_cafe_bruma',
  'biz_masa_madre',
  'biz_kuro_matcha',
]);

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const VISIT_COOLDOWN_MS = 15_000;

function stripWrappingQuotes(val: string): string {
  const t = val.trim();
  if (
    (t.startsWith('"') && t.endsWith('"')) ||
    (t.startsWith("'") && t.endsWith("'"))
  ) {
    return t.slice(1, -1).trim();
  }
  return t;
}

function normalizePemKey(raw: string): string {
  let cleaned = stripWrappingQuotes(raw)
    .replace(/\\\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '')
    .replace(/\r/g, '')
    .trim();

  if (cleaned.startsWith('{')) {
    try {
      const parsed = JSON.parse(cleaned) as { private_key?: string };
      if (typeof parsed.private_key === 'string') {
        cleaned = parsed.private_key
          .replace(/\\\\n/g, '\n')
          .replace(/\\n/g, '\n')
          .replace(/\r/g, '')
          .trim();
      }
    } catch {
      const m = cleaned.match(/"private_key"\s*:\s*"([^"]+)"/);
      if (m) {
        cleaned = m[1].replace(/\\\\n/g, '\n').replace(/\\n/g, '\n').trim();
      }
    }
  }

  const pemMatch = cleaned.match(
    /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]+?)-----END ([A-Z0-9 ]+)-----/
  );
  if (pemMatch) {
    const headerType = pemMatch[1].trim();
    const footerType = pemMatch[3].trim();
    const bodyBase64 = pemMatch[2].replace(/\s+/g, '');
    const wrappedBody = bodyBase64.match(/.{1,64}/g)?.join('\n') || bodyBase64;
    return `-----BEGIN ${headerType}-----\n${wrappedBody}\n-----END ${footerType}-----\n`;
  }

  const strippedB64 = cleaned.replace(/\s+/g, '');
  if (/^[A-Za-z0-9+/=]{200,}$/.test(strippedB64)) {
    const wrappedBody = strippedB64.match(/.{1,64}/g)?.join('\n') || strippedB64;
    return `-----BEGIN PRIVATE KEY-----\n${wrappedBody}\n-----END PRIVATE KEY-----\n`;
  }

  return cleaned;
}

function getGoogleWalletConfig() {
  const issuerId = stripWrappingQuotes(process.env.GOOGLE_WALLET_ISSUER_ID || '');
  let serviceAccountEmail = stripWrappingQuotes(
    process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL || ''
  );
  const rawKey = process.env.GOOGLE_WALLET_PRIVATE_KEY || '';

  if (!serviceAccountEmail && rawKey.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawKey.trim()) as { client_email?: string };
      if (typeof parsed.client_email === 'string') {
        serviceAccountEmail = parsed.client_email.trim();
      }
    } catch {
      const m = rawKey.match(/"client_email"\s*:\s*"([^"]+)"/);
      if (m) serviceAccountEmail = m[1].trim();
    }
  }

  const privateKey = normalizePemKey(rawKey);
  let keyValid = false;
  let keyError: string | undefined;
  let diagnosticCode: string = 'OK';

  if (!issuerId) {
    diagnosticCode = 'MISSING_ISSUER_ID';
  } else if (!serviceAccountEmail) {
    diagnosticCode = 'MISSING_SERVICE_ACCOUNT_EMAIL';
  } else if (!privateKey) {
    diagnosticCode = 'MISSING_PRIVATE_KEY';
  } else {
    try {
      crypto.createPrivateKey(privateKey);
      keyValid = true;
    } catch (err) {
      keyError = err instanceof Error ? err.message : 'Invalid private key';
      diagnosticCode = `INVALID_PRIVATE_KEY:${keyError.slice(0, 80)}`;
    }
  }

  return {
    configured: Boolean(issuerId && serviceAccountEmail && keyValid),
    issuerId,
    serviceAccountEmail,
    privateKey,
    keyError,
    diagnosticCode,
  };
}

function sanitizeText(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen) || fallback;
}

function sanitizeHex(val: unknown, fallback: string): string {
  if (typeof val === 'string' && HEX_COLOR_RE.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function sanitizeHttpsUrl(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 500) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function makeServerId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

function generateServerReferralCode(name: string, cardId: string): string {
  const cleanPrefix =
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 4) || 'CLUB';
  const suffix = cardId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(-4) || '0001';
  return `${cleanPrefix}-${suffix}`;
}

function generateServerCouponCode(businessId: string, cardId: string): string {
  const bizTag = businessId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(-3) || 'SC';
  const cardTag = cardId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(-3) || '00';
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `CUP-${bizTag}${cardTag}-${rand}`;
}

function parseCustomerQrToken(raw: string): {
  businessId: string;
  cardId: string;
  customerName?: string;
  customerPhone?: string;
} | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith('SC1|')) {
    const parts = trimmed.split('|');
    if (parts.length >= 5) {
      return {
        businessId: parts[1],
        cardId: parts[2],
        customerName: parts[3],
        customerPhone: parts[4],
      };
    }
  }
  if (trimmed.startsWith('SC:')) {
    const parts = trimmed.split(':');
    if (parts.length === 3) {
      return {
        businessId: parts[1],
        cardId: parts[2],
      };
    }
  }
  return null;
}

function normalizePhoneDigitsServer(phone: string): string {
  return phone.replace(/\D/g, '');
}

function phonesMatchServer(a?: string, b?: string): boolean {
  const da = normalizePhoneDigitsServer(a || '');
  const db = normalizePhoneDigitsServer(b || '');
  if (da.length < 6 || db.length < 6) return false;
  if (da === db) return true;
  if (da.length >= 10 && db.length >= 10 && da.slice(-10) === db.slice(-10)) return true;
  if (da.length >= 8 && db.length >= 8 && da.slice(-8) === db.slice(-8)) return true;
  return false;
}

function buildBoundedServerQrToken(params: {
  businessId: string;
  cardId: string;
  customerName: string;
  customerPhone: string;
}): string {
  const safeBiz = params.businessId.replace(/\|/g, '').trim();
  const safeCard = params.cardId.replace(/\|/g, '').trim();
  const safePhone = params.customerPhone.replace(/\|/g, '').trim().slice(0, 24);
  const overhead = 4 + safeBiz.length + 1 + safeCard.length + 1 + 1 + safePhone.length;
  const maxNameLen = Math.max(2, 128 - overhead);
  const safeName = params.customerName.replace(/\|/g, ' ').trim().slice(0, maxNameLen);
  return `SC1|${safeBiz}|${safeCard}|${safeName}|${safePhone}`.slice(0, 128);
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function getAppOrigin(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== 'MY_APP_URL') {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fall back to request headers
    }
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || `localhost:${PORT}`;
  return `${proto.split(',')[0].trim()}://${host.split(',')[0].trim()}`;
}

// ---------------------------------------------------------------------------
// Sliding-Window Rate Limiter for Public Endpoints
// ---------------------------------------------------------------------------
function createRateLimiter(options: { windowMs: number; max: number; scope: string }) {
  const hits = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.ip ||
      'unknown';
    const key = `${options.scope}:${ip}`;
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((ts) => now - ts < options.windowMs);
    if (recent.length >= options.max) {
      const retrySec = Math.max(1, Math.ceil((options.windowMs - (now - recent[0])) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({
        error: `Demasiadas solicitudes seguidas. Intenta de nuevo en ${retrySec}s.`,
      });
      return;
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 2000) {
      // Bound memory footprint
      const oldestKey = hits.keys().next().value;
      if (oldestKey) hits.delete(oldestKey);
    }
    next();
  };
}

// ---------------------------------------------------------------------------
// Persisted Server Data Stores
// ---------------------------------------------------------------------------
const passStore = new Map<string, PassRecord>();
const appStore: PersistedAppStore = {
  cards: [],
  stamps: [],
  referrals: [],
  notifications: [],
  coupons: [],
  processedOps: {},
  lastScanByCard: {},
};

function loadPassesFromDisk() {
  try {
    if (!fs.existsSync(PASSES_CACHE_FILE)) return;
    const raw = fs.readFileSync(PASSES_CACHE_FILE, 'utf8');
    const items = JSON.parse(raw) as PassRecord[];
    if (Array.isArray(items)) {
      for (const item of items) {
        if (item && SAFE_ID_RE.test(item.cardId)) {
          passStore.set(item.cardId, item);
        }
      }
    }
  } catch {
    // Ignore unreadable cache
  }
}

function persistPassesToDisk() {
  try {
    const items = Array.from(passStore.values()).slice(-500);
    fs.writeFileSync(PASSES_CACHE_FILE, JSON.stringify(items), 'utf8');
  } catch {
    // Ignore ephemeral FS failures
  }
}

function loadAppDataFromDisk() {
  try {
    if (!fs.existsSync(APP_DATA_CACHE_FILE)) return;
    const raw = fs.readFileSync(APP_DATA_CACHE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedAppStore>;
    if (Array.isArray(parsed.cards)) appStore.cards = parsed.cards;
    if (Array.isArray(parsed.stamps)) appStore.stamps = parsed.stamps;
    if (Array.isArray(parsed.referrals)) appStore.referrals = parsed.referrals;
    if (Array.isArray(parsed.notifications)) appStore.notifications = parsed.notifications;
    if (Array.isArray(parsed.coupons)) appStore.coupons = parsed.coupons;
    if (parsed.processedOps && typeof parsed.processedOps === 'object') {
      appStore.processedOps = parsed.processedOps;
    }
    if (parsed.lastScanByCard && typeof parsed.lastScanByCard === 'object') {
      appStore.lastScanByCard = parsed.lastScanByCard;
    }
  } catch {
    // Ignore unreadable store
  }
}

function persistAppDataToDisk() {
  try {
    const bounded: PersistedAppStore = {
      cards: appStore.cards.slice(-1500),
      stamps: appStore.stamps.slice(-3000),
      referrals: appStore.referrals.slice(-1000),
      notifications: appStore.notifications.slice(-1500),
      coupons: appStore.coupons.slice(-1000),
      processedOps: appStore.processedOps,
      lastScanByCard: appStore.lastScanByCard,
    };
    fs.writeFileSync(APP_DATA_CACHE_FILE, JSON.stringify(bounded), 'utf8');
  } catch {
    // Ignore ephemeral FS failures
  }
}

loadPassesFromDisk();
loadAppDataFromDisk();

// ---------------------------------------------------------------------------
// Firebase ID Token Verification (Auth Bearer)
// ---------------------------------------------------------------------------
let cachedFirebaseCerts: Record<string, string> = {};
let cachedCertsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < cachedCertsExpiresAt && Object.keys(cachedFirebaseCerts).length > 0) {
    return cachedFirebaseCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('No se pudieron verificar los certificados de autenticación.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedFirebaseCerts = (await resp.json()) as Record<string, string>;
  cachedCertsExpiresAt = Date.now() + maxAgeSec * 1000;
  return cachedFirebaseCerts;
}

interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
  idToken: string;
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Token inválido.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    email?: string;
    email_verified?: boolean;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Algoritmo o clave de token no válida.');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Sesión expirada.');
  }
  if (!payload.sub || !SAFE_ID_RE.test(payload.sub)) {
    throw new Error('Sujeto de token inválido.');
  }
  if (FIREBASE_PROJECT_ID) {
    if (
      payload.aud !== FIREBASE_PROJECT_ID ||
      payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`
    ) {
      throw new Error('Token emitido para otro proyecto.');
    }
  }

  const certs = await getFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Certificado de firma no encontrado.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  const signature = Buffer.from(sigB64, 'base64url');
  if (!verifier.verify(certPem, signature)) {
    throw new Error('Firma de autenticación inválida.');
  }

  return {
    uid: payload.sub,
    email: payload.email,
    emailVerified: Boolean(payload.email_verified),
    idToken: token,
  };
}

async function requireFirebaseAuth(
  req: Request,
  res: Response
): Promise<VerifiedFirebaseUser | null> {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!bearer) {
    res.status(401).json({ error: 'Autenticación requerida.' });
    return null;
  }
  try {
    return await verifyFirebaseIdToken(bearer);
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'Sesión inválida.' });
    return null;
  }
}

async function tryOptionalFirebaseAuth(req: Request): Promise<VerifiedFirebaseUser | null> {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!bearer) return null;
  try {
    return await verifyFirebaseIdToken(bearer);
  } catch {
    return null;
  }
}

interface FirestoreBusinessSummary {
  id: string;
  ownerUid: string;
  name: string;
  totalStamps: number;
  isActive: boolean;
  isPublished: boolean;
}

function parseFirestoreString(field?: { stringValue?: string }): string {
  return typeof field?.stringValue === 'string' ? field.stringValue : '';
}

function parseFirestoreInt(field?: { integerValue?: string; doubleValue?: number }, fallback = 8): number {
  if (typeof field?.integerValue === 'string') {
    const n = Number(field.integerValue);
    if (Number.isFinite(n)) return n;
  }
  if (typeof field?.doubleValue === 'number' && Number.isFinite(field.doubleValue)) {
    return Math.round(field.doubleValue);
  }
  return fallback;
}

async function fetchFirestoreBusiness(
  businessId: string,
  idToken?: string
): Promise<{ status: 'found'; business: FirestoreBusinessSummary } | { status: 'not_found' } | { status: 'unavailable' }> {
  if (!FIREBASE_PROJECT_ID || !SAFE_ID_RE.test(businessId)) {
    return { status: 'unavailable' };
  }
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/${encodeURIComponent(FIRESTORE_DB_ID)}/documents/businesses/${encodeURIComponent(businessId)}`;
    const headers: Record<string, string> = {};
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const resp = await fetch(url, { headers });
    if (resp.status === 404) return { status: 'not_found' };
    if (resp.status === 403) return { status: 'not_found' };
    if (!resp.ok) return { status: 'unavailable' };
    const docData = (await resp.json()) as {
      fields?: Record<string, { stringValue?: string; integerValue?: string; doubleValue?: number; booleanValue?: boolean }>;
    };
    const fields = docData.fields || {};
    const ownerUid = parseFirestoreString(fields.ownerUid);
    if (!ownerUid) return { status: 'unavailable' };
    return {
      status: 'found',
      business: {
        id: businessId,
        ownerUid,
        name: parseFirestoreString(fields.name) || 'SelloClub',
        totalStamps: Math.max(3, Math.min(20, parseFirestoreInt(fields.totalStamps, 8))),
        isActive: fields.isActive?.booleanValue !== false,
        isPublished: fields.isPublished?.booleanValue === true,
      },
    };
  } catch {
    return { status: 'unavailable' };
  }
}

async function isVerifiedFirestoreAdmin(
  authUser: VerifiedFirebaseUser
): Promise<boolean> {
  if (
    authUser.emailVerified &&
    authUser.email &&
    authUser.email.toLowerCase() === 'marlonpimienta8a@gmail.com'
  ) {
    return true;
  }
  if (!FIREBASE_PROJECT_ID || !authUser.emailVerified) return false;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/${encodeURIComponent(FIRESTORE_DB_ID)}/documents/admins/${encodeURIComponent(authUser.uid)}`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${authUser.idToken}` },
    });
    return resp.ok;
  } catch {
    return false;
  }
}

async function verifyBusinessOwnership(
  businessId: string,
  authUser: VerifiedFirebaseUser
): Promise<
  | { ok: true; ownerUid: string; totalStamps?: number; businessName?: string }
  | { ok: false; status: number; error: string }
> {
  if (!SAFE_ID_RE.test(businessId)) {
    return { ok: false, status: 400, error: 'Identificador de negocio inválido.' };
  }
  const fsRes = await fetchFirestoreBusiness(businessId, authUser.idToken);
  if (fsRes.status === 'found') {
    if (fsRes.business.ownerUid === authUser.uid || (await isVerifiedFirestoreAdmin(authUser))) {
      return {
        ok: true,
        ownerUid: fsRes.business.ownerUid,
        totalStamps: fsRes.business.totalStamps,
        businessName: fsRes.business.name,
      };
    }
    return {
      ok: false,
      status: 403,
      error: 'No tienes permisos para operar sobre este negocio.',
    };
  }
  if (fsRes.status === 'not_found') {
    if (SAMPLE_BUSINESS_IDS.has(businessId)) {
      return { ok: true, ownerUid: authUser.uid };
    }
    return {
      ok: false,
      status: 403,
      error: 'Negocio no encontrado o sin permisos de acceso.',
    };
  }
  // Firestore temporarily unreachable (offline/dev): fall back to server store owner check
  const existingCard = appStore.cards.find((c) => c.businessId === businessId);
  if (existingCard && existingCard.businessOwnerUid !== authUser.uid) {
    return { ok: false, status: 403, error: 'No tienes permisos sobre este negocio.' };
  }
  return { ok: true, ownerUid: existingCard?.businessOwnerUid || authUser.uid };
}

// ---------------------------------------------------------------------------
// Google Wallet Helpers
// ---------------------------------------------------------------------------
function buildGoogleWalletIds(issuerId: string, record: PassRecord) {
  const safeBiz = record.businessId.replace(/[^a-zA-Z0-9_.-]/g, '_');
  const safeCard = record.cardId.replace(/[^a-zA-Z0-9_.-]/g, '_');
  return {
    classId: `${issuerId}.selloclub_${safeBiz}`,
    objectId: `${issuerId}.selloclub_card_${safeCard}`,
  };
}

function buildGoogleSaveJwt(record: PassRecord, origin: string): string {
  const gw = getGoogleWalletConfig();
  const { classId, objectId } = buildGoogleWalletIds(gw.issuerId, record);
  const remaining = Math.max(0, record.totalStampsRequired - record.stampsCount);
  const statusText =
    remaining === 0
      ? '¡Tarjeta llena! Lista para canjear recompensa'
      : `Te faltan ${remaining} sello(s) para: ${record.rewardTitle}`;

  const publicLogoUri =
    record.logoUrl ||
    (origin.startsWith('https://') ? `${origin}/pwa-192x192.png` : undefined);

  const loyaltyClass: Record<string, unknown> = {
    id: classId,
    issuerName: record.businessName,
    programName: `Sellos ${record.businessName}`,
    hexBackgroundColor: record.cardColor,
    reviewStatus: 'UNDER_REVIEW',
  };

  if (publicLogoUri) {
    loyaltyClass.programLogo = {
      sourceUri: { uri: publicLogoUri },
      contentDescription: {
        defaultValue: {
          language: 'es',
          value: record.businessName,
        },
      },
    };
  }

  const loyaltyObject = {
    id: objectId,
    classId,
    state: 'ACTIVE',
    accountId: record.customerPhone,
    accountName: record.customerName,
    loyaltyPoints: {
      label: 'Sellos',
      balance: { int: record.stampsCount },
    },
    secondaryLoyaltyPoints: {
      label: 'Meta',
      balance: { int: record.totalStampsRequired },
    },
    barcode: {
      type: 'QR_CODE',
      value: record.qrToken,
      alternateText: `${record.stampsCount}/${record.totalStampsRequired} sellos`,
    },
    textModulesData: [
      {
        id: 'reward_status',
        header: 'Recompensa',
        body: `${record.rewardTitle} · ${statusText}`,
      },
      {
        id: 'redeemed_count',
        header: 'Canjes realizados',
        body: String(record.rewardsRedeemed),
      },
    ],
  };

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimsPayload: Record<string, unknown> = {
    iss: gw.serviceAccountEmail,
    aud: 'google',
    typ: 'savetowallet',
    iat: nowSec,
    payload: {
      loyaltyClasses: [loyaltyClass],
      loyaltyObjects: [loyaltyObject],
    },
  };
  if (origin.startsWith('https://')) {
    claimsPayload.origins = [origin];
  }

  const claims = base64UrlEncode(JSON.stringify(claimsPayload));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  const signature = base64UrlEncode(signer.sign(gw.privateKey));
  return `${header}.${claims}.${signature}`;
}

async function getGoogleWalletAccessToken(): Promise<string> {
  const gw = getGoogleWalletConfig();
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64UrlEncode(
    JSON.stringify({
      iss: gw.serviceAccountEmail,
      scope: 'https://www.googleapis.com/auth/wallet_object.issuer',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  const assertion = `${header}.${claims}.${base64UrlEncode(signer.sign(gw.privateKey))}`;

  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!resp.ok) {
    throw new Error('No se pudo obtener token OAuth2 para Google Wallet.');
  }
  const data = (await resp.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Respuesta inválida de OAuth2 Google Wallet.');
  }
  return data.access_token;
}

async function syncGoogleWalletObject(record: PassRecord): Promise<boolean> {
  const gw = getGoogleWalletConfig();
  if (!gw.configured) return false;

  const { objectId } = buildGoogleWalletIds(gw.issuerId, record);
  const accessToken = await getGoogleWalletAccessToken();
  const remaining = Math.max(0, record.totalStampsRequired - record.stampsCount);
  const statusText =
    remaining === 0
      ? '¡Tarjeta llena! Lista para canjear recompensa'
      : `Te faltan ${remaining} sello(s) para: ${record.rewardTitle}`;

  const patchResp = await fetch(
    `https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/${encodeURIComponent(objectId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        loyaltyPoints: {
          label: 'Sellos',
          balance: { int: record.stampsCount },
        },
        secondaryLoyaltyPoints: {
          label: 'Meta',
          balance: { int: record.totalStampsRequired },
        },
        textModulesData: [
          {
            id: 'reward_status',
            header: 'Recompensa',
            body: `${record.rewardTitle} · ${statusText}`,
          },
          {
            id: 'redeemed_count',
            header: 'Canjes realizados',
            body: String(record.rewardsRedeemed),
          },
        ],
      }),
    }
  );
  return patchResp.ok;
}

function appendNotification(n: Omit<ServerNotification, 'id' | 'isRead' | 'createdAt'>): ServerNotification {
  const item: ServerNotification = {
    ...n,
    id: makeServerId('notif'),
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  appStore.notifications.unshift(item);
  return item;
}

function linkReferralBetweenCards(params: {
  businessId: string;
  businessOwnerUid: string;
  referrerCard?: ServerCard;
  referrerCode?: string;
  referredCard: ServerCard;
}): ServerReferral | null {
  const { businessId, businessOwnerUid, referrerCard, referrerCode, referredCard } = params;
  const normalizedCode = (referrerCode || referrerCard?.referralCode || '').trim().toUpperCase();
  if (!normalizedCode) return null;

  const resolvedReferrer =
    referrerCard ||
    appStore.cards.find(
      (c) =>
        c.businessId === businessId &&
        (c.referralCode || '').toUpperCase() === normalizedCode
    );

  // Prevent self-referral by card ID or normalized phone digits
  const referredDigits = referredCard.customerPhone.replace(/\D/g, '');
  if (resolvedReferrer) {
    const referrerDigits = resolvedReferrer.customerPhone.replace(/\D/g, '');
    if (
      resolvedReferrer.id === referredCard.id ||
      (referredDigits && referrerDigits && referredDigits === referrerDigits)
    ) {
      throw new Error('SELF_REFERRAL_FORBIDDEN');
    }
  } else if (referredCard.referralCode?.toUpperCase() === normalizedCode) {
    throw new Error('SELF_REFERRAL_FORBIDDEN');
  }

  const alreadyExists = appStore.referrals.find(
    (r) => r.businessId === businessId && r.referredCardId === referredCard.id
  );
  if (alreadyExists) return alreadyExists;

  const rec: ServerReferral = {
    id: makeServerId('ref'),
    businessId,
    businessOwnerUid: resolvedReferrer?.businessOwnerUid || businessOwnerUid,
    referrerCardId: resolvedReferrer?.id || `ref_code_${normalizedCode}`,
    referrerName: resolvedReferrer?.customerName || `Código ${normalizedCode}`,
    referredCardId: referredCard.id,
    referredName: referredCard.customerName,
    referralCode: normalizedCode,
    referredCreatedAt: referredCard.createdAt,
    bonusStampsAwarded: 0,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  appStore.referrals.unshift(rec);
  return rec;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers middleware
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
    if (IS_PRODUCTION || proto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "base-uri 'self'",
        "object-src 'none'",
        "form-action 'self'",
        "script-src 'self' 'unsafe-inline' https://apis.google.com https://accounts.google.com https://appleid.cdn-apple.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob: https:",
        "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://accounts.google.com https://appleid.apple.com wss: ws:",
        "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://appleid.apple.com",
      ].join('; ')
    );
    next();
  });

  // Strict CORS origin validation for /api routes (no wildcard *)
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const originHeader = req.headers.origin;
    if (originHeader) {
      let allowed = false;
      try {
        const parsedOrigin = new URL(originHeader);
        const reqHost = ((req.headers['x-forwarded-host'] as string) || req.get('host') || '')
          .split(',')[0]
          .trim()
          .toLowerCase();
        const configuredOrigin = process.env.APP_URL?.trim();
        if (parsedOrigin.host.toLowerCase() === reqHost) {
          allowed = true;
        } else if (configuredOrigin && configuredOrigin !== 'MY_APP_URL') {
          try {
            if (new URL(configuredOrigin).origin === parsedOrigin.origin) {
              allowed = true;
            }
          } catch {
            // Ignore malformed APP_URL
          }
        } else if (
          !IS_PRODUCTION &&
          (parsedOrigin.hostname === 'localhost' ||
            parsedOrigin.hostname === '127.0.0.1' ||
            parsedOrigin.hostname.endsWith('.run.app'))
        ) {
          allowed = true;
        }
      } catch {
        allowed = false;
      }

      if (!allowed) {
        res.status(403).json({ error: 'Origen no autorizado por política CORS.' });
        return;
      }

      res.setHeader('Access-Control-Allow-Origin', originHeader);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, x-card-token'
      );
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  // Sensitive file & metadata HTTP exposure shield
  const BLOCKED_PATH_RE =
    /^\/(?:\.env.*|\.git.*|\.wallet-.*|firebase-applet-config\.json|server\.ts|firestore\.rules(?:\.test\.ts)?|DRAFT_firestore\.rules|security_spec\.md|REPORTE_AUDITORIA_SEGURIDAD\.md|CLAUDE\.md|walkthrough\.md|test-emulator-rules\.mjs|package(?:-lock)?\.json|bun\.lock|tsconfig\.json|vite\.config\.ts|eslint\.config\.js|docs\/.*|.*\.(?:sql|bak|pem|key))$/i;
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (BLOCKED_PATH_RE.test(req.path)) {
      res.status(404).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '250kb' }));

  const publicReadLimiter = createRateLimiter({ windowMs: 60_000, max: 120, scope: 'pub-read' });
  const publicWriteLimiter = createRateLimiter({ windowMs: 60_000, max: 35, scope: 'pub-write' });
  const authReadLimiter = createRateLimiter({ windowMs: 60_000, max: 180, scope: 'auth-read' });
  const authWriteLimiter = createRateLimiter({ windowMs: 60_000, max: 90, scope: 'auth-write' });

  // -------------------------------------------------------------------------
  // Wallet Capabilities
  // -------------------------------------------------------------------------
  app.get('/api/wallet/capabilities', publicReadLimiter, (_req: Request, res: Response) => {
    const google = getGoogleWalletConfig();
    res.json({
      googleWalletConfigured: google.configured,
      googleConfigError: google.configured ? null : google.diagnosticCode,
    });
  });

  app.post('/api/wallet/prepare-pass', publicWriteLimiter, async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const cardId = typeof body.cardId === 'string' ? body.cardId.trim() : '';
    const businessId = typeof body.businessId === 'string' ? body.businessId.trim() : '';

    if (!SAFE_ID_RE.test(cardId) || !SAFE_ID_RE.test(businessId)) {
      res.status(400).json({ error: 'Identificadores de tarjeta inválidos.' });
      return;
    }

    const cardToken = typeof req.headers['x-card-token'] === 'string' ? req.headers['x-card-token'].trim() : '';
    const authUser = await tryOptionalFirebaseAuth(req);
    let authorized = verifyCardAccessToken(cardToken, cardId, businessId);
    if (!authorized && authUser) {
      const own = await verifyBusinessOwnership(businessId, authUser);
      authorized = own.ok;
    }
    if (!authorized) {
      res.status(401).json({ error: 'Token de tarjeta o sesión de negocio requerido para emitir pase.' });
      return;
    }

    const serverCard = appStore.cards.find(
      (c) => c.id === cardId && c.businessId === businessId
    );
    const existingPass = passStore.get(cardId);
    const qrToken = serverCard?.qrToken || sanitizeText(body.qrToken, 200);
    if (!qrToken.startsWith('SC1|') && !qrToken.startsWith('SC:')) {
      res.status(400).json({ error: 'Código QR de tarjeta inválido.' });
      return;
    }

    const authoritativeTotal = clampInt(
      serverCard?.totalStampsRequired ?? existingPass?.totalStampsRequired ?? body.totalStampsRequired,
      3,
      20,
      8
    );
    const authoritativeStamps = serverCard
      ? serverCard.stampsCount
      : existingPass
        ? existingPass.stampsCount
        : clampInt(body.stampsCount, 0, authoritativeTotal, 0);
    const authoritativeRedeemed = serverCard
      ? serverCard.rewardsRedeemed
      : existingPass
        ? existingPass.rewardsRedeemed
        : clampInt(body.rewardsRedeemed, 0, 10000, 0);

    const record: PassRecord = {
      cardId,
      businessId,
      businessName: sanitizeText(body.businessName, 100, existingPass?.businessName || 'SelloClub'),
      businessCategory: sanitizeText(
        body.businessCategory,
        60,
        existingPass?.businessCategory || 'Clientes frecuentes'
      ),
      customerName: serverCard?.customerName || sanitizeText(body.customerName, 100, 'Cliente'),
      customerPhone: serverCard?.customerPhone || sanitizeText(body.customerPhone, 32, ''),
      qrToken,
      stampsCount: authoritativeStamps,
      totalStampsRequired: authoritativeTotal,
      rewardsRedeemed: authoritativeRedeemed,
      rewardTitle: sanitizeText(body.rewardTitle, 120, existingPass?.rewardTitle || 'Recompensa al completar'),
      cardColor: sanitizeHex(body.cardColor, existingPass?.cardColor || '#151515'),
      logoUrl: sanitizeHttpsUrl(body.logoUrl) ?? existingPass?.logoUrl,
      updatedAtMs: Date.now(),
    };

    passStore.set(cardId, record);
    persistPassesToDisk();

    const origin = getAppOrigin(req);
    const googleCfg = getGoogleWalletConfig();

    let googleSaveUrl: string | null = null;
    let googleConfigError: string | null = googleCfg.configured
      ? null
      : googleCfg.diagnosticCode;
    if (googleCfg.configured) {
      try {
        const jwt = buildGoogleSaveJwt(record, origin);
        googleSaveUrl = `https://pay.google.com/gp/v/save/${jwt}`;
      } catch (err) {
        console.error('Google Wallet JWT signing error:', err);
        googleConfigError = 'JWT_SIGN_FAILED';
      }
    }

    res.json({
      googleWalletConfigured: Boolean(googleSaveUrl),
      googleSaveUrl,
      googleConfigError,
    });
  });

  app.post('/api/wallet/sync-stamps', authWriteLimiter, async (req: Request, res: Response) => {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    const body = (req.body || {}) as Record<string, unknown>;
    const cardId = typeof body.cardId === 'string' ? body.cardId.trim() : '';
    const businessId = typeof body.businessId === 'string' ? body.businessId.trim() : '';
    if (!SAFE_ID_RE.test(cardId) || !SAFE_ID_RE.test(businessId)) {
      res.status(400).json({ error: 'Identificadores inválidos.' });
      return;
    }

    const own = await verifyBusinessOwnership(businessId, authUser);
    if (!own.ok) {
      res.status(own.status).json({ error: own.error });
      return;
    }

    const existing = passStore.get(cardId);
    if (existing && existing.businessId !== businessId) {
      res.status(403).json({ error: 'La tarjeta no pertenece a este negocio.' });
      return;
    }
    const updated: PassRecord = {
      cardId,
      businessId,
      businessName: sanitizeText(body.businessName, 100, existing?.businessName || 'SelloClub'),
      businessCategory: sanitizeText(
        body.businessCategory,
        60,
        existing?.businessCategory || 'Clientes frecuentes'
      ),
      customerName: sanitizeText(body.customerName, 100, existing?.customerName || 'Cliente'),
      customerPhone: sanitizeText(body.customerPhone, 32, existing?.customerPhone || ''),
      qrToken: sanitizeText(body.qrToken, 200, existing?.qrToken || ''),
      stampsCount: clampInt(body.stampsCount, 0, 100, 0),
      totalStampsRequired: clampInt(
        body.totalStampsRequired,
        3,
        20,
        existing?.totalStampsRequired ?? 8
      ),
      rewardsRedeemed: clampInt(body.rewardsRedeemed, 0, 10000, existing?.rewardsRedeemed ?? 0),
      rewardTitle: sanitizeText(body.rewardTitle, 120, existing?.rewardTitle || 'Recompensa'),
      cardColor: sanitizeHex(body.cardColor, existing?.cardColor || '#151515'),
      logoUrl: existing?.logoUrl,
      updatedAtMs: Date.now(),
    };

    passStore.set(cardId, updated);
    persistPassesToDisk();

    let googleSynced = false;
    try {
      googleSynced = await syncGoogleWalletObject(updated);
    } catch {
      googleSynced = false;
    }

    res.json({ ok: true, googleSynced });
  });

  // -------------------------------------------------------------------------
  // Public Customer Registration & Card Hydration
  // -------------------------------------------------------------------------
  app.post('/api/customers/register', publicWriteLimiter, async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const businessId = typeof body.businessId === 'string' ? body.businessId.trim() : '';
    const requestedCardId =
      typeof body.cardId === 'string' && SAFE_ID_RE.test(body.cardId.trim())
        ? body.cardId.trim()
        : makeServerId('card');
    const customerName = sanitizeText(body.customerName, 100);
    const customerPhone = sanitizeText(body.customerPhone, 32);

    if (!SAFE_ID_RE.test(businessId) || customerName.length < 2 || customerPhone.replace(/\D/g, '').length < 6) {
      res.status(400).json({ error: 'Datos de cliente o negocio inválidos.' });
      return;
    }

    // Resolve authoritative business ownerUid & stamp target from Firestore when available
    const fsBiz = await fetchFirestoreBusiness(businessId);
    if (fsBiz.status === 'not_found' && !SAMPLE_BUSINESS_IDS.has(businessId)) {
      res.status(404).json({ error: 'Negocio no encontrado.' });
      return;
    }
    const businessOwnerUid =
      fsBiz.status === 'found'
        ? fsBiz.business.ownerUid
        : sanitizeText(body.businessOwnerUid, 128, 'owner');
    const authoritativeTotalStamps =
      fsBiz.status === 'found'
        ? fsBiz.business.totalStamps
        : clampInt(body.totalStampsRequired, 3, 20, 8);

    const digits = customerPhone.replace(/\D/g, '');
    const existingByPhone = appStore.cards.find(
      (c) => c.businessId === businessId && phonesMatchServer(c.customerPhone, customerPhone)
    );
    if (existingByPhone) {
      // Return card summary without issuing an access token for someone else's existing card
      res.json({ card: existingByPhone, created: false });
      return;
    }

    const cardId = appStore.cards.some((c) => c.id === requestedCardId)
      ? makeServerId('card')
      : requestedCardId;

    const nowIso = new Date().toISOString();
    const qrToken = buildBoundedServerQrToken({
      businessId,
      cardId,
      customerName,
      customerPhone,
    });
    const referralCode = generateServerReferralCode(customerName, cardId);
    const referredByCode = sanitizeText(body.referredByCode, 32).toUpperCase() || undefined;

    const newCard: ServerCard = {
      id: cardId,
      businessId,
      businessOwnerUid,
      customerUid: makeServerId('guest'),
      customerName,
      customerPhone,
      qrToken,
      stampsCount: 0,
      totalStampsRequired: authoritativeTotalStamps,
      rewardsRedeemed: 0,
      referralCode,
      referredByCode,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    let referralRecord: ServerReferral | null = null;
    if (referredByCode) {
      try {
        referralRecord = linkReferralBetweenCards({
          businessId,
          businessOwnerUid,
          referrerCode: referredByCode,
          referredCard: newCard,
        });
        if (referralRecord) {
          newCard.referredByCardId = referralRecord.referrerCardId;
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'SELF_REFERRAL_FORBIDDEN') {
          res.status(400).json({ error: 'No puedes usar tu propio código o teléfono como referido.' });
          return;
        }
      }
    }

    appStore.cards.unshift(newCard);
    persistAppDataToDisk();
    const cardAccessToken = signCardAccessToken(newCard.id, newCard.businessId);
    res.status(201).json({ card: newCard, referral: referralRecord, created: true, cardAccessToken });
  });

  // Auth-protected cashier lookup by customer phone number
  app.get('/api/customers/lookup', authReadLimiter, async (req: Request, res: Response) => {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    const businessId = typeof req.query.businessId === 'string' ? req.query.businessId.trim() : '';
    const rawPhone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
    const digits = normalizePhoneDigitsServer(rawPhone);

    if (!SAFE_ID_RE.test(businessId) || digits.length < 6) {
      res.status(400).json({ error: 'Negocio o número de teléfono inválido.' });
      return;
    }

    const own = await verifyBusinessOwnership(businessId, authUser);
    if (!own.ok) {
      res.status(own.status).json({ error: own.error });
      return;
    }

    const matches = appStore.cards.filter(
      (c) => c.businessId === businessId && phonesMatchServer(c.customerPhone, rawPhone)
    );
    res.json({ card: matches[0] || null, matches });
  });

  // -------------------------------------------------------------------------
  // Referrals Program API (Register link + Stats + Self-Referral Protection)
  // -------------------------------------------------------------------------
  app.post('/api/referrals', publicWriteLimiter, async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const businessId = typeof body.businessId === 'string' ? body.businessId.trim() : '';
    const referredCardId = typeof body.referredCardId === 'string' ? body.referredCardId.trim() : '';
    const referralCode = sanitizeText(body.referralCode, 32).toUpperCase();
    const referredName = sanitizeText(body.referredName, 100, 'Cliente invitado');
    const referredPhone = sanitizeText(body.referredPhone, 32, '');

    if (!SAFE_ID_RE.test(businessId) || !SAFE_ID_RE.test(referredCardId) || !referralCode) {
      res.status(400).json({ error: 'Datos de referido incompletos.' });
      return;
    }

    const cardToken = typeof req.headers['x-card-token'] === 'string' ? req.headers['x-card-token'].trim() : '';
    const authUser = await tryOptionalFirebaseAuth(req);
    let authorized = verifyCardAccessToken(cardToken, referredCardId, businessId);
    let verifiedOwnerUid = '';
    if (authUser) {
      const own = await verifyBusinessOwnership(businessId, authUser);
      if (own.ok) {
        authorized = true;
        verifiedOwnerUid = own.ownerUid;
      }
    }
    if (!authorized) {
      res.status(401).json({ error: 'Se requiere autenticación o token de tarjeta válido.' });
      return;
    }

    const referrerCard = appStore.cards.find(
      (c) =>
        c.businessId === businessId &&
        ((c.referralCode || '').toUpperCase() === referralCode || c.id === referralCode)
    );
    const referredCard: ServerCard = appStore.cards.find(
      (c) => c.id === referredCardId && c.businessId === businessId
    ) || {
      id: referredCardId,
      businessId,
      businessOwnerUid: referrerCard?.businessOwnerUid || verifiedOwnerUid || 'owner',
      customerUid: makeServerId('guest'),
      customerName: referredName,
      customerPhone: referredPhone,
      qrToken: `SC:${businessId}:${referredCardId}`,
      stampsCount: 0,
      totalStampsRequired: 8,
      rewardsRedeemed: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      const record = linkReferralBetweenCards({
        businessId,
        businessOwnerUid: referrerCard?.businessOwnerUid || verifiedOwnerUid || 'owner',
        referrerCard,
        referrerCode: referralCode,
        referredCard,
      });
      persistAppDataToDisk();
      res.status(201).json({ referral: record });
    } catch (err) {
      if (err instanceof Error && err.message === 'SELF_REFERRAL_FORBIDDEN') {
        res.status(400).json({ error: 'No está permitido auto-referirse con el mismo teléfono o tarjeta.' });
        return;
      }
      res.status(400).json({ error: 'No se pudo registrar el vínculo de referido.' });
    }
  });

  app.get('/api/referrals/stats', publicReadLimiter, async (req: Request, res: Response) => {
    const cardId = typeof req.query.cardId === 'string' ? req.query.cardId.trim() : '';
    const businessId = typeof req.query.businessId === 'string' ? req.query.businessId.trim() : '';
    const cardToken = typeof req.headers['x-card-token'] === 'string' ? req.headers['x-card-token'].trim() : '';
    const authUser = await tryOptionalFirebaseAuth(req);

    if (!SAFE_ID_RE.test(businessId)) {
      res.status(400).json({ error: 'Identificador de negocio inválido.' });
      return;
    }

    let isBusinessOwner = false;
    if (authUser) {
      const own = await verifyBusinessOwnership(businessId, authUser);
      isBusinessOwner = own.ok;
    }
    const isCardOwner = Boolean(cardId && verifyCardAccessToken(cardToken, cardId, businessId));

    if (!isBusinessOwner && !isCardOwner) {
      res.status(401).json({ error: 'Autenticación o token de tarjeta requerido.' });
      return;
    }

    const items = appStore.referrals.filter((r) => {
      if (r.businessId !== businessId) return false;
      if (isCardOwner && !isBusinessOwner) {
        return r.referrerCardId === cardId || r.referredCardId === cardId;
      }
      if (cardId && r.referrerCardId !== cardId) return false;
      return true;
    });

    const bonusStampsEarned = items.reduce((sum, r) => sum + (r.bonusStampsAwarded || 0), 0);
    const completedCount = items.filter((r) => r.status === 'completed').length;
    const pendingCount = items.filter((r) => r.status === 'pending').length;

    res.json({
      bonusStampsEarned,
      completedCount,
      pendingCount,
      referrals: items,
    });
  });

  // -------------------------------------------------------------------------
  // Cashier Scan & Stamp Award (Auth + Ownership Protected)
  // -------------------------------------------------------------------------
  app.post('/api/stamps/scan', authWriteLimiter, async (req: Request, res: Response) => {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    const body = (req.body || {}) as Record<string, unknown>;
    const rawQr = typeof body.qrToken === 'string' ? body.qrToken.trim() : '';
    const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
    const expectedBizId =
      typeof body.expectedBusinessId === 'string' ? body.expectedBusinessId.trim() : '';
    const action = body.action === 'redeem' ? 'redeem' : 'stamp';
    const operationId = typeof body.operationId === 'string' ? body.operationId.trim() : '';
    const allowOfflineTimestamp = Boolean(body.isOfflineReplay);
    const bonusReferralAmount = clampInt(body.referralBonusStamps, 0, 5, 1);
    const businessName = sanitizeText(body.businessName, 100, 'Negocio SelloClub');
    const rewardTitle = sanitizeText(body.rewardTitle, 120, 'Recompensa al completar');
    const totalStampsRequired = clampInt(body.totalStampsRequired, 3, 20, 8);

    let parsed = rawQr ? parseCustomerQrToken(rawQr) : null;
    if (!parsed && expectedBizId && SAFE_ID_RE.test(expectedBizId) && customerPhone) {
      const phoneMatch = appStore.cards.find(
        (c) => c.businessId === expectedBizId && phonesMatchServer(c.customerPhone, customerPhone)
      );
      if (phoneMatch) {
        parsed = {
          businessId: phoneMatch.businessId,
          cardId: phoneMatch.id,
          customerName: phoneMatch.customerName,
          customerPhone: phoneMatch.customerPhone,
        };
      }
    }

    if (!parsed || !SAFE_ID_RE.test(parsed.businessId) || !SAFE_ID_RE.test(parsed.cardId)) {
      res.status(400).json({ error: 'Código QR o número de celular inválido / no encontrado.' });
      return;
    }

    if (expectedBizId && expectedBizId !== parsed.businessId) {
      res.status(403).json({ error: 'Este QR pertenece a otro negocio.' });
      return;
    }

    const ownership = await verifyBusinessOwnership(parsed.businessId, authUser);
    if (!ownership.ok) {
      res.status(ownership.status).json({ error: ownership.error });
      return;
    }
    const businessOwnerUid = ownership.ownerUid;

    // Idempotency guard for offline replays or network retries
    if (operationId && appStore.processedOps[operationId]) {
      const existingCard = appStore.cards.find((c) => c.id === parsed!.cardId);
      res.json({
        ok: true,
        duplicate: true,
        card: existingCard,
        message: 'Operación ya sincronizada previamente (sin duplicar sellos).',
      });
      return;
    }

    // Live double-scan cooldown guard (15s) to stop accidental duplicate stamp on same visit
    const nowMs = Date.now();
    const lastScanMs = appStore.lastScanByCard[parsed.cardId] || 0;
    if (!allowOfflineTimestamp && action === 'stamp' && nowMs - lastScanMs < VISIT_COOLDOWN_MS) {
      const waitSec = Math.max(1, Math.ceil((VISIT_COOLDOWN_MS - (nowMs - lastScanMs)) / 1000));
      res.status(409).json({
        error: `Sello ya registrado hace unos segundos para esta tarjeta. Espera ${waitSec}s para evitar sellos duplicados en la misma visita.`,
      });
      return;
    }

    let card = appStore.cards.find((c) => c.id === parsed.cardId);
    if (card && card.businessId !== parsed.businessId) {
      res.status(403).json({ error: 'La tarjeta no pertenece a este negocio.' });
      return;
    }
    const nowIso = new Date().toISOString();
    if (!card) {
      if (!parsed.customerName || !parsed.customerPhone) {
        res.status(404).json({ error: 'Tarjeta de cliente no encontrada.' });
        return;
      }
      card = {
        id: parsed.cardId,
        businessId: parsed.businessId,
        businessOwnerUid,
        customerUid: makeServerId('guest'),
        customerName: sanitizeText(parsed.customerName, 100, 'Cliente'),
        customerPhone: sanitizeText(parsed.customerPhone, 32, '0000000000'),
        qrToken: rawQr,
        stampsCount: 0,
        totalStampsRequired: ownership.totalStamps ?? totalStampsRequired,
        rewardsRedeemed: 0,
        referralCode: generateServerReferralCode(parsed.customerName, parsed.cardId),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      appStore.cards.unshift(card);
    }

    let performed: 'stamp' | 'redeem' = action;
    let couponCreated: ServerCoupon | null = null;
    const notificationsCreated: ServerNotification[] = [];

    if (action === 'redeem' || card.stampsCount >= card.totalStampsRequired) {
      performed = 'redeem';
      card.stampsCount = 0;
      card.rewardsRedeemed += 1;
      const pendingCoupon = appStore.coupons.find(
        (cp) => cp.cardId === card!.id && cp.status === 'pending'
      );
      if (pendingCoupon) {
        pendingCoupon.status = 'used';
        pendingCoupon.redeemedAt = nowIso;
        pendingCoupon.validatedByUid = authUser.uid;
      }
    } else {
      performed = 'stamp';
      card.stampsCount += 1;
    }

    card.lastStampAt = nowIso;
    card.updatedAt = nowIso;

    const evDate = new Date(nowIso);
    const stampEvent: ServerStampEvent = {
      id: makeServerId('st'),
      businessId: parsed.businessId,
      businessOwnerUid,
      cardId: card.id,
      customerUid: card.customerUid,
      customerName: card.customerName,
      type: performed,
      source: performed === 'redeem' ? 'redeem' : 'visit',
      visitKey: operationId || undefined,
      dayOfWeek: Number.isNaN(evDate.getTime()) ? new Date().getDay() : evDate.getDay(),
      hourOfDay: Number.isNaN(evDate.getTime()) ? new Date().getHours() : evDate.getHours(),
      awardedByUid: authUser.uid,
      createdAt: nowIso,
    };
    appStore.stamps.unshift(stampEvent);

    // 1 stamp remaining notification OR completed reward coupon generation
    if (performed === 'stamp') {
      const remaining = Math.max(0, card.totalStampsRequired - card.stampsCount);
      if (remaining === 1) {
        notificationsCreated.push(
          appendNotification({
            businessId: parsed.businessId,
            cardId: card.id,
            customerName: card.customerName,
            title: '¡Solo te falta 1 sello!',
            message: `En tu próxima visita a ${businessName} completas tu tarjeta para: ${rewardTitle}.`,
            type: 'almost_full',
          })
        );
      } else if (remaining === 0) {
        const existingPending = appStore.coupons.find(
          (c) => c.cardId === card!.id && c.status === 'pending'
        );
        if (!existingPending) {
          couponCreated = {
            id: makeServerId('coup'),
            code: generateServerCouponCode(parsed.businessId, card.id),
            businessId: parsed.businessId,
            businessOwnerUid,
            cardId: card.id,
            customerName: card.customerName,
            customerPhone: card.customerPhone,
            rewardTitle,
            status: 'pending',
            createdAt: nowIso,
          };
          appStore.coupons.unshift(couponCreated);
        }
        notificationsCreated.push(
          appendNotification({
            businessId: parsed.businessId,
            cardId: card.id,
            customerName: card.customerName,
            title: 'Cupón digital listo para canje',
            message: `Completaste ${card.totalStampsRequired} sellos en ${businessName}. Presenta el código ${couponCreated?.code || 'en tu tarjeta'} al pagar.`,
            type: 'reward_ready',
          })
        );
      }

      // Check pending referral completion on invited customer's 1st stamp!
      const pendingReferral = appStore.referrals.find(
        (r) =>
          r.businessId === parsed.businessId &&
          r.referredCardId === card!.id &&
          r.status === 'pending'
      );
      if (pendingReferral && bonusReferralAmount > 0) {
        const referrer = appStore.cards.find((c) => c.id === pendingReferral.referrerCardId);
        pendingReferral.status = 'completed';
        pendingReferral.bonusStampsAwarded = bonusReferralAmount;
        pendingReferral.completedAt = nowIso;

        if (referrer && referrer.id !== card.id) {
          referrer.stampsCount = Math.min(
            referrer.totalStampsRequired,
            referrer.stampsCount + bonusReferralAmount
          );
          referrer.updatedAt = nowIso;
          appStore.stamps.unshift({
            id: makeServerId('st'),
            businessId: parsed.businessId,
            businessOwnerUid,
            cardId: referrer.id,
            customerUid: referrer.customerUid,
            customerName: referrer.customerName,
            type: 'stamp',
            source: 'referral',
            note: `Bono por invitar a ${card.customerName}`,
            dayOfWeek: new Date().getDay(),
            hourOfDay: new Date().getHours(),
            awardedByUid: authUser.uid,
            createdAt: nowIso,
          });
          notificationsCreated.push(
            appendNotification({
              businessId: parsed.businessId,
              cardId: referrer.id,
              customerName: referrer.customerName,
              title: '¡Ganaste un sello por referido!',
              message: `${card.customerName} realizó su primera visita. Sumamos +${bonusReferralAmount} sello(s) a tu tarjeta.`,
              type: 'referral',
            })
          );
        }
      }
    }

    if (operationId) {
      appStore.processedOps[operationId] = nowIso;
    }
    if (!allowOfflineTimestamp) {
      appStore.lastScanByCard[card.id] = nowMs;
    }
    persistAppDataToDisk();

    res.json({
      ok: true,
      card,
      stampEvent,
      coupon: couponCreated,
      notificationsCreated,
      actionPerformed: performed,
    });
  });

  // -------------------------------------------------------------------------
  // Cashier Referral Scanner Endpoint (Links referrer + referred & awards stamps)
  // -------------------------------------------------------------------------
  app.post('/api/referrals/scan-award', authWriteLimiter, async (req: Request, res: Response) => {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    const body = (req.body || {}) as Record<string, unknown>;
    const businessId = typeof body.businessId === 'string' ? body.businessId.trim() : '';
    if (!SAFE_ID_RE.test(businessId)) {
      res.status(400).json({ error: 'Identificador de negocio inválido.' });
      return;
    }

    const ownership = await verifyBusinessOwnership(businessId, authUser);
    if (!ownership.ok) {
      res.status(ownership.status).json({ error: ownership.error });
      return;
    }

    const operationId = typeof body.operationId === 'string' ? body.operationId.trim() : '';
    if (operationId && appStore.processedOps[operationId]) {
      res.json({ ok: true, duplicate: true, message: 'Referido ya procesado previamente.' });
      return;
    }

    const businessName = sanitizeText(body.businessName, 100, ownership.businessName || 'Negocio SelloClub');
    const businessOwnerUid = ownership.ownerUid;
    const rewardTitle = sanitizeText(body.rewardTitle, 120, 'Recompensa al completar');
    const totalStampsRequired = ownership.totalStamps ?? clampInt(body.totalStampsRequired, 3, 20, 8);
    const bonusAmount = clampInt(body.referralBonusStamps, 1, 5, 1);
    const nowIso = new Date().toISOString();

    const resolveOrCreateFromPayload = (opts: {
      cardId?: unknown;
      qrToken?: unknown;
      phone?: unknown;
      name?: unknown;
      allowCreate?: boolean;
    }): ServerCard | null => {
      const cId = typeof opts.cardId === 'string' ? opts.cardId.trim() : '';
      const qr = typeof opts.qrToken === 'string' ? opts.qrToken.trim() : '';
      const phone = sanitizeText(opts.phone, 32);
      const name = sanitizeText(opts.name, 100);
      const parsed = qr ? parseCustomerQrToken(qr) : null;

      if (parsed && parsed.businessId !== businessId) {
        return null;
      }

      const targetId = cId || parsed?.cardId || '';
      let found = targetId
        ? appStore.cards.find((c) => c.id === targetId && c.businessId === businessId)
        : undefined;

      if (!found && phone && normalizePhoneDigitsServer(phone).length >= 6) {
        found = appStore.cards.find(
          (c) => c.businessId === businessId && phonesMatchServer(c.customerPhone, phone)
        );
      }

      if (!found && parsed?.cardId && parsed.customerName && parsed.customerPhone) {
        found = {
          id: parsed.cardId,
          businessId,
          businessOwnerUid,
          customerUid: makeServerId('guest'),
          customerName: sanitizeText(parsed.customerName, 100, 'Cliente'),
          customerPhone: sanitizeText(parsed.customerPhone, 32, ''),
          qrToken: buildBoundedServerQrToken({
            businessId,
            cardId: parsed.cardId,
            customerName: parsed.customerName,
            customerPhone: parsed.customerPhone,
          }),
          stampsCount: 0,
          totalStampsRequired,
          rewardsRedeemed: 0,
          referralCode: generateServerReferralCode(parsed.customerName, parsed.cardId),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        appStore.cards.unshift(found);
      }

      if (!found && opts.allowCreate && name.length >= 2 && normalizePhoneDigitsServer(phone).length >= 6) {
        const newId = SAFE_ID_RE.test(cId) ? cId : makeServerId('card');
        found = {
          id: newId,
          businessId,
          businessOwnerUid,
          customerUid: makeServerId('guest'),
          customerName: name,
          customerPhone: phone,
          qrToken: buildBoundedServerQrToken({
            businessId,
            cardId: newId,
            customerName: name,
            customerPhone: phone,
          }),
          stampsCount: 0,
          totalStampsRequired,
          rewardsRedeemed: 0,
          referralCode: generateServerReferralCode(name, newId),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        appStore.cards.unshift(found);
      }

      return found || null;
    };

    const referrerCard = resolveOrCreateFromPayload({
      cardId: body.referrerCardId,
      qrToken: body.referrerQrToken,
      phone: body.referrerPhone,
      name: body.referrerName,
      allowCreate: true,
    });

    const referredCard = resolveOrCreateFromPayload({
      cardId: body.referredCardId,
      qrToken: body.referredQrToken,
      phone: body.referredPhone,
      name: body.referredName,
      allowCreate: true,
    });

    if (!referrerCard || !referredCard) {
      res.status(400).json({
        error: 'No se pudo identificar al cliente que invita o al cliente referido.',
      });
      return;
    }

    if (
      referrerCard.id === referredCard.id ||
      phonesMatchServer(referrerCard.customerPhone, referredCard.customerPhone)
    ) {
      res.status(400).json({
        error: 'No está permitido auto-referirse con la misma tarjeta o número celular.',
      });
      return;
    }

    const completedAlready = appStore.referrals.find(
      (r) =>
        r.businessId === businessId &&
        r.referredCardId === referredCard.id &&
        r.status === 'completed'
    );
    if (completedAlready) {
      res.status(409).json({
        error: `${referredCard.customerName} ya cuenta con un referido completado anteriormente.`,
      });
      return;
    }

    // 1. Stamp referred customer (visit)
    if (referredCard.stampsCount < referredCard.totalStampsRequired) {
      referredCard.stampsCount += 1;
    }
    referredCard.referredByCardId = referrerCard.id;
    referredCard.referredByCode = referrerCard.referralCode || generateServerReferralCode(referrerCard.customerName, referrerCard.id);
    referredCard.lastStampAt = nowIso;
    referredCard.updatedAt = nowIso;

    appStore.stamps.unshift({
      id: makeServerId('st'),
      businessId,
      businessOwnerUid,
      cardId: referredCard.id,
      customerUid: referredCard.customerUid,
      customerName: referredCard.customerName,
      type: 'stamp',
      source: 'visit',
      note: `Primera visita por referido de ${referrerCard.customerName}`,
      dayOfWeek: new Date().getDay(),
      hourOfDay: new Date().getHours(),
      awardedByUid: authUser.uid,
      createdAt: nowIso,
    });

    // 2. Credit referrer customer (referral bonus)
    referrerCard.stampsCount = Math.min(
      referrerCard.totalStampsRequired,
      referrerCard.stampsCount + bonusAmount
    );
    referrerCard.lastStampAt = nowIso;
    referrerCard.updatedAt = nowIso;

    appStore.stamps.unshift({
      id: makeServerId('st'),
      businessId,
      businessOwnerUid,
      cardId: referrerCard.id,
      customerUid: referrerCard.customerUid,
      customerName: referrerCard.customerName,
      type: 'stamp',
      source: 'referral',
      note: `Bono por invitar a ${referredCard.customerName}`,
      dayOfWeek: new Date().getDay(),
      hourOfDay: new Date().getHours(),
      awardedByUid: authUser.uid,
      createdAt: nowIso,
    });

    // 3. Create or complete referral record
    let referral = appStore.referrals.find(
      (r) => r.businessId === businessId && r.referredCardId === referredCard.id
    );
    if (!referral) {
      referral = {
        id: makeServerId('ref'),
        businessId,
        businessOwnerUid,
        referrerCardId: referrerCard.id,
        referrerName: referrerCard.customerName,
        referredCardId: referredCard.id,
        referredName: referredCard.customerName,
        referralCode: referrerCard.referralCode || generateServerReferralCode(referrerCard.customerName, referrerCard.id),
        referredCreatedAt: referredCard.createdAt,
        bonusStampsAwarded: bonusAmount,
        status: 'completed',
        completedAt: nowIso,
        createdAt: nowIso,
      };
      appStore.referrals.unshift(referral);
    } else {
      referral.referrerCardId = referrerCard.id;
      referral.referrerName = referrerCard.customerName;
      referral.status = 'completed';
      referral.bonusStampsAwarded = bonusAmount;
      referral.completedAt = nowIso;
    }

    appendNotification({
      businessId,
      cardId: referrerCard.id,
      customerName: referrerCard.customerName,
      title: '¡Ganaste sellos por referido!',
      message: `${referredCard.customerName} visitó ${businessName}. Sumamos +${bonusAmount} sello(s) a tu tarjeta.`,
      type: 'referral',
    });

    if (referrerCard.stampsCount >= referrerCard.totalStampsRequired) {
      const hasPending = appStore.coupons.some(
        (c) => c.cardId === referrerCard.id && c.status === 'pending'
      );
      if (!hasPending) {
        const coupon: ServerCoupon = {
          id: makeServerId('coup'),
          code: generateServerCouponCode(businessId, referrerCard.id),
          businessId,
          businessOwnerUid,
          cardId: referrerCard.id,
          customerName: referrerCard.customerName,
          customerPhone: referrerCard.customerPhone,
          rewardTitle,
          status: 'pending',
          createdAt: nowIso,
        };
        appStore.coupons.unshift(coupon);
      }
    }

    if (operationId) {
      appStore.processedOps[operationId] = nowIso;
    }
    persistAppDataToDisk();

    res.json({
      ok: true,
      referrerCard,
      referredCard,
      referral,
      bonusAwarded: bonusAmount,
    });
  });

  // -------------------------------------------------------------------------
  // Notifications Endpoints (Create, List, Mark Read)
  // -------------------------------------------------------------------------
  app.get('/api/notifications', publicReadLimiter, async (req: Request, res: Response) => {
    const cardId = typeof req.query.cardId === 'string' ? req.query.cardId.trim() : '';
    const businessId = typeof req.query.businessId === 'string' ? req.query.businessId.trim() : '';
    const cardToken = typeof req.headers['x-card-token'] === 'string' ? req.headers['x-card-token'].trim() : '';
    const authUser = await tryOptionalFirebaseAuth(req);

    if (!SAFE_ID_RE.test(businessId)) {
      res.status(400).json({ error: 'Identificador de negocio inválido.' });
      return;
    }

    let isBusinessOwner = false;
    if (authUser) {
      const own = await verifyBusinessOwnership(businessId, authUser);
      isBusinessOwner = own.ok;
    }
    const isCardOwner = Boolean(cardId && verifyCardAccessToken(cardToken, cardId, businessId));

    if (!isBusinessOwner && !isCardOwner) {
      res.status(401).json({ error: 'Autenticación o token de tarjeta requerido.' });
      return;
    }

    const list = appStore.notifications.filter((n) => {
      if (n.businessId !== businessId) return false;
      if (isCardOwner && !isBusinessOwner) return n.cardId === cardId;
      if (cardId && n.cardId !== cardId) return false;
      return true;
    });
    res.json({ notifications: list });
  });

  app.post('/api/notifications', authWriteLimiter, async (req: Request, res: Response) => {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    const body = (req.body || {}) as Record<string, unknown>;
    const businessId = typeof body.businessId === 'string' ? body.businessId.trim() : '';
    const cardId = typeof body.cardId === 'string' ? body.cardId.trim() : '';
    const title = sanitizeText(body.title, 120);
    const message = sanitizeText(body.message, 320);
    const customerName = sanitizeText(body.customerName, 100, 'Cliente');

    if (!SAFE_ID_RE.test(businessId) || !SAFE_ID_RE.test(cardId) || !title || !message) {
      res.status(400).json({ error: 'Campos de notificación incompletos.' });
      return;
    }

    const own = await verifyBusinessOwnership(businessId, authUser);
    if (!own.ok) {
      res.status(own.status).json({ error: own.error });
      return;
    }

    const card = appStore.cards.find((c) => c.id === cardId);
    if (!card || card.businessId !== businessId) {
      res.status(403).json({ error: 'No tienes permiso para crear notificaciones para esta tarjeta.' });
      return;
    }

    const allowedTypes = ['almost_full', 'reward_ready', 'referral'] as const;
    const rawType = String(body.type || 'almost_full');
    const type = allowedTypes.includes(rawType as (typeof allowedTypes)[number])
      ? (rawType as (typeof allowedTypes)[number])
      : 'almost_full';

    const created = appendNotification({
      businessId,
      cardId,
      customerName,
      title,
      message,
      type,
    });
    persistAppDataToDisk();
    res.status(201).json({ notification: created });
  });

  app.patch('/api/notifications/:id/read', publicWriteLimiter, async (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    if (!SAFE_ID_RE.test(id)) {
      res.status(400).json({ error: 'Identificador de notificación inválido.' });
      return;
    }

    const notification = appStore.notifications.find((n) => n.id === id);
    if (!notification) {
      res.status(404).json({ error: 'Notificación no encontrada.' });
      return;
    }

    const cardToken = typeof req.headers['x-card-token'] === 'string' ? req.headers['x-card-token'].trim() : '';
    const authUser = await tryOptionalFirebaseAuth(req);
    let authorized = verifyCardAccessToken(cardToken, notification.cardId, notification.businessId);
    if (!authorized && authUser) {
      const own = await verifyBusinessOwnership(notification.businessId, authUser);
      authorized = own.ok;
    }

    if (!authorized) {
      res.status(403).json({ error: 'No tienes permiso para marcar esta notificación como leída.' });
      return;
    }
    notification.isRead = true;
    persistAppDataToDisk();
    res.json({ ok: true, id, isRead: true });
  });

  // -------------------------------------------------------------------------
  // Digital Reward Coupons Endpoints (List + Validate)
  // -------------------------------------------------------------------------
  app.get('/api/coupons', publicReadLimiter, async (req: Request, res: Response) => {
    const cardId = typeof req.query.cardId === 'string' ? req.query.cardId.trim() : '';
    const businessId = typeof req.query.businessId === 'string' ? req.query.businessId.trim() : '';
    const cardToken = typeof req.headers['x-card-token'] === 'string' ? req.headers['x-card-token'].trim() : '';
    const authUser = await tryOptionalFirebaseAuth(req);

    if (!SAFE_ID_RE.test(businessId)) {
      res.status(400).json({ error: 'Identificador de negocio inválido.' });
      return;
    }

    let isBusinessOwner = false;
    if (authUser) {
      const own = await verifyBusinessOwnership(businessId, authUser);
      isBusinessOwner = own.ok;
    }
    const isCardOwner = Boolean(cardId && verifyCardAccessToken(cardToken, cardId, businessId));

    if (!isBusinessOwner && !isCardOwner) {
      res.status(401).json({ error: 'Autenticación o token de tarjeta requerido.' });
      return;
    }

    const list = appStore.coupons.filter((c) => {
      if (c.businessId !== businessId) return false;
      if (isCardOwner && !isBusinessOwner) return c.cardId === cardId;
      if (cardId && c.cardId !== cardId) return false;
      return true;
    });
    res.json({ coupons: list });
  });

  app.post('/api/coupons/validate', authWriteLimiter, async (req: Request, res: Response) => {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    const body = (req.body || {}) as Record<string, unknown>;
    const rawCode = sanitizeText(body.code, 64).toUpperCase();
    const businessId = typeof body.businessId === 'string' ? body.businessId.trim() : '';
    if (!rawCode || (businessId && !SAFE_ID_RE.test(businessId))) {
      res.status(400).json({ error: 'Código de cupón inválido.' });
      return;
    }

    const coupon = appStore.coupons.find(
      (c) => c.code.toUpperCase() === rawCode && (!businessId || c.businessId === businessId)
    );
    if (!coupon) {
      res.status(404).json({ error: 'Cupón no encontrado para este negocio.' });
      return;
    }
    const own = await verifyBusinessOwnership(coupon.businessId, authUser);
    if (!own.ok) {
      res.status(own.status).json({ error: own.error });
      return;
    }
    if (coupon.status === 'used') {
      res.status(409).json({ error: 'Este cupón ya fue utilizado anteriormente.' });
      return;
    }

    const nowIso = new Date().toISOString();
    coupon.status = 'used';
    coupon.redeemedAt = nowIso;
    coupon.validatedByUid = authUser.uid;

    const card = appStore.cards.find((c) => c.id === coupon.cardId);
    if (card) {
      card.stampsCount = 0;
      card.rewardsRedeemed += 1;
      card.lastStampAt = nowIso;
      card.updatedAt = nowIso;
    }

    appStore.stamps.unshift({
      id: makeServerId('st'),
      businessId: coupon.businessId,
      businessOwnerUid: own.ownerUid,
      cardId: coupon.cardId,
      customerUid: card?.customerUid || 'guest',
      customerName: coupon.customerName,
      type: 'redeem',
      source: 'redeem',
      note: `Canje cupón ${coupon.code}`,
      dayOfWeek: new Date().getDay(),
      hourOfDay: new Date().getHours(),
      awardedByUid: authUser.uid,
      createdAt: nowIso,
    });

    persistAppDataToDisk();
    res.json({ ok: true, coupon, card });
  });

  // Safe error handler (prevents leaking stack traces or internal details)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Cuerpo JSON inválido.' });
      return;
    }
    console.error('Server request error:', err);
    res.status(500).json({ error: 'Error interno del servidor.' });
  });

  const httpServer = http.createServer(app);

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SelloClub server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
