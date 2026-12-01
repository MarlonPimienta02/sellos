import React, { useEffect, useState } from 'react';
import {
  Award,
  Coffee,
  Croissant,
  Gift,
  Heart,
  Leaf,
  Sparkles,
  Star,
  Ticket,
} from 'lucide-react';
import { cn, sanitizeImageUrl } from '@/lib/utils';
import type { StampIconType } from '@/types/loyalty';

export interface StampCardPreviewProps {
  businessName: string;
  category?: string;
  logoUrl?: string;
  cardColor: string;
  textColor: string;
  stampColor: string;
  stampIcon: StampIconType;
  totalStamps: number;
  currentStamps?: number;
  rewardTitle: string;
  customerName?: string;
  isPublished?: boolean;
  className?: string;
}

const STAMP_ICONS: Record<StampIconType, React.ComponentType<{ className?: string }>> = {
  coffee: Coffee,
  star: Star,
  heart: Heart,
  award: Award,
  croissant: Croissant,
  leaf: Leaf,
  sparkles: Sparkles,
  ticket: Ticket,
};

export const StampCardPreview: React.FC<StampCardPreviewProps> = ({
  businessName,
  category,
  logoUrl,
  cardColor,
  textColor,
  stampColor,
  stampIcon,
  totalStamps,
  currentStamps = 0,
  rewardTitle,
  customerName,
  isPublished = true,
  className,
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [logoUrl]);

  const safeLogo = !imgError ? sanitizeImageUrl(logoUrl) : undefined;
  const StampIconComponent = STAMP_ICONS[stampIcon] || Coffee;
  const clampedTotal = Math.max(3, Math.min(20, totalStamps || 8));
  const clampedCurrent = Math.max(0, Math.min(clampedTotal, currentStamps));
  const remaining = Math.max(0, clampedTotal - clampedCurrent);
  const columnsClass =
    clampedTotal <= 6
      ? 'grid-cols-3'
      : clampedTotal <= 8
        ? 'grid-cols-4'
        : 'grid-cols-5';

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl p-6 ring-1 ring-white/10 shadow-lg transition-colors duration-200',
        className
      )}
      style={{
        backgroundColor: cardColor,
        color: textColor,
      }}
    >
      {/* Top Row: Logo + Business Title + Progress Counter */}
      <div className="flex items-start justify-between gap-4 mb-5">
        <div className="flex items-center gap-3 min-w-0">
          {safeLogo ? (
            <img
              src={safeLogo}
              alt={`Logo de ${businessName}`}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="h-12 w-12 rounded-xl object-cover bg-white/10 shrink-0"
            />
          ) : (
            <div
              className="h-12 w-12 rounded-xl flex items-center justify-center font-display text-lg font-bold shrink-0"
              style={{
                backgroundColor: `${stampColor}25`,
                color: stampColor,
              }}
            >
              {(businessName || 'S').slice(0, 2).toUpperCase()}
            </div>
          )}

          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold leading-snug truncate">
              {businessName || 'Nombre de tu negocio'}
            </h3>
            <p className="text-xs opacity-75 truncate">
              {category || 'Programa de clientes frecuentes'}
              {!isPublished && ' · Borrador'}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="font-mono-tabular text-lg font-semibold leading-none">
            {clampedCurrent}/{clampedTotal}
          </div>
          <p className="text-[11px] opacity-70 mt-1">sellos</p>
        </div>
      </div>

      {/* Stamp Grid */}
      <div className={cn('grid gap-2.5 my-5', columnsClass)}>
        {Array.from({ length: clampedTotal }).map((_, idx) => {
          const isFilled = idx < clampedCurrent;
          return (
            <div
              key={idx}
              className={cn(
                'aspect-square rounded-xl flex items-center justify-center transition-transform duration-200',
                isFilled ? 'scale-100' : 'opacity-40'
              )}
              style={{
                backgroundColor: isFilled ? stampColor : 'rgba(255,255,255,0.08)',
                border: isFilled ? 'none' : `1.5px dashed ${textColor}55`,
                color: isFilled ? cardColor : textColor,
              }}
              aria-label={isFilled ? `Sello ${idx + 1} obtenido` : `Sello ${idx + 1} pendiente`}
            >
              <StampIconComponent className="h-5 w-5" />
            </div>
          );
        })}
      </div>

      {/* Bottom Row: Reward + Customer Info */}
      <div
        className="pt-4 mt-4 flex items-center justify-between gap-3 text-xs"
        style={{ borderTop: `1px solid ${textColor}22` }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Gift className="h-4 w-4 shrink-0" style={{ color: stampColor }} />
          <span className="font-medium truncate">
            {rewardTitle || 'Recompensa al completar'}
          </span>
        </div>

        <span className="opacity-80 shrink-0 whitespace-nowrap font-medium">
          {customerName
            ? remaining === 0
              ? `${customerName} · ¡Lista!`
              : `${customerName} · Faltan ${remaining}`
            : `Faltan ${remaining}`}
        </span>
      </div>
    </div>
  );
};
