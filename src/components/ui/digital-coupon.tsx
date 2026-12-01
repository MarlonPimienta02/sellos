import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, CheckCircle2, Copy, Gift, Ticket } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { formatShortDateEs } from '@/lib/utils';
import type { RewardCoupon } from '@/types/loyalty';

export interface DigitalCouponProps {
  coupon: RewardCoupon;
  businessName: string;
}

export const DigitalCoupon: React.FC<DigitalCouponProps> = ({ coupon, businessName }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(coupon.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard rejection
    }
  };

  const isUsed = coupon.status === 'used';

  return (
    <div className="iris-hairline-shell rounded-xl">
      <Card className="iris-hairline-inner border-0">
        <CardContent className="p-5 flex flex-col sm:flex-row items-center gap-5">
          {!isUsed ? (
            <div className="rounded-xl bg-white p-3 shrink-0 shadow-[0_0_24px_rgba(47,107,255,0.2)]">
              <QRCodeSVG value={`CUP|${coupon.code}`} size={116} level="M" fgColor="#0E0E0E" />
            </div>
          ) : (
            <div className="h-24 w-24 rounded-xl bg-[#1A1A1E] border border-white/10 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-9 w-9 text-[#34D399]" />
            </div>
          )}

          <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
            <div className="flex items-center justify-center sm:justify-start gap-2 text-xs font-semibold">
              {isUsed ? (
                <span className="text-[#34D399]">Cupón utilizado · {formatShortDateEs(coupon.redeemedAt)}</span>
              ) : (
                <span className="text-[#7AA2FF] flex items-center gap-1.5">
                  <Gift className="h-3.5 w-3.5" />
                  <span>Cupón digital activo · Listo para canje</span>
                </span>
              )}
            </div>

            <h3 className="font-display text-base font-bold text-white truncate">
              {coupon.rewardTitle}
            </h3>
            <p className="text-xs text-[#8C8C8C]">
              {isUsed
                ? `Recompensa entregada en ${businessName}.`
                : `Presenta este código en caja de ${businessName} para validar tu recompensa.`}
            </p>

            <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
              <div className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#111113] px-3 py-2 font-mono-tabular text-sm font-bold tracking-wider text-white">
                <Ticket className="h-4 w-4 text-[#A78BFA]" />
                <span>{coupon.code}</span>
              </div>
              {!isUsed && (
                <Button type="button" size="sm" variant="outline" onClick={() => void handleCopy()}>
                  {copied ? <Check className="h-3.5 w-3.5 text-[#34D399]" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Copiado' : 'Copiar código'}</span>
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
