import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  appleProvider,
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  normalizePhoneDigits,
  OperationType,
  phoneToSyntheticEmail,
  translateAuthError,
} from '@/lib/firebase';
import {
  SAMPLE_BUSINESSES,
  SAMPLE_CARDS,
  SAMPLE_COUPONS,
  SAMPLE_NOTIFICATIONS,
  SAMPLE_REFERRALS,
  SAMPLE_STAMPS,
} from '@/lib/seed-data';
import {
  createSafeId,
  generateCouponCode,
  generateReferralCode,
  getDayNameEs,
  normalizeLegacyFeeToCOP,
  normalizeLegacyTicketToCOP,
  sanitizeImageUrl,
} from '@/lib/utils';
import type {
  AccountRole,
  AdminGlobalMetrics,
  AdminInvite,
  Business,
  BusinessAnalytics,
  BusinessTrialInfo,
  CustomerNotification,
  DashboardSection,
  LoyaltyCard,
  OfflineStampOperation,
  PlanStatus,
  ReferralRecord,
  RewardCoupon,
  StampEvent,
  UserProfile,
} from '@/types/loyalty';

const LOCAL_WALLET_KEY = 'selloclub_wallet_cards_v1';
const LOCAL_STAMPS_KEY = 'selloclub_local_stamps_v1';
const LOCAL_WALLET_BUSINESSES_KEY = 'selloclub_wallet_businesses_v1';
const LOCAL_CUSTOMER_PROFILE_KEY = 'selloclub_customer_profile_v1';
const LOCAL_OFFLINE_QUEUE_KEY = 'selloclub_offline_queue_v1';
const LOCAL_REFERRALS_KEY = 'selloclub_local_referrals_v1';
const LOCAL_NOTIFS_KEY = 'selloclub_local_notifs_v1';
const LOCAL_COUPONS_KEY = 'selloclub_local_coupons_v1';
const LOCAL_CARD_TOKENS_KEY = 'selloclub_card_tokens_v1';
const DAY_MS = 24 * 60 * 60 * 1000;
const VISIT_COOLDOWN_MS = 15_000;

export interface CustomerDeviceProfile {
  name: string;
  phone: string;
}

function toIsoString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function loadJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJsonStorage<T>(key: string, val: T) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore quota issues
  }
}

function getStoredCardToken(cardId: string): string | undefined {
  if (!cardId) return undefined;
  const map = loadJsonStorage<Record<string, string>>(LOCAL_CARD_TOKENS_KEY, {});
  const tok = map[cardId];
  return typeof tok === 'string' && tok.length > 0 ? tok : undefined;
}

function saveStoredCardToken(cardId: string, token: string) {
  if (!cardId || !token) return;
  const map = loadJsonStorage<Record<string, string>>(LOCAL_CARD_TOKENS_KEY, {});
  map[cardId] = token;
  saveJsonStorage(LOCAL_CARD_TOKENS_KEY, map);
}

export function getBusinessTrialInfo(biz: Business): BusinessTrialInfo {
  if (biz.planStatus !== 'trial') {
    return { isTrial: false, isExpired: false, daysRemaining: 0, endsAtDate: null };
  }
  const fallbackEnd =
    new Date(biz.createdAt).getTime() + Math.max(1, biz.trialDays || 7) * DAY_MS;
  const endsAtMs = biz.trialEndsAt ? new Date(biz.trialEndsAt).getTime() : fallbackEnd;
  const diffMs = endsAtMs - Date.now();
  const isExpired = diffMs <= 0;
  const daysRemaining = isExpired ? 0 : Math.max(1, Math.ceil(diffMs / DAY_MS));
  return {
    isTrial: true,
    isExpired,
    daysRemaining,
    endsAtDate: new Date(endsAtMs),
  };
}

function mapBusinessDoc(id: string, data: Record<string, unknown>): Business {
  return {
    id,
    ownerUid: String(data.ownerUid || ''),
    name: String(data.name || ''),
    category: String(data.category || ''),
    logoUrl: data.logoUrl ? String(data.logoUrl) : undefined,
    cardColor: String(data.cardColor || '#0F172A'),
    textColor: String(data.textColor || '#FFFFFF'),
    stampColor: String(data.stampColor || '#10B981'),
    stampIcon: (data.stampIcon || 'coffee') as Business['stampIcon'],
    totalStamps: Number(data.totalStamps || 8),
    rewardTitle: String(data.rewardTitle || ''),
    monthlyFee: normalizeLegacyFeeToCOP(Number(data.monthlyFee || 0)),
    planStatus: (data.planStatus === 'trial' ? 'trial' : 'paid') as PlanStatus,
    trialDays: Number(data.trialDays ?? 0),
    trialStartsAt: data.trialStartsAt ? toIsoString(data.trialStartsAt) : undefined,
    trialEndsAt: data.trialEndsAt ? toIsoString(data.trialEndsAt) : undefined,
    referralBonusStamps: Number(data.referralBonusStamps ?? 1),
    avgTicketCard: normalizeLegacyTicketToCOP(data.avgTicketCard, 28000),
    avgTicketCasual: normalizeLegacyTicketToCOP(data.avgTicketCasual, 18000),
    isPublished: Boolean(data.isPublished),
    isActive: Boolean(data.isActive),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapCardDoc(id: string, data: Record<string, unknown>, fallbackTotal = 8): LoyaltyCard {
  const name = String(data.customerName || '');
  return {
    id,
    businessId: String(data.businessId),
    businessOwnerUid: String(data.businessOwnerUid),
    customerUid: String(data.customerUid),
    customerName: name,
    customerPhone: String(data.customerPhone || ''),
    qrToken: String(data.qrToken || ''),
    stampsCount: Number(data.stampsCount || 0),
    totalStampsRequired: Number(data.totalStampsRequired || fallbackTotal),
    rewardsRedeemed: Number(data.rewardsRedeemed || 0),
    referralCode: data.referralCode ? String(data.referralCode) : generateReferralCode(name, id),
    referredByCardId: data.referredByCardId ? String(data.referredByCardId) : undefined,
    referredByCode: data.referredByCode ? String(data.referredByCode) : undefined,
    lastStampAt: data.lastStampAt ? toIsoString(data.lastStampAt) : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export function phonesMatch(a?: string, b?: string): boolean {
  const da = (a || '').replace(/\D/g, '');
  const db = (b || '').replace(/\D/g, '');
  if (da.length < 6 || db.length < 6) return false;
  if (da === db) return true;
  if (da.length >= 10 && db.length >= 10 && da.slice(-10) === db.slice(-10)) return true;
  if (da.length >= 8 && db.length >= 8 && da.slice(-8) === db.slice(-8)) return true;
  return false;
}

export function buildCustomerQrToken(card: {
  businessId: string;
  id: string;
  customerName: string;
  customerPhone: string;
}): string {
  const safeBiz = card.businessId.replace(/\|/g, '').trim();
  const safeId = card.id.replace(/\|/g, '').trim();
  const safePhone = card.customerPhone.replace(/\|/g, '').trim().slice(0, 24);
  const overhead = 4 + safeBiz.length + 1 + safeId.length + 1 + 1 + safePhone.length;
  const maxNameLen = Math.max(2, 128 - overhead);
  const safeName = card.customerName.replace(/\|/g, ' ').trim().slice(0, maxNameLen);
  return `SC1|${safeBiz}|${safeId}|${safeName}|${safePhone}`.slice(0, 128);
}

export function parseCustomerQrToken(raw: string): {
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
      return { businessId: parts[1], cardId: parts[2] };
    }
  }
  return null;
}

export interface CreateBusinessInput {
  name: string;
  category: string;
  monthlyFee: number;
  logoUrl?: string;
  cardColor?: string;
  textColor?: string;
  stampColor?: string;
  rewardTitle?: string;
  totalStamps?: number;
  planStatus?: PlanStatus;
  trialDays?: number;
}

export interface LoyaltyContextValue {
  authUser: User | null;
  authReady: boolean;
  idToken: string | null;
  profile: UserProfile | null;
  accountRole: AccountRole | null;
  activeSection: DashboardSection;
  setActiveSection: (section: DashboardSection) => void;
  canAccessRole: (role: AccountRole) => boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithApple: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signInWithPhone: (phone: string, password: string) => Promise<void>;
  signUpWithPhone: (name: string, phone: string, password: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  businesses: Business[];
  adminInvites: AdminInvite[];
  inviteAdminByEmail: (email: string) => Promise<void>;
  removeAdminInvite: (email: string) => Promise<void>;
  selectedBusinessId: string;
  setSelectedBusinessId: (id: string) => void;
  selectedBusiness: Business | null;
  businessCards: LoyaltyCard[];
  businessStamps: StampEvent[];
  allBusinessCards: LoyaltyCard[];
  allBusinessStamps: StampEvent[];
  walletCards: LoyaltyCard[];
  walletStamps: StampEvent[];
  referrals: ReferralRecord[];
  notifications: CustomerNotification[];
  coupons: RewardCoupon[];
  offlineQueue: OfflineStampOperation[];
  isOnline: boolean;
  isSyncingOffline: boolean;
  syncOfflineOperations: () => Promise<void>;
  deepLinkBusinessId: string | null;
  deepLinkReferralCode: string | null;
  deepLinkBusiness: Business | null;
  deepLinkStatus: 'idle' | 'loading' | 'found' | 'not-found';
  savedCustomerProfile: CustomerDeviceProfile | null;
  isCustomerMode: boolean;
  openLocalWalletMode: () => void;
  exitCustomerMode: () => void;
  adminMetrics: AdminGlobalMetrics;
  businessAnalytics: BusinessAnalytics;
  createBusiness: (input: CreateBusinessInput) => Promise<Business>;
  updateBusiness: (businessId: string, patch: Partial<Business>) => Promise<void>;
  toggleBusinessActive: (businessId: string, isActive: boolean) => Promise<void>;
  assignTrialPeriod: (businessId: string, days?: number) => Promise<void>;
  activatePaidPlan: (businessId: string) => Promise<void>;
  registerCustomerCard: (params: {
    businessId: string;
    customerName: string;
    customerPhone: string;
    referredByCode?: string;
    business?: Business;
  }) => Promise<LoyaltyCard>;
  scanAndAwardStamp: (
    qrToken: string,
    action?: 'stamp' | 'redeem'
  ) => Promise<{
    card: LoyaltyCard;
    actionPerformed: 'stamp' | 'redeem';
    message: string;
    queuedOffline?: boolean;
  }>;
  findCardByPhone: (phoneInput: string, businessId?: string) => Promise<LoyaltyCard | null>;
  awardStampByPhone: (
    phoneInput: string,
    action?: 'stamp' | 'redeem'
  ) => Promise<{
    card: LoyaltyCard;
    actionPerformed: 'stamp' | 'redeem';
    message: string;
    queuedOffline?: boolean;
  }>;
  processReferralScan: (params: {
    businessId: string;
    referrerQuery: string;
    referredQuery?: string;
    newReferredName?: string;
    newReferredPhone?: string;
  }) => Promise<{
    referrerCard: LoyaltyCard;
    referredCard: LoyaltyCard;
    bonusAwarded: number;
    message: string;
  }>;
  validateCouponCode: (code: string, businessId?: string) => Promise<RewardCoupon>;
  markNotificationRead: (notificationId: string) => Promise<void>;
  getCardAccessToken: (cardId: string) => string | undefined;
  toastMessage: { text: string; type: 'success' | 'info' | 'error' } | null;
  notify: (text: string, type?: 'success' | 'info' | 'error') => void;
}

const LoyaltyContext = createContext<LoyaltyContextValue | null>(null);

export const LoyaltyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [deepLinkBusinessId, setDeepLinkBusinessId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('negocio');
  });

  const [deepLinkReferralCode, setDeepLinkReferralCode] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('ref');
  });

  const [manualWalletMode, setManualWalletMode] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('wallet') === '1';
  });

  const [activeSection, setActiveSection] = useState<DashboardSection>('business-designer');
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [publicBusinesses, setPublicBusinesses] = useState<Business[]>(SAMPLE_BUSINESSES);
  const [cachedWalletBusinesses, setCachedWalletBusinesses] = useState<Business[]>(() =>
    loadJsonStorage<Business[]>(LOCAL_WALLET_BUSINESSES_KEY, [])
  );
  const [deepLinkBusiness, setDeepLinkBusiness] = useState<Business | null>(null);
  const [deepLinkStatus, setDeepLinkStatus] = useState<'idle' | 'loading' | 'found' | 'not-found'>(
    () => (new URLSearchParams(window.location.search).get('negocio') ? 'loading' : 'idle')
  );
  const [savedCustomerProfile, setSavedCustomerProfile] = useState<CustomerDeviceProfile | null>(() =>
    loadJsonStorage<CustomerDeviceProfile | null>(LOCAL_CUSTOMER_PROFILE_KEY, null)
  );
  const [adminInvites, setAdminInvites] = useState<AdminInvite[]>([]);
  const [selectedBusinessId, setSelectedBusinessId] = useState<string>(SAMPLE_BUSINESSES[0].id);

  const [firestoreCards, setFirestoreCards] = useState<LoyaltyCard[]>([]);
  const [firestoreStamps, setFirestoreStamps] = useState<StampEvent[]>([]);
  const [firestoreReferrals, setFirestoreReferrals] = useState<ReferralRecord[]>([]);
  const [firestoreNotifications, setFirestoreNotifications] = useState<CustomerNotification[]>([]);
  const [firestoreCoupons, setFirestoreCoupons] = useState<RewardCoupon[]>([]);

  const [localCards, setLocalCards] = useState<LoyaltyCard[]>(() =>
    loadJsonStorage<LoyaltyCard[]>(LOCAL_WALLET_KEY, [])
  );
  const [localStamps, setLocalStamps] = useState<StampEvent[]>(() =>
    loadJsonStorage<StampEvent[]>(LOCAL_STAMPS_KEY, SAMPLE_STAMPS)
  );
  const [localReferrals, setLocalReferrals] = useState<ReferralRecord[]>(() =>
    loadJsonStorage<ReferralRecord[]>(LOCAL_REFERRALS_KEY, SAMPLE_REFERRALS)
  );
  const [localNotifications, setLocalNotifications] = useState<CustomerNotification[]>(() =>
    loadJsonStorage<CustomerNotification[]>(LOCAL_NOTIFS_KEY, SAMPLE_NOTIFICATIONS)
  );
  const [localCoupons, setLocalCoupons] = useState<RewardCoupon[]>(() =>
    loadJsonStorage<RewardCoupon[]>(LOCAL_COUPONS_KEY, SAMPLE_COUPONS)
  );

  const [offlineQueue, setOfflineQueue] = useState<OfflineStampOperation[]>(() =>
    loadJsonStorage<OfflineStampOperation[]>(LOCAL_OFFLINE_QUEUE_KEY, [])
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);

  const [allBusinessCards, setAllBusinessCards] = useState<LoyaltyCard[]>(SAMPLE_CARDS);
  const [allBusinessStamps, setAllBusinessStamps] = useState<StampEvent[]>(SAMPLE_STAMPS);
  const [allAdminCardsCount, setAllAdminCardsCount] = useState<{ total: number; recent: number }>({
    total: SAMPLE_CARDS.length,
    recent: 2,
  });

  const [toastMessage, setToastMessage] = useState<{
    text: string;
    type: 'success' | 'info' | 'error';
  } | null>(null);

  const notify = useCallback((text: string, type: 'success' | 'info' | 'error' = 'info') => {
    setToastMessage({ text, type });
    window.setTimeout(() => {
      setToastMessage((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  const isCustomerMode = Boolean(deepLinkBusinessId) || manualWalletMode;

  const openLocalWalletMode = useCallback(() => {
    setManualWalletMode(true);
  }, []);

  const exitCustomerMode = useCallback(() => {
    setDeepLinkBusinessId(null);
    setDeepLinkReferralCode(null);
    setManualWalletMode(false);
    const url = new URL(window.location.href);
    url.searchParams.delete('negocio');
    url.searchParams.delete('wallet');
    url.searchParams.delete('ref');
    window.history.replaceState({}, '', url.toString());
  }, []);

  const seedInitialDataIfEmpty = useCallback(async (adminUid: string) => {
    try {
      const bizSnap = await getDocs(collection(db, 'businesses'));
      if (!bizSnap.empty) {
        const migrateBatch = writeBatch(db);
        let hasMigrations = false;

        for (const docSnap of bizSnap.docs) {
          const data = docSnap.data();
          const sample = SAMPLE_BUSINESSES.find((b) => b.id === docSnap.id);
          const rawFee = Number(data.monthlyFee || 0);
          const rawTicketCard = Number(data.avgTicketCard || 0);
          const rawTicketCasual = Number(data.avgTicketCasual || 0);

          const needsFeeMigration = rawFee > 0 && rawFee < 5000;
          const needsCardTicketMigration = rawTicketCard > 0 && rawTicketCard < 2000;
          const needsCasualTicketMigration = rawTicketCasual > 0 && rawTicketCasual < 2000;

          if (needsFeeMigration || needsCardTicketMigration || needsCasualTicketMigration) {
            const nextFee = needsFeeMigration
              ? (sample?.monthlyFee ?? normalizeLegacyFeeToCOP(rawFee))
              : rawFee;
            const nextTicketCard = needsCardTicketMigration
              ? (sample?.avgTicketCard ?? normalizeLegacyTicketToCOP(rawTicketCard, 28000))
              : rawTicketCard || sample?.avgTicketCard || 28000;
            const nextTicketCasual = needsCasualTicketMigration
              ? (sample?.avgTicketCasual ?? normalizeLegacyTicketToCOP(rawTicketCasual, 18000))
              : rawTicketCasual || sample?.avgTicketCasual || 18000;

            migrateBatch.update(docSnap.ref, {
              monthlyFee: nextFee,
              avgTicketCard: nextTicketCard,
              avgTicketCasual: nextTicketCasual,
              updatedAt: serverTimestamp(),
            });
            hasMigrations = true;
          }
        }

        // Also update sample cards that still carry legacy +52 phone numbers
        for (const sampleCard of SAMPLE_CARDS) {
          try {
            const cardSnap = await getDocs(
              query(
                collection(db, 'businesses', sampleCard.businessId, 'cards'),
                where('id', '==', sampleCard.id)
              )
            );
            cardSnap.forEach((cDoc) => {
              const phone = String(cDoc.data().customerPhone || '');
              if (phone.startsWith('+52')) {
                migrateBatch.update(cDoc.ref, {
                  customerPhone: sampleCard.customerPhone,
                  updatedAt: serverTimestamp(),
                });
                hasMigrations = true;
              }
            });
          } catch {
            // Ignore non-existent sample card
          }
        }

        if (hasMigrations) {
          await migrateBatch.commit();
        }
        return;
      }

      const bizBatch = writeBatch(db);
      for (const biz of SAMPLE_BUSINESSES) {
        const bizRef = doc(db, 'businesses', biz.id);
        const { trialStartsAt, trialEndsAt, ...rest } = biz;
        bizBatch.set(bizRef, {
          ...rest,
          ownerUid: adminUid,
          ...(trialStartsAt ? { trialStartsAt: Timestamp.fromDate(new Date(trialStartsAt)) } : {}),
          ...(trialEndsAt ? { trialEndsAt: Timestamp.fromDate(new Date(trialEndsAt)) } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await bizBatch.commit();

      const childrenBatch = writeBatch(db);
      for (const card of SAMPLE_CARDS) {
        childrenBatch.set(doc(db, 'businesses', card.businessId, 'cards', card.id), {
          ...card,
          businessOwnerUid: adminUid,
          lastStampAt: card.lastStampAt ? Timestamp.fromDate(new Date(card.lastStampAt)) : serverTimestamp(),
          createdAt: Timestamp.fromDate(new Date(card.createdAt)),
          updatedAt: serverTimestamp(),
        });
      }
      for (const st of SAMPLE_STAMPS) {
        childrenBatch.set(doc(db, 'businesses', st.businessId, 'stamps', st.id), {
          ...st,
          businessOwnerUid: adminUid,
          awardedByUid: adminUid,
          createdAt: Timestamp.fromDate(new Date(st.createdAt)),
        });
      }
      for (const cp of SAMPLE_COUPONS) {
        childrenBatch.set(doc(db, 'businesses', cp.businessId, 'coupons', cp.id), {
          ...cp,
          businessOwnerUid: adminUid,
          ...(cp.redeemedAt ? { redeemedAt: Timestamp.fromDate(new Date(cp.redeemedAt)) } : {}),
          createdAt: serverTimestamp(),
        });
      }
      for (const refRec of SAMPLE_REFERRALS) {
        childrenBatch.set(doc(db, 'businesses', refRec.businessId, 'referrals', refRec.id), {
          ...refRec,
          businessOwnerUid: adminUid,
          referredCreatedAt: Timestamp.fromDate(new Date(refRec.referredCreatedAt)),
          ...(refRec.completedAt ? { completedAt: Timestamp.fromDate(new Date(refRec.completedAt)) } : {}),
          createdAt: serverTimestamp(),
        });
      }
      await childrenBatch.commit();
    } catch (error) {
      console.warn('Seed skipped or failed:', error);
    }
  }, []);

  // Auth state listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      if (!user) {
        setIdToken(null);
        setProfile(null);
        setBusinesses([]);
        setAuthReady(true);
        return;
      }

      try {
        const token = await user.getIdToken();
        setIdToken(token);

        const normalizedEmail = (user.email || '').trim().toLowerCase();
        const isSyntheticPhoneEmail = normalizedEmail.endsWith('@phone.selloclub.app');
        const isBootstrappedAdmin =
          normalizedEmail === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() && user.emailVerified;

        let isAdminDoc = false;
        try {
          const adminSnap = await getDoc(doc(db, 'admins', user.uid));
          isAdminDoc = adminSnap.exists();
        } catch {
          isAdminDoc = false;
        }

        let isInvitedAdmin = false;
        if (!isBootstrappedAdmin && !isAdminDoc && normalizedEmail && user.emailVerified) {
          try {
            const inviteSnap = await getDoc(doc(db, 'adminInvites', normalizedEmail));
            isInvitedAdmin = inviteSnap.exists();
          } catch {
            isInvitedAdmin = false;
          }
        }

        const isAdmin = isBootstrappedAdmin || isAdminDoc || isInvitedAdmin;
        const resolvedRole: AccountRole = isAdmin ? 'admin' : 'negocio';

        const userRef = doc(db, 'users', user.uid);
        let existingBizId: string | undefined;
        let existingDisplayName: string | undefined;
        let privatePhone: string | undefined;

        try {
          const userSnap = await getDoc(userRef);
          if (userSnap.exists()) {
            const data = userSnap.data();
            existingBizId = data.businessId as string | undefined;
            existingDisplayName = data.displayName as string | undefined;
          } else {
            await setDoc(userRef, {
              uid: user.uid,
              displayName: user.displayName || 'Cuenta Negocio',
              role: resolvedRole,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            await setDoc(doc(db, 'users', user.uid, 'private', 'contact'), {
              uid: user.uid,
              ...(user.email && !isSyntheticPhoneEmail ? { email: user.email } : {}),
              updatedAt: serverTimestamp(),
            });
          }

          const privateSnap = await getDoc(doc(db, 'users', user.uid, 'private', 'contact'));
          if (privateSnap.exists()) {
            const pData = privateSnap.data();
            if (pData.phone) privatePhone = String(pData.phone);
          }
        } catch (err) {
          console.warn('Profile sync warning:', err);
        }

        if (isAdmin) {
          await seedInitialDataIfEmpty(user.uid);
        }

        const resolvedProfile: UserProfile = {
          uid: user.uid,
          displayName:
            user.displayName ||
            existingDisplayName ||
            privatePhone ||
            (isSyntheticPhoneEmail ? 'Cuenta Negocio' : user.email) ||
            'Usuario',
          email: user.email && !isSyntheticPhoneEmail ? user.email : undefined,
          phone: privatePhone,
          role: resolvedRole,
          businessId: existingBizId,
          isAdmin,
        };
        setProfile(resolvedProfile);

        setActiveSection(isAdmin ? 'admin-overview' : 'business-designer');
      } catch (error) {
        console.error('Auth initialization error:', error);
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, [seedInitialDataIfEmpty]);

  // Authenticated Businesses listener
  useEffect(() => {
    if (!authReady || !authUser || !profile) {
      setBusinesses([]);
      return;
    }

    const bizQuery = profile.isAdmin
      ? query(collection(db, 'businesses'))
      : query(collection(db, 'businesses'), where('ownerUid', '==', authUser.uid));

    const unsub = onSnapshot(
      bizQuery,
      (snapshot) => {
        const loaded: Business[] = snapshot.docs.map((d) =>
          mapBusinessDoc(d.id, d.data() as Record<string, unknown>)
        );
        setBusinesses(loaded);
        if (loaded.length > 0) {
          setSelectedBusinessId((prev) =>
            loaded.some((b) => b.id === prev) ? prev : loaded[0].id
          );
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'businesses');
      }
    );

    return () => unsub();
  }, [authReady, authUser, profile]);

  // Public published businesses listener
  useEffect(() => {
    if (!authReady) return;
    const q = query(
      collection(db, 'businesses'),
      where('isPublished', '==', true),
      where('isActive', '==', true)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          setPublicBusinesses(SAMPLE_BUSINESSES.filter((b) => b.isPublished && b.isActive));
          return;
        }
        setPublicBusinesses(
          snap.docs.map((d) => mapBusinessDoc(d.id, d.data() as Record<string, unknown>))
        );
      },
      () => {
        setPublicBusinesses(SAMPLE_BUSINESSES.filter((b) => b.isPublished && b.isActive));
      }
    );
    return () => unsub();
  }, [authReady]);

  // Admin Invites listener
  useEffect(() => {
    if (!authReady || !authUser || !profile?.isAdmin) {
      setAdminInvites([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'adminInvites'),
      (snap) => {
        setAdminInvites(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              email: String(data.email || d.id),
              addedByUid: String(data.addedByUid || ''),
              createdAt: toIsoString(data.createdAt),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'adminInvites')
    );
    return () => unsub();
  }, [authReady, authUser, profile?.isAdmin]);

  const upsertWalletBusinessCache = useCallback((biz: Business) => {
    setCachedWalletBusinesses((prev) => {
      const next = [biz, ...prev.filter((b) => b.id !== biz.id)].slice(0, 30);
      saveJsonStorage(LOCAL_WALLET_BUSINESSES_KEY, next);
      return next;
    });
  }, []);

  // Deep-link specific business fetch
  useEffect(() => {
    if (!deepLinkBusinessId) {
      setDeepLinkBusiness(null);
      setDeepLinkStatus('idle');
      return;
    }
    if (!authReady) {
      setDeepLinkStatus('loading');
      return;
    }

    let cancelled = false;
    const immediateMatch =
      businesses.find((b) => b.id === deepLinkBusinessId) ||
      publicBusinesses.find((b) => b.id === deepLinkBusinessId) ||
      null;

    if (immediateMatch) {
      setDeepLinkBusiness(immediateMatch);
      setDeepLinkStatus('found');
    } else {
      setDeepLinkStatus('loading');
    }

    const run = async () => {
      try {
        const snap = await getDoc(doc(db, 'businesses', deepLinkBusinessId));
        if (cancelled) return;
        if (snap.exists()) {
          const biz = mapBusinessDoc(snap.id, snap.data() as Record<string, unknown>);
          setDeepLinkBusiness(biz);
          setDeepLinkStatus('found');
          upsertWalletBusinessCache(biz);
          return;
        }
      } catch {
        // Fallback below
      }

      if (cancelled) return;
      const fallback =
        businesses.find((b) => b.id === deepLinkBusinessId) ||
        cachedWalletBusinesses.find((b) => b.id === deepLinkBusinessId) ||
        SAMPLE_BUSINESSES.find((b) => b.id === deepLinkBusinessId) ||
        null;

      if (fallback) {
        setDeepLinkBusiness(fallback);
        setDeepLinkStatus('found');
      } else {
        setDeepLinkBusiness(null);
        setDeepLinkStatus('not-found');
      }
    };
    void run();

    return () => {
      cancelled = true;
    };
  }, [authReady, businesses, deepLinkBusinessId, publicBusinesses, upsertWalletBusinessCache, cachedWalletBusinesses]);

  const activeAccountBusinesses = businesses;
  const catalogForWallet = useMemo(() => {
    const map = new Map<string, Business>();
    for (const b of SAMPLE_BUSINESSES) map.set(b.id, b);
    for (const b of cachedWalletBusinesses) map.set(b.id, b);
    for (const b of publicBusinesses) map.set(b.id, b);
    if (deepLinkBusiness) map.set(deepLinkBusiness.id, deepLinkBusiness);
    for (const b of businesses) map.set(b.id, b);
    return Array.from(map.values());
  }, [businesses, cachedWalletBusinesses, deepLinkBusiness, publicBusinesses]);

  const selectedBusiness = useMemo(
    () =>
      activeAccountBusinesses.find((b) => b.id === selectedBusinessId) ??
      activeAccountBusinesses[0] ??
      null,
    [activeAccountBusinesses, selectedBusinessId]
  );

  // Real-time listeners for selectedBusiness subcollections (Cards, Stamps, Coupons, Referrals, Notifications)
  useEffect(() => {
    if (!authReady || !authUser || !selectedBusiness) {
      setFirestoreCards([]);
      setFirestoreStamps([]);
      setFirestoreCoupons([]);
      setFirestoreReferrals([]);
      setFirestoreNotifications([]);
      return;
    }

    const canInspect = profile?.isAdmin || selectedBusiness.ownerUid === authUser.uid;
    if (!canInspect) return;

    const bizId = selectedBusiness.id;
    const scoped = <T extends string>(sub: T) =>
      profile?.isAdmin
        ? query(collection(db, 'businesses', bizId, sub))
        : query(
            collection(db, 'businesses', bizId, sub),
            where('businessOwnerUid', '==', authUser.uid)
          );

    const unsubCards = onSnapshot(
      scoped('cards'),
      (snap) => {
        setFirestoreCards(
          snap.docs.map((d) =>
            mapCardDoc(d.id, d.data() as Record<string, unknown>, selectedBusiness.totalStamps)
          )
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `businesses/${bizId}/cards`)
    );

    const unsubStamps = onSnapshot(
      scoped('stamps'),
      (snap) => {
        setFirestoreStamps(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              businessId: String(data.businessId),
              businessOwnerUid: String(data.businessOwnerUid),
              cardId: String(data.cardId),
              customerUid: String(data.customerUid),
              customerName: String(data.customerName),
              type: (data.type || 'stamp') as 'stamp' | 'redeem',
              source: (data.source || 'visit') as StampEvent['source'],
              visitKey: data.visitKey ? String(data.visitKey) : undefined,
              note: data.note ? String(data.note) : undefined,
              dayOfWeek: Number(data.dayOfWeek ?? 5),
              hourOfDay: Number(data.hourOfDay ?? 10),
              awardedByUid: String(data.awardedByUid),
              createdAt: toIsoString(data.createdAt),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `businesses/${bizId}/stamps`)
    );

    const unsubCoupons = onSnapshot(
      scoped('coupons'),
      (snap) => {
        setFirestoreCoupons(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              code: String(data.code),
              businessId: String(data.businessId),
              businessOwnerUid: String(data.businessOwnerUid),
              cardId: String(data.cardId),
              customerName: String(data.customerName),
              customerPhone: String(data.customerPhone),
              rewardTitle: String(data.rewardTitle),
              status: data.status === 'used' ? 'used' : 'pending',
              redeemedAt: data.redeemedAt ? toIsoString(data.redeemedAt) : undefined,
              validatedByUid: data.validatedByUid ? String(data.validatedByUid) : undefined,
              createdAt: toIsoString(data.createdAt),
            };
          })
        );
      },
      () => undefined
    );

    const unsubReferrals = onSnapshot(
      scoped('referrals'),
      (snap) => {
        setFirestoreReferrals(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              businessId: String(data.businessId),
              businessOwnerUid: String(data.businessOwnerUid),
              referrerCardId: String(data.referrerCardId),
              referrerName: String(data.referrerName),
              referredCardId: String(data.referredCardId),
              referredName: String(data.referredName),
              referralCode: String(data.referralCode),
              referredCreatedAt: toIsoString(data.referredCreatedAt),
              bonusStampsAwarded: Number(data.bonusStampsAwarded || 0),
              status: data.status === 'completed' ? 'completed' : 'pending',
              completedAt: data.completedAt ? toIsoString(data.completedAt) : undefined,
              createdAt: toIsoString(data.createdAt),
            };
          })
        );
      },
      () => undefined
    );

    const unsubNotifs = onSnapshot(
      scoped('notifications'),
      (snap) => {
        setFirestoreNotifications(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              businessId: String(data.businessId),
              cardId: String(data.cardId),
              customerName: String(data.customerName),
              title: String(data.title),
              message: String(data.message),
              type: (data.type || 'almost_full') as CustomerNotification['type'],
              isRead: Boolean(data.isRead),
              createdAt: toIsoString(data.createdAt),
            };
          })
        );
      },
      () => undefined
    );

    return () => {
      unsubCards();
      unsubStamps();
      unsubCoupons();
      unsubReferrals();
      unsubNotifs();
    };
  }, [authReady, authUser, profile?.isAdmin, selectedBusiness]);

  // Hydrate notifications/coupons/referrals from backend REST API using verified Bearer or Card Token
  useEffect(() => {
    const activeWalletCard =
      (deepLinkBusinessId
        ? localCards.find((c) => c.businessId === deepLinkBusinessId)
        : null) || localCards[0];
    const bizIdForFetch = isCustomerMode
      ? deepLinkBusinessId || activeWalletCard?.businessId || ''
      : selectedBusiness?.id || '';
    if (!bizIdForFetch || !isOnline) return;

    let cancelled = false;
    const syncFromBackend = async () => {
      try {
        const headers: Record<string, string> = {};
        let cardQuery = '';
        if (isCustomerMode) {
          const matchingCard =
            localCards.find((c) => c.businessId === bizIdForFetch) || activeWalletCard;
          const cardToken = matchingCard ? getStoredCardToken(matchingCard.id) : undefined;
          if (!matchingCard || !cardToken) return;
          headers['x-card-token'] = cardToken;
          cardQuery = `&cardId=${encodeURIComponent(matchingCard.id)}`;
        } else {
          if (!authUser) return;
          headers['Authorization'] = `Bearer ${await authUser.getIdToken()}`;
        }

        const qs = `businessId=${encodeURIComponent(bizIdForFetch)}${cardQuery}`;
        const [refsRes, couponsRes, notifsRes] = await Promise.all([
          fetch(`/api/referrals/stats?${qs}`, { headers }).catch(() => null),
          fetch(`/api/coupons?${qs}`, { headers }).catch(() => null),
          fetch(`/api/notifications?${qs}`, { headers }).catch(() => null),
        ]);
        if (cancelled) return;

        if (refsRes?.ok) {
          const d = (await refsRes.json()) as { referrals?: ReferralRecord[] };
          if (Array.isArray(d.referrals) && d.referrals.length > 0) {
            setLocalReferrals((prev) => {
              const map = new Map<string, ReferralRecord>();
              for (const item of d.referrals!) map.set(item.id, item);
              for (const item of prev) if (!map.has(item.id)) map.set(item.id, item);
              const merged = Array.from(map.values());
              saveJsonStorage(LOCAL_REFERRALS_KEY, merged);
              return merged;
            });
          }
        }
        if (couponsRes?.ok) {
          const d = (await couponsRes.json()) as { coupons?: RewardCoupon[] };
          if (Array.isArray(d.coupons) && d.coupons.length > 0) {
            setLocalCoupons((prev) => {
              const map = new Map<string, RewardCoupon>();
              for (const item of d.coupons!) map.set(item.id, item);
              for (const item of prev) if (!map.has(item.id)) map.set(item.id, item);
              const merged = Array.from(map.values());
              saveJsonStorage(LOCAL_COUPONS_KEY, merged);
              return merged;
            });
          }
        }
        if (notifsRes?.ok) {
          const d = (await notifsRes.json()) as { notifications?: CustomerNotification[] };
          if (Array.isArray(d.notifications) && d.notifications.length > 0) {
            setLocalNotifications((prev) => {
              const map = new Map<string, CustomerNotification>();
              for (const item of d.notifications!) map.set(item.id, item);
              for (const item of prev) if (!map.has(item.id)) map.set(item.id, item);
              const merged = Array.from(map.values());
              saveJsonStorage(LOCAL_NOTIFS_KEY, merged);
              return merged;
            });
          }
        }
      } catch {
        // Ignore transient offline errors
      }
    };
    void syncFromBackend();
    return () => {
      cancelled = true;
    };
  }, [authUser, deepLinkBusinessId, isCustomerMode, isOnline, localCards, selectedBusiness?.id]);

  // Admin cross-business cards & stamps rollup (for Admin metrics & Reward Conversion table)
  useEffect(() => {
    if (!authReady || !profile?.isAdmin || activeAccountBusinesses.length === 0) return;
    let cancelled = false;
    const run = async () => {
      let total = 0;
      let recent = 0;
      const allCardsAccum: LoyaltyCard[] = [];
      const allStampsAccum: StampEvent[] = [];
      const cutoff = Date.now() - 30 * DAY_MS;

      for (const biz of activeAccountBusinesses) {
        try {
          const [cardsSnap, stampsSnap] = await Promise.all([
            getDocs(collection(db, 'businesses', biz.id, 'cards')),
            getDocs(collection(db, 'businesses', biz.id, 'stamps')),
          ]);
          total += cardsSnap.size;
          cardsSnap.forEach((docSnap) => {
            const mapped = mapCardDoc(docSnap.id, docSnap.data() as Record<string, unknown>, biz.totalStamps);
            allCardsAccum.push(mapped);
            if (new Date(mapped.createdAt).getTime() >= cutoff) recent += 1;
          });
          stampsSnap.forEach((docSnap) => {
            const data = docSnap.data();
            allStampsAccum.push({
              id: docSnap.id,
              businessId: String(data.businessId),
              businessOwnerUid: String(data.businessOwnerUid),
              cardId: String(data.cardId),
              customerUid: String(data.customerUid),
              customerName: String(data.customerName),
              type: (data.type || 'stamp') as 'stamp' | 'redeem',
              source: (data.source || 'visit') as StampEvent['source'],
              dayOfWeek: Number(data.dayOfWeek ?? 5),
              hourOfDay: Number(data.hourOfDay ?? 10),
              awardedByUid: String(data.awardedByUid),
              createdAt: toIsoString(data.createdAt),
            });
          });
        } catch {
          // Ignore
        }
      }
      if (!cancelled) {
        setAllAdminCardsCount({ total, recent });
        setAllBusinessCards(allCardsAccum);
        setAllBusinessStamps(allStampsAccum);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [authReady, profile?.isAdmin, activeAccountBusinesses, firestoreCards.length]);

  const canAccessRole = useCallback(
    (role: AccountRole): boolean => {
      if (!authUser || !profile) return false;
      if (role === 'admin') return profile.isAdmin;
      if (role === 'negocio') return !profile.isAdmin;
      return false;
    },
    [authUser, profile]
  );

  // Auth methods (preserved identically)
  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      setManualWalletMode(false);
      setDeepLinkBusinessId(null);
      notify('Sesión iniciada con Google.', 'success');
    } catch (error) {
      const msg = translateAuthError(error);
      notify(msg, 'error');
      throw new Error(msg);
    }
  }, [notify]);

  const signInWithApple = useCallback(async () => {
    try {
      await signInWithPopup(auth, appleProvider);
      setManualWalletMode(false);
      setDeepLinkBusinessId(null);
      notify('Sesión iniciada con Apple / iCloud.', 'success');
    } catch (error) {
      const msg = translateAuthError(error);
      notify(msg, 'error');
      throw new Error(msg);
    }
  }, [notify]);

  const signInWithEmail = useCallback(
    async (emailInput: string, password: string) => {
      const email = emailInput.trim().toLowerCase();
      try {
        await signInWithEmailAndPassword(auth, email, password);
        setManualWalletMode(false);
        setDeepLinkBusinessId(null);
        notify('Sesión iniciada correctamente.', 'success');
      } catch (error) {
        const msg = translateAuthError(error);
        notify(msg, 'error');
        throw new Error(msg);
      }
    },
    [notify]
  );

  const signUpWithEmail = useCallback(
    async (nameInput: string, emailInput: string, password: string) => {
      const cleanName = nameInput.trim();
      const email = emailInput.trim().toLowerCase();
      if (cleanName.length < 2) throw new Error('Ingresa el nombre del responsable o del negocio.');
      if (password.length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres.');
      try {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: cleanName });
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Best-effort
        }
        setManualWalletMode(false);
        setDeepLinkBusinessId(null);
        notify('Cuenta de Negocio creada. Puedes iniciar tu prueba gratuita de 7 días.', 'success');
      } catch (error) {
        const msg = translateAuthError(error);
        notify(msg, 'error');
        throw new Error(msg);
      }
    },
    [notify]
  );

  const sendPasswordReset = useCallback(
    async (emailInput: string) => {
      const email = emailInput.trim().toLowerCase();
      if (!email) throw new Error('Ingresa tu correo electrónico para recuperar tu contraseña.');
      try {
        await sendPasswordResetEmail(auth, email);
        notify(`Enlace de recuperación enviado a ${email}.`, 'success');
      } catch (error) {
        const msg = translateAuthError(error);
        notify(msg, 'error');
        throw new Error(msg);
      }
    },
    [notify]
  );

  const signInWithPhone = useCallback(
    async (phoneInput: string, password: string) => {
      const digits = normalizePhoneDigits(phoneInput);
      if (digits.length < 8) {
        throw new Error('Ingresa un número celular válido de al menos 8 dígitos.');
      }
      const syntheticEmail = phoneToSyntheticEmail(digits);
      try {
        await signInWithEmailAndPassword(auth, syntheticEmail, password);
        setManualWalletMode(false);
        setDeepLinkBusinessId(null);
        notify('Sesión iniciada con tu número celular.', 'success');
      } catch (error) {
        const msg = translateAuthError(error);
        notify(msg, 'error');
        throw new Error(msg);
      }
    },
    [notify]
  );

  const signUpWithPhone = useCallback(
    async (nameInput: string, phoneInput: string, password: string) => {
      const cleanName = nameInput.trim();
      const cleanPhone = phoneInput.trim();
      const digits = normalizePhoneDigits(cleanPhone);
      if (cleanName.length < 2) throw new Error('Ingresa el nombre del responsable o del negocio.');
      if (digits.length < 8 || digits.length > 15) {
        throw new Error('Ingresa un número celular válido (8 a 15 dígitos).');
      }
      if (password.length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres.');

      const syntheticEmail = phoneToSyntheticEmail(digits);
      try {
        const cred = await createUserWithEmailAndPassword(auth, syntheticEmail, password);
        await updateProfile(cred.user, { displayName: cleanName });
        await setDoc(doc(db, 'users', cred.user.uid), {
          uid: cred.user.uid,
          displayName: cleanName,
          role: 'negocio',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'users', cred.user.uid, 'private', 'contact'), {
          uid: cred.user.uid,
          phone: cleanPhone,
          updatedAt: serverTimestamp(),
        });
        setManualWalletMode(false);
        setDeepLinkBusinessId(null);
        notify('Cuenta de Negocio creada con tu número celular.', 'success');
      } catch (error) {
        const msg = translateAuthError(error);
        notify(msg, 'error');
        throw new Error(msg);
      }
    },
    [notify]
  );

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    notify('Sesión cerrada.', 'info');
  }, [notify]);

  const inviteAdminByEmail = useCallback(
    async (emailInput: string) => {
      if (!authUser || !profile?.isAdmin) {
        throw new Error('Solo un administrador puede crear otros usuarios administradores.');
      }
      const normalized = emailInput.trim().toLowerCase();
      if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(normalized)) {
        throw new Error('Ingresa un correo electrónico válido.');
      }
      try {
        await setDoc(doc(db, 'adminInvites', normalized), {
          email: normalized,
          addedByUid: authUser.uid,
          createdAt: serverTimestamp(),
        });
        notify(`Acceso administrador otorgado a ${normalized}.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `adminInvites/${normalized}`);
      }
    },
    [authUser, profile?.isAdmin, notify]
  );

  const removeAdminInvite = useCallback(
    async (emailInput: string) => {
      if (!authUser || !profile?.isAdmin) {
        throw new Error('Solo un administrador puede revocar accesos de administrador.');
      }
      const normalized = emailInput.trim().toLowerCase();
      try {
        await deleteDoc(doc(db, 'adminInvites', normalized));
        notify(`Acceso administrador revocado para ${normalized}.`, 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `adminInvites/${normalized}`);
      }
    },
    [authUser, profile?.isAdmin, notify]
  );

  const createBusiness = useCallback(
    async (input: CreateBusinessInput): Promise<Business> => {
      if (!authUser) throw new Error('Debes iniciar sesión para dar de alta un negocio.');
      const id = createSafeId('biz');
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const resolvedPlanStatus: PlanStatus = profile?.isAdmin
        ? (input.planStatus ?? 'trial')
        : 'trial';
      const resolvedTrialDays =
        resolvedPlanStatus === 'trial'
          ? profile?.isAdmin
            ? Math.max(1, Number(input.trialDays ?? 7))
            : 7
          : 0;
      const endsAtDate =
        resolvedPlanStatus === 'trial' ? new Date(nowMs + resolvedTrialDays * DAY_MS) : null;
      const cleanLogoUrl = sanitizeImageUrl(input.logoUrl);

      const newBiz: Business = {
        id,
        ownerUid: authUser.uid,
        name: input.name.trim(),
        category: input.category.trim(),
        logoUrl: cleanLogoUrl,
        cardColor: input.cardColor || '#1C1917',
        textColor: input.textColor || '#FAF7F2',
        stampColor: input.stampColor || '#D97706',
        stampIcon: 'coffee',
        totalStamps: input.totalStamps || 8,
        rewardTitle: input.rewardTitle?.trim() || '1 producto de cortesía',
        monthlyFee: Number(input.monthlyFee) || 119000,
        planStatus: resolvedPlanStatus,
        trialDays: resolvedTrialDays,
        referralBonusStamps: 1,
        avgTicketCard: 28000,
        avgTicketCasual: 18000,
        ...(resolvedPlanStatus === 'trial' && endsAtDate
          ? { trialStartsAt: nowIso, trialEndsAt: endsAtDate.toISOString() }
          : {}),
        isPublished: true,
        isActive: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      try {
        await setDoc(doc(db, 'businesses', id), {
          id: newBiz.id,
          ownerUid: newBiz.ownerUid,
          name: newBiz.name,
          category: newBiz.category,
          ...(newBiz.logoUrl ? { logoUrl: newBiz.logoUrl } : {}),
          cardColor: newBiz.cardColor,
          textColor: newBiz.textColor,
          stampColor: newBiz.stampColor,
          stampIcon: newBiz.stampIcon,
          totalStamps: newBiz.totalStamps,
          rewardTitle: newBiz.rewardTitle,
          monthlyFee: newBiz.monthlyFee,
          planStatus: newBiz.planStatus,
          trialDays: newBiz.trialDays,
          referralBonusStamps: 1,
          avgTicketCard: 28000,
          avgTicketCasual: 18000,
          ...(resolvedPlanStatus === 'trial' && endsAtDate
            ? {
                trialStartsAt: serverTimestamp(),
                trialEndsAt: Timestamp.fromDate(endsAtDate),
              }
            : {}),
          isPublished: newBiz.isPublished,
          isActive: newBiz.isActive,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSelectedBusinessId(id);
        notify(
          resolvedPlanStatus === 'trial'
            ? `Negocio "${newBiz.name}" creado con prueba gratuita de ${resolvedTrialDays} días.`
            : `Negocio "${newBiz.name}" creado con plan mensual activo.`,
          'success'
        );
        return newBiz;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `businesses/${id}`);
      }
    },
    [authUser, notify, profile?.isAdmin]
  );

  const updateBusiness = useCallback(
    async (businessId: string, patch: Partial<Business>) => {
      if (!authUser) {
        notify('Inicia sesión para guardar cambios.', 'error');
        return;
      }
      const allowedPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      const keys: (keyof Business)[] = profile?.isAdmin
        ? [
            'name',
            'category',
            'logoUrl',
            'cardColor',
            'textColor',
            'stampColor',
            'stampIcon',
            'totalStamps',
            'rewardTitle',
            'monthlyFee',
            'planStatus',
            'trialDays',
            'referralBonusStamps',
            'avgTicketCard',
            'avgTicketCasual',
            'isPublished',
            'isActive',
          ]
        : [
            'name',
            'category',
            'logoUrl',
            'cardColor',
            'textColor',
            'stampColor',
            'stampIcon',
            'totalStamps',
            'rewardTitle',
            'referralBonusStamps',
            'avgTicketCard',
            'avgTicketCasual',
            'isPublished',
          ];

      for (const k of keys) {
        if (k === 'logoUrl' && patch.logoUrl !== undefined) {
          const trimmedLogo = patch.logoUrl.trim();
          if (!trimmedLogo) {
            allowedPatch.logoUrl = deleteField();
          } else {
            const safe = sanitizeImageUrl(trimmedLogo);
            if (!safe) {
              notify('La URL o imagen del logo no es válida.', 'error');
              return;
            }
            allowedPatch.logoUrl = safe;
          }
        } else if (patch[k] !== undefined) {
          allowedPatch[k] = patch[k];
        }
      }
      if (profile?.isAdmin && patch.planStatus === 'trial') {
        const days = Math.max(1, Number(patch.trialDays ?? 7));
        allowedPatch.trialDays = days;
        allowedPatch.trialStartsAt = serverTimestamp();
        allowedPatch.trialEndsAt = Timestamp.fromDate(new Date(Date.now() + days * DAY_MS));
      } else if (profile?.isAdmin && patch.planStatus === 'paid') {
        allowedPatch.trialDays = 0;
      }

      try {
        await updateDoc(doc(db, 'businesses', businessId), allowedPatch);
        notify('Configuración guardada.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
      }
    },
    [authUser, notify, profile?.isAdmin]
  );

  const toggleBusinessActive = useCallback(
    async (businessId: string, isActive: boolean) => {
      await updateBusiness(businessId, { isActive });
    },
    [updateBusiness]
  );

  const assignTrialPeriod = useCallback(
    async (businessId: string, days = 7) => {
      if (!authUser || !profile?.isAdmin) {
        notify('Solo el administrador puede asignar periodos de prueba.', 'error');
        return;
      }
      const safeDays = Math.max(1, Math.min(365, Math.round(days)));
      const endsAt = new Date(Date.now() + safeDays * DAY_MS);
      try {
        await updateDoc(doc(db, 'businesses', businessId), {
          planStatus: 'trial',
          trialDays: safeDays,
          trialStartsAt: serverTimestamp(),
          trialEndsAt: Timestamp.fromDate(endsAt),
          isActive: true,
          updatedAt: serverTimestamp(),
        });
        notify(`Prueba gratuita de ${safeDays} días asignada correctamente.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
      }
    },
    [authUser, notify, profile?.isAdmin]
  );

  const activatePaidPlan = useCallback(
    async (businessId: string) => {
      if (!authUser || !profile?.isAdmin) {
        notify('Solo el administrador puede activar planes mensuales.', 'error');
        return;
      }
      try {
        await updateDoc(doc(db, 'businesses', businessId), {
          planStatus: 'paid',
          trialDays: 0,
          isActive: true,
          updatedAt: serverTimestamp(),
        });
        notify('Plan mensual pagado activado.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
      }
    },
    [authUser, notify, profile?.isAdmin]
  );

  // Customer Wallet Registration (+ optional referral code)
  const registerCustomerCard = useCallback(
    async ({
      businessId,
      customerName,
      customerPhone,
      referredByCode,
      business: passedBusiness,
    }: {
      businessId: string;
      customerName: string;
      customerPhone: string;
      referredByCode?: string;
      business?: Business;
    }): Promise<LoyaltyCard> => {
      let biz =
        passedBusiness ||
        (deepLinkBusiness?.id === businessId ? deepLinkBusiness : undefined) ||
        catalogForWallet.find((b) => b.id === businessId);

      if (!biz) {
        try {
          const snap = await getDoc(doc(db, 'businesses', businessId));
          if (snap.exists()) biz = mapBusinessDoc(snap.id, snap.data() as Record<string, unknown>);
        } catch {
          // Handled below
        }
      }
      if (!biz) {
        throw new Error(
          'Este negocio aún no ha publicado su tarjeta de sellos. Pide al comercio publicarla e intenta de nuevo.'
        );
      }

      upsertWalletBusinessCache(biz);

      const cleanName = customerName.trim();
      const cleanPhone = customerPhone.trim();
      const normalizedDigits = cleanPhone.replace(/\D/g, '');
      const profileToSave: CustomerDeviceProfile = { name: cleanName, phone: cleanPhone };
      setSavedCustomerProfile(profileToSave);
      saveJsonStorage(LOCAL_CUSTOMER_PROFILE_KEY, profileToSave);

      const currentCards = loadJsonStorage<LoyaltyCard[]>(LOCAL_WALLET_KEY, []);
      const existingLocal = currentCards.find(
        (c) =>
          c.businessId === biz!.id &&
          c.customerPhone.replace(/\D/g, '') === normalizedDigits
      );
      if (existingLocal) {
        setLocalCards(currentCards);
        notify('Esta tarjeta ya está guardada en tu Wallet.', 'info');
        return existingLocal;
      }

      const cardId = createSafeId('card');
      const nowIso = new Date().toISOString();
      const guestId = createSafeId('guest');
      const referralCode = generateReferralCode(cleanName, cardId);
      const cleanRefCode = referredByCode?.trim().toUpperCase() || undefined;

      // Client-side guard against self-referral
      if (cleanRefCode) {
        const ownMatchingCard = currentCards.find(
          (c) =>
            c.businessId === biz!.id &&
            ((c.referralCode || '').toUpperCase() === cleanRefCode ||
              c.customerPhone.replace(/\D/g, '') === normalizedDigits)
        );
        if (ownMatchingCard && (ownMatchingCard.referralCode || '').toUpperCase() === cleanRefCode) {
          throw new Error('No puedes usar tu propio código de invitación.');
        }
      }

      const newCard: LoyaltyCard = {
        id: cardId,
        businessId: biz.id,
        businessOwnerUid: biz.ownerUid,
        customerUid: guestId,
        customerName: cleanName,
        customerPhone: cleanPhone,
        qrToken: buildCustomerQrToken({
          businessId: biz.id,
          id: cardId,
          customerName: cleanName,
          customerPhone: cleanPhone,
        }),
        stampsCount: 0,
        totalStampsRequired: biz.totalStamps,
        rewardsRedeemed: 0,
        referralCode,
        ...(cleanRefCode ? { referredByCode: cleanRefCode } : {}),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      try {
        const resp = await fetch('/api/customers/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cardId,
            businessId: biz.id,
            businessOwnerUid: biz.ownerUid,
            customerUid: guestId,
            customerName: cleanName,
            customerPhone: cleanPhone,
            qrToken: newCard.qrToken,
            totalStampsRequired: biz.totalStamps,
            referralCode,
            referredByCode: cleanRefCode,
          }),
        });
        if (!resp.ok) {
          const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
          if (resp.status === 400 && errBody.error) {
            throw new Error(errBody.error);
          }
        } else {
          const data = (await resp.json()) as {
            card?: LoyaltyCard;
            referral?: ReferralRecord | null;
            cardAccessToken?: string;
          };
          if (data.card?.id && data.cardAccessToken) {
            saveStoredCardToken(data.card.id, data.cardAccessToken);
          } else if (data.cardAccessToken) {
            saveStoredCardToken(newCard.id, data.cardAccessToken);
          }
          if (data.referral) {
            newCard.referredByCardId = data.referral.referrerCardId;
            setLocalReferrals((prev) => {
              const next = [data.referral!, ...prev.filter((r) => r.id !== data.referral!.id)];
              saveJsonStorage(LOCAL_REFERRALS_KEY, next);
              return next;
            });
          }
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('código')) {
          throw err;
        }
        // Offline registration gracefully continues locally
      }

      const updatedLocal = [newCard, ...currentCards];
      saveJsonStorage(LOCAL_WALLET_KEY, updatedLocal);
      setLocalCards(updatedLocal);
      notify(`Tarjeta de ${biz.name} creada y guardada en tu Wallet.`, 'success');
      return newCard;
    },
    [catalogForWallet, deepLinkBusiness, notify, upsertWalletBusinessCache]
  );

  // Core online stamp execution (used directly online & by offline queue flusher)
  const executeStampOperationOnline = useCallback(
    async (params: {
      rawQr: string;
      action: 'stamp' | 'redeem';
      operationId: string;
      createdAt?: string;
      isOfflineReplay?: boolean;
    }): Promise<{
      card: LoyaltyCard;
      actionPerformed: 'stamp' | 'redeem';
      message: string;
    }> => {
      const parsed = parseCustomerQrToken(params.rawQr);
      if (!parsed) throw new Error('Código QR inválido. Escanea un QR de tarjeta SelloClub.');

      const bizId = parsed.businessId;
      const cardId = parsed.cardId;
      const targetBiz =
        activeAccountBusinesses.find((b) => b.id === bizId) || selectedBusiness;
      if (!targetBiz) throw new Error('Este código QR pertenece a un negocio que no administras.');

      const trialInfo = getBusinessTrialInfo(targetBiz);
      if (!targetBiz.isActive || trialInfo.isExpired) {
        throw new Error(
          trialInfo.isExpired
            ? 'El periodo de prueba de 7 días expiró. Activa el plan mensual desde el panel Admin.'
            : 'Este negocio está desactivado actualmente.'
        );
      }

      let existingCard =
        firestoreCards.find((c) => c.id === cardId) || localCards.find((c) => c.id === cardId);
      let isNewRemoteCard = false;

      if (!existingCard && parsed.customerName && parsed.customerPhone) {
        const nowIso = params.createdAt || new Date().toISOString();
        existingCard = {
          id: cardId,
          businessId: bizId,
          businessOwnerUid: targetBiz.ownerUid,
          customerUid: createSafeId('guest'),
          customerName: parsed.customerName,
          customerPhone: parsed.customerPhone,
          qrToken: params.rawQr.trim(),
          stampsCount: 0,
          totalStampsRequired: targetBiz.totalStamps,
          rewardsRedeemed: 0,
          referralCode: generateReferralCode(parsed.customerName, cardId),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        isNewRemoteCard = true;
      }

      if (!existingCard) throw new Error('No se encontró la tarjeta del cliente.');

      // Duplicate stamp guard for live scans (if same card scanned within 15s)
      if (!params.isOfflineReplay && params.action === 'stamp' && existingCard.lastStampAt) {
        const elapsed = Date.now() - new Date(existingCard.lastStampAt).getTime();
        if (elapsed >= 0 && elapsed < VISIT_COOLDOWN_MS) {
          const waitSec = Math.max(1, Math.ceil((VISIT_COOLDOWN_MS - elapsed) / 1000));
          throw new Error(
            `Sello ya asignado hace unos segundos a ${existingCard.customerName}. Espera ${waitSec}s para evitar sellos duplicados en la misma visita.`
          );
        }
      }

      const evDate = params.createdAt ? new Date(params.createdAt) : new Date();
      const nowIso = evDate.toISOString();
      const stampId = createSafeId('st');

      let nextStamps = existingCard.stampsCount;
      let nextRedeemed = existingCard.rewardsRedeemed;
      let performed: 'stamp' | 'redeem' = params.action;

      if (params.action === 'redeem' || existingCard.stampsCount >= existingCard.totalStampsRequired) {
        performed = 'redeem';
        nextStamps = 0;
        nextRedeemed = existingCard.rewardsRedeemed + 1;
      } else {
        performed = 'stamp';
        nextStamps = existingCard.stampsCount + 1;
      }

      const updatedCard: LoyaltyCard = {
        ...existingCard,
        stampsCount: nextStamps,
        rewardsRedeemed: nextRedeemed,
        lastStampAt: nowIso,
        updatedAt: nowIso,
      };

      const nextLocalCards = localCards.some((c) => c.id === updatedCard.id)
        ? localCards.map((c) => (c.id === updatedCard.id ? updatedCard : c))
        : [updatedCard, ...localCards];
      setLocalCards(nextLocalCards);
      saveJsonStorage(LOCAL_WALLET_KEY, nextLocalCards);

      const newEvent: StampEvent = {
        id: stampId,
        businessId: bizId,
        businessOwnerUid: targetBiz.ownerUid,
        cardId: updatedCard.id,
        customerUid: updatedCard.customerUid,
        customerName: updatedCard.customerName,
        type: performed,
        source: performed === 'redeem' ? 'redeem' : 'visit',
        visitKey: params.operationId,
        dayOfWeek: evDate.getDay(),
        hourOfDay: evDate.getHours(),
        awardedByUid: authUser?.uid || targetBiz.ownerUid,
        createdAt: nowIso,
      };
      const nextLocalStamps = [newEvent, ...localStamps];
      setLocalStamps(nextLocalStamps);
      saveJsonStorage(LOCAL_STAMPS_KEY, nextLocalStamps);

      // Update Firestore (cards + stamps + automatic 1-stamp-left notification + pending coupon + referral bonus)
      if (authUser) {
        const cardPath = `businesses/${bizId}/cards/${updatedCard.id}`;
        try {
          if (isNewRemoteCard) {
            await setDoc(doc(db, 'businesses', bizId, 'cards', updatedCard.id), {
              ...updatedCard,
              businessOwnerUid: targetBiz.ownerUid,
              lastStampAt: serverTimestamp(),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(doc(db, 'businesses', bizId, 'cards', updatedCard.id), {
              stampsCount: nextStamps,
              rewardsRedeemed: nextRedeemed,
              lastStampAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await setDoc(doc(db, 'businesses', bizId, 'stamps', stampId), {
            ...newEvent,
            awardedByUid: authUser.uid,
            createdAt: serverTimestamp(),
          });

          // Mark pending coupon used on redeem, OR create pending coupon when card fills
          if (performed === 'redeem') {
            const pendingCp = [...firestoreCoupons, ...localCoupons].find(
              (cp) => cp.cardId === updatedCard.id && cp.status === 'pending'
            );
            if (pendingCp) {
              setLocalCoupons((prev) => {
                const next = prev.map((c) =>
                  c.id === pendingCp.id
                    ? { ...c, status: 'used' as const, redeemedAt: nowIso, validatedByUid: authUser.uid }
                    : c
                );
                saveJsonStorage(LOCAL_COUPONS_KEY, next);
                return next;
              });
              await updateDoc(doc(db, 'businesses', bizId, 'coupons', pendingCp.id), {
                status: 'used',
                redeemedAt: serverTimestamp(),
                validatedByUid: authUser.uid,
              }).catch(() => undefined);
            }
          } else {
            const remaining = Math.max(0, updatedCard.totalStampsRequired - nextStamps);
            if (remaining === 1) {
              const notifId = createSafeId('notif');
              const notif: CustomerNotification = {
                id: notifId,
                businessId: bizId,
                cardId: updatedCard.id,
                customerName: updatedCard.customerName,
                title: '¡Solo te falta 1 sello!',
                message: `En tu próxima visita a ${targetBiz.name} completas tu tarjeta para: ${targetBiz.rewardTitle}.`,
                type: 'almost_full',
                isRead: false,
                createdAt: nowIso,
              };
              setLocalNotifications((prev) => {
                const next = [notif, ...prev];
                saveJsonStorage(LOCAL_NOTIFS_KEY, next);
                return next;
              });
              await setDoc(doc(db, 'businesses', bizId, 'notifications', notifId), {
                ...notif,
                businessOwnerUid: targetBiz.ownerUid,
                createdAt: serverTimestamp(),
              }).catch(() => undefined);
            } else if (remaining === 0) {
              const alreadyPending = [...firestoreCoupons, ...localCoupons].some(
                (cp) => cp.cardId === updatedCard.id && cp.status === 'pending'
              );
              if (!alreadyPending) {
                const coupId = createSafeId('coup');
                const newCoupon: RewardCoupon = {
                  id: coupId,
                  code: generateCouponCode(bizId, updatedCard.id),
                  businessId: bizId,
                  businessOwnerUid: targetBiz.ownerUid,
                  cardId: updatedCard.id,
                  customerName: updatedCard.customerName,
                  customerPhone: updatedCard.customerPhone,
                  rewardTitle: targetBiz.rewardTitle,
                  status: 'pending',
                  createdAt: nowIso,
                };
                setLocalCoupons((prev) => {
                  const next = [newCoupon, ...prev];
                  saveJsonStorage(LOCAL_COUPONS_KEY, next);
                  return next;
                });
                await setDoc(doc(db, 'businesses', bizId, 'coupons', coupId), {
                  ...newCoupon,
                  createdAt: serverTimestamp(),
                }).catch(() => undefined);

                const notifId = createSafeId('notif');
                const notif: CustomerNotification = {
                  id: notifId,
                  businessId: bizId,
                  cardId: updatedCard.id,
                  customerName: updatedCard.customerName,
                  title: 'Cupón digital listo para canje',
                  message: `Presenta tu código ${newCoupon.code} en ${targetBiz.name} para recibir: ${targetBiz.rewardTitle}.`,
                  type: 'reward_ready',
                  isRead: false,
                  createdAt: nowIso,
                };
                setLocalNotifications((prev) => {
                  const next = [notif, ...prev];
                  saveJsonStorage(LOCAL_NOTIFS_KEY, next);
                  return next;
                });
                await setDoc(doc(db, 'businesses', bizId, 'notifications', notifId), {
                  ...notif,
                  businessOwnerUid: targetBiz.ownerUid,
                  createdAt: serverTimestamp(),
                }).catch(() => undefined);
              }
            }
          }

          // Call Express API for server-side idempotency, referral bonus completion & Google Wallet sync
          const freshToken = await authUser.getIdToken();
          void fetch('/api/stamps/scan', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${freshToken}`,
            },
            body: JSON.stringify({
              qrToken: params.rawQr,
              action: params.action,
              operationId: params.operationId,
              createdAt: nowIso,
              isOfflineReplay: Boolean(params.isOfflineReplay),
              expectedBusinessId: bizId,
              businessName: targetBiz.name,
              businessOwnerUid: targetBiz.ownerUid,
              rewardTitle: targetBiz.rewardTitle,
              totalStampsRequired: targetBiz.totalStamps,
              referralBonusStamps: targetBiz.referralBonusStamps ?? 1,
            }),
          }).catch(() => undefined);

          void fetch('/api/wallet/sync-stamps', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${freshToken}`,
            },
            body: JSON.stringify({
              cardId: updatedCard.id,
              businessId: bizId,
              businessName: targetBiz.name,
              businessCategory: targetBiz.category,
              customerName: updatedCard.customerName,
              customerPhone: updatedCard.customerPhone,
              qrToken: updatedCard.qrToken,
              stampsCount: nextStamps,
              totalStampsRequired: updatedCard.totalStampsRequired,
              rewardsRedeemed: nextRedeemed,
              rewardTitle: targetBiz.rewardTitle,
              cardColor: targetBiz.cardColor,
              textColor: targetBiz.textColor,
              stampColor: targetBiz.stampColor,
            }),
          }).catch(() => undefined);
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, cardPath);
        }
      }

      const remaining = Math.max(0, updatedCard.totalStampsRequired - updatedCard.stampsCount);
      const msg =
        performed === 'redeem'
          ? `Recompensa canjeada para ${updatedCard.customerName}. Tarjeta reiniciada.`
          : remaining === 0
            ? `Sello asignado a ${updatedCard.customerName}. ¡Cupón digital generado!`
            : remaining === 1
              ? `Sello asignado a ${updatedCard.customerName}. ¡Aviso enviado: solo le falta 1 sello!`
              : `Sello asignado a ${updatedCard.customerName}. Le faltan ${remaining} sellos.`;

      return { card: updatedCard, actionPerformed: performed, message: msg };
    },
    [
      activeAccountBusinesses,
      authUser,
      firestoreCards,
      firestoreCoupons,
      localCards,
      localCoupons,
      localStamps,
      selectedBusiness,
    ]
  );

  // Sync queued offline stamp operations when connection returns
  const syncOfflineOperations = useCallback(async () => {
    const pending = loadJsonStorage<OfflineStampOperation[]>(LOCAL_OFFLINE_QUEUE_KEY, []);
    if (pending.length === 0 || (typeof navigator !== 'undefined' && !navigator.onLine)) return;

    setIsSyncingOffline(true);
    let syncedCount = 0;
    const remaining: OfflineStampOperation[] = [];

    for (const op of pending) {
      try {
        await executeStampOperationOnline({
          rawQr: op.qrToken,
          action: op.action,
          operationId: op.operationId,
          createdAt: op.createdAt,
          isOfflineReplay: true,
        });
        syncedCount += 1;
      } catch (err) {
        remaining.push({
          ...op,
          status: 'failed',
          error: err instanceof Error ? err.message : 'Error de sincronización',
        });
      }
    }

    setOfflineQueue(remaining);
    saveJsonStorage(LOCAL_OFFLINE_QUEUE_KEY, remaining);
    setIsSyncingOffline(false);

    if (syncedCount > 0) {
      notify(
        `${syncedCount} sello(s) sin conexión sincronizados correctamente.`,
        'success'
      );
    }
  }, [executeStampOperationOnline, notify]);

  // Listen to online/offline events & auto-sync queue on reconnect
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncOfflineOperations();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncOfflineOperations]);

  // Public scanAndAwardStamp: executes online OR queues seamlessly in Offline Mode
  const scanAndAwardStamp = useCallback(
    async (rawQr: string, action: 'stamp' | 'redeem' = 'stamp') => {
      const parsed = parseCustomerQrToken(rawQr);
      if (!parsed) throw new Error('Código QR inválido. Escanea un QR de tarjeta SelloClub.');
      const operationId = createSafeId('op');

      if (!isOnline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        const existingCard =
          firestoreCards.find((c) => c.id === parsed.cardId) ||
          localCards.find((c) => c.id === parsed.cardId) ||
          ({
            id: parsed.cardId,
            businessId: parsed.businessId,
            businessOwnerUid: selectedBusiness?.ownerUid || authUser?.uid || 'owner',
            customerUid: createSafeId('guest'),
            customerName: parsed.customerName || 'Cliente',
            customerPhone: parsed.customerPhone || 'Sin teléfono',
            qrToken: rawQr.trim(),
            stampsCount: 0,
            totalStampsRequired: selectedBusiness?.totalStamps || 8,
            rewardsRedeemed: 0,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          } satisfies LoyaltyCard);

        const nowIso = new Date().toISOString();
        const isRedeem =
          action === 'redeem' || existingCard.stampsCount >= existingCard.totalStampsRequired;
        const updatedCard: LoyaltyCard = {
          ...existingCard,
          stampsCount: isRedeem ? 0 : existingCard.stampsCount + 1,
          rewardsRedeemed: isRedeem ? existingCard.rewardsRedeemed + 1 : existingCard.rewardsRedeemed,
          lastStampAt: nowIso,
          updatedAt: nowIso,
        };

        const nextCards = localCards.some((c) => c.id === updatedCard.id)
          ? localCards.map((c) => (c.id === updatedCard.id ? updatedCard : c))
          : [updatedCard, ...localCards];
        setLocalCards(nextCards);
        saveJsonStorage(LOCAL_WALLET_KEY, nextCards);

        const queuedItem: OfflineStampOperation = {
          operationId,
          qrToken: rawQr.trim(),
          action: isRedeem ? 'redeem' : 'stamp',
          businessId: parsed.businessId,
          cardId: parsed.cardId,
          customerName: updatedCard.customerName,
          visitKey: operationId,
          createdAt: nowIso,
          status: 'queued',
        };
        const nextQueue = [...offlineQueue, queuedItem];
        setOfflineQueue(nextQueue);
        saveJsonStorage(LOCAL_OFFLINE_QUEUE_KEY, nextQueue);

        const offlineMsg = `Guardado sin conexión para ${updatedCard.customerName}. Se sincronizará al recuperar internet.`;
        notify(offlineMsg, 'info');
        return {
          card: updatedCard,
          actionPerformed: isRedeem ? ('redeem' as const) : ('stamp' as const),
          message: offlineMsg,
          queuedOffline: true,
        };
      }

      const result = await executeStampOperationOnline({
        rawQr,
        action,
        operationId,
      });
      notify(result.message, 'success');
      return result;
    },
    [
      authUser?.uid,
      executeStampOperationOnline,
      firestoreCards,
      isOnline,
      localCards,
      notify,
      offlineQueue,
      selectedBusiness?.ownerUid,
      selectedBusiness?.totalStamps,
    ]
  );

  // Lookup customer card by phone number (checks Firestore, local wallet, and server store)
  const findCardByPhone = useCallback(
    async (phoneInput: string, businessIdOverride?: string): Promise<LoyaltyCard | null> => {
      const bizId = businessIdOverride || selectedBusiness?.id || '';
      const digits = phoneInput.replace(/\D/g, '');
      if (!bizId || digits.length < 6) return null;

      const localOrFirestoreMatch =
        firestoreCards.find(
          (c) => c.businessId === bizId && phonesMatch(c.customerPhone, phoneInput)
        ) ||
        localCards.find(
          (c) => c.businessId === bizId && phonesMatch(c.customerPhone, phoneInput)
        );
      if (localOrFirestoreMatch) return localOrFirestoreMatch;

      if (authUser && isOnline) {
        try {
          const token = await authUser.getIdToken();
          const resp = await fetch(
            `/api/customers/lookup?businessId=${encodeURIComponent(bizId)}&phone=${encodeURIComponent(phoneInput.trim())}`,
            {
              headers: { Authorization: `Bearer ${token}` },
            }
          );
          if (resp.ok) {
            const body = (await resp.json()) as { card?: LoyaltyCard | null };
            if (body.card) return body.card;
          }
        } catch {
          // Offline safe fallback
        }
      }
      return null;
    },
    [authUser, firestoreCards, isOnline, localCards, selectedBusiness?.id]
  );

  // Cashier stamp/redeem directly by customer phone number
  const awardStampByPhone = useCallback(
    async (phoneInput: string, action: 'stamp' | 'redeem' = 'stamp') => {
      const bizId = selectedBusiness?.id || '';
      if (!bizId) throw new Error('Selecciona un negocio primero.');
      const matchedCard = await findCardByPhone(phoneInput, bizId);
      if (!matchedCard) {
        throw new Error(
          'No encontramos ningún cliente registrado con ese número celular en este negocio.'
        );
      }

      // Ensure local cache knows about the matched card so scanAndAwardStamp resolves it even if from server
      setLocalCards((prev) => {
        if (prev.some((c) => c.id === matchedCard.id)) return prev;
        const next = [matchedCard, ...prev];
        saveJsonStorage(LOCAL_WALLET_KEY, next);
        return next;
      });

      const token =
        matchedCard.qrToken ||
        buildCustomerQrToken({
          businessId: matchedCard.businessId,
          id: matchedCard.id,
          customerName: matchedCard.customerName,
          customerPhone: matchedCard.customerPhone,
        });
      return scanAndAwardStamp(token, action);
    },
    [findCardByPhone, scanAndAwardStamp, selectedBusiness?.id]
  );

  // Cashier Referral Scanner: link referrer + referred friend and award stamps atomically
  const processReferralScan = useCallback(
    async (params: {
      businessId: string;
      referrerQuery: string;
      referredQuery?: string;
      newReferredName?: string;
      newReferredPhone?: string;
    }) => {
      if (!authUser) throw new Error('Inicia sesión en caja para registrar referidos.');
      const targetBiz =
        activeAccountBusinesses.find((b) => b.id === params.businessId) || selectedBusiness;
      if (!targetBiz) throw new Error('Negocio no encontrado.');

      const trialInfo = getBusinessTrialInfo(targetBiz);
      if (!targetBiz.isActive || trialInfo.isExpired) {
        throw new Error(
          trialInfo.isExpired
            ? 'El periodo de prueba de 7 días expiró. Activa el plan mensual desde el panel Admin.'
            : 'Este negocio está desactivado actualmente.'
        );
      }

      const resolveCustomerFromQuery = async (rawQuery: string): Promise<LoyaltyCard | null> => {
        const q = rawQuery.trim();
        if (!q) return null;

        const parsed = parseCustomerQrToken(q);
        if (parsed) {
          if (parsed.businessId !== targetBiz.id) {
            throw new Error('Ese código QR pertenece a otro negocio.');
          }
          const existing =
            firestoreCards.find((c) => c.id === parsed.cardId) ||
            localCards.find((c) => c.id === parsed.cardId);
          if (existing) return existing;

          if (parsed.customerName && parsed.customerPhone) {
            const nowIso = new Date().toISOString();
            return {
              id: parsed.cardId,
              businessId: targetBiz.id,
              businessOwnerUid: targetBiz.ownerUid,
              customerUid: createSafeId('guest'),
              customerName: parsed.customerName,
              customerPhone: parsed.customerPhone,
              qrToken: buildCustomerQrToken({
                businessId: targetBiz.id,
                id: parsed.cardId,
                customerName: parsed.customerName,
                customerPhone: parsed.customerPhone,
              }),
              stampsCount: 0,
              totalStampsRequired: targetBiz.totalStamps,
              rewardsRedeemed: 0,
              referralCode: generateReferralCode(parsed.customerName, parsed.cardId),
              createdAt: nowIso,
              updatedAt: nowIso,
            };
          }
          return null;
        }

        // Match by referral code (e.g. SOFI-4410), card ID, or phone number
        const upperQ = q.toUpperCase();
        const codeOrIdMatch =
          firestoreCards.find(
            (c) =>
              c.businessId === targetBiz.id &&
              (c.id === q || (c.referralCode || '').toUpperCase() === upperQ)
          ) ||
          localCards.find(
            (c) =>
              c.businessId === targetBiz.id &&
              (c.id === q || (c.referralCode || '').toUpperCase() === upperQ)
          );
        if (codeOrIdMatch) return codeOrIdMatch;

        return findCardByPhone(q, targetBiz.id);
      };

      const referrerCard = await resolveCustomerFromQuery(params.referrerQuery);
      if (!referrerCard) {
        throw new Error(
          'No se encontró al cliente que invita. Escanea su QR o ingresa su número celular.'
        );
      }

      let referredCard: LoyaltyCard | null = null;
      let isBrandNewReferred = false;

      if (params.referredQuery?.trim()) {
        referredCard = await resolveCustomerFromQuery(params.referredQuery);
        if (!referredCard) {
          throw new Error(
            'No se encontró la tarjeta del cliente referido. Puedes registrarlo en tienda con su nombre y celular.'
          );
        }
      } else {
        const cleanName = (params.newReferredName || '').trim();
        const cleanPhone = (params.newReferredPhone || '').trim();
        const digits = cleanPhone.replace(/\D/g, '');
        if (cleanName.length < 2 || digits.length < 8) {
          throw new Error(
            'Ingresa el nombre completo y celular (mín. 8 dígitos) del cliente referido.'
          );
        }
        const existingByPhone = await findCardByPhone(cleanPhone, targetBiz.id);
        if (existingByPhone) {
          referredCard = existingByPhone;
        } else {
          const cardId = createSafeId('card');
          const nowIso = new Date().toISOString();
          referredCard = {
            id: cardId,
            businessId: targetBiz.id,
            businessOwnerUid: targetBiz.ownerUid,
            customerUid: createSafeId('guest'),
            customerName: cleanName,
            customerPhone: cleanPhone,
            qrToken: buildCustomerQrToken({
              businessId: targetBiz.id,
              id: cardId,
              customerName: cleanName,
              customerPhone: cleanPhone,
            }),
            stampsCount: 0,
            totalStampsRequired: targetBiz.totalStamps,
            rewardsRedeemed: 0,
            referralCode: generateReferralCode(cleanName, cardId),
            referredByCardId: referrerCard.id,
            referredByCode:
              referrerCard.referralCode ||
              generateReferralCode(referrerCard.customerName, referrerCard.id),
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          isBrandNewReferred = true;
        }
      }

      if (
        referrerCard.id === referredCard.id ||
        phonesMatch(referrerCard.customerPhone, referredCard.customerPhone)
      ) {
        throw new Error(
          'No está permitido usar el mismo cliente o número celular para auto-referirse.'
        );
      }

      const mergedRefs = [...firestoreReferrals, ...localReferrals];
      const alreadyCompletedRef = mergedRefs.find(
        (r) =>
          r.businessId === targetBiz.id &&
          r.referredCardId === referredCard!.id &&
          r.status === 'completed'
      );
      if (alreadyCompletedRef) {
        throw new Error(
          `${referredCard.customerName} ya tiene un referido completado previamente en este negocio.`
        );
      }

      const nowDate = new Date();
      const nowIso = nowDate.toISOString();
      const bonusAmount = Math.max(1, Math.min(5, targetBiz.referralBonusStamps ?? 1));
      const referrerCode = (
        referrerCard.referralCode ||
        generateReferralCode(referrerCard.customerName, referrerCard.id)
      ).slice(0, 32);

      const nextReferredStamps =
        referredCard.stampsCount >= referredCard.totalStampsRequired
          ? referredCard.stampsCount
          : referredCard.stampsCount + 1;

      const updatedReferredCard: LoyaltyCard = {
        ...referredCard,
        stampsCount: nextReferredStamps,
        referredByCardId: referrerCard.id,
        referredByCode: referrerCode,
        lastStampAt: nowIso,
        updatedAt: nowIso,
      };

      const nextReferrerStamps = Math.min(
        referrerCard.totalStampsRequired,
        referrerCard.stampsCount + bonusAmount
      );

      const updatedReferrerCard: LoyaltyCard = {
        ...referrerCard,
        referralCode: referrerCode,
        stampsCount: nextReferrerStamps,
        lastStampAt: nowIso,
        updatedAt: nowIso,
      };

      const opId = createSafeId('refop');
      const refStampId = createSafeId('st');
      const invStampId = createSafeId('st');
      const notifId = createSafeId('notif');

      const existingRefRecord = mergedRefs.find(
        (r) => r.businessId === targetBiz.id && r.referredCardId === referredCard!.id
      );
      const refRecordId = existingRefRecord?.id || createSafeId('ref');
      const completedRefRecord: ReferralRecord = {
        id: refRecordId,
        businessId: targetBiz.id,
        businessOwnerUid: targetBiz.ownerUid,
        referrerCardId: updatedReferrerCard.id,
        referrerName: updatedReferrerCard.customerName,
        referredCardId: updatedReferredCard.id,
        referredName: updatedReferredCard.customerName,
        referralCode: referrerCode,
        referredCreatedAt: updatedReferredCard.createdAt,
        bonusStampsAwarded: bonusAmount,
        status: 'completed',
        completedAt: nowIso,
        createdAt: existingRefRecord?.createdAt || nowIso,
      };

      const invitedStampEvent: StampEvent = {
        id: invStampId,
        businessId: targetBiz.id,
        businessOwnerUid: targetBiz.ownerUid,
        cardId: updatedReferredCard.id,
        customerUid: updatedReferredCard.customerUid,
        customerName: updatedReferredCard.customerName,
        type: 'stamp',
        source: 'visit',
        visitKey: `${opId}_inv`,
        note: `Primera visita por referido de ${updatedReferrerCard.customerName}`,
        dayOfWeek: nowDate.getDay(),
        hourOfDay: nowDate.getHours(),
        awardedByUid: authUser.uid,
        createdAt: nowIso,
      };

      const referrerStampEvent: StampEvent = {
        id: refStampId,
        businessId: targetBiz.id,
        businessOwnerUid: targetBiz.ownerUid,
        cardId: updatedReferrerCard.id,
        customerUid: updatedReferrerCard.customerUid,
        customerName: updatedReferrerCard.customerName,
        type: 'stamp',
        source: 'referral',
        visitKey: `${opId}_ref`,
        note: `Bono por invitar a ${updatedReferredCard.customerName}`,
        dayOfWeek: nowDate.getDay(),
        hourOfDay: nowDate.getHours(),
        awardedByUid: authUser.uid,
        createdAt: nowIso,
      };

      const notifRecord: CustomerNotification = {
        id: notifId,
        businessId: targetBiz.id,
        cardId: updatedReferrerCard.id,
        customerName: updatedReferrerCard.customerName,
        title: '¡Ganaste sellos por referido!',
        message: `${updatedReferredCard.customerName} visitó ${targetBiz.name}. Sumamos +${bonusAmount} sello(s) a tu tarjeta.`,
        type: 'referral',
        isRead: false,
        createdAt: nowIso,
      };

      // Persist in local state
      setLocalCards((prev) => {
        const filtered = prev.filter(
          (c) => c.id !== updatedReferredCard.id && c.id !== updatedReferrerCard.id
        );
        const next = [updatedReferrerCard, updatedReferredCard, ...filtered];
        saveJsonStorage(LOCAL_WALLET_KEY, next);
        return next;
      });
      setLocalStamps((prev) => {
        const next = [referrerStampEvent, invitedStampEvent, ...prev];
        saveJsonStorage(LOCAL_STAMPS_KEY, next);
        return next;
      });
      setLocalReferrals((prev) => {
        const next = [completedRefRecord, ...prev.filter((r) => r.id !== refRecordId)];
        saveJsonStorage(LOCAL_REFERRALS_KEY, next);
        return next;
      });
      setLocalNotifications((prev) => {
        const next = [notifRecord, ...prev];
        saveJsonStorage(LOCAL_NOTIFS_KEY, next);
        return next;
      });

      // Persist in Firestore
      const referrerExistsInFirestore = firestoreCards.some(
        (c) => c.id === updatedReferrerCard.id
      );
      const referredExistsInFirestore =
        !isBrandNewReferred && firestoreCards.some((c) => c.id === updatedReferredCard.id);

      try {
        if (referrerExistsInFirestore) {
          await updateDoc(doc(db, 'businesses', targetBiz.id, 'cards', updatedReferrerCard.id), {
            stampsCount: updatedReferrerCard.stampsCount,
            referralCode: referrerCode,
            lastStampAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'businesses', targetBiz.id, 'cards', updatedReferrerCard.id), {
            id: updatedReferrerCard.id,
            businessId: targetBiz.id,
            businessOwnerUid: targetBiz.ownerUid,
            customerUid: updatedReferrerCard.customerUid,
            customerName: updatedReferrerCard.customerName,
            customerPhone: updatedReferrerCard.customerPhone,
            qrToken: updatedReferrerCard.qrToken.slice(0, 128),
            stampsCount: updatedReferrerCard.stampsCount,
            totalStampsRequired: updatedReferrerCard.totalStampsRequired,
            rewardsRedeemed: updatedReferrerCard.rewardsRedeemed,
            referralCode: referrerCode,
            lastStampAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        if (referredExistsInFirestore) {
          await updateDoc(doc(db, 'businesses', targetBiz.id, 'cards', updatedReferredCard.id), {
            stampsCount: updatedReferredCard.stampsCount,
            referredByCardId: updatedReferrerCard.id,
            referredByCode: referrerCode,
            lastStampAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'businesses', targetBiz.id, 'cards', updatedReferredCard.id), {
            id: updatedReferredCard.id,
            businessId: targetBiz.id,
            businessOwnerUid: targetBiz.ownerUid,
            customerUid: updatedReferredCard.customerUid,
            customerName: updatedReferredCard.customerName,
            customerPhone: updatedReferredCard.customerPhone,
            qrToken: updatedReferredCard.qrToken.slice(0, 128),
            stampsCount: updatedReferredCard.stampsCount,
            totalStampsRequired: updatedReferredCard.totalStampsRequired,
            rewardsRedeemed: updatedReferredCard.rewardsRedeemed,
            referralCode:
              updatedReferredCard.referralCode ||
              generateReferralCode(updatedReferredCard.customerName, updatedReferredCard.id),
            referredByCardId: updatedReferrerCard.id,
            referredByCode: referrerCode,
            lastStampAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await Promise.all([
          setDoc(doc(db, 'businesses', targetBiz.id, 'stamps', invStampId), {
            ...invitedStampEvent,
            awardedByUid: authUser.uid,
            createdAt: serverTimestamp(),
          }),
          setDoc(doc(db, 'businesses', targetBiz.id, 'stamps', refStampId), {
            ...referrerStampEvent,
            awardedByUid: authUser.uid,
            createdAt: serverTimestamp(),
          }),
          existingRefRecord
            ? updateDoc(doc(db, 'businesses', targetBiz.id, 'referrals', refRecordId), {
                status: 'completed',
                bonusStampsAwarded: bonusAmount,
                completedAt: serverTimestamp(),
              }).catch(() =>
                setDoc(doc(db, 'businesses', targetBiz.id, 'referrals', refRecordId), {
                  ...completedRefRecord,
                  referredCreatedAt: Timestamp.fromDate(
                    new Date(completedRefRecord.referredCreatedAt)
                  ),
                  completedAt: serverTimestamp(),
                  createdAt: serverTimestamp(),
                })
              )
            : setDoc(doc(db, 'businesses', targetBiz.id, 'referrals', refRecordId), {
                ...completedRefRecord,
                referredCreatedAt: Timestamp.fromDate(
                  new Date(completedRefRecord.referredCreatedAt)
                ),
                completedAt: serverTimestamp(),
                createdAt: serverTimestamp(),
              }),
          setDoc(doc(db, 'businesses', targetBiz.id, 'notifications', notifId), {
            ...notifRecord,
            businessOwnerUid: targetBiz.ownerUid,
            createdAt: serverTimestamp(),
          }).catch(() => undefined),
        ]);

        // Generate coupon if referrer hit full stamps
        if (updatedReferrerCard.stampsCount >= updatedReferrerCard.totalStampsRequired) {
          const alreadyPending = [...firestoreCoupons, ...localCoupons].some(
            (cp) => cp.cardId === updatedReferrerCard.id && cp.status === 'pending'
          );
          if (!alreadyPending) {
            const coupId = createSafeId('coup');
            const newCoupon: RewardCoupon = {
              id: coupId,
              code: generateCouponCode(targetBiz.id, updatedReferrerCard.id),
              businessId: targetBiz.id,
              businessOwnerUid: targetBiz.ownerUid,
              cardId: updatedReferrerCard.id,
              customerName: updatedReferrerCard.customerName,
              customerPhone: updatedReferrerCard.customerPhone,
              rewardTitle: targetBiz.rewardTitle,
              status: 'pending',
              createdAt: nowIso,
            };
            setLocalCoupons((prev) => {
              const next = [newCoupon, ...prev];
              saveJsonStorage(LOCAL_COUPONS_KEY, next);
              return next;
            });
            await setDoc(doc(db, 'businesses', targetBiz.id, 'coupons', coupId), {
              ...newCoupon,
              createdAt: serverTimestamp(),
            }).catch(() => undefined);
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `businesses/${targetBiz.id}/referrals`);
      }

      // Sync Express server store & Google Wallet for both cards
      try {
        const freshToken = await authUser.getIdToken();
        void fetch('/api/referrals/scan-award', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${freshToken}`,
          },
          body: JSON.stringify({
            operationId: opId,
            businessId: targetBiz.id,
            businessOwnerUid: targetBiz.ownerUid,
            businessName: targetBiz.name,
            rewardTitle: targetBiz.rewardTitle,
            totalStampsRequired: targetBiz.totalStamps,
            referralBonusStamps: bonusAmount,
            referrerCardId: updatedReferrerCard.id,
            referrerQrToken: updatedReferrerCard.qrToken,
            referrerPhone: updatedReferrerCard.customerPhone,
            referrerName: updatedReferrerCard.customerName,
            referredCardId: updatedReferredCard.id,
            referredQrToken: updatedReferredCard.qrToken,
            referredPhone: updatedReferredCard.customerPhone,
            referredName: updatedReferredCard.customerName,
          }),
        }).catch(() => undefined);

        for (const cardToSync of [updatedReferrerCard, updatedReferredCard]) {
          void fetch('/api/wallet/sync-stamps', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${freshToken}`,
            },
            body: JSON.stringify({
              cardId: cardToSync.id,
              businessId: targetBiz.id,
              businessName: targetBiz.name,
              businessCategory: targetBiz.category,
              customerName: cardToSync.customerName,
              customerPhone: cardToSync.customerPhone,
              qrToken: cardToSync.qrToken,
              stampsCount: cardToSync.stampsCount,
              totalStampsRequired: cardToSync.totalStampsRequired,
              rewardsRedeemed: cardToSync.rewardsRedeemed,
              rewardTitle: targetBiz.rewardTitle,
              cardColor: targetBiz.cardColor,
              textColor: targetBiz.textColor,
              stampColor: targetBiz.stampColor,
            }),
          }).catch(() => undefined);
        }
      } catch {
        // Non-blocking wallet sync
      }

      const message = `Referido completado: +1 sello para ${updatedReferredCard.customerName} y +${bonusAmount} sello(s) extra para ${updatedReferrerCard.customerName}.`;
      notify(message, 'success');

      return {
        referrerCard: updatedReferrerCard,
        referredCard: updatedReferredCard,
        bonusAwarded: bonusAmount,
        message,
      };
    },
    [
      activeAccountBusinesses,
      authUser,
      findCardByPhone,
      firestoreCards,
      firestoreCoupons,
      firestoreReferrals,
      localCards,
      localCoupons,
      localReferrals,
      notify,
      selectedBusiness,
    ]
  );

  // Digital Coupon Validation by Cashier
  const validateCouponCode = useCallback(
    async (codeInput: string, businessIdOverride?: string): Promise<RewardCoupon> => {
      if (!authUser) throw new Error('Inicia sesión en caja para validar cupones.');
      const cleanCode = codeInput.trim().toUpperCase();
      const bizId = businessIdOverride || selectedBusiness?.id || '';
      const mergedCoupons = [...firestoreCoupons, ...localCoupons];
      const match = mergedCoupons.find(
        (c) => c.code.toUpperCase() === cleanCode && (!bizId || c.businessId === bizId)
      );

      if (match) {
        if (match.status === 'used') {
          throw new Error(`El cupón ${cleanCode} ya fue canjeado anteriormente.`);
        }
        const nowIso = new Date().toISOString();
        const usedCoupon: RewardCoupon = {
          ...match,
          status: 'used',
          redeemedAt: nowIso,
          validatedByUid: authUser.uid,
        };
        setLocalCoupons((prev) => {
          const next = prev.map((c) => (c.id === match.id ? usedCoupon : c));
          saveJsonStorage(LOCAL_COUPONS_KEY, next);
          return next;
        });

        try {
          await updateDoc(doc(db, 'businesses', match.businessId, 'coupons', match.id), {
            status: 'used',
            redeemedAt: serverTimestamp(),
            validatedByUid: authUser.uid,
          });
          const cardRef = doc(db, 'businesses', match.businessId, 'cards', match.cardId);
          const targetCard = firestoreCards.find((c) => c.id === match.cardId);
          if (targetCard) {
            await updateDoc(cardRef, {
              stampsCount: 0,
              rewardsRedeemed: targetCard.rewardsRedeemed + 1,
              lastStampAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // Handled via API below if sample or local
        }

        try {
          const token = await authUser.getIdToken();
          await fetch('/api/coupons/validate', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ code: cleanCode, businessId: match.businessId }),
          });
        } catch {
          // Offline safe
        }

        notify(`Cupón ${cleanCode} validado y marcado como utilizado.`, 'success');
        return usedCoupon;
      }

      // Check backend API if not yet in memory
      const token = await authUser.getIdToken();
      const resp = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: cleanCode, businessId: bizId }),
      });
      const body = (await resp.json().catch(() => ({}))) as {
        coupon?: RewardCoupon;
        error?: string;
      };
      if (!resp.ok || !body.coupon) {
        throw new Error(body.error || 'No se encontró un cupón válido con ese código.');
      }
      setLocalCoupons((prev) => {
        const next = [body.coupon!, ...prev.filter((c) => c.id !== body.coupon!.id)];
        saveJsonStorage(LOCAL_COUPONS_KEY, next);
        return next;
      });
      notify(`Cupón ${cleanCode} validado correctamente.`, 'success');
      return body.coupon;
    },
    [authUser, firestoreCards, firestoreCoupons, localCoupons, notify, selectedBusiness?.id]
  );

  const getCardAccessToken = useCallback((cardId: string) => getStoredCardToken(cardId), []);

  const markNotificationRead = useCallback(
    async (notificationId: string) => {
      const target = [...firestoreNotifications, ...localNotifications].find(
        (n) => n.id === notificationId
      );
      setLocalNotifications((prev) => {
        const next = prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n));
        saveJsonStorage(LOCAL_NOTIFS_KEY, next);
        return next;
      });
      try {
        const headers: Record<string, string> = {};
        const cardToken = target?.cardId ? getStoredCardToken(target.cardId) : undefined;
        if (cardToken) {
          headers['x-card-token'] = cardToken;
        } else if (authUser) {
          headers['Authorization'] = `Bearer ${await authUser.getIdToken()}`;
        } else {
          return;
        }
        await fetch(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {
          method: 'PATCH',
          headers,
        });
      } catch {
        // Offline safe
      }
    },
    [authUser, firestoreNotifications, localNotifications]
  );

  // Merge Firestore + local synced state without duplicates
  const referrals = useMemo(() => {
    const map = new Map<string, ReferralRecord>();
    for (const r of localReferrals) map.set(r.id, r);
    for (const r of firestoreReferrals) map.set(r.id, r);
    return Array.from(map.values());
  }, [firestoreReferrals, localReferrals]);

  const notifications = useMemo(() => {
    const map = new Map<string, CustomerNotification>();
    for (const n of localNotifications) map.set(n.id, n);
    for (const n of firestoreNotifications) map.set(n.id, n);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [firestoreNotifications, localNotifications]);

  const coupons = useMemo(() => {
    const map = new Map<string, RewardCoupon>();
    for (const c of localCoupons) map.set(c.id, c);
    for (const c of firestoreCoupons) map.set(c.id, c);
    return Array.from(map.values());
  }, [firestoreCoupons, localCoupons]);

  const adminMetrics: AdminGlobalMetrics = useMemo(() => {
    const activeBiz = activeAccountBusinesses.filter((b) => b.isActive);
    const trialBiz = activeBiz.filter((b) => b.planStatus === 'trial');
    const paidActiveBiz = activeBiz.filter((b) => b.planStatus !== 'trial');
    const totalMonthlyRevenue = paidActiveBiz.reduce((acc, b) => acc + (b.monthlyFee || 0), 0);
    return {
      activeBusinessesCount: activeBiz.length,
      totalBusinessesCount: activeAccountBusinesses.length,
      trialBusinessesCount: trialBiz.length,
      totalMonthlyRevenue,
      totalCustomersCount: allAdminCardsCount.total,
      newCustomersLast30Days: allAdminCardsCount.recent,
    };
  }, [activeAccountBusinesses, allAdminCardsCount]);

  const businessAnalytics: BusinessAnalytics = useMemo(() => {
    const cutoff30d = Date.now() - 30 * DAY_MS;
    const cutoff14d = Date.now() - 14 * DAY_MS;
    const cards = firestoreCards;
    const stamps = firestoreStamps;

    const newCustomersCount = cards.filter(
      (c) => new Date(c.createdAt).getTime() >= cutoff30d
    ).length;

    const infrequentCustomers = cards.filter((c) => {
      const last = c.lastStampAt ? new Date(c.lastStampAt).getTime() : new Date(c.createdAt).getTime();
      return last < cutoff14d;
    });

    const dayCounts = new Map<number, number>();
    const hourBuckets = [
      { label: '08-11h', min: 8, max: 11, count: 0 },
      { label: '12-15h', min: 12, max: 15, count: 0 },
      { label: '16-19h', min: 16, max: 19, count: 0 },
      { label: '20-23h', min: 20, max: 23, count: 0 },
    ];

    for (const ev of stamps) {
      dayCounts.set(ev.dayOfWeek, (dayCounts.get(ev.dayOfWeek) || 0) + 1);
      const bucket = hourBuckets.find((b) => ev.hourOfDay >= b.min && ev.hourOfDay <= b.max);
      if (bucket) bucket.count += 1;
    }

    let peakDay = 5;
    let maxDayCount = -1;
    dayCounts.forEach((count, day) => {
      if (count > maxDayCount) {
        maxDayCount = count;
        peakDay = day;
      }
    });

    let peakBucket = hourBuckets[0];
    for (const b of hourBuckets) {
      if (b.count > peakBucket.count) peakBucket = b;
    }

    return {
      totalCustomers: cards.length,
      newCustomersCount,
      peakDayLabel: getDayNameEs(peakDay),
      peakHourRange: peakBucket.label,
      infrequentCustomers,
      hourlyDistribution: hourBuckets.map(({ label, count }) => ({ label, count })),
    };
  }, [firestoreCards, firestoreStamps]);

  const value: LoyaltyContextValue = {
    authUser,
    authReady,
    idToken,
    profile,
    accountRole: profile?.role ?? null,
    activeSection,
    setActiveSection,
    canAccessRole,
    signInWithGoogle,
    signInWithApple,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    signInWithPhone,
    signUpWithPhone,
    signOutUser,
    businesses: isCustomerMode ? catalogForWallet : activeAccountBusinesses,
    adminInvites,
    inviteAdminByEmail,
    removeAdminInvite,
    selectedBusinessId,
    setSelectedBusinessId,
    selectedBusiness,
    businessCards: firestoreCards,
    businessStamps: firestoreStamps,
    allBusinessCards,
    allBusinessStamps,
    walletCards: localCards,
    walletStamps: localStamps,
    referrals,
    notifications,
    coupons,
    offlineQueue,
    isOnline,
    isSyncingOffline,
    syncOfflineOperations,
    deepLinkBusinessId,
    deepLinkReferralCode,
    deepLinkBusiness,
    deepLinkStatus,
    savedCustomerProfile,
    isCustomerMode,
    openLocalWalletMode,
    exitCustomerMode,
    adminMetrics,
    businessAnalytics,
    createBusiness,
    updateBusiness,
    toggleBusinessActive,
    assignTrialPeriod,
    activatePaidPlan,
    registerCustomerCard,
    scanAndAwardStamp,
    findCardByPhone,
    awardStampByPhone,
    processReferralScan,
    validateCouponCode,
    markNotificationRead,
    getCardAccessToken,
    toastMessage,
    notify,
  };

  return <LoyaltyContext.Provider value={value}>{children}</LoyaltyContext.Provider>;
};

export function useLoyalty() {
  const ctx = useContext(LoyaltyContext);
  if (!ctx) {
    throw new Error('useLoyalty debe utilizarse dentro de un LoyaltyProvider');
  }
  return ctx;
}
