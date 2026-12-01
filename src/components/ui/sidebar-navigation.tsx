import React from 'react';
import {
  BarChart3,
  Building2,
  LayoutDashboard,
  Palette,
  QrCode,
  ShieldPlus,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AccountRole, DashboardSection } from '@/types/loyalty';

export interface NavItem {
  id: DashboardSection;
  label: string;
  shortLabel: string;
  role: AccountRole;
  icon: React.ComponentType<{ className?: string }>;
}

export const ROLE_NAV_ITEMS: NavItem[] = [
  {
    id: 'admin-overview',
    label: 'Métricas globales',
    shortLabel: 'Resumen',
    role: 'admin',
    icon: LayoutDashboard,
  },
  {
    id: 'admin-businesses',
    label: 'Negocios contratados',
    shortLabel: 'Negocios',
    role: 'admin',
    icon: Building2,
  },
  {
    id: 'admin-users',
    label: 'Administradores',
    shortLabel: 'Admins',
    role: 'admin',
    icon: ShieldPlus,
  },
  {
    id: 'business-designer',
    label: 'Diseñar tarjeta y QR',
    shortLabel: 'Tarjeta',
    role: 'negocio',
    icon: Palette,
  },
  {
    id: 'business-scanner',
    label: 'Escáner de caja',
    shortLabel: 'Escanear',
    role: 'negocio',
    icon: QrCode,
  },
  {
    id: 'business-metrics',
    label: 'Métricas del negocio',
    shortLabel: 'Métricas',
    role: 'negocio',
    icon: BarChart3,
  },
];

export interface SidebarNavigationProps {
  accountRole: AccountRole;
  activeSection: DashboardSection;
  onSelectSection: (section: DashboardSection) => void;
  onNavigateMobile?: () => void;
}

export const SidebarNavigation: React.FC<SidebarNavigationProps> = ({
  accountRole,
  activeSection,
  onSelectSection,
  onNavigateMobile,
}) => {
  const itemsForRole = ROLE_NAV_ITEMS.filter((item) => item.role === accountRole);

  return (
    <div className="flex flex-col h-full justify-between">
      <div className="space-y-4">
        <div className="px-3.5 py-2.5 rounded-xl bg-neutral-900/60 border border-neutral-800/90">
          <p className="text-[11px] font-medium text-neutral-500">Cuenta activa</p>
          <p className="text-xs font-semibold text-white mt-0.5">
            {accountRole === 'admin' ? 'Administrador de plataforma' : 'Cuenta Negocio'}
          </p>
        </div>

        <nav aria-label="Navegación principal" className="space-y-1">
          <p className="px-3 mb-2 text-[11px] font-medium text-neutral-500">Módulos del panel</p>
          {itemsForRole.map((item) => {
            const Icon = item.icon;
            const isCurrent = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onNavigateMobile?.();
                }}
                className={cn(
                  'relative w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150 text-left whitespace-nowrap shrink-0 min-h-[44px] cursor-pointer',
                  isCurrent
                    ? 'bg-neutral-800/90 text-white border border-emerald-500/30 ring-1 ring-emerald-500/15'
                    : 'text-neutral-400 border border-transparent hover:bg-neutral-800/50 hover:text-neutral-100'
                )}
              >
                <Icon
                  className={cn(
                    'h-4 w-4 shrink-0',
                    isCurrent ? 'text-emerald-400' : 'text-neutral-500'
                  )}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};

export const MobileBottomNavigation: React.FC<{
  accountRole: AccountRole;
  activeSection: DashboardSection;
  onSelectSection: (section: DashboardSection) => void;
}> = ({ accountRole, activeSection, onSelectSection }) => {
  const itemsForRole = ROLE_NAV_ITEMS.filter((item) => item.role === accountRole);

  return (
    <nav
      aria-label="Navegación móvil"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-neutral-800/90 bg-[#0a0c0f]/95 backdrop-blur-xl"
    >
      <div className="grid grid-cols-3 h-16 items-center">
        {itemsForRole.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={cn(
                'flex flex-col items-center justify-center min-h-[44px] py-1 transition-colors cursor-pointer',
                isActive ? 'text-emerald-400 font-semibold' : 'text-neutral-400'
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[11px] leading-tight mt-1 whitespace-nowrap">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
