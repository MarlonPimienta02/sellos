export type AccountRole = 'admin' | 'negocio';

export type PlanStatus = 'trial' | 'paid';

export type StampIconType =
  | 'coffee'
  | 'star'
  | 'heart'
  | 'award'
  | 'croissant'
  | 'leaf'
  | 'sparkles'
  | 'ticket';

export type StampEventSource = 'visit' | 'referral' | 'redeem';

export interface Business {
  id: string;
  ownerUid: string;
  name: string;
  category: string;
  logoUrl?: string;
  cardColor: string;
  textColor: string;
  stampColor: string;
  stampIcon: StampIconType;
  totalStamps: number;
  rewardTitle: string;
  monthlyFee: number;
  planStatus: PlanStatus;
  trialDays: number;
  trialStartsAt?: string;
  trialEndsAt?: string;
  referralBonusStamps?: number;
  avgTicketCard?: number;
  avgTicketCasual?: number;
  isPublished: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessTrialInfo {
  isTrial: boolean;
  isExpired: boolean;
  daysRemaining: number;
  endsAtDate: Date | null;
}

export interface LoyaltyCard {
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

export interface StampEvent {
  id: string;
  businessId: string;
  businessOwnerUid: string;
  cardId: string;
  customerUid: string;
  customerName: string;
  type: 'stamp' | 'redeem';
  source?: StampEventSource;
  visitKey?: string;
  note?: string;
  dayOfWeek: number; // 0 (Dom) - 6 (Sab)
  hourOfDay: number; // 0 - 23
  awardedByUid: string;
  createdAt: string;
}

export interface ReferralRecord {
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

export interface CustomerNotification {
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

export interface RewardCoupon {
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

export interface OfflineStampOperation {
  operationId: string;
  qrToken: string;
  action: 'stamp' | 'redeem';
  businessId: string;
  cardId: string;
  customerName: string;
  visitKey: string;
  createdAt: string;
  status: 'queued' | 'syncing' | 'failed';
  error?: string;
}

export interface AdminInvite {
  email: string;
  addedByUid: string;
  createdAt: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  phone?: string;
  role: AccountRole;
  businessId?: string;
  isAdmin: boolean;
}

export interface AdminGlobalMetrics {
  activeBusinessesCount: number;
  totalBusinessesCount: number;
  trialBusinessesCount: number;
  totalMonthlyRevenue: number;
  totalCustomersCount: number;
  newCustomersLast30Days: number;
}

export interface BusinessAnalytics {
  totalCustomers: number;
  newCustomersCount: number;
  peakDayLabel: string;
  peakHourRange: string;
  infrequentCustomers: LoyaltyCard[];
  hourlyDistribution: { label: string; count: number }[];
}

export type DashboardSection =
  | 'admin-overview'
  | 'admin-businesses'
  | 'admin-users'
  | 'business-designer'
  | 'business-scanner'
  | 'business-metrics';
