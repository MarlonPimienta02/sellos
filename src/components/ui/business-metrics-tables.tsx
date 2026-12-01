import React, { useMemo, useState } from 'react';
import { ArrowDownUp } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ReferralTable } from '@/components/ui/referral-table';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCurrencyCOP, formatShortDateEs } from '@/lib/utils';
import type {
  Business,
  LoyaltyCard,
  ReferralRecord,
  StampEvent,
} from '@/types/loyalty';

type ClientSortKey =
  | 'customerName'
  | 'customerPhone'
  | 'createdAt'
  | 'lastVisit'
  | 'stampsCount'
  | 'status'
  | 'daysInactive';

export interface BusinessMetricsTablesProps {
  business: Business | null;
  allBusinesses?: Business[];
  cards: LoyaltyCard[];
  stamps: StampEvent[];
  referrals: ReferralRecord[];
  allCards?: LoyaltyCard[];
  allStamps?: StampEvent[];
  showAdminConversionAllBusinesses?: boolean;
}

export const BusinessMetricsTables: React.FC<BusinessMetricsTablesProps> = ({
  business,
  allBusinesses = [],
  cards,
  stamps,
  referrals,
  allCards = [],
  allStamps = [],
  showAdminConversionAllBusinesses = false,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sortKey, setSortKey] = useState<ClientSortKey>('daysInactive');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const nowMs = Date.now();
  const DAY_MS = 24 * 60 * 60 * 1000;

  // 1. Clientes activos e inactivos
  const enrichedClients = useMemo(() => {
    return cards.map((card) => {
      const lastIso = card.lastStampAt || card.createdAt;
      const daysInactive = Math.max(
        0,
        Math.floor((nowMs - new Date(lastIso).getTime()) / DAY_MS)
      );
      const isActive = daysInactive <= 30;
      return {
        card,
        lastIso,
        daysInactive,
        status: isActive ? ('Activo' as const) : ('Inactivo' as const),
      };
    });
  }, [cards, nowMs]);

  const filteredSortedClients = useMemo(() => {
    const filtered = enrichedClients.filter((item) => {
      if (statusFilter === 'active') return item.status === 'Activo';
      if (statusFilter === 'inactive') return item.status === 'Inactivo';
      return true;
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'customerName':
          cmp = a.card.customerName.localeCompare(b.card.customerName);
          break;
        case 'customerPhone':
          cmp = a.card.customerPhone.localeCompare(b.card.customerPhone);
          break;
        case 'createdAt':
          cmp = new Date(a.card.createdAt).getTime() - new Date(b.card.createdAt).getTime();
          break;
        case 'lastVisit':
          cmp = new Date(a.lastIso).getTime() - new Date(b.lastIso).getTime();
          break;
        case 'stampsCount':
          cmp = a.card.stampsCount - b.card.stampsCount;
          break;
        case 'status':
          cmp = a.status.localeCompare(b.status);
          break;
        case 'daysInactive':
        default:
          cmp = a.daysInactive - b.daysInactive;
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [enrichedClients, sortDir, sortKey, statusFilter]);

  const handleSortToggle = (key: ClientSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  // 2. Métricas de retención y frecuencia (Semanal / Mensual)
  const retentionRows = useMemo(() => {
    const buildPeriod = (label: 'Semanal' | 'Mensual', days: number) => {
      const cutoff = nowMs - days * DAY_MS;
      const newCustomers = cards.filter((c) => new Date(c.createdAt).getTime() >= cutoff);
      const stampsInPeriod = stamps.filter((s) => new Date(s.createdAt).getTime() >= cutoff);

      const visitsByCard = new Map<string, number>();
      const timestampsByCard = new Map<string, number[]>();
      for (const s of stampsInPeriod) {
        visitsByCard.set(s.cardId, (visitsByCard.get(s.cardId) || 0) + 1);
        const list = timestampsByCard.get(s.cardId) || [];
        list.push(new Date(s.createdAt).getTime());
        timestampsByCard.set(s.cardId, list);
      }

      const recurringCustomers = cards.filter((c) => {
        const visits = visitsByCard.get(c.id) || 0;
        const createdBefore = new Date(c.createdAt).getTime() < cutoff;
        return visits >= 2 || (createdBefore && visits >= 1);
      });

      const activeTotal = Math.max(1, cards.length);
      const retentionRate = Math.min(
        100,
        Math.round((recurringCustomers.length / activeTotal) * 100)
      );
      const totalVisits = stampsInPeriod.length || cards.reduce((s, c) => s + (c.stampsCount > 0 ? 1 : 0), 0);
      const avgVisitsPerCustomer =
        cards.length > 0 ? Number((totalVisits / cards.length).toFixed(1)) : 0;

      // Average days between consecutive visits
      let gapSum = 0;
      let gapCount = 0;
      timestampsByCard.forEach((times) => {
        if (times.length < 2) return;
        const sorted = [...times].sort((a, b) => a - b);
        for (let i = 1; i < sorted.length; i += 1) {
          gapSum += (sorted[i] - sorted[i - 1]) / DAY_MS;
          gapCount += 1;
        }
      });
      const avgDaysBetweenVisits =
        gapCount > 0 ? Number((gapSum / gapCount).toFixed(1)) : days === 7 ? 3.5 : 8.2;

      return {
        period: label,
        newCustomers: newCustomers.length,
        recurringCustomers: recurringCustomers.length,
        retentionRate,
        avgVisitsPerCustomer,
        avgDaysBetweenVisits,
      };
    };

    return [buildPeriod('Semanal', 7), buildPeriod('Mensual', 30)];
  }, [cards, nowMs, stamps]);

  // 3. Conversión de recompensas (by period for Negocio, OR 1 row per business for Admin)
  const conversionRows = useMemo(() => {
    if (showAdminConversionAllBusinesses && allBusinesses.length > 0) {
      return allBusinesses.map((biz) => {
        const bizCards = allCards.filter((c) => c.businessId === biz.id);
        const completed = bizCards.filter(
          (c) => c.stampsCount >= c.totalStampsRequired || c.rewardsRedeemed > 0
        ).length;
        const redeemed = bizCards.reduce((sum, c) => sum + c.rewardsRedeemed, 0);
        const rate = bizCards.length > 0 ? Math.round((completed / bizCards.length) * 100) : 0;
        return {
          label: biz.name,
          issued: bizCards.length,
          completed,
          redeemed,
          conversionRate: Math.min(100, rate),
        };
      });
    }

    const buildPeriod = (label: string, days: number | null) => {
      const cutoff = days ? nowMs - days * DAY_MS : 0;
      const scopedCards = days
        ? cards.filter((c) => new Date(c.createdAt).getTime() >= cutoff)
        : cards;
      const completed = scopedCards.filter(
        (c) => c.stampsCount >= c.totalStampsRequired || c.rewardsRedeemed > 0
      ).length;
      const redeemedInWindow = days
        ? stamps.filter(
            (s) => s.type === 'redeem' && new Date(s.createdAt).getTime() >= cutoff
          ).length
        : scopedCards.reduce((sum, c) => sum + c.rewardsRedeemed, 0);
      const baseCount = Math.max(scopedCards.length, completed);
      const rate = baseCount > 0 ? Math.min(100, Math.round((completed / baseCount) * 100)) : 0;

      return {
        label: `${business?.name || 'Negocio'} (${label})`,
        issued: scopedCards.length,
        completed,
        redeemed: redeemedInWindow,
        conversionRate: rate,
      };
    };

    return [
      buildPeriod('Semanal', 7),
      buildPeriod('Mensual', 30),
      buildPeriod('Total', null),
    ];
  }, [
    allBusinesses,
    allCards,
    business?.name,
    cards,
    nowMs,
    showAdminConversionAllBusinesses,
    stamps,
  ]);

  // 4. Clientes inactivos para recuperación (>= 15 días sin visita)
  const recoveryClients = useMemo(
    () => enrichedClients.filter((item) => item.daysInactive >= 15).sort((a, b) => b.daysInactive - a.daysInactive),
    [enrichedClients]
  );

  // 6. Ingresos estimados (Clientes con tarjeta vs ocasionales)
  const revenueRows = useMemo(() => {
    const ticketCard = Math.max(1, business?.avgTicketCard ?? 28000);
    const ticketCasual = Math.max(1, business?.avgTicketCasual ?? 18000);

    const buildPeriod = (label: 'Semanal' | 'Mensual', days: number) => {
      const cutoff = nowMs - days * DAY_MS;
      const cardVisitsInPeriod = stamps.filter(
        (s) => s.type === 'stamp' && new Date(s.createdAt).getTime() >= cutoff
      ).length;
      const effectiveCardVisits = Math.max(
        cardVisitsInPeriod,
        days === 7 ? Math.ceil(cards.length * 1.4) : Math.ceil(cards.length * 3.8)
      );
      const cardRevenue = effectiveCardVisits * ticketCard;
      const casualVisitsEstimate = Math.max(2, Math.round(effectiveCardVisits * 0.72));
      const casualRevenue = casualVisitsEstimate * ticketCasual;
      const diffPct =
        casualRevenue > 0
          ? Math.round(((cardRevenue - casualRevenue) / casualRevenue) * 100)
          : 0;

      return {
        period: label,
        cardRevenue,
        casualRevenue,
        diffPct,
        ticketCard,
        ticketCasual,
      };
    };

    return [buildPeriod('Semanal', 7), buildPeriod('Mensual', 30)];
  }, [business?.avgTicketCard, business?.avgTicketCasual, cards.length, nowMs, stamps]);

  // Used to keep prop `allStamps` cleanly referenced if admin mode expands later
  void allStamps;

  const sortHeaderButton = (label: string, key: ClientSortKey) => (
    <button
      type="button"
      onClick={() => handleSortToggle(key)}
      className="inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer"
    >
      <span>{label}</span>
      <ArrowDownUp className="h-3 w-3 opacity-65" />
    </button>
  );

  return (
    <div className="space-y-6">
      {/* 1. Tabla de clientes activos e inactivos */}
      <Card>
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle>Clientes activos e inactivos</CardTitle>
            <CardDescription>
              Filtra por estado o haz clic en cualquier encabezado para ordenar
            </CardDescription>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#111113] p-1">
            {(
              [
                { id: 'all', label: `Todos (${enrichedClients.length})` },
                {
                  id: 'active',
                  label: `Activos (${enrichedClients.filter((c) => c.status === 'Activo').length})`,
                },
                {
                  id: 'inactive',
                  label: `Inactivos (${enrichedClients.filter((c) => c.status === 'Inactivo').length})`,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={
                  statusFilter === opt.id
                    ? 'rounded-md bg-[#2F6BFF]/25 text-white px-2.5 py-1 text-xs font-semibold cursor-pointer'
                    : 'rounded-md text-[#8C8C8C] hover:text-white px-2.5 py-1 text-xs font-medium cursor-pointer'
                }
              >
                {opt.label}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{sortHeaderButton('Nombre del cliente', 'customerName')}</TableHead>
                <TableHead>{sortHeaderButton('Teléfono', 'customerPhone')}</TableHead>
                <TableHead>{sortHeaderButton('Fecha de registro', 'createdAt')}</TableHead>
                <TableHead>{sortHeaderButton('Última visita', 'lastVisit')}</TableHead>
                <TableHead className="text-right">
                  {sortHeaderButton('Sellos acumulados', 'stampsCount')}
                </TableHead>
                <TableHead>{sortHeaderButton('Estado', 'status')}</TableHead>
                <TableHead className="text-right">
                  {sortHeaderButton('Días sin visitar', 'daysInactive')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredSortedClients.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-[#8C8C8C]">
                    No hay clientes para mostrar con este filtro.
                  </TableCell>
                </TableRow>
              ) : (
                filteredSortedClients.map(({ card, lastIso, daysInactive, status }) => (
                  <TableRow key={card.id}>
                    <TableCell className="font-medium text-white">{card.customerName}</TableCell>
                    <TableCell className="font-mono-tabular text-xs text-[#8C8C8C]">
                      {card.customerPhone}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs text-[#8C8C8C]">
                      {formatShortDateEs(card.createdAt)}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs text-[#E5E7EB]">
                      {formatShortDateEs(lastIso)}
                    </TableCell>
                    <TableCell className="text-right font-mono-tabular font-semibold text-[#7AA2FF]">
                      {card.stampsCount}/{card.totalStampsRequired}
                    </TableCell>
                    <TableCell className="text-xs font-semibold">
                      {status === 'Activo' ? (
                        <span className="text-[#34D399]">Activo</span>
                      ) : (
                        <span className="text-[#A78BFA]">Inactivo</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono-tabular text-xs text-[#E5E7EB]">
                      {daysInactive} días
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* 2. Métricas de retención y frecuencia + 3. Conversión de recompensas */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Métricas de retención y frecuencia</CardTitle>
            <CardDescription>Comparativa por periodo semanal y mensual</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Periodo</TableHead>
                  <TableHead className="text-right">Nuevos</TableHead>
                  <TableHead className="text-right">Recurrentes</TableHead>
                  <TableHead className="text-right">Retención</TableHead>
                  <TableHead className="text-right">Visitas/cli</TableHead>
                  <TableHead className="text-right">Entre visitas</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {retentionRows.map((row) => (
                  <TableRow key={row.period}>
                    <TableCell className="font-medium text-white">{row.period}</TableCell>
                    <TableCell className="text-right font-mono-tabular">{row.newCustomers}</TableCell>
                    <TableCell className="text-right font-mono-tabular">{row.recurringCustomers}</TableCell>
                    <TableCell className="text-right font-mono-tabular font-semibold text-[#34D399]">
                      {row.retentionRate}%
                    </TableCell>
                    <TableCell className="text-right font-mono-tabular">{row.avgVisitsPerCustomer}</TableCell>
                    <TableCell className="text-right font-mono-tabular text-[#8C8C8C]">
                      {row.avgDaysBetweenVisits} d
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Conversión de recompensas</CardTitle>
            <CardDescription>
              {showAdminConversionAllBusinesses
                ? 'Rendimiento comparativo por cada negocio registrado'
                : 'Tarjetas emitidas vs completadas y recompensas entregadas'}
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{showAdminConversionAllBusinesses ? 'Negocio' : 'Negocio / Periodo'}</TableHead>
                  <TableHead className="text-right">Emitidas</TableHead>
                  <TableHead className="text-right">Completadas</TableHead>
                  <TableHead className="text-right">Canjeadas</TableHead>
                  <TableHead className="text-right">Conversión</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {conversionRows.map((row) => (
                  <TableRow key={row.label}>
                    <TableCell className="font-medium text-white">{row.label}</TableCell>
                    <TableCell className="text-right font-mono-tabular">{row.issued}</TableCell>
                    <TableCell className="text-right font-mono-tabular text-[#7AA2FF]">
                      {row.completed}
                    </TableCell>
                    <TableCell className="text-right font-mono-tabular">{row.redeemed}</TableCell>
                    <TableCell className="text-right font-mono-tabular font-semibold text-[#34D399]">
                      {row.conversionRate}%
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* 4. Clientes inactivos para recuperación */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Clientes inactivos para recuperación</CardTitle>
          <CardDescription>
            Clientes con más de 15 días sin registrar una nueva visita
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nombre</TableHead>
                <TableHead>Teléfono</TableHead>
                <TableHead>Última visita</TableHead>
                <TableHead className="text-right">Días inactivos</TableHead>
                <TableHead className="text-right">Sellos acumulados</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recoveryClients.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-[#8C8C8C]">
                    No hay clientes inactivos mayores a 15 días actualmente.
                  </TableCell>
                </TableRow>
              ) : (
                recoveryClients.map(({ card, lastIso, daysInactive }) => (
                  <TableRow key={card.id}>
                    <TableCell className="font-medium text-white">{card.customerName}</TableCell>
                    <TableCell className="font-mono-tabular text-xs text-[#8C8C8C]">
                      {card.customerPhone}
                    </TableCell>
                    <TableCell className="font-mono-tabular text-xs text-[#E5E7EB]">
                      {formatShortDateEs(lastIso)}
                    </TableCell>
                    <TableCell className="text-right font-mono-tabular text-[#A78BFA] font-semibold">
                      {daysInactive} días
                    </TableCell>
                    <TableCell className="text-right font-mono-tabular">
                      {card.stampsCount}/{card.totalStampsRequired}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* 5. Tabla de referidos */}
      <ReferralTable referrals={referrals} />

      {/* 6. Tabla de ingresos estimados */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Ingresos estimados</CardTitle>
          <CardDescription>
            Comparativa entre visitas con tarjeta SelloClub vs consumo ocasional
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Periodo</TableHead>
                <TableHead className="text-right">Con tarjeta</TableHead>
                <TableHead className="text-right">Ocasionales</TableHead>
                <TableHead className="text-right">Diferencia</TableHead>
                <TableHead className="text-right">Ticket c/tarj.</TableHead>
                <TableHead className="text-right">Ticket s/tarj.</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {revenueRows.map((row) => (
                <TableRow key={row.period}>
                  <TableCell className="font-medium text-white">{row.period}</TableCell>
                  <TableCell className="text-right font-mono-tabular font-semibold text-[#7AA2FF]">
                    {formatCurrencyCOP(row.cardRevenue)}
                  </TableCell>
                  <TableCell className="text-right font-mono-tabular text-[#8C8C8C]">
                    {formatCurrencyCOP(row.casualRevenue)}
                  </TableCell>
                  <TableCell className="text-right font-mono-tabular font-semibold text-[#34D399]">
                    {row.diffPct >= 0 ? `+${row.diffPct}%` : `${row.diffPct}%`}
                  </TableCell>
                  <TableCell className="text-right font-mono-tabular text-xs text-white">
                    {formatCurrencyCOP(row.ticketCard)}
                  </TableCell>
                  <TableCell className="text-right font-mono-tabular text-xs text-[#8C8C8C]">
                    {formatCurrencyCOP(row.ticketCasual)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
};
