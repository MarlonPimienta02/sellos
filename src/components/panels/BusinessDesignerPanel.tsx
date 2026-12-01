import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  Clock,
  Coffee,
  Croissant,
  ExternalLink,
  Globe,
  Heart,
  Leaf,
  Plus,
  Save,
  Sparkles,
  Star,
  Store,
  Ticket,
} from 'lucide-react';
import { getBusinessTrialInfo, useLoyalty } from '@/context/LoyaltyContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FancyButton } from '@/components/ui/fancy-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LogoUploader } from '@/components/ui/logo-uploader';
import { QRDownloadButton } from '@/components/ui/qr-download-button';
import { StampCardPreview } from '@/components/ui/stamp-card-preview';
import type { StampIconType } from '@/types/loyalty';

const CARD_PALETTES = [
  { name: 'Obsidiana', cardColor: '#151515', textColor: '#FFFFFF', stampColor: '#2F6BFF' },
  { name: 'Índigo', cardColor: '#111827', textColor: '#F8FAFC', stampColor: '#5A4CF5' },
  { name: 'Carbón', cardColor: '#1C1917', textColor: '#FAF7F2', stampColor: '#D97706' },
  { name: 'Esmeralda', cardColor: '#064E3B', textColor: '#ECFDF5', stampColor: '#34D399' },
  { name: 'Marfil', cardColor: '#F8FAFC', textColor: '#0F172A', stampColor: '#2F6BFF' },
];

const STAMP_ICON_OPTIONS: {
  id: StampIconType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'coffee', label: 'Café', icon: Coffee },
  { id: 'croissant', label: 'Pan', icon: Croissant },
  { id: 'leaf', label: 'Té', icon: Leaf },
  { id: 'star', label: 'Estrella', icon: Star },
  { id: 'heart', label: 'Corazón', icon: Heart },
  { id: 'award', label: 'Medalla', icon: Award },
  { id: 'sparkles', label: 'Destello', icon: Sparkles },
  { id: 'ticket', label: 'Cupón', icon: Ticket },
];

export const BusinessDesignerPanel: React.FC = () => {
  const {
    businesses,
    selectedBusiness,
    selectedBusinessId,
    setSelectedBusinessId,
    createBusiness,
    updateBusiness,
  } = useLoyalty();

  const [newBizName, setNewBizName] = useState('');
  const [newBizCategory, setNewBizCategory] = useState('Cafetería');
  const [newBizReward, setNewBizReward] = useState('1 bebida de especialidad gratis');
  const [newBizLogoUrl, setNewBizLogoUrl] = useState('');
  const [creating, setCreating] = useState(false);

  const [name, setName] = useState(selectedBusiness?.name || '');
  const [category, setCategory] = useState(selectedBusiness?.category || '');
  const [logoUrl, setLogoUrl] = useState(selectedBusiness?.logoUrl || '');
  const [cardColor, setCardColor] = useState(selectedBusiness?.cardColor || '#151515');
  const [textColor, setTextColor] = useState(selectedBusiness?.textColor || '#FFFFFF');
  const [stampColor, setStampColor] = useState(selectedBusiness?.stampColor || '#2F6BFF');
  const [stampIcon, setStampIcon] = useState<StampIconType>(
    selectedBusiness?.stampIcon || 'coffee'
  );
  const [totalStamps, setTotalStamps] = useState<number>(selectedBusiness?.totalStamps || 8);
  const [rewardTitle, setRewardTitle] = useState(selectedBusiness?.rewardTitle || '');
  const [referralBonusStamps, setReferralBonusStamps] = useState<number>(
    selectedBusiness?.referralBonusStamps ?? 1
  );
  const [avgTicketCard, setAvgTicketCard] = useState<number>(
    selectedBusiness?.avgTicketCard ?? 28000
  );
  const [avgTicketCasual, setAvgTicketCasual] = useState<number>(
    selectedBusiness?.avgTicketCasual ?? 18000
  );
  const [isPublished, setIsPublished] = useState<boolean>(
    selectedBusiness?.isPublished ?? true
  );
  const [previewFilled, setPreviewFilled] = useState(4);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selectedBusiness) return;
    setName(selectedBusiness.name);
    setCategory(selectedBusiness.category);
    setLogoUrl(selectedBusiness.logoUrl || '');
    setCardColor(selectedBusiness.cardColor);
    setTextColor(selectedBusiness.textColor);
    setStampColor(selectedBusiness.stampColor);
    setStampIcon(selectedBusiness.stampIcon);
    setTotalStamps(selectedBusiness.totalStamps);
    setRewardTitle(selectedBusiness.rewardTitle);
    setReferralBonusStamps(selectedBusiness.referralBonusStamps ?? 1);
    setAvgTicketCard(selectedBusiness.avgTicketCard ?? 28000);
    setAvgTicketCasual(selectedBusiness.avgTicketCasual ?? 18000);
    setIsPublished(selectedBusiness.isPublished);
    setPreviewFilled(Math.min(4, selectedBusiness.totalStamps));
  }, [selectedBusiness]);

  const handleCreateFirstBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBizName.trim()) return;
    setCreating(true);
    try {
      await createBusiness({
        name: newBizName,
        category: newBizCategory,
        monthlyFee: 119000,
        rewardTitle: newBizReward,
        logoUrl: newBizLogoUrl.trim() || undefined,
      });
    } finally {
      setCreating(false);
    }
  };

  if (!selectedBusiness) {
    return (
      <div className="mx-auto max-w-lg py-6">
        <div className="iris-hairline-shell rounded-xl">
          <Card className="iris-hairline-inner border-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Store className="h-5 w-5 text-[#7AA2FF]" />
                <span>Configura tu negocio</span>
              </CardTitle>
              <CardDescription>
                Tu cuenta se registró como Negocio. Registra tu local para activar automáticamente tu
                periodo de prueba gratuito de 7 días, diseñar tu tarjeta de sellos y generar tu QR.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleCreateFirstBusiness(e)} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="first-biz-name">Nombre de tu negocio</Label>
                  <Input
                    id="first-biz-name"
                    placeholder="Ej. Café Bruma"
                    value={newBizName}
                    onChange={(e) => setNewBizName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="first-biz-cat">Giro o categoría</Label>
                  <Input
                    id="first-biz-cat"
                    placeholder="Ej. Cafetería, Barbería, Panadería"
                    value={newBizCategory}
                    onChange={(e) => setNewBizCategory(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="first-biz-reward">Recompensa al llenar la tarjeta</Label>
                  <Input
                    id="first-biz-reward"
                    value={newBizReward}
                    onChange={(e) => setNewBizReward(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="first-biz-logo">Logo del negocio (PNG o JPG, opcional)</Label>
                  <LogoUploader
                    id="first-biz-logo"
                    value={newBizLogoUrl}
                    onChange={setNewBizLogoUrl}
                  />
                </div>
                <FancyButton type="submit" className="w-full" disabled={creating}>
                  <Plus className="h-4 w-4" />
                  <span>{creating ? 'Creando negocio...' : 'Crear mi negocio (7 días gratis)'}</span>
                </FancyButton>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const handleSave = async (publishOverride?: boolean) => {
    setSaving(true);
    const nextPublished = publishOverride !== undefined ? publishOverride : isPublished;
    if (publishOverride !== undefined) setIsPublished(publishOverride);
    try {
      await updateBusiness(selectedBusiness.id, {
        name: name.trim(),
        category: category.trim(),
        logoUrl: logoUrl.trim(),
        cardColor,
        textColor,
        stampColor,
        stampIcon,
        totalStamps: Number(totalStamps),
        rewardTitle: rewardTitle.trim(),
        referralBonusStamps: Math.max(0, Math.min(5, Number(referralBonusStamps) || 0)),
        avgTicketCard: Math.max(0, Number(avgTicketCard) || 0),
        avgTicketCasual: Math.max(0, Number(avgTicketCasual) || 0),
        isPublished: nextPublished,
      });
    } finally {
      setSaving(false);
    }
  };

  const qrLandingHref = `/?negocio=${encodeURIComponent(selectedBusiness.id)}`;
  const trialInfo = getBusinessTrialInfo(selectedBusiness);
  const formattedTrialEnd = trialInfo.endsAtDate
    ? new Intl.DateTimeFormat('es-CO', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(trialInfo.endsAtDate)
    : null;

  return (
    <div className="space-y-6">
      {trialInfo.isTrial && (
        <div
          className={
            trialInfo.isExpired
              ? 'flex items-start gap-3 rounded-xl border border-[#7C48F0]/40 bg-[#1B1528] px-4 py-3 text-sm text-[#E9D5FF]'
              : 'flex items-start gap-3 rounded-xl border border-[#2F6BFF]/35 bg-[#121829] px-4 py-3 text-sm text-[#DBEAFE]'
          }
        >
          {trialInfo.isExpired ? (
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#A78BFA]" />
          ) : (
            <Clock className="h-4 w-4 shrink-0 mt-0.5 text-[#7AA2FF]" />
          )}
          <div className="min-w-0">
            <p className="font-semibold text-white">
              {trialInfo.isExpired
                ? 'Tu periodo de prueba gratuito ha vencido'
                : `Periodo de prueba gratuito activo · Te quedan ${trialInfo.daysRemaining} día(s)`}
            </p>
            <p className="text-xs text-[#B8C2E0] mt-0.5">
              {trialInfo.isExpired
                ? 'Solicita al administrador que active tu plan mensual para volver a publicar tarjetas y asignar sellos en caja.'
                : `Prueba de ${selectedBusiness.trialDays} días${formattedTrialEnd ? ` vigente hasta el ${formattedTrialEnd}` : ''}.`}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#151515] p-4">
        <div className="flex items-center gap-3 min-w-0">
          <Label htmlFor="select-biz-context" className="shrink-0 text-[#8C8C8C]">
            Tu negocio
          </Label>
          {businesses.length > 1 ? (
            <select
              id="select-biz-context"
              value={selectedBusinessId}
              onChange={(e) => setSelectedBusinessId(e.target.value)}
              className="min-h-[38px] rounded-lg border border-white/10 bg-[#1A1A1E] px-3 py-1.5 text-sm font-medium text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6BFF]"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-sm font-semibold text-white truncate">
              {selectedBusiness.name}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleSave(false)}
            disabled={saving}
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Guardando...' : 'Guardar borrador'}</span>
          </Button>
          <FancyButton
            type="button"
            size="sm"
            onClick={() => void handleSave(true)}
            disabled={saving || trialInfo.isExpired}
          >
            <Globe className="h-3.5 w-3.5" />
            <span>{isPublished ? 'Actualizar y publicar' : 'Publicar tarjeta'}</span>
          </FancyButton>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Personalizar tarjeta de sellos</CardTitle>
              <CardDescription>
                Cada cambio se refleja en tiempo real en la vista previa antes de publicar.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="card-biz-name">Nombre del negocio</Label>
                  <Input
                    id="card-biz-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="card-biz-category">Subtítulo / Giro</Label>
                  <Input
                    id="card-biz-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="card-logo-url">Logo del negocio (PNG, JPG o URL)</Label>
                <LogoUploader id="card-logo-url" value={logoUrl} onChange={setLogoUrl} />
              </div>

              <div className="space-y-2">
                <Label>Paletas recomendadas</Label>
                <div className="flex flex-wrap gap-2">
                  {CARD_PALETTES.map((pal) => {
                    const active = pal.cardColor.toLowerCase() === cardColor.toLowerCase();
                    return (
                      <button
                        key={pal.name}
                        type="button"
                        onClick={() => {
                          setCardColor(pal.cardColor);
                          setTextColor(pal.textColor);
                          setStampColor(pal.stampColor);
                        }}
                        className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#1A1A1E] px-3 py-1.5 text-xs font-medium text-white hover:border-white/25 transition-colors cursor-pointer"
                      >
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-white/20"
                          style={{ backgroundColor: pal.cardColor }}
                        />
                        <span>{pal.name}</span>
                        {active && <Check className="h-3 w-3 text-[#7AA2FF]" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="color-card">Fondo tarjeta</Label>
                  <div className="flex items-center gap-2">
                    <input
                      id="color-card"
                      type="color"
                      value={cardColor}
                      onChange={(e) => setCardColor(e.target.value)}
                      className="h-10 w-12 rounded border border-white/10 cursor-pointer p-0.5 bg-[#1A1A1E]"
                    />
                    <span className="font-mono-tabular text-xs text-[#8C8C8C]">{cardColor}</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="color-text">Color texto</Label>
                  <div className="flex items-center gap-2">
                    <input
                      id="color-text"
                      type="color"
                      value={textColor}
                      onChange={(e) => setTextColor(e.target.value)}
                      className="h-10 w-12 rounded border border-white/10 cursor-pointer p-0.5 bg-[#1A1A1E]"
                    />
                    <span className="font-mono-tabular text-xs text-[#8C8C8C]">{textColor}</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="color-stamp">Color sello</Label>
                  <div className="flex items-center gap-2">
                    <input
                      id="color-stamp"
                      type="color"
                      value={stampColor}
                      onChange={(e) => setStampColor(e.target.value)}
                      className="h-10 w-12 rounded border border-white/10 cursor-pointer p-0.5 bg-[#1A1A1E]"
                    />
                    <span className="font-mono-tabular text-xs text-[#8C8C8C]">{stampColor}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Diseño del sello</Label>
                <div className="grid grid-cols-4 gap-2">
                  {STAMP_ICON_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = stampIcon === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStampIcon(opt.id)}
                        className={
                          active
                            ? 'flex items-center justify-center gap-1.5 rounded-lg border border-[#2F6BFF] bg-[#2F6BFF]/15 px-3 py-2.5 text-xs font-semibold text-white cursor-pointer'
                            : 'flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#1A1A1E] px-3 py-2.5 text-xs font-medium text-[#8C8C8C] hover:text-white hover:bg-[#222226] cursor-pointer'
                        }
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="total-stamps">Sellos para recompensa ({totalStamps})</Label>
                  <input
                    id="total-stamps"
                    type="range"
                    min={4}
                    max={12}
                    value={totalStamps}
                    onChange={(e) => setTotalStamps(Number(e.target.value))}
                    className="w-full accent-[#2F6BFF] mt-2"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="reward-title">Recompensa al llenar</Label>
                  <Input
                    id="reward-title"
                    value={rewardTitle}
                    onChange={(e) => setRewardTitle(e.target.value)}
                    placeholder="Ej. 1 café americano gratis"
                  />
                </div>
              </div>

              {/* Reglas de Referidos y Ticket Promedio */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-white/[0.08]">
                <div className="space-y-1.5">
                  <Label htmlFor="ref-bonus">Bono referido</Label>
                  <Input
                    id="ref-bonus"
                    type="number"
                    min={0}
                    max={5}
                    value={referralBonusStamps}
                    onChange={(e) => setReferralBonusStamps(Number(e.target.value))}
                    className="font-mono-tabular"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ticket-card">Ticket c/tarjeta (COP)</Label>
                  <Input
                    id="ticket-card"
                    type="number"
                    min={100}
                    step={500}
                    value={avgTicketCard}
                    onChange={(e) => setAvgTicketCard(Number(e.target.value))}
                    className="font-mono-tabular"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ticket-casual">Ticket ocasional (COP)</Label>
                  <Input
                    id="ticket-casual"
                    type="number"
                    min={100}
                    step={500}
                    value={avgTicketCasual}
                    onChange={(e) => setAvgTicketCasual(Number(e.target.value))}
                    className="font-mono-tabular"
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <div className="iris-hairline-shell rounded-xl">
            <Card className="iris-hairline-inner border-0">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle>Vista previa en tiempo real</CardTitle>
                  <a
                    href={qrLandingHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#7AA2FF] hover:text-white hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Abrir enlace QR</span>
                  </a>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <StampCardPreview
                  businessName={name}
                  category={category}
                  logoUrl={logoUrl}
                  cardColor={cardColor}
                  textColor={textColor}
                  stampColor={stampColor}
                  stampIcon={stampIcon}
                  totalStamps={totalStamps}
                  currentStamps={previewFilled}
                  rewardTitle={rewardTitle}
                  isPublished={isPublished}
                />

                <div className="flex items-center justify-between gap-3 text-xs text-[#8C8C8C] pt-1">
                  <span>Simular sellos obtenidos:</span>
                  <input
                    type="range"
                    min={0}
                    max={totalStamps}
                    value={Math.min(previewFilled, totalStamps)}
                    onChange={(e) => setPreviewFilled(Number(e.target.value))}
                    aria-label="Simular cantidad de sellos"
                    className="w-36 accent-[#2F6BFF]"
                  />
                  <span className="font-mono-tabular font-semibold text-white">
                    {Math.min(previewFilled, totalStamps)}/{totalStamps}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle>QR único del negocio</CardTitle>
              <CardDescription>
                Cuando tus clientes lo escaneen, registrarán su nombre y teléfono para guardar su
                tarjeta directamente en su Wallet.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <QRDownloadButton
                businessId={selectedBusiness.id}
                businessName={name || selectedBusiness.name}
                cardColor={cardColor}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};
