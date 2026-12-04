import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import {
  AlertCircle,
  ArrowLeft,
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Gift,
  Info,
  Plus,
  Share2,
  Smartphone,
  Stamp,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { useLoyalty } from '@/context/LoyaltyContext';
import { OfflineIndicator } from '@/components/pwa-install-banner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DigitalCoupon } from '@/components/ui/digital-coupon';
import { FancyButton } from '@/components/ui/fancy-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NotificationsList } from '@/components/ui/notifications-list';
import { StampCardPreview } from '@/components/ui/stamp-card-preview';
import { StampHistory } from '@/components/ui/stamp-history';
import { generateCouponCode, generateReferralCode } from '@/lib/utils';
import type { Business, LoyaltyCard } from '@/types/loyalty';

interface PreparedGoogleWalletPass {
  googleWalletConfigured: boolean;
  googleSaveUrl: string | null;
  googleConfigError?: string | null;
}

export const CustomerWallet: React.FC = () => {
  const {
    businesses,
    walletCards,
    walletStamps,
    businessStamps,
    notifications,
    coupons,
    referrals,
    deepLinkBusinessId,
    deepLinkReferralCode,
    deepLinkBusiness,
    deepLinkStatus,
    savedCustomerProfile,
    registerCustomerCard,
    markNotificationRead,
    getCardAccessToken,
    exitCustomerMode,
    authUser,
    idToken,
    notify,
  } = useLoyalty();

  const publishedBusinesses = useMemo(
    () => businesses.filter((b) => b.isPublished && b.isActive),
    [businesses]
  );

  const targetBusiness = useMemo(() => {
    if (deepLinkBusinessId) {
      return deepLinkBusiness ?? businesses.find((b) => b.id === deepLinkBusinessId) ?? null;
    }
    return publishedBusinesses[0] ?? null;
  }, [businesses, deepLinkBusiness, deepLinkBusinessId, publishedBusinesses]);

  const [customerName, setCustomerName] = useState(() => savedCustomerProfile?.name || '');
  const [customerPhone, setCustomerPhone] = useState(() => savedCustomerProfile?.phone || '');
  const [referredByCode, setReferredByCode] = useState(() => deepLinkReferralCode || '');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showNewCardForm, setShowNewCardForm] = useState(false);
  const [activeCardId, setActiveCardId] = useState<string>(walletCards[0]?.id || '');

  const [openingGoogleWallet, setOpeningGoogleWallet] = useState(false);
  const [googleSaveUrl, setGoogleSaveUrl] = useState<string | null>(null);
  const [walletPassNotice, setWalletPassNotice] = useState<string | null>(null);
  const [googleWalletConfigured, setGoogleWalletConfigured] = useState<boolean | null>(null);

  const [showIOSPassHelper, setShowIOSPassHelper] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const autoAttemptedBizRef = useRef<string | null>(null);
  const iosQrCanvasWrapRef = useRef<HTMLDivElement | null>(null);

  const isIOSDevice = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  }, []);

  useEffect(() => {
    fetch('/api/wallet/capabilities')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { googleWalletConfigured?: boolean } | null) => {
        if (data && typeof data.googleWalletConfigured === 'boolean') {
          setGoogleWalletConfigured(data.googleWalletConfigured);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (savedCustomerProfile) {
      setCustomerName((prev) => prev || savedCustomerProfile.name);
      setCustomerPhone((prev) => prev || savedCustomerProfile.phone);
    }
  }, [savedCustomerProfile]);

  useEffect(() => {
    if (deepLinkReferralCode) {
      setReferredByCode(deepLinkReferralCode);
    }
  }, [deepLinkReferralCode]);

  const scannedBizCard = useMemo(
    () =>
      deepLinkBusinessId
        ? walletCards.find((c) => c.businessId === deepLinkBusinessId) ?? null
        : null,
    [deepLinkBusinessId, walletCards]
  );

  useEffect(() => {
    if (scannedBizCard && !showNewCardForm) {
      setActiveCardId(scannedBizCard.id);
    }
  }, [scannedBizCard, showNewCardForm]);

  useEffect(() => {
    if (deepLinkBusinessId && scannedBizCard) return;
    if (!activeCardId && walletCards[0]) {
      setActiveCardId(walletCards[0].id);
    } else if (walletCards.length > 0 && !walletCards.some((c) => c.id === activeCardId)) {
      setActiveCardId(walletCards[0].id);
    }
  }, [walletCards, activeCardId, deepLinkBusinessId, scannedBizCard]);

  const prepareGooglePass = useCallback(
    async (
      card: LoyaltyCard,
      biz: Business
    ): Promise<(PreparedGoogleWalletPass & { unauthorized?: boolean }) | null> => {
      try {
        const cardToken = getCardAccessToken(card.id);
        const bearer =
          idToken || (authUser ? await authUser.getIdToken().catch(() => null) : null);
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (cardToken) {
          headers['x-card-token'] = cardToken;
        } else if (bearer) {
          headers['Authorization'] = `Bearer ${bearer}`;
        } else {
          return {
            googleWalletConfigured: false,
            googleSaveUrl: null,
            unauthorized: true,
          };
        }

        const resp = await fetch('/api/wallet/prepare-pass', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            cardId: card.id,
            businessId: biz.id,
            businessName: biz.name,
            businessCategory: biz.category,
            customerName: card.customerName,
            customerPhone: card.customerPhone,
            qrToken: card.qrToken,
            stampsCount: card.stampsCount,
            totalStampsRequired: card.totalStampsRequired,
            rewardsRedeemed: card.rewardsRedeemed,
            rewardTitle: biz.rewardTitle,
            cardColor: biz.cardColor,
            logoUrl: biz.logoUrl,
          }),
        });
        if (resp.status === 401 || resp.status === 403) {
          return {
            googleWalletConfigured: false,
            googleSaveUrl: null,
            unauthorized: true,
          };
        }
        if (!resp.ok) return null;
        return (await resp.json()) as PreparedGoogleWalletPass;
      } catch {
        return null;
      }
    },
    [authUser, getCardAccessToken, idToken]
  );

  const openGoogleWallet = useCallback(
    async (card: LoyaltyCard, biz: Business) => {
      setOpeningGoogleWallet(true);
      setWalletPassNotice(null);
      try {
        const prepared = await prepareGooglePass(card, biz);
        if (!prepared) {
          setWalletPassNotice(
            'No se pudo conectar con el servidor de Google Wallet en este momento.'
          );
          return;
        }
        if (prepared.unauthorized) {
          setWalletPassNotice(
            'Esta tarjeta de ejemplo no cuenta con token firmado del servidor. Registra tu propia tarjeta para generar un pase verificable de Google Wallet.'
          );
          notify('Registra tu tarjeta en el negocio para emitir su pase oficial.', 'info');
          return;
        }

        if (prepared.googleWalletConfigured && prepared.googleSaveUrl) {
          setGoogleSaveUrl(prepared.googleSaveUrl);
          if (window.self === window.top) {
            window.location.assign(prepared.googleSaveUrl);
          } else {
            notify('Pase de Google Wallet listo. Toca «Abrir en Google Wallet».', 'success');
          }
          return;
        }

        setGoogleSaveUrl(null);
        if (prepared.googleConfigError?.startsWith('INVALID_PRIVATE_KEY')) {
          setWalletPassNotice(
            'La llave privada GOOGLE_WALLET_PRIVATE_KEY en los Secrets no tiene formato PEM válido.'
          );
          notify('Revisa el formato de GOOGLE_WALLET_PRIVATE_KEY en Secrets.', 'error');
        } else {
          setWalletPassNotice(
            'Para abrir la app de Google Wallet y crear el pase automáticamente, configura GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL y GOOGLE_WALLET_PRIVATE_KEY en Secrets.'
          );
          notify('Faltan las credenciales de Google Wallet Issuer en el servidor.', 'info');
        }
      } finally {
        setOpeningGoogleWallet(false);
      }
    },
    [notify, prepareGooglePass]
  );

  useEffect(() => {
    if (!deepLinkBusinessId || !targetBusiness || scannedBizCard || showNewCardForm) return;
    if (autoAttemptedBizRef.current === targetBusiness.id) return;

    const params = new URLSearchParams(window.location.search);
    const urlName = params.get('nombre')?.trim();
    const urlPhone = params.get('tel')?.trim();

    const candidateName = urlName || savedCustomerProfile?.name?.trim() || '';
    const candidatePhone = urlPhone || savedCustomerProfile?.phone?.trim() || '';

    if (candidateName.length >= 2 && candidatePhone.replace(/\D/g, '').length >= 8) {
      autoAttemptedBizRef.current = targetBusiness.id;
      void registerCustomerCard({
        businessId: targetBusiness.id,
        customerName: candidateName,
        customerPhone: candidatePhone,
        referredByCode: deepLinkReferralCode || undefined,
        business: targetBusiness,
      })
        .then((created) => {
          setActiveCardId(created.id);
          void prepareGooglePass(created, targetBusiness);
        })
        .catch(() => undefined);
    }
  }, [
    deepLinkBusinessId,
    deepLinkReferralCode,
    targetBusiness,
    scannedBizCard,
    savedCustomerProfile,
    showNewCardForm,
    registerCustomerCard,
    prepareGooglePass,
  ]);

  const activeCard = useMemo(() => {
    if (deepLinkBusinessId && scannedBizCard && !showNewCardForm) {
      return scannedBizCard;
    }
    return walletCards.find((c) => c.id === activeCardId) ?? walletCards[0] ?? null;
  }, [walletCards, activeCardId, deepLinkBusinessId, scannedBizCard, showNewCardForm]);

  const activeCardBusiness = useMemo(() => {
    if (!activeCard) return null;
    return (
      businesses.find((b) => b.id === activeCard.businessId) ?? {
        id: activeCard.businessId,
        ownerUid: activeCard.businessOwnerUid,
        name: 'Negocio SelloClub',
        category: 'Tarjeta de cliente frecuente',
        cardColor: '#151515',
        textColor: '#FFFFFF',
        stampColor: '#2F6BFF',
        stampIcon: 'coffee' as const,
        totalStamps: activeCard.totalStampsRequired || 8,
        rewardTitle: 'Recompensa al completar sellos',
        monthlyFee: 0,
        planStatus: 'paid' as const,
        trialDays: 0,
        isPublished: true,
        isActive: true,
        createdAt: activeCard.createdAt,
        updatedAt: activeCard.updatedAt,
      }
    );
  }, [activeCard, businesses]);

  const needsRegistration = Boolean(
    showNewCardForm ||
      (deepLinkBusinessId && !scannedBizCard) ||
      (!deepLinkBusinessId && !activeCard)
  );

  const handleRegisterAndSaveWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setWalletPassNotice(null);

    const bizIdToUse = deepLinkBusinessId || targetBusiness?.id;
    if (!bizIdToUse || !targetBusiness) {
      setFormError('No se encontró un negocio activo para esta tarjeta.');
      return;
    }
    if (customerName.trim().length < 2) {
      setFormError('Ingresa tu nombre completo (mínimo 2 caracteres).');
      return;
    }
    const digits = customerPhone.replace(/\D/g, '');
    if (digits.length < 8) {
      setFormError('Ingresa un teléfono válido (al menos 8 dígitos).');
      return;
    }

    setSubmitting(true);
    try {
      const created = await registerCustomerCard({
        businessId: bizIdToUse,
        customerName,
        customerPhone,
        referredByCode: referredByCode.trim() || undefined,
        business: targetBusiness,
      });
      setActiveCardId(created.id);
      setShowNewCardForm(false);

      if (isIOSDevice) {
        setShowIOSPassHelper(true);
      } else {
        await openGoogleWallet(created, targetBusiness);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar tu tarjeta.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      notify('No se pudo copiar automáticamente.', 'error');
    }
  };

  const handleSaveIOSQrImage = async () => {
    if (!activeCard || !activeCardBusiness) return;
    const qrCanvas = iosQrCanvasWrapRef.current?.querySelector('canvas');
    if (!qrCanvas) return;

    const out = document.createElement('canvas');
    out.width = 720;
    out.height = 880;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, out.width, out.height);

    ctx.fillStyle = activeCardBusiness.cardColor || '#151515';
    ctx.fillRect(0, 0, out.width, 148);

    ctx.fillStyle = activeCardBusiness.textColor || '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(activeCardBusiness.name, out.width / 2, 74);

    ctx.font = '20px sans-serif';
    ctx.globalAlpha = 0.85;
    ctx.fillText(
      `${activeCard.customerName} · Meta ${activeCard.totalStampsRequired} sellos`,
      out.width / 2,
      114
    );
    ctx.globalAlpha = 1;

    ctx.drawImage(qrCanvas, 120, 200, 480, 480);

    ctx.fillStyle = '#0E0E0E';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(activeCardBusiness.rewardTitle, out.width / 2, 752);

    ctx.fillStyle = '#52525B';
    ctx.font = '18px monospace';
    ctx.fillText('Importa este QR en Apple Wallet (Crear pase)', out.width / 2, 804);

    const slug = activeCardBusiness.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const filename = `qr-apple-wallet-${slug}.png`;

    const blob = await new Promise<Blob | null>((resolve) =>
      out.toBlob((b) => resolve(b), 'image/png')
    );

    if (
      blob &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof File !== 'undefined'
    ) {
      const file = new File([blob], filename, { type: 'image/png' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: `Pase ${activeCardBusiness.name}`,
          });
          return;
        } catch {
          // User dismissed or fallback
        }
      }
    }

    const link = document.createElement('a');
    link.href = out.toDataURL('image/png');
    link.download = filename;
    link.click();
  };

  // Derived data for active card
  const stampsRemaining = activeCard
    ? Math.max(0, activeCard.totalStampsRequired - activeCard.stampsCount)
    : 0;
  const isRewardReady = activeCard ? activeCard.stampsCount >= activeCard.totalStampsRequired : false;

  const activeCardHistory = useMemo(() => {
    if (!activeCard) return [];
    const map = new Map<string, (typeof walletStamps)[number]>();
    for (const s of [...walletStamps, ...businessStamps]) {
      if (s.cardId === activeCard.id) map.set(s.id, s);
    }
    return Array.from(map.values());
  }, [activeCard, businessStamps, walletStamps]);

  const activeCardNotifications = useMemo(() => {
    if (!activeCard) return [];
    return notifications.filter((n) => n.cardId === activeCard.id);
  }, [activeCard, notifications]);

  const activeCardCoupon = useMemo(() => {
    if (!activeCard || !activeCardBusiness) return null;
    const match = coupons.find((c) => c.cardId === activeCard.id && c.status === 'pending');
    if (match) return match;
    if (isRewardReady) {
      return {
        id: `local_coup_${activeCard.id}`,
        code: generateCouponCode(activeCardBusiness.id, activeCard.id),
        businessId: activeCardBusiness.id,
        businessOwnerUid: activeCardBusiness.ownerUid,
        cardId: activeCard.id,
        customerName: activeCard.customerName,
        customerPhone: activeCard.customerPhone,
        rewardTitle: activeCardBusiness.rewardTitle,
        status: 'pending' as const,
        createdAt: activeCard.updatedAt,
      };
    }
    return null;
  }, [activeCard, activeCardBusiness, coupons, isRewardReady]);

  const activeReferralCode = useMemo(() => {
    if (!activeCard) return '';
    return activeCard.referralCode || generateReferralCode(activeCard.customerName, activeCard.id);
  }, [activeCard]);

  const referralShareLink = useMemo(() => {
    if (!activeCardBusiness || !activeReferralCode || typeof window === 'undefined') return '';
    return `${window.location.origin}/?negocio=${encodeURIComponent(activeCardBusiness.id)}&ref=${encodeURIComponent(activeReferralCode)}`;
  }, [activeCardBusiness, activeReferralCode]);

  const customerReferralBonusEarned = useMemo(() => {
    if (!activeCard) return 0;
    return referrals
      .filter((r) => r.referrerCardId === activeCard.id && r.status === 'completed')
      .reduce((sum, r) => sum + (r.bonusStampsAwarded || 0), 0);
  }, [activeCard, referrals]);

  return (
    <div className="min-h-screen bg-[#0E0E0E] text-white glass-iris-glow">
      <header className="sticky top-0 z-20 h-14 bg-[#0E0E0E]/85 backdrop-blur-xl border-b border-white/[0.08] px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[#0E0E0E] shrink-0">
            <Stamp className="h-4 w-4" />
          </div>
          <span className="font-display text-sm font-semibold text-white truncate">
            {needsRegistration && targetBusiness
              ? targetBusiness.name
              : activeCardBusiness?.name || targetBusiness?.name || 'Mi Wallet de Sellos'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!deepLinkBusinessId && (
            <Button type="button" size="sm" variant="ghost" onClick={exitCustomerMode}>
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{authUser ? 'Panel' : 'Salir'}</span>
            </Button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-6 pb-16 space-y-6">
        {deepLinkBusinessId && deepLinkStatus === 'loading' && !targetBusiness && (
          <Card>
            <CardContent className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-white">Cargando tarjeta del negocio...</p>
              <p className="text-xs text-[#8C8C8C]">
                Preparando tu pase digital con código QR.
              </p>
            </CardContent>
          </Card>
        )}

        {deepLinkBusinessId && deepLinkStatus === 'not-found' && !targetBusiness && (
          <Card>
            <CardContent className="p-6 flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-[#A78BFA] shrink-0 mt-0.5" />
              <div className="space-y-2">
                <p className="text-sm font-semibold text-white">
                  Esta tarjeta aún no está disponible
                </p>
                <p className="text-xs text-[#8C8C8C] leading-relaxed">
                  El negocio no ha publicado su tarjeta de sellos o su cuenta está desactivada.
                  Pide al comercio que presione <strong className="text-white">Publicar tarjeta</strong>{' '}
                  y vuelve a escanear el código QR.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {needsRegistration && targetBusiness && (
          <div className="space-y-5">
            <Card>
              <CardHeader>
                <CardTitle>Obtén tu pase de {targetBusiness.name}</CardTitle>
                <CardDescription>
                  {isIOSDevice
                    ? 'Ingresa tu nombre y teléfono para generar tu QR y crear tu pase personalizado en Apple Wallet (iOS).'
                    : 'Ingresa tu nombre y teléfono para crear tu pase automático en Google Wallet.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <StampCardPreview
                  businessName={targetBusiness.name}
                  category={targetBusiness.category}
                  logoUrl={targetBusiness.logoUrl}
                  cardColor={targetBusiness.cardColor}
                  textColor={targetBusiness.textColor}
                  stampColor={targetBusiness.stampColor}
                  stampIcon={targetBusiness.stampIcon}
                  totalStamps={targetBusiness.totalStamps}
                  currentStamps={0}
                  rewardTitle={targetBusiness.rewardTitle}
                  isPublished={targetBusiness.isPublished}
                />

                <form onSubmit={(e) => void handleRegisterAndSaveWallet(e)} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="wallet-name">Tu nombre</Label>
                      <Input
                        id="wallet-name"
                        placeholder="Ej. Sofía Hernández"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        required
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="wallet-phone">Tu teléfono</Label>
                      <Input
                        id="wallet-phone"
                        type="tel"
                        placeholder="Ej. +57 310 456 7890"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="wallet-ref">Código de invitado (opcional)</Label>
                    <Input
                      id="wallet-ref"
                      placeholder="Ej. LUCI-8891"
                      value={referredByCode}
                      onChange={(e) => setReferredByCode(e.target.value.toUpperCase())}
                      className="font-mono-tabular uppercase"
                    />
                  </div>

                  {formError && (
                    <p className="text-xs font-medium text-[#C4B5FD]" role="alert">
                      {formError}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2.5">
                    <FancyButton
                      type="submit"
                      className="flex-1"
                      disabled={submitting || openingGoogleWallet}
                    >
                      <Plus className="h-4 w-4" />
                      <span>
                        {submitting || openingGoogleWallet
                          ? 'Preparando pase...'
                          : isIOSDevice
                            ? 'Crear pase para Apple Wallet'
                            : 'Guardar en Google Wallet'}
                      </span>
                    </FancyButton>

                    {showNewCardForm && activeCard && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setShowNewCardForm(false)}
                      >
                        Volver a mi tarjeta
                      </Button>
                    )}
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
        )}

        {!needsRegistration && activeCard && activeCardBusiness && (
          <div className="space-y-5">
            <div
              role="status"
              className={
                isRewardReady
                  ? 'rounded-xl border border-[#2F6BFF]/45 bg-[#12192E] p-4 flex items-start gap-3'
                  : 'rounded-xl border border-white/[0.08] bg-[#151515] p-4 flex items-start gap-3'
              }
            >
              {isRewardReady ? (
                <Gift className="h-5 w-5 text-[#7AA2FF] shrink-0 mt-0.5" />
              ) : (
                <BellRing className="h-5 w-5 text-[#A78BFA] shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">
                  {isRewardReady
                    ? '¡Completaste tu tarjeta de sellos!'
                    : stampsRemaining === 1
                      ? '¡Solo te falta 1 sello para tu recompensa!'
                      : `Te faltan ${stampsRemaining} sellos para obtener tu recompensa`}
                </p>
                <p className="text-xs text-[#8C8C8C] mt-0.5">
                  {isRewardReady
                    ? `Muestra tu cupón digital en ${activeCardBusiness.name} para canjear: ${activeCardBusiness.rewardTitle}.`
                    : `Recompensa al completar ${activeCard.totalStampsRequired} sellos: ${activeCardBusiness.rewardTitle}.`}
                </p>
              </div>
            </div>

            {activeCardCoupon && (
              <DigitalCoupon
                coupon={activeCardCoupon}
                businessName={activeCardBusiness.name}
              />
            )}

            <StampCardPreview
              businessName={activeCardBusiness.name}
              category={activeCardBusiness.category}
              logoUrl={activeCardBusiness.logoUrl}
              cardColor={activeCardBusiness.cardColor}
              textColor={activeCardBusiness.textColor}
              stampColor={activeCardBusiness.stampColor}
              stampIcon={activeCardBusiness.stampIcon}
              totalStamps={activeCard.totalStampsRequired}
              currentStamps={activeCard.stampsCount}
              rewardTitle={activeCardBusiness.rewardTitle}
              customerName={activeCard.customerName}
              isPublished={activeCardBusiness.isPublished}
            />

            <Card>
              <CardContent className="p-5 flex flex-col sm:flex-row items-center gap-5">
                <div className="rounded-xl border border-white/15 bg-white p-3 shrink-0 shadow-[0_0_24px_rgba(47,107,255,0.2)]">
                  <QRCodeSVG
                    value={activeCard.qrToken}
                    size={140}
                    level="M"
                    fgColor="#0E0E0E"
                  />
                </div>
                <div ref={iosQrCanvasWrapRef} className="hidden" aria-hidden="true">
                  <QRCodeCanvas value={activeCard.qrToken} size={480} level="M" fgColor="#0E0E0E" />
                </div>

                <div className="space-y-3 text-center sm:text-left min-w-0 flex-1">
                  <div className="flex items-center justify-center sm:justify-start gap-2 text-xs font-medium text-[#7AA2FF]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Pase activo · {activeCard.rewardsRedeemed} canjes realizados
                    </span>
                  </div>
                  <h3 className="font-display text-base font-semibold text-white">
                    Muestra este QR al pagar
                  </h3>
                  <p className="text-xs text-[#8C8C8C] leading-relaxed">
                    Guarda tu pase en Google Wallet (Android) o agrégalo como pase personalizado con
                    código QR en Apple Wallet (iOS).
                  </p>

                  <div className="pt-1 flex flex-wrap justify-center sm:justify-start gap-2">
                    {googleSaveUrl ? (
                      <a
                        href={googleSaveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-b from-[#2F6BFF] to-[#5A4CF5] px-4 py-2 text-xs font-semibold text-white ring-1 ring-white/15 hover:brightness-110 transition-all"
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        <span>Abrir en Google Wallet</span>
                      </a>
                    ) : (
                      <FancyButton
                        type="button"
                        size="sm"
                        disabled={openingGoogleWallet}
                        onClick={() => void openGoogleWallet(activeCard, activeCardBusiness)}
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        <span>
                          {openingGoogleWallet
                            ? 'Abriendo Google Wallet...'
                            : 'Guardar en Google Wallet'}
                        </span>
                      </FancyButton>
                    )}

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setShowIOSPassHelper(true)}
                    >
                      <Smartphone className="h-3.5 w-3.5 text-[#A78BFA]" />
                      <span>Pase manual Apple Wallet (iOS)</span>
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setCustomerName('');
                        setCustomerPhone('');
                        setShowNewCardForm(true);
                      }}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Otro cliente</span>
                    </Button>
                  </div>

                  {(walletPassNotice || googleWalletConfigured === false) && !isIOSDevice && (
                    <div className="flex items-start gap-2 rounded-lg border border-[#2F6BFF]/25 bg-[#121728] px-3 py-2.5 text-left text-[11px] text-[#C7D7FF]">
                      <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#7AA2FF]" />
                      <p className="leading-relaxed">
                        {walletPassNotice ||
                          'Para abrir Google Wallet directamente, configura GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL y GOOGLE_WALLET_PRIVATE_KEY en Secrets.'}
                      </p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Programa de Referidos para el cliente */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Share2 className="h-4 w-4 text-[#34D399]" />
                    <span>Invita y gana sellos extra</span>
                  </CardTitle>
                  <span className="font-mono-tabular text-xs font-semibold text-[#34D399]">
                    +{customerReferralBonusEarned} sellos ganados
                  </span>
                </div>
                <CardDescription>
                  Comparte tu código o enlace único. Cuando tu invitado haga su primera visita, ganas{' '}
                  {activeCardBusiness.referralBonusStamps ?? 1} sello(s) extra.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="flex-1 rounded-lg border border-white/10 bg-[#111113] px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-xs text-[#8C8C8C]">Tu código:</span>
                    <span className="font-mono-tabular text-sm font-bold text-white">
                      {activeReferralCode}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleCopyText('ref-code', activeReferralCode)}
                  >
                    {copiedField === 'ref-code' ? (
                      <Check className="h-3.5 w-3.5 text-[#34D399]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedField === 'ref-code' ? 'Copiado' : 'Copiar código'}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="accent"
                    onClick={() => void handleCopyText('ref-link', referralShareLink)}
                  >
                    {copiedField === 'ref-link' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Share2 className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedField === 'ref-link' ? 'Enlace copiado' : 'Copiar enlace'}</span>
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Notificaciones del cliente */}
            <NotificationsList
              notifications={activeCardNotifications}
              onMarkRead={markNotificationRead}
            />

            {/* Historial cronológico de sellos */}
            <StampHistory
              events={activeCardHistory}
              businessName={activeCardBusiness.name}
            />

            {walletCards.length > 1 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#8C8C8C]">
                  Tus tarjetas en este dispositivo ({walletCards.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {walletCards.map((c) => {
                    const biz = businesses.find((b) => b.id === c.businessId);
                    const isCurrent = c.id === activeCard.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setActiveCardId(c.id)}
                        className={
                          isCurrent
                            ? 'rounded-xl border border-[#2F6BFF] bg-[#151A2C] p-3 text-left transition-colors cursor-pointer'
                            : 'rounded-xl border border-white/[0.08] bg-[#151515] p-3 text-left hover:border-white/20 transition-colors cursor-pointer'
                        }
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-white truncate">
                            {biz?.name || 'Negocio'}
                          </span>
                          <span className="font-mono-tabular text-xs font-semibold text-[#7AA2FF] shrink-0">
                            {c.stampsCount}/{c.totalStampsRequired}
                          </span>
                        </div>
                        <p className="text-xs text-[#8C8C8C] mt-0.5 truncate">
                          {c.customerName} · {c.customerPhone}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Asistente para Pases Personalizados en Apple Wallet (iOS 26 / sin cuenta de desarrollador) */}
      {showIOSPassHelper && activeCard && activeCardBusiness && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#151515] text-white p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Crear pase en Apple Wallet (iOS)
                </h3>
                <p className="text-xs text-[#8C8C8C] mt-0.5">
                  Usa la función nativa de Pases Personalizados con código QR en tu iPhone (sin
                  necesidad de certificado Apple Developer).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSPassHelper(false)}
                aria-label="Cerrar asistente"
                className="rounded-lg p-1.5 text-[#8C8C8C] hover:bg-white/10 hover:text-white shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#101013] p-4 flex flex-col items-center gap-3">
              <div className="rounded-xl bg-white p-2.5">
                <QRCodeSVG value={activeCard.qrToken} size={136} level="M" fgColor="#0E0E0E" />
              </div>
              <FancyButton
                type="button"
                size="sm"
                className="w-full"
                onClick={() => void handleSaveIOSQrImage()}
              >
                <Download className="h-4 w-4" />
                <span>Guardar imagen del QR en Fotos</span>
              </FancyButton>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-white">
                Datos listos para copiar en tu pase:
              </p>

              {[
                { key: 'biz', label: 'Título / Negocio', value: activeCardBusiness.name },
                { key: 'name', label: 'Titular', value: activeCard.customerName },
                {
                  key: 'reward',
                  label: 'Recompensa',
                  value: `${activeCardBusiness.rewardTitle} (${activeCard.totalStampsRequired} sellos)`,
                },
                { key: 'qr', label: 'Código QR (texto)', value: activeCard.qrToken },
              ].map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#1A1A1E] px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wider text-[#8C8C8C]">
                      {item.label}
                    </p>
                    <p className="text-xs font-medium text-white truncate">{item.value}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleCopyText(item.key, item.value)}
                    className="shrink-0"
                  >
                    {copiedField === item.key ? (
                      <Check className="h-3.5 w-3.5 text-[#7AA2FF]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedField === item.key ? 'Copiado' : 'Copiar'}</span>
                  </Button>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-[#2F6BFF]/25 bg-[#121728] p-3.5 space-y-1.5 text-xs text-[#C7D7FF]">
              <p className="font-semibold text-white">Cómo agregarlo en tu iPhone:</p>
              <ol className="space-y-1 leading-relaxed text-[#B8C2E0]">
                <li>1. Toca <strong className="text-white">Guardar imagen del QR en Fotos</strong>.</li>
                <li>
                  2. Abre <strong className="text-white">Apple Wallet</strong> → toca{' '}
                  <strong className="text-white">+</strong> → <strong className="text-white">Crear pase</strong>.
                </li>
                <li>
                  3. Selecciona la imagen del QR desde <strong className="text-white">Fotos</strong> o pega el texto del QR.
                </li>
                <li>
                  4. Presenta ese pase desde Apple Wallet en caja para sumar sellos con cada compra.
                </li>
              </ol>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() => setShowIOSPassHelper(false)}
              className="w-full"
            >
              Listo
            </Button>
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
};
