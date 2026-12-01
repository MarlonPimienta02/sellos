import React, { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CameraOff,
  CheckCircle2,
  Gift,
  Phone,
  QrCode,
  Search,
  Sparkles,
  Stamp,
  TicketCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  getBusinessTrialInfo,
  parseCustomerQrToken,
  phonesMatch,
  useLoyalty,
} from '@/context/LoyaltyContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { OfflineSyncIndicator } from '@/components/ui/offline-sync-indicator';
import { cn, formatShortDateEs } from '@/lib/utils';
import type { LoyaltyCard } from '@/types/loyalty';

type ScannerTab = 'normal' | 'referral';
type CameraTarget = 'normal' | 'referrer' | 'referred';
type ReferredInputMode = 'existing' | 'new';

export const StampScanner: React.FC = () => {
  const {
    selectedBusiness,
    businessCards,
    walletCards,
    businessStamps,
    referrals,
    coupons,
    offlineQueue,
    isOnline,
    isSyncingOffline,
    syncOfflineOperations,
    scanAndAwardStamp,
    findCardByPhone,
    awardStampByPhone,
    processReferralScan,
    validateCouponCode,
  } = useLoyalty();

  const [activeScanner, setActiveScanner] = useState<ScannerTab>('normal');

  // --- Shared Camera State ---
  const [cameraTarget, setCameraTarget] = useState<CameraTarget | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const cameraTargetRef = useRef<CameraTarget | null>(null);

  // --- Scanner 1: Normal + Phone Lookup + Coupon ---
  const [manualToken, setManualToken] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneSearchResult, setPhoneSearchResult] = useState<LoyaltyCard | null>(null);
  const [phoneSearching, setPhoneSearching] = useState(false);
  const [phoneSearchedOnce, setPhoneSearchedOnce] = useState(false);
  const [customerListFilter, setCustomerListFilter] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [lastResult, setLastResult] = useState<{
    message: string;
    customerName: string;
    stampsCount: number;
    totalRequired: number;
  } | null>(null);
  const [couponResult, setCouponResult] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [validatingCoupon, setValidatingCoupon] = useState(false);

  // --- Scanner 2: Referrals (Referrer + Referred) ---
  const [referrerInput, setReferrerInput] = useState('');
  const [referrerCard, setReferrerCard] = useState<LoyaltyCard | null>(null);
  const [referrerLookingUp, setReferrerLookingUp] = useState(false);

  const [referredMode, setReferredMode] = useState<ReferredInputMode>('existing');
  const [referredInput, setReferredInput] = useState('');
  const [referredCard, setReferredCard] = useState<LoyaltyCard | null>(null);
  const [referredLookingUp, setReferredLookingUp] = useState(false);
  const [newReferredName, setNewReferredName] = useState('');
  const [newReferredPhone, setNewReferredPhone] = useState('');

  const [referralProcessing, setReferralProcessing] = useState(false);
  const [referralError, setReferralError] = useState<string | null>(null);
  const [referralSuccess, setReferralSuccess] = useState<{
    message: string;
    referrerCard: LoyaltyCard;
    referredCard: LoyaltyCard;
    bonusAwarded: number;
  } | null>(null);

  const availableCustomerCards = useMemo(() => {
    const map = new Map<string, LoyaltyCard>();
    for (const c of businessCards) map.set(c.id, c);
    for (const c of walletCards) {
      if (!selectedBusiness || c.businessId === selectedBusiness.id) {
        if (!map.has(c.id)) map.set(c.id, c);
      }
    }
    return Array.from(map.values());
  }, [businessCards, walletCards, selectedBusiness]);

  const filteredCustomerCards = useMemo(() => {
    const q = customerListFilter.trim().toLowerCase();
    const digitsQ = customerListFilter.replace(/\D/g, '');
    if (!q) return availableCustomerCards;
    return availableCustomerCards.filter((c) => {
      if (c.customerName.toLowerCase().includes(q)) return true;
      if (c.customerPhone.toLowerCase().includes(q)) return true;
      if (digitsQ.length >= 3 && c.customerPhone.replace(/\D/g, '').includes(digitsQ)) return true;
      return false;
    });
  }, [availableCustomerCards, customerListFilter]);

  const pendingCoupons = useMemo(() => {
    return coupons.filter(
      (c) => c.status === 'pending' && (!selectedBusiness || c.businessId === selectedBusiness.id)
    );
  }, [coupons, selectedBusiness]);

  const bizReferrals = useMemo(() => {
    return referrals.filter((r) => !selectedBusiness || r.businessId === selectedBusiness.id);
  }, [referrals, selectedBusiness]);

  const trialInfo = selectedBusiness ? getBusinessTrialInfo(selectedBusiness) : null;
  const isBlocked = Boolean(
    selectedBusiness && (!selectedBusiness.isActive || trialInfo?.isExpired)
  );
  const bonusAmount = Math.max(1, Math.min(5, selectedBusiness?.referralBonusStamps ?? 1));

  // Keep phone search result live in sync when cards update after stamping
  const livePhoneCard = useMemo(() => {
    const digits = phoneInput.replace(/\D/g, '');
    if (digits.length >= 6) {
      const instant = availableCustomerCards.find((c) =>
        phonesMatch(c.customerPhone, phoneInput)
      );
      if (instant) return instant;
    }
    if (phoneSearchResult) {
      return (
        availableCustomerCards.find((c) => c.id === phoneSearchResult.id) || phoneSearchResult
      );
    }
    return null;
  }, [availableCustomerCards, phoneInput, phoneSearchResult]);

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    cameraTargetRef.current = null;
    setCameraTarget(null);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const handleSwitchScanner = (tab: ScannerTab) => {
    stopCamera();
    setCameraError(null);
    setActiveScanner(tab);
  };

  // Resolve a QR token, referral code, or phone query against local + server cards
  const resolveCustomerLocallyOrRemote = async (rawQuery: string): Promise<LoyaltyCard | null> => {
    const q = rawQuery.trim();
    if (!q) return null;

    const parsed = parseCustomerQrToken(q);
    if (parsed) {
      if (selectedBusiness && parsed.businessId !== selectedBusiness.id) {
        throw new Error('Ese código QR pertenece a otro negocio.');
      }
      const existing = availableCustomerCards.find((c) => c.id === parsed.cardId);
      if (existing) return existing;
      if (parsed.customerName && parsed.customerPhone) {
        return {
          id: parsed.cardId,
          businessId: parsed.businessId,
          businessOwnerUid: selectedBusiness?.ownerUid || 'owner',
          customerUid: 'qr_guest',
          customerName: parsed.customerName,
          customerPhone: parsed.customerPhone,
          qrToken: q,
          stampsCount: 0,
          totalStampsRequired: selectedBusiness?.totalStamps || 8,
          rewardsRedeemed: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }
      return null;
    }

    const upperQ = q.toUpperCase();
    const byCode = availableCustomerCards.find(
      (c) => c.id === q || (c.referralCode || '').toUpperCase() === upperQ
    );
    if (byCode) return byCode;

    if (q.replace(/\D/g, '').length >= 6) {
      const localPhone = availableCustomerCards.find((c) => phonesMatch(c.customerPhone, q));
      if (localPhone) return localPhone;
      return findCardByPhone(q, selectedBusiness?.id);
    }

    return null;
  };

  // --- Scanner 1 Handlers ---
  const handleValidateCoupon = async (rawCode: string) => {
    const cleaned = rawCode.trim().replace(/^CUP\|/, '').toUpperCase();
    if (!cleaned || validatingCoupon) return;
    setCouponError(null);
    setCouponResult(null);
    setValidatingCoupon(true);
    try {
      const validated = await validateCouponCode(cleaned, selectedBusiness?.id);
      setCouponResult(
        `Cupón ${validated.code} canjeado · ${validated.customerName} (${validated.rewardTitle})`
      );
      setCouponInput('');
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : 'No se pudo validar el cupón.');
    } finally {
      setValidatingCoupon(false);
    }
  };

  const handleProcessToken = async (token: string, action: 'stamp' | 'redeem' = 'stamp') => {
    const trimmed = token.trim();
    if (!trimmed || processing) return;

    if (trimmed.toUpperCase().startsWith('CUP|') || trimmed.toUpperCase().startsWith('CUP-')) {
      stopCamera();
      await handleValidateCoupon(trimmed);
      setManualToken('');
      return;
    }

    setScanError(null);
    setProcessing(true);
    try {
      const res = await scanAndAwardStamp(trimmed, action);
      setLastResult({
        message: res.message,
        customerName: res.card.customerName,
        stampsCount: res.card.stampsCount,
        totalRequired: res.card.totalStampsRequired,
      });
      setManualToken('');
      stopCamera();
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Error al procesar el QR.');
    } finally {
      setProcessing(false);
    }
  };

  const handleSearchByPhone = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const digits = phoneInput.replace(/\D/g, '');
    if (digits.length < 6) {
      setScanError('Ingresa al menos 6 dígitos del número celular del cliente.');
      return;
    }
    setScanError(null);
    setPhoneSearching(true);
    setPhoneSearchedOnce(true);
    try {
      const found = await findCardByPhone(phoneInput, selectedBusiness?.id);
      setPhoneSearchResult(found);
      if (!found) {
        setScanError(
          'No encontramos ningún cliente con ese número celular en este negocio.'
        );
      }
    } finally {
      setPhoneSearching(false);
    }
  };

  const handleStampByPhone = async (action: 'stamp' | 'redeem' = 'stamp') => {
    const targetPhone = livePhoneCard?.customerPhone || phoneInput;
    if (!targetPhone.trim() || processing) return;
    setScanError(null);
    setProcessing(true);
    try {
      const res = await awardStampByPhone(targetPhone, action);
      setPhoneSearchResult(res.card);
      setLastResult({
        message: res.message,
        customerName: res.card.customerName,
        stampsCount: res.card.stampsCount,
        totalRequired: res.card.totalStampsRequired,
      });
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'No se pudo asignar el sello por celular.');
    } finally {
      setProcessing(false);
    }
  };

  // --- Scanner 2 (Referrals) Handlers ---
  const handleLookupReferrer = async (queryVal?: string) => {
    const q = (queryVal ?? referrerInput).trim();
    if (!q) return;
    setReferralError(null);
    setReferrerLookingUp(true);
    try {
      const found = await resolveCustomerLocallyOrRemote(q);
      if (!found) {
        setReferralError(
          'No encontramos al cliente que invita. Verifica su QR, código o número de celular.'
        );
        return;
      }
      setReferrerCard(found);
      setReferrerInput(found.customerPhone || found.referralCode || q);
    } catch (err) {
      setReferralError(err instanceof Error ? err.message : 'Error al buscar al referente.');
    } finally {
      setReferrerLookingUp(false);
    }
  };

  const handleLookupReferred = async (queryVal?: string) => {
    const q = (queryVal ?? referredInput).trim();
    if (!q) return;
    setReferralError(null);
    setReferredLookingUp(true);
    try {
      const found = await resolveCustomerLocallyOrRemote(q);
      if (!found) {
        setReferralError(
          'No encontramos la tarjeta del invitado. Si aún no tiene tarjeta, usa "Registrar en tienda (sin QR)".'
        );
        return;
      }
      setReferredCard(found);
      setReferredInput(found.customerPhone || q);
    } catch (err) {
      setReferralError(err instanceof Error ? err.message : 'Error al buscar al cliente referido.');
    } finally {
      setReferredLookingUp(false);
    }
  };

  const handleConfirmReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBusiness || referralProcessing) return;

    const effectiveReferrerQuery = referrerCard?.qrToken || referrerCard?.customerPhone || referrerInput;
    if (!effectiveReferrerQuery.trim()) {
      setReferralError('Primero escanea o busca al cliente que invita (Paso 1).');
      return;
    }

    if (referredMode === 'existing') {
      const effectiveReferredQuery =
        referredCard?.qrToken || referredCard?.customerPhone || referredInput;
      if (!effectiveReferredQuery.trim()) {
        setReferralError('Escanea el QR o busca por celular al cliente referido (Paso 2).');
        return;
      }
    } else {
      if (newReferredName.trim().length < 2 || newReferredPhone.replace(/\D/g, '').length < 8) {
        setReferralError('Ingresa nombre completo y número celular (mín. 8 dígitos) del invitado.');
        return;
      }
    }

    setReferralError(null);
    setReferralSuccess(null);
    setReferralProcessing(true);
    try {
      const res = await processReferralScan({
        businessId: selectedBusiness.id,
        referrerQuery: effectiveReferrerQuery,
        referredQuery:
          referredMode === 'existing'
            ? referredCard?.qrToken || referredCard?.customerPhone || referredInput
            : undefined,
        newReferredName: referredMode === 'new' ? newReferredName.trim() : undefined,
        newReferredPhone: referredMode === 'new' ? newReferredPhone.trim() : undefined,
      });
      setReferralSuccess(res);
      // Reset step 2 while keeping clear feedback
      setReferredCard(null);
      setReferredInput('');
      setNewReferredName('');
      setNewReferredPhone('');
      setReferrerCard(res.referrerCard);
    } catch (err) {
      setReferralError(err instanceof Error ? err.message : 'No se pudo procesar el referido.');
    } finally {
      setReferralProcessing(false);
    }
  };

  // --- Camera Loop ---
  const handleQrDecoded = (rawValue: string, target: CameraTarget) => {
    stopCamera();
    if (target === 'normal') {
      void handleProcessToken(rawValue, 'stamp');
    } else if (target === 'referrer') {
      setReferrerInput(rawValue);
      void handleLookupReferrer(rawValue);
    } else if (target === 'referred') {
      setReferredMode('existing');
      setReferredInput(rawValue);
      void handleLookupReferred(rawValue);
    }
  };

  const scanLoop = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const target = cameraTargetRef.current;
    if (!video || !canvas || !streamRef.current || !target) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height);
        if (code && code.data) {
          handleQrDecoded(code.data, target);
          return;
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanLoop);
  };

  const startCamera = async (target: CameraTarget) => {
    stopCamera();
    setCameraError(null);
    setScanError(null);
    setReferralError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      cameraTargetRef.current = target;
      setCameraTarget(target);

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
          scanLoop();
        }
      });
    } catch {
      setCameraError(
        'No se pudo acceder a la cámara. Puedes usar el número de celular o ingresar el código manualmente.'
      );
      stopCamera();
    }
  };

  const selfReferralWarning = useMemo(() => {
    if (!referrerCard) return false;
    if (referredMode === 'existing' && referredCard) {
      return (
        referrerCard.id === referredCard.id ||
        phonesMatch(referrerCard.customerPhone, referredCard.customerPhone)
      );
    }
    if (referredMode === 'new' && newReferredPhone.replace(/\D/g, '').length >= 6) {
      return phonesMatch(referrerCard.customerPhone, newReferredPhone);
    }
    return false;
  }, [newReferredPhone, referredCard, referredMode, referrerCard]);

  return (
    <div className="space-y-5">
      <OfflineSyncIndicator
        isOnline={isOnline}
        isSyncing={isSyncingOffline}
        queue={offlineQueue}
        onSyncNow={syncOfflineOperations}
      />

      {isBlocked && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-sm text-rose-100">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
          <div>
            <p className="font-semibold text-white">
              {trialInfo?.isExpired
                ? 'Periodo de prueba vencido'
                : 'Negocio desactivado temporalmente'}
            </p>
            <p className="text-xs text-rose-200/80 mt-0.5">
              {trialInfo?.isExpired
                ? 'El periodo de prueba de 7 días concluyó. Activa tu suscripción mensual con el administrador para asignar sellos.'
                : 'Contacta al administrador para reactivar la operación en caja.'}
            </p>
          </div>
        </div>
      )}

      {/* Dual Scanner Mode Switcher (TraceRocket dark obsidian tab bar) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-neutral-800/90 bg-neutral-900/60 p-2">
        <div className="grid grid-cols-2 gap-1.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => handleSwitchScanner('normal')}
            className={cn(
              'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
              activeScanner === 'normal'
                ? 'bg-neutral-800 text-white border border-emerald-500/40 ring-1 ring-emerald-500/20 shadow-xs'
                : 'text-neutral-400 hover:text-white border border-transparent hover:bg-neutral-800/40'
            )}
          >
            <QrCode
              className={cn(
                'h-4 w-4 shrink-0',
                activeScanner === 'normal' ? 'text-emerald-400' : 'text-neutral-500'
              )}
            />
            <span>Escáner 1 · Normal</span>
          </button>

          <button
            type="button"
            onClick={() => handleSwitchScanner('referral')}
            className={cn(
              'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
              activeScanner === 'referral'
                ? 'bg-neutral-800 text-white border border-indigo-500/45 ring-1 ring-indigo-500/20 shadow-xs'
                : 'text-neutral-400 hover:text-white border border-transparent hover:bg-neutral-800/40'
            )}
          >
            <UserPlus
              className={cn(
                'h-4 w-4 shrink-0',
                activeScanner === 'referral' ? 'text-indigo-400' : 'text-neutral-500'
              )}
            />
            <span>Escáner 2 · Referidos</span>
          </button>
        </div>

        <div className="flex items-center gap-3 px-2 text-[11px] text-neutral-400 font-mono-tabular">
          <span>{selectedBusiness?.name || 'Negocio'}</span>
          <span className="text-neutral-600">·</span>
          <span className="text-emerald-400">
            Bono referido: +{bonusAmount} sello{bonusAmount > 1 ? 's' : ''}
          </span>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* ESCÁNER 1 · NORMAL (QR + NÚMERO DE CELULAR + CUPONES)                 */}
      {/* ===================================================================== */}
      {activeScanner === 'normal' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 space-y-5">
            {/* Assign Stamp by Phone Number (Quick Cashier Card) */}
            <Card className="border-emerald-500/30 bg-gradient-to-br from-neutral-900/90 via-neutral-900/80 to-emerald-950/20">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Phone className="h-4 w-4 text-emerald-400" />
                  <span>Asignar sello por número de celular</span>
                </CardTitle>
                <CardDescription>
                  Si el cliente olvidó o no tiene su celular a la mano, búscalo por su teléfono y
                  asígnale su sello o canjea su recompensa al instante.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3.5">
                <form onSubmit={handleSearchByPhone} className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-400" />
                    <Input
                      type="tel"
                      inputMode="tel"
                      value={phoneInput}
                      onChange={(e) => {
                        setPhoneInput(e.target.value);
                        setPhoneSearchedOnce(false);
                        setScanError(null);
                      }}
                      placeholder="Ej. 310 456 7890 o últimos 10 dígitos"
                      className="pl-9 font-mono-tabular"
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="outline"
                    disabled={phoneSearching || isBlocked || phoneInput.replace(/\D/g, '').length < 6}
                    className="border-neutral-700 bg-neutral-800 hover:bg-neutral-700 shrink-0"
                  >
                    <Search className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{phoneSearching ? 'Buscando...' : 'Buscar cliente'}</span>
                  </Button>
                </form>

                {livePhoneCard ? (
                  <div className="rounded-xl border border-emerald-500/35 bg-neutral-950/75 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
                        <p className="text-sm font-semibold text-white truncate">
                          {livePhoneCard.customerName}
                        </p>
                        {livePhoneCard.referralCode && (
                          <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] font-mono-tabular text-neutral-300">
                            {livePhoneCard.referralCode}
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-mono-tabular text-neutral-400">
                        {livePhoneCard.customerPhone} · {livePhoneCard.rewardsRedeemed} canje(s)
                      </p>
                      <div className="flex items-center gap-2.5 pt-0.5">
                        <div className="flex-1 max-w-[180px] h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.round(
                                  (livePhoneCard.stampsCount /
                                    Math.max(1, livePhoneCard.totalStampsRequired)) *
                                    100
                                )
                              )}%`,
                            }}
                          />
                        </div>
                        <span className="text-xs font-mono-tabular font-semibold text-emerald-400">
                          {livePhoneCard.stampsCount}/{livePhoneCard.totalStampsRequired} sellos
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {livePhoneCard.stampsCount >= livePhoneCard.totalStampsRequired ? (
                        <Button
                          type="button"
                          disabled={processing || isBlocked}
                          onClick={() => void handleStampByPhone('redeem')}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white border-0"
                        >
                          <Gift className="h-4 w-4" />
                          <span>{processing ? 'Canjeando...' : 'Canjear premio'}</span>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          disabled={processing || isBlocked}
                          onClick={() => void handleStampByPhone('stamp')}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white border-0"
                        >
                          <Stamp className="h-4 w-4" />
                          <span>{processing ? 'Asignando...' : '+1 Sello por celular'}</span>
                        </Button>
                      )}
                    </div>
                  </div>
                ) : (
                  phoneSearchedOnce &&
                  !phoneSearching && (
                    <p className="text-xs text-amber-300/90 bg-amber-950/30 border border-amber-500/30 rounded-lg px-3 py-2">
                      No hay tarjetas registradas con ese número en {selectedBusiness?.name || 'este negocio'}.
                    </p>
                  )
                )}
              </CardContent>
            </Card>

            {/* Camera QR + Manual Token Scanner */}
            <div className="iris-hairline-shell rounded-xl">
              <Card className="iris-hairline-inner border-0">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <QrCode className="h-4 w-4 text-emerald-400" />
                    <span>Escáner Normal · QR de tarjeta o cupón</span>
                  </CardTitle>
                  <CardDescription>
                    Escanea el código QR del cliente o un cupón digital (CUP-...) desde la cámara
                    o ingresándolo manualmente.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="rounded-xl border border-neutral-800 bg-[#090b0e] overflow-hidden">
                    {cameraTarget === 'normal' ? (
                      <div className="relative aspect-video w-full">
                        <video
                          ref={videoRef}
                          playsInline
                          muted
                          className="h-full w-full object-cover"
                        />
                        <canvas ref={canvasRef} className="hidden" />
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <div className="h-44 w-44 rounded-2xl border-2 border-emerald-400 shadow-[0_0_24px_rgba(16,185,129,0.4)]" />
                        </div>
                      </div>
                    ) : (
                      <div className="aspect-video w-full flex flex-col items-center justify-center p-6 text-center text-neutral-400 space-y-3">
                        <Camera className="h-9 w-9 text-neutral-500" />
                        <p className="text-sm font-medium text-white">
                          Cámara lista para escanear QR normal
                        </p>
                        <Button
                          type="button"
                          onClick={() => void startCamera('normal')}
                          disabled={isBlocked}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white border-0"
                        >
                          <Camera className="h-4 w-4" />
                          <span>Activar cámara</span>
                        </Button>
                      </div>
                    )}
                  </div>

                  {cameraTarget === 'normal' && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={stopCamera}
                      className="w-full"
                    >
                      <CameraOff className="h-4 w-4" />
                      <span>Detener cámara</span>
                    </Button>
                  )}

                  {cameraError && (
                    <p className="text-xs text-amber-200 bg-amber-950/30 border border-amber-500/35 rounded-lg px-3.5 py-2.5">
                      {cameraError}
                    </p>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleProcessToken(manualToken, 'stamp');
                    }}
                    className="space-y-2 pt-2 border-t border-neutral-800/70"
                  >
                    <Label htmlFor="manual-qr-input">O ingresa el código QR del cliente</Label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Input
                        id="manual-qr-input"
                        placeholder="SC1|biz_cafe_bruma|card_123|Sofía|+573104567890"
                        value={manualToken}
                        onChange={(e) => setManualToken(e.target.value)}
                        className="font-mono-tabular text-xs"
                      />
                      <Button
                        type="submit"
                        disabled={processing || isBlocked || !manualToken.trim()}
                        className="bg-neutral-800 border border-neutral-700 hover:bg-neutral-700 text-white shrink-0"
                      >
                        <Stamp className="h-4 w-4 text-emerald-400" />
                        <span>Asignar sello</span>
                      </Button>
                    </div>
                  </form>

                  {scanError && (
                    <p className="text-xs font-medium text-rose-300" role="alert">
                      {scanError}
                    </p>
                  )}

                  {lastResult && (
                    <div
                      role="status"
                      className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-4 flex items-start gap-3"
                    >
                      <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-semibold text-white">{lastResult.message}</p>
                        <p className="text-xs text-emerald-200/80 mt-0.5 font-mono-tabular">
                          {lastResult.customerName} · {lastResult.stampsCount}/
                          {lastResult.totalRequired} sellos
                        </p>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Digital Coupon Validation Box */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <TicketCheck className="h-4 w-4 text-emerald-400" />
                  <span>Validar cupón digital de recompensa</span>
                </CardTitle>
                <CardDescription>
                  Ingresa el código CUP-... que muestra el cliente en su pantalla para entregar el
                  premio.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleValidateCoupon(couponInput);
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <Input
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="CUP-BRUMA-1234"
                    className="font-mono-tabular uppercase"
                  />
                  <Button
                    type="submit"
                    disabled={validatingCoupon || isBlocked || !couponInput.trim()}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white border-0 shrink-0"
                  >
                    <Gift className="h-4 w-4" />
                    <span>{validatingCoupon ? 'Validando...' : 'Validar cupón'}</span>
                  </Button>
                </form>

                {couponError && (
                  <p className="text-xs font-medium text-rose-300" role="alert">
                    {couponError}
                  </p>
                )}

                {couponResult && (
                  <div
                    role="status"
                    className="rounded-xl border border-emerald-500/35 bg-emerald-950/30 p-3 text-xs font-semibold text-emerald-300"
                  >
                    {couponResult}
                  </div>
                )}

                {pendingCoupons.length > 0 && (
                  <div className="pt-2 border-t border-neutral-800/70 space-y-2">
                    <p className="text-xs font-medium text-neutral-400">
                      Cupones pendientes por entregar ({pendingCoupons.length})
                    </p>
                    <div className="space-y-1.5">
                      {pendingCoupons.slice(0, 5).map((coupon) => (
                        <div
                          key={coupon.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-neutral-950/60 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-white truncate">
                              {coupon.customerName} ·{' '}
                              <span className="font-mono-tabular text-emerald-400">
                                {coupon.code}
                              </span>
                            </p>
                            <p className="text-[11px] text-neutral-400 truncate">
                              {coupon.rewardTitle}
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={validatingCoupon || isBlocked}
                            onClick={() => void handleValidateCoupon(coupon.code)}
                          >
                            Canjear
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Searchable Customer List & Recent Movements */}
          <div className="lg:col-span-5 space-y-5">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center justify-between gap-2">
                  <span>Clientes registrados</span>
                  <span className="rounded-full bg-neutral-800 px-2 py-0.5 text-[11px] font-mono-tabular text-neutral-400">
                    {filteredCustomerCards.length}
                  </span>
                </CardTitle>
                <CardDescription>
                  Busca por nombre o teléfono para sellar rápido sin esperar el QR.
                </CardDescription>
                <div className="relative pt-2">
                  <Search className="absolute left-3 top-1/2 -translate-y-0.5 h-3.5 w-3.5 text-neutral-500" />
                  <Input
                    value={customerListFilter}
                    onChange={(e) => setCustomerListFilter(e.target.value)}
                    placeholder="Filtrar por nombre o celular..."
                    className="pl-9 h-9 text-xs"
                  />
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5 max-h-[380px] overflow-y-auto">
                {filteredCustomerCards.length === 0 ? (
                  <p className="text-sm text-neutral-500 py-4 text-center">
                    No hay clientes registrados que coincidan con tu búsqueda.
                  </p>
                ) : (
                  filteredCustomerCards.map((card) => {
                    const isFull = card.stampsCount >= card.totalStampsRequired;
                    const pct = Math.min(
                      100,
                      Math.round((card.stampsCount / Math.max(1, card.totalStampsRequired)) * 100)
                    );
                    return (
                      <div
                        key={card.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-neutral-800/80 bg-neutral-950/60 p-3 hover:border-neutral-700 transition-colors"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-sm font-semibold text-white truncate">
                            {card.customerName}
                          </p>
                          <p className="text-xs text-neutral-400 font-mono-tabular truncate">
                            {card.customerPhone} · {card.stampsCount}/{card.totalStampsRequired}
                          </p>
                          <div className="w-28 h-1 rounded-full bg-neutral-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-400"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                        {isFull ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={processing || isBlocked}
                            onClick={() => void handleProcessToken(card.qrToken, 'redeem')}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white border-0 shrink-0"
                          >
                            <Gift className="h-3.5 w-3.5" />
                            <span>Canjear</span>
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={processing || isBlocked}
                            onClick={() => void handleProcessToken(card.qrToken, 'stamp')}
                            className="shrink-0"
                          >
                            <Stamp className="h-3.5 w-3.5 text-emerald-400" />
                            <span>+1 Sello</span>
                          </Button>
                        )}
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Últimos movimientos</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {businessStamps.length === 0 ? (
                  <p className="text-xs text-neutral-500 py-3 text-center">
                    Sin movimientos recientes todavía.
                  </p>
                ) : (
                  businessStamps.slice(0, 6).map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between text-xs py-1.5 border-b border-neutral-800/60 last:border-0"
                    >
                      <span className="font-medium text-neutral-200 truncate pr-2">
                        {ev.customerName}
                        {ev.note ? ` · ${ev.note}` : ''}
                      </span>
                      <span
                        className={cn(
                          'font-mono-tabular shrink-0 font-semibold',
                          ev.type === 'redeem'
                            ? 'text-amber-400'
                            : ev.source === 'referral'
                              ? 'text-indigo-400'
                              : 'text-emerald-400'
                        )}
                      >
                        {ev.type === 'redeem'
                          ? 'Canje'
                          : ev.source === 'referral'
                            ? '+Bono ref.'
                            : '+1 sello'}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ESCÁNER 2 · REFERIDOS (INVITA Y GANA EN TIENDA)                       */}
      {/* ===================================================================== */}
      {activeScanner === 'referral' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 space-y-5">
            <Card className="border-indigo-500/35 bg-neutral-900/60">
              <CardHeader className="pb-4 border-b border-neutral-800/70">
                <CardTitle className="flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-indigo-400" />
                  <span>Escáner de Referidos · Invita y Gana</span>
                </CardTitle>
                <CardDescription>
                  Cuando un cliente trae a un nuevo referido en tienda, identifica a ambos (por QR
                  o número de celular) para acreditar +{bonusAmount} sello
                  {bonusAmount > 1 ? 's' : ''} extra al instante.
                </CardDescription>
              </CardHeader>

              <CardContent className="pt-5">
                <form onSubmit={handleConfirmReferral} className="space-y-6">
                  {/* PASO 1: CLIENTE QUE INVITA (REFERENTE) */}
                  <div className="space-y-3 rounded-xl border border-indigo-500/30 bg-gradient-to-br from-slate-900/90 via-indigo-950/25 to-neutral-900/80 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500/20 border border-indigo-500/40 text-[11px] font-mono-tabular font-bold text-indigo-300">
                          1
                        </span>
                        <h3 className="text-sm font-semibold text-white">
                          Cliente que invita (Referente)
                        </h3>
                      </div>

                      {referrerCard && (
                        <button
                          type="button"
                          onClick={() => {
                            setReferrerCard(null);
                            setReferrerInput('');
                          }}
                          className="inline-flex items-center gap-1 text-[11px] text-neutral-400 hover:text-white cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                          <span>Cambiar</span>
                        </button>
                      )}
                    </div>

                    {cameraTarget === 'referrer' && (
                      <div className="space-y-2">
                        <div className="relative aspect-video w-full rounded-xl border border-indigo-500/40 bg-[#090b0e] overflow-hidden">
                          <video
                            ref={videoRef}
                            playsInline
                            muted
                            className="h-full w-full object-cover"
                          />
                          <canvas ref={canvasRef} className="hidden" />
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                            <div className="h-40 w-40 rounded-2xl border-2 border-indigo-400 shadow-[0_0_24px_rgba(99,102,241,0.45)]" />
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={stopCamera}
                          className="w-full"
                        >
                          <CameraOff className="h-3.5 w-3.5" />
                          <span>Cerrar cámara</span>
                        </Button>
                      </div>
                    )}

                    {referrerCard ? (
                      <div className="rounded-lg border border-indigo-500/35 bg-neutral-950/75 p-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <UserCheck className="h-4 w-4 text-indigo-400 shrink-0" />
                            <p className="text-sm font-semibold text-white truncate">
                              {referrerCard.customerName}
                            </p>
                          </div>
                          <p className="text-xs font-mono-tabular text-neutral-400 mt-0.5">
                            {referrerCard.customerPhone} · Código:{' '}
                            <span className="text-indigo-300">{referrerCard.referralCode || 'N/A'}</span>
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-mono-tabular text-xs font-semibold text-white block">
                            {referrerCard.stampsCount}/{referrerCard.totalStampsRequired} sellos
                          </span>
                          <span className="text-[11px] font-mono-tabular text-emerald-400">
                            Recibirá +{bonusAmount} sello{bonusAmount > 1 ? 's' : ''}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <Input
                          value={referrerInput}
                          onChange={(e) => setReferrerInput(e.target.value)}
                          placeholder="Celular (ej. 3104567890), código SOFI-4410 o QR"
                          className="font-mono-tabular text-xs"
                        />
                        <div className="flex gap-2 shrink-0">
                          <Button
                            type="button"
                            variant="outline"
                            disabled={referrerLookingUp || isBlocked || !referrerInput.trim()}
                            onClick={() => void handleLookupReferrer()}
                          >
                            <Search className="h-3.5 w-3.5 text-indigo-400" />
                            <span>{referrerLookingUp ? 'Buscando...' : 'Buscar'}</span>
                          </Button>
                          <Button
                            type="button"
                            disabled={isBlocked}
                            onClick={() => void startCamera('referrer')}
                            className="bg-indigo-600 hover:bg-indigo-500 text-white border-0"
                          >
                            <Camera className="h-3.5 w-3.5" />
                            <span>Escanear QR</span>
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* PASO 2: CLIENTE REFERIDO (NUEVO INVITADO) */}
                  <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-gradient-to-br from-neutral-900/90 via-emerald-950/15 to-neutral-900/80 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[11px] font-mono-tabular font-bold text-emerald-300">
                          2
                        </span>
                        <h3 className="text-sm font-semibold text-white">
                          Cliente referido (Invitado)
                        </h3>
                      </div>

                      <div className="flex items-center gap-1 rounded-lg border border-neutral-800 bg-neutral-950/80 p-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setReferredMode('existing');
                            setReferralError(null);
                          }}
                          className={cn(
                            'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                            referredMode === 'existing'
                              ? 'bg-neutral-800 text-emerald-400'
                              : 'text-neutral-400 hover:text-white'
                          )}
                        >
                          Tiene QR / Celular
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            stopCamera();
                            setReferredMode('new');
                            setReferredCard(null);
                            setReferralError(null);
                          }}
                          className={cn(
                            'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                            referredMode === 'new'
                              ? 'bg-neutral-800 text-emerald-400'
                              : 'text-neutral-400 hover:text-white'
                          )}
                        >
                          Registrar en tienda
                        </button>
                      </div>
                    </div>

                    {cameraTarget === 'referred' && (
                      <div className="space-y-2">
                        <div className="relative aspect-video w-full rounded-xl border border-emerald-500/40 bg-[#090b0e] overflow-hidden">
                          <video
                            ref={videoRef}
                            playsInline
                            muted
                            className="h-full w-full object-cover"
                          />
                          <canvas ref={canvasRef} className="hidden" />
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                            <div className="h-40 w-40 rounded-2xl border-2 border-emerald-400 shadow-[0_0_24px_rgba(16,185,129,0.45)]" />
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={stopCamera}
                          className="w-full"
                        >
                          <CameraOff className="h-3.5 w-3.5" />
                          <span>Cerrar cámara</span>
                        </Button>
                      </div>
                    )}

                    {referredMode === 'existing' ? (
                      referredCard ? (
                        <div className="rounded-lg border border-emerald-500/35 bg-neutral-950/75 p-3.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                              <p className="text-sm font-semibold text-white truncate">
                                {referredCard.customerName}
                              </p>
                            </div>
                            <p className="text-xs font-mono-tabular text-neutral-400 mt-0.5">
                              {referredCard.customerPhone} · {referredCard.stampsCount}/
                              {referredCard.totalStampsRequired} sellos actuales
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setReferredCard(null);
                              setReferredInput('');
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-neutral-400 hover:text-white cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                            <span>Cambiar</span>
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <Input
                            value={referredInput}
                            onChange={(e) => setReferredInput(e.target.value)}
                            placeholder="Celular del invitado o escanea su QR"
                            className="font-mono-tabular text-xs"
                          />
                          <div className="flex gap-2 shrink-0">
                            <Button
                              type="button"
                              variant="outline"
                              disabled={referredLookingUp || isBlocked || !referredInput.trim()}
                              onClick={() => void handleLookupReferred()}
                            >
                              <Search className="h-3.5 w-3.5 text-emerald-400" />
                              <span>{referredLookingUp ? 'Buscando...' : 'Buscar'}</span>
                            </Button>
                            <Button
                              type="button"
                              disabled={isBlocked}
                              onClick={() => void startCamera('referred')}
                              className="bg-emerald-600 hover:bg-emerald-500 text-white border-0"
                            >
                              <Camera className="h-3.5 w-3.5" />
                              <span>Escanear QR</span>
                            </Button>
                          </div>
                        </div>
                      )
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label htmlFor="new-ref-name" className="text-xs">
                            Nombre completo del invitado
                          </Label>
                          <Input
                            id="new-ref-name"
                            value={newReferredName}
                            onChange={(e) => setNewReferredName(e.target.value)}
                            placeholder="Ej. Carlos Mendoza"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="new-ref-phone" className="text-xs">
                            Número celular del invitado
                          </Label>
                          <Input
                            id="new-ref-phone"
                            type="tel"
                            inputMode="tel"
                            value={newReferredPhone}
                            onChange={(e) => setNewReferredPhone(e.target.value)}
                            placeholder="Ej. 315 890 1234"
                            className="font-mono-tabular"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {cameraError && (
                    <p className="text-xs text-amber-200 bg-amber-950/30 border border-amber-500/35 rounded-lg px-3.5 py-2.5">
                      {cameraError}
                    </p>
                  )}

                  {selfReferralWarning && (
                    <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200 flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                      <span>
                        No es posible asignar un referido usando la misma tarjeta o número celular en
                        ambos pasos.
                      </span>
                    </div>
                  )}

                  {referralError && (
                    <p className="text-xs font-medium text-rose-300" role="alert">
                      {referralError}
                    </p>
                  )}

                  <Button
                    type="submit"
                    size="lg"
                    disabled={referralProcessing || isBlocked || selfReferralWarning}
                    className="w-full bg-gradient-to-r from-indigo-600 to-emerald-600 hover:brightness-110 text-white border-0 shadow-lg"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>
                      {referralProcessing
                        ? 'Procesando referido...'
                        : `Confirmar referido (+1 invitado · +${bonusAmount} referente)`}
                    </span>
                  </Button>
                </form>

                {referralSuccess && (
                  <div
                    role="status"
                    className="mt-5 rounded-xl border border-emerald-500/40 bg-emerald-950/25 p-4 space-y-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-semibold text-white">
                          {referralSuccess.message}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div className="rounded-lg border border-indigo-500/30 bg-neutral-950/70 p-3">
                        <p className="text-indigo-300 font-medium">Referente (+{referralSuccess.bonusAwarded} bono)</p>
                        <p className="text-white font-semibold mt-0.5">
                          {referralSuccess.referrerCard.customerName}
                        </p>
                        <p className="font-mono-tabular text-neutral-400 mt-0.5">
                          {referralSuccess.referrerCard.stampsCount}/
                          {referralSuccess.referrerCard.totalStampsRequired} sellos
                        </p>
                      </div>
                      <div className="rounded-lg border border-emerald-500/30 bg-neutral-950/70 p-3">
                        <p className="text-emerald-300 font-medium">Invitado (+1 visita)</p>
                        <p className="text-white font-semibold mt-0.5">
                          {referralSuccess.referredCard.customerName}
                        </p>
                        <p className="font-mono-tabular text-neutral-400 mt-0.5">
                          {referralSuccess.referredCard.stampsCount}/
                          {referralSuccess.referredCard.totalStampsRequired} sellos
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Quick Referrer Picker + Recent Referrals */}
          <div className="lg:col-span-5 space-y-5">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Users className="h-4 w-4 text-indigo-400" />
                  <span>Selección rápida de referente</span>
                </CardTitle>
                <CardDescription>
                  Toca cualquier cliente para cargarlo directo en el Paso 1.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 max-h-[260px] overflow-y-auto">
                {availableCustomerCards.length === 0 ? (
                  <p className="text-xs text-neutral-500 py-4 text-center">
                    Aún no hay clientes registrados en este negocio.
                  </p>
                ) : (
                  availableCustomerCards.slice(0, 12).map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => {
                        setReferrerCard(card);
                        setReferrerInput(card.customerPhone || card.referralCode || card.id);
                        setReferralError(null);
                      }}
                      className={cn(
                        'w-full flex items-center justify-between gap-3 rounded-xl border p-2.5 text-left transition-colors cursor-pointer',
                        referrerCard?.id === card.id
                          ? 'border-indigo-500/50 bg-indigo-950/30'
                          : 'border-neutral-800 bg-neutral-950/60 hover:border-neutral-700'
                      )}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {card.customerName}
                        </p>
                        <p className="text-[11px] font-mono-tabular text-neutral-400 truncate">
                          {card.customerPhone} · {card.referralCode || 'Sin código'}
                        </p>
                      </div>
                      <span className="text-[11px] font-mono-tabular text-indigo-300 shrink-0">
                        {card.stampsCount}/{card.totalStampsRequired}
                      </span>
                    </button>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center justify-between text-base">
                  <span>Referidos recientes</span>
                  <span className="font-mono-tabular text-xs text-emerald-400">
                    {bizReferrals.filter((r) => r.status === 'completed').length} completados
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {bizReferrals.length === 0 ? (
                  <p className="text-xs text-neutral-500 py-4 text-center">
                    Todavía no se registran referidos en este negocio.
                  </p>
                ) : (
                  bizReferrals.slice(0, 6).map((refItem) => (
                    <div
                      key={refItem.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-neutral-800/80 bg-neutral-950/60 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-white font-medium truncate">
                          <span className="truncate">{refItem.referrerName}</span>
                          <ArrowRight className="h-3 w-3 text-neutral-500 shrink-0" />
                          <span className="truncate text-emerald-300">{refItem.referredName}</span>
                        </div>
                        <p className="text-[11px] text-neutral-500 font-mono-tabular">
                          {formatShortDateEs(refItem.completedAt || refItem.referredCreatedAt)}
                        </p>
                      </div>
                      <span className="font-mono-tabular font-semibold text-indigo-300 shrink-0">
                        {refItem.bonusStampsAwarded > 0
                          ? `+${refItem.bonusStampsAwarded}`
                          : 'Pend.'}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
};
