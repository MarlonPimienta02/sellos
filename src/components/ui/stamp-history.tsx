import React from 'react';
import { Clock, Gift, Stamp, UserPlus } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDateTimeEs } from '@/lib/utils';
import type { StampEvent } from '@/types/loyalty';

export interface StampHistoryProps {
  events: StampEvent[];
  businessName?: string;
}

function getSourceMeta(ev: StampEvent) {
  if (ev.type === 'redeem' || ev.source === 'redeem') {
    return { label: 'Canje de recompensa', color: 'text-[#A78BFA]', icon: Gift };
  }
  if (ev.source === 'referral') {
    return { label: 'Bono por referido', color: 'text-[#34D399]', icon: UserPlus };
  }
  return { label: 'Visita registrada', color: 'text-[#7AA2FF]', icon: Stamp };
}

export const StampHistory: React.FC<StampHistoryProps> = ({ events, businessName }) => {
  const sorted = [...events].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Clock className="h-4 w-4 text-[#7AA2FF]" />
          <span>Historial de sellos</span>
        </CardTitle>
        <CardDescription>
          {businessName
            ? `Movimientos cronológicos en ${businessName}`
            : 'Registro con fecha y hora de cada sello y canje'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {sorted.length === 0 ? (
          <p className="text-xs text-[#8C8C8C] py-4 text-center">
            Aún no hay sellos registrados. Presenta tu QR en caja para sumar tu primera visita.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {sorted.map((ev) => {
              const meta = getSourceMeta(ev);
              const Icon = meta.icon;
              return (
                <div key={ev.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-7 w-7 rounded-lg bg-[#1A1A1E] border border-white/[0.08] flex items-center justify-center shrink-0">
                      <Icon className={`h-3.5 w-3.5 ${meta.color}`} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {meta.label}
                      </p>
                      <p className="text-[11px] text-[#8C8C8C] truncate">
                        {ev.note ? `${ev.note} · ` : ''}
                        <span className="font-mono-tabular">{formatDateTimeEs(ev.createdAt)}</span>
                      </p>
                    </div>
                  </div>
                  <span className={`font-mono-tabular text-xs font-semibold shrink-0 ${meta.color}`}>
                    {ev.type === 'redeem' ? 'Canjeado' : '+1 Sello'}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
