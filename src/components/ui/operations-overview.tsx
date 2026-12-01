import React, { useId, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Download,
  RefreshCw,
  Search,
  Share2,
  Stamp,
  UserCheck,
  Users,
} from 'lucide-react';
import { cn, formatShortDateEs } from '@/lib/utils';
import type { LoyaltyCard, ReferralRecord, StampEvent } from '@/types/loyalty';

export interface OperationsMetricItem {
  label: string;
  value: number | string;
  dotColor: string;
}

export interface OperationsStatusItem {
  id: string;
  title: string;
  delta?: string;
  count: number;
  variant: 'indigo' | 'emerald' | 'amber' | 'rose';
}

export interface OperationsOverviewProps {
  title: string;
  subtitle?: string;
  cards: LoyaltyCard[];
  stamps: StampEvent[];
  referrals: ReferralRecord[];
  metricsSummary?: OperationsMetricItem[];
  statusItems?: OperationsStatusItem[];
  shareUrl?: string;
  onRefresh?: () => void;
  onQuickStamp?: (card: LoyaltyCard) => void;
  onJumpToTables?: () => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const OperationsOverview: React.FC<OperationsOverviewProps> = ({
  title,
  cards,
  stamps,
  referrals,
  metricsSummary,
  statusItems,
  shareUrl,
  onRefresh,
  onQuickStamp,
  onJumpToTables,
}) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `emeraldGrad_${uid}`;
  const glowId = `emeraldGlow_${uid}`;

  const [windowDays, setWindowDays] = useState<7 | 30>(30);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ready' | 'active' | 'inactive'>('all');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [activePointIndex, setActivePointIndex] = useState<number>(6);

  const nowMs = Date.now();

  const dateRangeLabel = useMemo(() => {
    const start = new Date(nowMs - windowDays * DAY_MS);
    const end = new Date(nowMs);
    const fmt = new Intl.DateTimeFormat('es-CO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    return `${fmt.format(start)} - ${fmt.format(end)}`;
  }, [nowMs, windowDays]);

  // Build 7-bucket SVG spline series from real StampEvent timestamps
  const chartSeries = useMemo(() => {
    const bucketCount = 7;
    const bucketSpanMs = (windowDays * DAY_MS) / bucketCount;
    const buckets: { date: string; value: number }[] = [];

    for (let i = 0; i < bucketCount; i += 1) {
      const bStart = nowMs - (bucketCount - i) * bucketSpanMs;
      const bEnd = bStart + bucketSpanMs;
      const count = stamps.filter((s) => {
        const ts = new Date(s.createdAt).getTime();
        return ts >= bStart && ts < bEnd;
      }).length;
      const labelDate = new Date(bEnd - bucketSpanMs * 0.5);
      const dateStr = new Intl.DateTimeFormat('es-CO', {
        day: '2-digit',
        month: 'short',
      }).format(labelDate);
      buckets.push({ date: dateStr, value: count });
    }
    return buckets;
  }, [nowMs, stamps, windowDays]);

  const computedMetrics = useMemo<OperationsMetricItem[]>(() => {
    if (metricsSummary) return metricsSummary;
    const cutoff = nowMs - windowDays * DAY_MS;
    const stampsInWindow = stamps.filter(
      (s) => s.type === 'stamp' && new Date(s.createdAt).getTime() >= cutoff
    ).length;
    const almostReady = cards.filter(
      (c) => c.totalStampsRequired - c.stampsCount === 1
    ).length;
    const completedRefs = referrals.filter((r) => r.status === 'completed').length;
    const totalRedeems = cards.reduce((sum, c) => sum + c.rewardsRedeemed, 0);

    return [
      { label: 'Clientes', value: cards.length, dotColor: 'bg-neutral-400' },
      { label: 'Sellos', value: stampsInWindow, dotColor: 'bg-emerald-400' },
      { label: 'A 1 sello', value: almostReady, dotColor: 'bg-amber-400' },
      { label: 'Referidos', value: completedRefs, dotColor: 'bg-sky-400' },
      { label: 'Canjes', value: totalRedeems, dotColor: 'bg-emerald-500' },
    ];
  }, [cards, metricsSummary, nowMs, referrals, stamps, windowDays]);

  const computedStatuses = useMemo<OperationsStatusItem[]>(() => {
    if (statusItems) return statusItems;
    const cutoff30 = nowMs - 30 * DAY_MS;
    const cutoff15 = nowMs - 15 * DAY_MS;

    const activeCards = cards.filter((c) => {
      const last = new Date(c.lastStampAt || c.createdAt).getTime();
      return last >= cutoff30;
    });
    const newRecent = cards.filter((c) => new Date(c.createdAt).getTime() >= cutoff30).length;
    const readyToRedeem = cards.filter((c) => c.stampsCount >= c.totalStampsRequired).length;
    const almostFull = cards.filter(
      (c) => c.totalStampsRequired - c.stampsCount === 1
    ).length;
    const inactiveCount = cards.filter((c) => {
      const last = new Date(c.lastStampAt || c.createdAt).getTime();
      return last < cutoff15;
    }).length;

    return [
      {
        id: 'active-cards',
        title: 'Tarjetas activas',
        delta: newRecent > 0 ? `+${newRecent} nuevas` : undefined,
        count: activeCards.length,
        variant: 'indigo',
      },
      {
        id: 'ready-rewards',
        title: 'Listas para canje',
        delta: cards.reduce((s, c) => s + c.rewardsRedeemed, 0) > 0
          ? `${cards.reduce((s, c) => s + c.rewardsRedeemed, 0)} canjes`
          : undefined,
        count: readyToRedeem,
        variant: 'emerald',
      },
      {
        id: 'almost-full',
        title: 'A 1 sello de premio',
        count: almostFull,
        variant: 'amber',
      },
      {
        id: 'inactive-15d',
        title: 'Inactivos (+15 días)',
        count: inactiveCount,
        variant: 'rose',
      },
    ];
  }, [cards, nowMs, statusItems]);

  // Customer performance rows (TraceRocket Supplier Performance table adaptation)
  const customerRows = useMemo(() => {
    const stampCountsByCard = new Map<string, number>();
    for (const st of stamps) {
      if (st.type === 'stamp') {
        stampCountsByCard.set(st.cardId, (stampCountsByCard.get(st.cardId) || 0) + 1);
      }
    }

    const q = searchQuery.trim().toLowerCase();
    const list = cards
      .map((card) => {
        const lastIso = card.lastStampAt || card.createdAt;
        const daysInactive = Math.max(
          0,
          Math.floor((nowMs - new Date(lastIso).getTime()) / DAY_MS)
        );
        const progressPct = Math.min(
          100,
          Math.round((card.stampsCount / Math.max(1, card.totalStampsRequired)) * 100)
        );
        const visitCount = Math.max(
          card.stampsCount + card.rewardsRedeemed * card.totalStampsRequired,
          stampCountsByCard.get(card.id) || 0
        );
        const loyaltyPct = Math.min(100, Math.max(12, Math.round((visitCount / Math.max(1, card.totalStampsRequired * 2)) * 100)));
        const rowStatus: 'ready' | 'active' | 'inactive' =
          card.stampsCount >= card.totalStampsRequired
            ? 'ready'
            : daysInactive > 15
              ? 'inactive'
              : 'active';

        return {
          card,
          lastIso,
          daysInactive,
          progressPct,
          loyaltyPct,
          visitCount,
          rowStatus,
        };
      })
      .filter((item) => {
        if (statusFilter !== 'all' && item.rowStatus !== statusFilter) return false;
        if (!q) return true;
        return (
          item.card.customerName.toLowerCase().includes(q) ||
          item.card.customerPhone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.visitCount - a.visitCount);

    return list;
  }, [cards, nowMs, searchQuery, stamps, statusFilter]);

  // SVG Chart Geometry
  const chartHeight = 160;
  const chartWidth = 560;
  const paddingX = 24;
  const paddingY = 20;

  const maxChartVal = Math.max(5, ...chartSeries.map((d) => d.value));

  const points = useMemo(() => {
    const usableWidth = chartWidth - paddingX * 2;
    const usableHeight = chartHeight - paddingY * 2;
    const step = usableWidth / Math.max(1, chartSeries.length - 1);

    return chartSeries.map((d, index) => {
      const x = paddingX + index * step;
      const normalizedY = d.value / maxChartVal;
      const y = chartHeight - paddingY - normalizedY * usableHeight;
      return { ...d, x, y };
    });
  }, [chartSeries, maxChartVal]);

  const { linePath, areaPath } = useMemo(() => {
    if (points.length < 2) return { linePath: '', areaPath: '' };
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i += 1) {
      const curr = points[i];
      const next = points[i + 1];
      const cp1x = curr.x + (next.x - curr.x) / 2;
      const cp1y = curr.y;
      const cp2x = curr.x + (next.x - curr.x) / 2;
      const cp2y = next.y;
      d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${next.x} ${next.y}`;
    }
    const last = points[points.length - 1];
    const first = points[0];
    const area = `${d} L ${last.x} ${chartHeight - paddingY} L ${first.x} ${chartHeight - paddingY} Z`;
    return { linePath: d, areaPath: area };
  }, [points]);

  const safePointIdx = Math.min(activePointIndex, Math.max(0, points.length - 1));
  const activePoint = points[safePointIdx] || points[0];

  const handleRefreshClick = () => {
    setIsRefreshing(true);
    onRefresh?.();
    window.setTimeout(() => setIsRefreshing(false), 650);
  };

  const handleExportCsv = () => {
    const headers = ['Cliente', 'Telefono', 'Sellos', 'Meta', 'Canjes', 'UltimaVisita', 'DiasInactivo'];
    const rows = customerRows.map(({ card, lastIso, daysInactive }) => [
      `"${card.customerName.replace(/"/g, '""')}"`,
      `"${card.customerPhone.replace(/"/g, '""')}"`,
      String(card.stampsCount),
      String(card.totalStampsRequired),
      String(card.rewardsRedeemed),
      formatShortDateEs(lastIso),
      String(daysInactive),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `selloclub-reporte-${windowDays}d.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleShareClick = () => {
    const targetUrl = shareUrl || window.location.href;
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(targetUrl);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2000);
    }
  };

  const yTicks = [
    maxChartVal,
    Math.round(maxChartVal * 0.75),
    Math.round(maxChartVal * 0.5),
    Math.round(maxChartVal * 0.25),
    0,
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Action & Search Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-800/80 bg-neutral-900/40 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setWindowDays((prev) => (prev === 30 ? 7 : 30))}
            className="inline-flex items-center gap-2 rounded-lg border border-neutral-800 bg-neutral-900/80 px-3 py-1.5 text-xs text-neutral-300 hover:text-white hover:border-neutral-700 transition-colors cursor-pointer"
            title="Cambiar rango de días (7d / 30d)"
          >
            <Calendar className="h-3.5 w-3.5 text-emerald-400" />
            <span className="font-medium">{dateRangeLabel}</span>
            <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] font-mono text-emerald-400">
              {windowDays}d
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <div className="relative w-48 sm:w-60">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-400" />
            <input
              type="text"
              placeholder="Buscar cliente o celular..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-neutral-900/90 border border-neutral-800 text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/30 transition-colors"
            />
          </div>

          <button
            type="button"
            onClick={handleRefreshClick}
            className="h-8 w-8 rounded-lg border border-neutral-800 bg-neutral-900/80 flex items-center justify-center text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
            title="Actualizar métricas"
            aria-label="Actualizar métricas"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin text-emerald-400')} />
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="h-8 w-8 rounded-lg border border-neutral-800 bg-neutral-900/80 flex items-center justify-center text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
            title="Exportar CSV"
            aria-label="Exportar CSV"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleShareClick}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-700 bg-neutral-800 px-3 text-xs font-medium text-white hover:bg-neutral-700 hover:border-neutral-600 transition-all cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5 text-emerald-400" />
            <span>{shareCopied ? 'Enlace copiado' : 'Compartir QR'}</span>
          </button>
        </div>
      </div>

      {/* Top Row: Activity Spline Chart & Status Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Card 1: Activity Progress + Glowing Emerald Spline */}
        <article className="lg:col-span-7 xl:col-span-8 rounded-xl border border-neutral-800/90 bg-neutral-900/50 p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-neutral-800/60">
              <h2 className="text-sm font-semibold text-white tracking-tight">{title}</h2>
              <span className="text-[11px] font-mono text-neutral-400">
                Últimos {windowDays} días
              </span>
            </div>

            {/* 5-column KPI Counter Row */}
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-3 py-3 border-b border-neutral-800/40">
              {computedMetrics.map((m) => (
                <div key={m.label} className="flex flex-col">
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', m.dotColor)} />
                    <span className="text-[11px] text-neutral-400 font-medium truncate">
                      {m.label}
                    </span>
                  </div>
                  <span className="text-lg sm:text-xl font-bold font-mono-tabular tracking-tight text-white">
                    {m.value}
                  </span>
                </div>
              ))}
            </div>

            {/* SVG Area Spline Chart */}
            <div className="relative pt-5 w-full">
              <div className="flex justify-between items-stretch">
                <div className="flex flex-col justify-between text-[10px] font-mono-tabular text-neutral-500 pr-2 select-none h-36">
                  {yTicks.map((t, i) => (
                    <span key={i}>{t}</span>
                  ))}
                </div>

                <div className="relative flex-1 h-36">
                  <svg
                    viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                    preserveAspectRatio="none"
                    className="w-full h-full overflow-visible"
                  >
                    <defs>
                      <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                        <stop offset="60%" stopColor="#10b981" stopOpacity="0.08" />
                        <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                      </linearGradient>
                      <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
                        <feDropShadow
                          dx="0"
                          dy="2"
                          stdDeviation="3"
                          floodColor="#10b981"
                          floodOpacity="0.4"
                        />
                      </filter>
                    </defs>

                    {[20, 50, 80, 110, 140].map((y, i) => (
                      <line
                        key={i}
                        x1={paddingX}
                        y1={y}
                        x2={chartWidth - paddingX}
                        y2={y}
                        stroke="rgba(255,255,255,0.04)"
                        strokeDasharray="3 3"
                      />
                    ))}

                    {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
                    {linePath && (
                      <path
                        d={linePath}
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="2.25"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        filter={`url(#${glowId})`}
                      />
                    )}

                    {activePoint && (
                      <>
                        <line
                          x1={activePoint.x}
                          y1={paddingY}
                          x2={activePoint.x}
                          y2={chartHeight - paddingY}
                          stroke="#10b981"
                          strokeOpacity="0.4"
                          strokeWidth="1.2"
                          strokeDasharray="2 2"
                        />
                        <circle
                          cx={activePoint.x}
                          cy={activePoint.y}
                          r="4.5"
                          className="fill-emerald-400 stroke-[#0c0e12] stroke-2"
                        />
                        <circle
                          cx={activePoint.x}
                          cy={activePoint.y}
                          r="8"
                          fill="none"
                          stroke="#10b981"
                          strokeOpacity="0.3"
                          strokeWidth="1.5"
                        />
                      </>
                    )}
                  </svg>

                  {/* Interactive hover overlays */}
                  <div className="absolute inset-0 flex justify-between">
                    {points.map((p, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onMouseEnter={() => setActivePointIndex(idx)}
                        onClick={() => setActivePointIndex(idx)}
                        className="flex-1 h-full opacity-0 cursor-pointer"
                        aria-label={`Ver ${p.date}: ${p.value} movimientos`}
                      />
                    ))}
                  </div>

                  {activePoint && (
                    <div
                      className="absolute -top-2 pointer-events-none transition-all duration-150 transform -translate-x-1/2 rounded bg-neutral-800 border border-neutral-700/80 px-2 py-0.5 text-[10px] font-mono-tabular text-emerald-300 shadow-md flex items-center gap-1 whitespace-nowrap"
                      style={{ left: `${(activePoint.x / chartWidth) * 100}%` }}
                    >
                      <span className="font-semibold">{activePoint.value}</span>
                      <span className="text-neutral-400">mov.</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex justify-between pl-7 pr-4 pt-2 text-[10px] font-mono-tabular text-neutral-400 select-none">
                {points.map((p, idx) => (
                  <span
                    key={idx}
                    className={cn(
                      'transition-colors',
                      idx === safePointIdx && 'text-emerald-400 font-semibold'
                    )}
                  >
                    {p.date}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </article>

        {/* Card 2: Color-coded Card Statuses */}
        <article className="lg:col-span-5 xl:col-span-4 rounded-xl border border-neutral-800/90 bg-neutral-900/50 p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-neutral-800/60">
              <h2 className="text-sm font-semibold text-white tracking-tight">
                Estado de tarjetas
              </h2>
              <span className="text-[11px] font-mono text-neutral-400">En vivo</span>
            </div>

            <div className="mt-3.5 space-y-2.5">
              {computedStatuses.map((item) => {
                const isIndigo = item.variant === 'indigo';
                const isEmerald = item.variant === 'emerald';
                const isAmber = item.variant === 'amber';
                const isRose = item.variant === 'rose';

                return (
                  <div
                    key={item.id}
                    className={cn(
                      'rounded-lg p-3 border transition-colors flex items-center justify-between',
                      isIndigo &&
                        'bg-gradient-to-r from-slate-900/90 via-indigo-950/40 to-slate-900/80 border-indigo-500/30 text-indigo-100',
                      isEmerald &&
                        'bg-gradient-to-r from-emerald-950/60 via-emerald-900/40 to-emerald-950/30 border-emerald-500/40 text-emerald-100',
                      isAmber &&
                        'bg-gradient-to-r from-amber-950/50 via-amber-900/30 to-neutral-900/60 border-amber-500/30 text-amber-100',
                      isRose &&
                        'bg-gradient-to-r from-rose-950/40 via-neutral-900/60 to-neutral-900/40 border-rose-500/20 text-rose-100'
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={cn(
                          'h-2 w-2 rounded-full shrink-0',
                          isIndigo && 'bg-indigo-400',
                          isEmerald && 'bg-emerald-400',
                          isAmber && 'bg-amber-400',
                          isRose && 'bg-rose-400'
                        )}
                      />
                      <div className="truncate">
                        <span className="text-xs font-medium text-white">{item.title}</span>
                        {item.delta && (
                          <span
                            className={cn(
                              'ml-2 text-[10px] font-mono-tabular',
                              isIndigo && 'text-indigo-300/80',
                              isEmerald && 'text-emerald-300/80'
                            )}
                          >
                            {item.delta}
                          </span>
                        )}
                      </div>
                    </div>

                    <span
                      className={cn(
                        'text-base sm:text-lg font-bold font-mono-tabular tracking-tight shrink-0',
                        isIndigo && 'text-indigo-200',
                        isEmerald && 'text-emerald-300',
                        isAmber && 'text-amber-200',
                        isRose && 'text-rose-200'
                      )}
                    >
                      {item.count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-3 mt-3 border-t border-neutral-800/40 flex items-center justify-between text-[11px] text-neutral-400">
            <span className="font-mono-tabular">Total rastreado: {cards.length} tarjetas</span>
            {onJumpToTables && (
              <button
                type="button"
                onClick={onJumpToTables}
                className="hover:text-emerald-400 inline-flex items-center gap-0.5 transition-colors cursor-pointer"
              >
                <span>Ver tablas</span>
                <ArrowUpRight className="h-3 w-3" />
              </button>
            )}
          </div>
        </article>
      </div>

      {/* Bottom Row: Frequent Customer Performance Table (TraceRocket Progress Bars) */}
      <article className="rounded-xl border border-neutral-800/90 bg-neutral-900/50 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-neutral-800/60">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-white tracking-tight">
              Rendimiento de clientes
            </h2>
            <span className="rounded-full bg-neutral-800 px-2 py-0.5 text-[10px] font-mono-tabular text-neutral-400">
              {customerRows.length} registros
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-neutral-800 bg-neutral-950/60 p-1">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'ready', label: 'Listos' },
                { id: 'active', label: 'Activos' },
                { id: 'inactive', label: 'Inactivos' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                  statusFilter === f.id
                    ? 'bg-neutral-800 text-emerald-400 border border-emerald-500/30'
                    : 'text-neutral-400 hover:text-white'
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-neutral-300">
            <thead>
              <tr className="border-b border-neutral-800/60 text-[11px] font-medium text-neutral-400 select-none">
                <th scope="col" className="py-3 px-3.5 font-normal">Cliente</th>
                <th scope="col" className="py-3 px-3.5 font-normal">Visitas</th>
                <th scope="col" className="py-3 px-3.5 font-normal">Progreso de tarjeta</th>
                <th scope="col" className="py-3 px-3.5 font-normal">Nivel de lealtad</th>
                <th scope="col" className="py-3 px-3.5 font-normal">Estado</th>
                {onQuickStamp && (
                  <th scope="col" className="py-3 px-3.5 text-right font-normal">Acción</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/40">
              {customerRows.length === 0 ? (
                <tr>
                  <td colSpan={onQuickStamp ? 6 : 5} className="py-8 text-center text-neutral-500">
                    No hay clientes que coincidan con la búsqueda actual.
                  </td>
                </tr>
              ) : (
                customerRows.slice(0, 8).map(({ card, progressPct, loyaltyPct, visitCount, rowStatus }) => (
                  <tr key={card.id} className="hover:bg-neutral-800/30 transition-colors group">
                    <td className="py-3 px-3.5">
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-lg bg-neutral-800/80 border border-neutral-700/60 flex items-center justify-center text-neutral-300 shrink-0">
                          <UserCheck className="h-4 w-4 text-emerald-400/90" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-white group-hover:text-emerald-400 transition-colors truncate">
                            {card.customerName}
                          </div>
                          <div className="text-[11px] font-mono-tabular text-neutral-400 truncate">
                            {card.customerPhone}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3.5 font-mono-tabular text-neutral-200 whitespace-nowrap">
                      <span className="font-semibold text-white">{visitCount}</span>{' '}
                      <span className="text-neutral-400 text-[11px]">sellos</span>
                    </td>

                    <td className="py-3 px-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-24 sm:w-28 h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        <span className="font-mono-tabular text-xs text-neutral-300">
                          {card.stampsCount}/{card.totalStampsRequired}
                        </span>
                      </div>
                    </td>

                    <td className="py-3 px-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-24 sm:w-28 h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-sky-500 to-sky-400"
                            style={{ width: `${loyaltyPct}%` }}
                          />
                        </div>
                        <span className="font-mono-tabular text-xs text-neutral-300">
                          {loyaltyPct}%
                        </span>
                      </div>
                    </td>

                    <td className="py-3 px-3.5">
                      {rowStatus === 'ready' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400 whitespace-nowrap">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>Listo</span>
                        </span>
                      ) : rowStatus === 'active' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 border border-sky-500/30 px-2.5 py-0.5 text-[11px] font-medium text-sky-400 whitespace-nowrap">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>Activo</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-medium text-amber-400 whitespace-nowrap">
                          <AlertCircle className="h-3 w-3" />
                          <span>Inactivo</span>
                        </span>
                      )}
                    </td>

                    {onQuickStamp && (
                      <td className="py-3 px-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => onQuickStamp(card)}
                          className="inline-flex items-center gap-1 rounded-md border border-neutral-700 bg-neutral-800/80 px-2.5 py-1 text-[11px] font-medium text-neutral-200 hover:text-emerald-400 hover:border-emerald-500/40 transition-colors cursor-pointer"
                        >
                          <Stamp className="h-3 w-3" />
                          <span>+1 Sello</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </article>
    </div>
  );
};
