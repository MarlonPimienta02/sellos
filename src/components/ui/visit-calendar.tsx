import React, { useMemo, useState } from 'react';
import { CalendarDays, UserCheck } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatShortDateEs } from '@/lib/utils';
import type { LoyaltyCard, StampEvent } from '@/types/loyalty';

export interface VisitCalendarProps {
  cards: LoyaltyCard[];
  stamps: StampEvent[];
}

export const VisitCalendar: React.FC<VisitCalendarProps> = ({ cards, stamps }) => {
  const [selectedCardId, setSelectedCardId] = useState<string>('ALL');

  const today = new Date();
  const days28 = useMemo(() => {
    const out: { isoDay: string; label: string; weekday: string }[] = [];
    for (let i = 27; i >= 0; i -= 1) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const isoDay = d.toISOString().slice(0, 10);
      out.push({
        isoDay,
        label: String(d.getDate()).padStart(2, '0'),
        weekday: new Intl.DateTimeFormat('es-CO', { weekday: 'short' }).format(d),
      });
    }
    return out;
  }, [today.toDateString()]);

  const filteredStamps = useMemo(() => {
    if (selectedCardId === 'ALL') return stamps;
    return stamps.filter((s) => s.cardId === selectedCardId);
  }, [selectedCardId, stamps]);

  const countsByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of filteredStamps) {
      const day = ev.createdAt.slice(0, 10);
      map.set(day, (map.get(day) || 0) + 1);
    }
    return map;
  }, [filteredStamps]);

  const customerCadence = useMemo(() => {
    const now = Date.now();
    return cards
      .map((card) => {
        const cardEvents = stamps
          .filter((s) => s.cardId === card.id)
          .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        const visitCount = cardEvents.length || Math.max(1, card.stampsCount);
        const lastIso = card.lastStampAt || card.createdAt;
        const daysSince = Math.max(
          0,
          Math.floor((now - new Date(lastIso).getTime()) / (24 * 60 * 60 * 1000))
        );
        let segment: 'Fiel' | 'Frecuente' | 'Esporádico' | 'Inactivo' = 'Esporádico';
        if (daysSince > 30) segment = 'Inactivo';
        else if (visitCount >= 5 && daysSince <= 10) segment = 'Fiel';
        else if (visitCount >= 3 && daysSince <= 18) segment = 'Frecuente';

        return { card, visitCount, daysSince, segment, lastIso };
      })
      .sort((a, b) => b.visitCount - a.visitCount);
  }, [cards, stamps]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <Card className="lg:col-span-7">
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-[#7AA2FF]" />
              <span>Calendario de visitas (últimos 28 días)</span>
            </CardTitle>
            <CardDescription>
              Frecuencia diaria de sellos para detectar patrones de asistencia
            </CardDescription>
          </div>
          <select
            value={selectedCardId}
            onChange={(e) => setSelectedCardId(e.target.value)}
            aria-label="Filtrar calendario por cliente"
            className="h-9 rounded-lg border border-white/10 bg-[#1A1A1E] px-2.5 text-xs text-white"
          >
            <option value="ALL">Todos los clientes</option>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.customerName}
              </option>
            ))}
          </select>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-7 gap-2">
            {days28.map((day) => {
              const count = countsByDay.get(day.isoDay) || 0;
              const intensityClass =
                count === 0
                  ? 'bg-[#17171A] border-white/[0.06] text-[#6E6E6E]'
                  : count === 1
                    ? 'bg-[#1D2D5A] border-[#2F6BFF]/40 text-white'
                    : count === 2
                      ? 'bg-[#264294] border-[#2F6BFF]/70 text-white'
                      : 'bg-gradient-to-br from-[#2F6BFF] to-[#5A4CF5] border-white/25 text-white';

              return (
                <div
                  key={day.isoDay}
                  title={`${day.isoDay}: ${count} visita(s)`}
                  className={`rounded-xl border p-2 flex flex-col items-center justify-between min-h-[64px] transition-colors ${intensityClass}`}
                >
                  <span className="text-[10px] uppercase opacity-75">{day.weekday}</span>
                  <span className="font-mono-tabular text-xs font-semibold">{day.label}</span>
                  <span className="font-mono-tabular text-[10px] opacity-90">
                    {count > 0 ? `${count} vis` : '·'}
                  </span>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-5">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-[#A78BFA]" />
            <span>Frecuencia por cliente</span>
          </CardTitle>
          <CardDescription>
            Clasificación automática entre clientes fieles y esporádicos
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 max-h-[340px] overflow-y-auto">
          {customerCadence.length === 0 ? (
            <p className="text-xs text-[#8C8C8C] py-6 text-center">
              Sin historial de visitas todavía.
            </p>
          ) : (
            customerCadence.map(({ card, visitCount, daysSince, segment, lastIso }) => (
              <button
                key={card.id}
                type="button"
                onClick={() =>
                  setSelectedCardId((prev) => (prev === card.id ? 'ALL' : card.id))
                }
                className={
                  selectedCardId === card.id
                    ? 'w-full text-left rounded-xl border border-[#2F6BFF] bg-[#151A2C] p-3 flex items-center justify-between gap-3 cursor-pointer'
                    : 'w-full text-left rounded-xl border border-white/[0.08] bg-[#1A1A1E] p-3 flex items-center justify-between gap-3 hover:border-white/20 cursor-pointer'
                }
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">{card.customerName}</p>
                  <p className="text-[11px] text-[#8C8C8C] font-mono-tabular mt-0.5">
                    {visitCount} visitas · Última: {formatShortDateEs(lastIso)} ({daysSince}d)
                  </p>
                </div>
                <span
                  className={
                    segment === 'Fiel'
                      ? 'text-xs font-semibold text-[#34D399] shrink-0'
                      : segment === 'Frecuente'
                        ? 'text-xs font-semibold text-[#7AA2FF] shrink-0'
                        : segment === 'Inactivo'
                          ? 'text-xs font-semibold text-[#C4B5FD] shrink-0'
                          : 'text-xs font-semibold text-[#A78BFA] shrink-0'
                  }
                >
                  {segment}
                </span>
              </button>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
};
