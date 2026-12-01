import React, { useMemo } from 'react';
import { Building2, DollarSign, UserPlus, Users } from 'lucide-react';
import { getBusinessTrialInfo, useLoyalty } from '@/context/LoyaltyContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { OperationsOverview } from '@/components/ui/operations-overview';
import { ReferralTable } from '@/components/ui/referral-table';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { SAMPLE_CARDS, SAMPLE_REFERRALS, SAMPLE_STAMPS } from '@/lib/seed-data';
import { formatCurrencyCOP } from '@/lib/utils';
import type { AdminGlobalMetrics, Business } from '@/types/loyalty';

export interface AdminMetricsProps {
  metrics: AdminGlobalMetrics;
  businesses: Business[];
}

export const AdminMetrics: React.FC<AdminMetricsProps> = ({ metrics, businesses }) => {
  const { allBusinessCards, allBusinessStamps, referrals, notify } = useLoyalty();

  const effectiveCards = allBusinessCards.length > 0 ? allBusinessCards : SAMPLE_CARDS;
  const effectiveStamps = allBusinessStamps.length > 0 ? allBusinessStamps : SAMPLE_STAMPS;
  const effectiveReferrals = referrals.length > 0 ? referrals : SAMPLE_REFERRALS;

  const conversionByBusiness = useMemo(() => {
    return businesses.map((biz) => {
      const bizCards = effectiveCards.filter((c) => c.businessId === biz.id);
      const completed = bizCards.filter(
        (c) => c.stampsCount >= c.totalStampsRequired || c.rewardsRedeemed > 0
      ).length;
      const redeemed = bizCards.reduce((sum, c) => sum + c.rewardsRedeemed, 0);
      const rate =
        bizCards.length > 0 ? Math.min(100, Math.round((completed / bizCards.length) * 100)) : 0;
      return {
        id: biz.id,
        name: biz.name,
        issued: bizCards.length,
        completed,
        redeemed,
        rate,
      };
    });
  }, [businesses, effectiveCards]);

  const kpis = [
    {
      label: 'Negocios contratados',
      value: String(metrics.activeBusinessesCount),
      sub: `${metrics.trialBusinessesCount} en prueba · ${metrics.totalBusinessesCount} totales`,
      icon: Building2,
      tint: 'text-emerald-400',
    },
    {
      label: 'Mensualidad total (MRR)',
      value: formatCurrencyCOP(metrics.totalMonthlyRevenue),
      sub: 'Planes mensuales pagados',
      icon: DollarSign,
      tint: 'text-indigo-400',
    },
    {
      label: 'Clientes totales',
      value: String(metrics.totalCustomersCount),
      sub: 'Tarjetas emitidas en la red',
      icon: Users,
      tint: 'text-sky-400',
    },
    {
      label: 'Clientes nuevos',
      value: `+${metrics.newCustomersLast30Days}`,
      sub: 'Últimos 30 días',
      icon: UserPlus,
      tint: 'text-amber-400',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className="hover:border-neutral-700 transition-colors">
              <CardContent className="p-5">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-xs font-medium text-neutral-400">{item.label}</span>
                  <Icon className={`h-4 w-4 shrink-0 ${item.tint}`} />
                </div>
                <div className="font-mono-tabular text-xl xl:text-2xl font-bold text-white whitespace-nowrap">
                  {item.value}
                </div>
                <p className="text-xs text-neutral-500 mt-1">{item.sub}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <OperationsOverview
        title="Actividad global de la red SelloClub"
        cards={effectiveCards}
        stamps={effectiveStamps}
        referrals={effectiveReferrals}
        onRefresh={() => notify('Métricas globales actualizadas.', 'info')}
      />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Mensualidad y pruebas por negocio</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Negocio</TableHead>
                <TableHead>Giro</TableHead>
                <TableHead>Plan / Estado</TableHead>
                <TableHead>Tarjeta</TableHead>
                <TableHead className="text-right">Mensualidad</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {businesses.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-neutral-500">
                    No hay negocios registrados todavía.
                  </TableCell>
                </TableRow>
              ) : (
                businesses.map((biz) => {
                  const trialInfo = getBusinessTrialInfo(biz);
                  return (
                    <TableRow key={biz.id}>
                      <TableCell className="font-medium text-white">{biz.name}</TableCell>
                      <TableCell className="text-neutral-400">{biz.category}</TableCell>
                      <TableCell>
                        {!biz.isActive ? (
                          <span className="text-xs font-semibold text-neutral-500">Desactivado</span>
                        ) : trialInfo.isTrial ? (
                          <span
                            className={
                              trialInfo.isExpired
                                ? 'text-xs font-semibold text-rose-400'
                                : 'text-xs font-semibold text-amber-400'
                            }
                          >
                            {trialInfo.isExpired
                              ? 'Prueba vencida'
                              : `Prueba (${trialInfo.daysRemaining}d rest.)`}
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-emerald-400">Plan mensual</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-neutral-400">
                        {biz.isPublished ? 'Publicada' : 'Borrador'}
                      </TableCell>
                      <TableCell className="text-right font-mono-tabular font-semibold text-white">
                        {formatCurrencyCOP(biz.monthlyFee)}/mes
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Conversión de recompensas (1 fila por negocio para Admin) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Conversión de recompensas por negocio</CardTitle>
          <CardDescription>
            Comparativa global de tarjetas emitidas, completadas y premios entregados
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Negocio</TableHead>
                <TableHead className="text-right">Tarjetas emitidas</TableHead>
                <TableHead className="text-right">Tarjetas completadas</TableHead>
                <TableHead className="text-right">Recompensas canjeadas</TableHead>
                <TableHead className="text-right">Tasa de conversión</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {conversionByBusiness.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-neutral-500">
                    Sin negocios para calcular conversión.
                  </TableCell>
                </TableRow>
              ) : (
                conversionByBusiness.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium text-white">{row.name}</TableCell>
                    <TableCell className="text-right font-mono-tabular">{row.issued}</TableCell>
                    <TableCell className="text-right font-mono-tabular text-sky-400">
                      {row.completed}
                    </TableCell>
                    <TableCell className="text-right font-mono-tabular">{row.redeemed}</TableCell>
                    <TableCell className="text-right font-mono-tabular font-semibold text-emerald-400">
                      {row.rate}%
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <ReferralTable referrals={effectiveReferrals} />
    </div>
  );
};
