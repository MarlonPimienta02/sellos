import React, { useMemo, useState } from 'react';
import {
  Activity,
  CalendarClock,
  CalendarDays,
  Clock,
  Share2,
  TableProperties,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { useLoyalty } from '@/context/LoyaltyContext';
import { BusinessMetricsTables } from '@/components/ui/business-metrics-tables';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { OperationsOverview } from '@/components/ui/operations-overview';
import { ReferralTable } from '@/components/ui/referral-table';
import { VisitCalendar } from '@/components/ui/visit-calendar';
import type { BusinessAnalytics, LoyaltyCard } from '@/types/loyalty';

export interface BusinessMetricsProps {
  businessName: string;
  analytics: BusinessAnalytics;
}

type MetricsSubTab = 'overview' | 'tables' | 'calendar' | 'referrals';

export const BusinessMetrics: React.FC<BusinessMetricsProps> = ({
  businessName,
  analytics,
}) => {
  const {
    selectedBusiness,
    businessCards,
    businessStamps,
    referrals,
    scanAndAwardStamp,
    syncOfflineOperations,
    notify,
  } = useLoyalty();

  const [activeTab, setActiveTab] = useState<MetricsSubTab>('overview');

  const maxBar = Math.max(1, ...analytics.hourlyDistribution.map((d) => d.count));

  const bizReferrals = useMemo(
    () =>
      selectedBusiness
        ? referrals.filter((r) => r.businessId === selectedBusiness.id)
        : referrals,
    [referrals, selectedBusiness]
  );

  const shareUrl = useMemo(() => {
    if (!selectedBusiness || typeof window === 'undefined') return undefined;
    return `${window.location.origin}/?negocio=${encodeURIComponent(selectedBusiness.id)}`;
  }, [selectedBusiness]);

  const handleQuickStampFromTable = async (card: LoyaltyCard) => {
    try {
      await scanAndAwardStamp(card.qrToken, card.stampsCount >= card.totalStampsRequired ? 'redeem' : 'stamp');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'No se pudo asignar el sello.', 'error');
    }
  };

  const kpis = [
    {
      label: 'Total de clientes',
      value: String(analytics.totalCustomers),
      sub: `Inscritos en ${businessName}`,
      icon: Users,
      tint: 'text-emerald-400',
    },
    {
      label: 'Clientes nuevos',
      value: `+${analytics.newCustomersCount}`,
      sub: 'Últimos 30 días',
      icon: UserPlus,
      tint: 'text-indigo-400',
    },
    {
      label: 'Mayor afluencia',
      value: analytics.peakDayLabel,
      sub: `Horario pico: ${analytics.peakHourRange}`,
      icon: CalendarClock,
      tint: 'text-sky-400',
    },
    {
      label: 'Poco frecuentes',
      value: String(analytics.infrequentCustomers.length),
      sub: 'Más de 14 días sin sellos',
      icon: UserMinus,
      tint: 'text-amber-400',
    },
  ];

  const tabs: { id: MetricsSubTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Resumen operativo', icon: Activity },
    { id: 'tables', label: 'Tablas y retención', icon: TableProperties },
    { id: 'calendar', label: 'Calendario de visitas', icon: CalendarDays },
    { id: 'referrals', label: 'Referidos', icon: Share2 },
  ];

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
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
                <div className="font-mono-tabular text-2xl font-bold text-white">{item.value}</div>
                <p className="text-xs text-neutral-500 mt-1 truncate">{item.sub}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-neutral-800/90 bg-neutral-900/60 p-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={
                isActive
                  ? 'inline-flex items-center gap-2 rounded-lg bg-neutral-800/90 border border-emerald-500/35 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer'
                  : 'inline-flex items-center gap-2 rounded-lg border border-transparent px-3.5 py-2 text-xs font-medium text-neutral-400 hover:text-white cursor-pointer'
              }
            >
              <Icon className={isActive ? 'h-3.5 w-3.5 text-emerald-400' : 'h-3.5 w-3.5'} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-5">
          <OperationsOverview
            title={`Actividad y progreso · ${businessName}`}
            cards={businessCards}
            stamps={businessStamps}
            referrals={bizReferrals}
            shareUrl={shareUrl}
            onRefresh={() => {
              void syncOfflineOperations();
              notify('Métricas actualizadas.', 'info');
            }}
            onQuickStamp={(card) => void handleQuickStampFromTable(card)}
            onJumpToTables={() => setActiveTab('tables')}
          />

          {/* Hourly Peak Chart */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-emerald-400" />
                <span>Afluencia por horario</span>
              </CardTitle>
              <CardDescription>
                Distribución de sellos asignados por franja del día en {businessName}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {analytics.hourlyDistribution.map((slot) => {
                const pct = Math.round((slot.count / maxBar) * 100);
                return (
                  <div
                    key={slot.label}
                    className="space-y-1.5 rounded-xl border border-neutral-800/80 bg-neutral-950/60 p-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-white font-mono-tabular">{slot.label}</span>
                      <span className="font-mono-tabular text-neutral-400">
                        {slot.count} visitas
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-neutral-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all duration-300"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'tables' && (
        <BusinessMetricsTables
          business={selectedBusiness}
          cards={businessCards}
          stamps={businessStamps}
          referrals={bizReferrals}
        />
      )}

      {activeTab === 'calendar' && (
        <VisitCalendar cards={businessCards} stamps={businessStamps} />
      )}

      {activeTab === 'referrals' && <ReferralTable referrals={bizReferrals} />}
    </div>
  );
};
