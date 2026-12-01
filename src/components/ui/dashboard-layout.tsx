import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, LogOut, Menu, Stamp, X } from 'lucide-react';
import { useLoyalty } from '@/context/LoyaltyContext';
import { PWAInstallButton, OfflineIndicator } from '@/components/pwa-install-banner';
import { Button } from '@/components/ui/button';
import {
  MobileBottomNavigation,
  ROLE_NAV_ITEMS,
  SidebarNavigation,
} from '@/components/ui/sidebar-navigation';
import { animateRiseIn } from '@/lib/motion';

export interface DashboardLayoutProps {
  children: React.ReactNode;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({ children }) => {
  const {
    authUser,
    profile,
    accountRole,
    activeSection,
    setActiveSection,
    signOutUser,
    toastMessage,
  } = useLoyalty();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const anim = animateRiseIn(sidebarRef.current, 0, 420);
    return () => anim?.cancel();
  }, []);

  useEffect(() => {
    const anim = animateRiseIn(contentRef.current, 20, 360);
    return () => anim?.cancel();
  }, [activeSection]);

  const currentNav = ROLE_NAV_ITEMS.find((n) => n.id === activeSection);
  const pageTitle = currentNav?.label ?? 'SelloClub';
  const roleLabel = accountRole === 'admin' ? 'Panel Administrador' : 'Panel Negocio';

  return (
    <div className="min-h-screen bg-[#0c0e12] text-neutral-100 glass-iris-glow flex antialiased">
      {/* Desktop Obsidian Rail Sidebar (248px) */}
      {accountRole && (
        <aside
          ref={sidebarRef}
          className="hidden md:flex md:w-[248px] md:flex-col md:fixed md:inset-y-0 bg-[#0a0c0f] text-neutral-100 border-r border-neutral-800/80 z-30"
        >
          <div className="flex items-center gap-3 h-16 px-5 border-b border-neutral-800/80 shrink-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-neutral-800/90 border border-neutral-700/60 text-emerald-400 shrink-0 shadow-xs">
              <Stamp className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <span className="font-display text-base font-semibold tracking-tight text-white whitespace-nowrap block leading-tight">
                SelloClub
              </span>
              <span className="text-[10px] font-mono text-neutral-500 block">
                {accountRole === 'admin' ? 'Admin' : 'Operación'}
              </span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5">
            <SidebarNavigation
              accountRole={accountRole}
              activeSection={activeSection}
              onSelectSection={setActiveSection}
            />
          </div>

          {authUser && (
            <div className="p-3.5 border-t border-neutral-800/80">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-neutral-800/90 bg-neutral-900/60 px-3 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-7 w-7 rounded-md bg-emerald-600/90 text-white font-semibold text-xs flex items-center justify-center shrink-0">
                    {(profile?.displayName || authUser.displayName || 'S').charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">
                      {profile?.displayName || authUser.displayName}
                    </p>
                    <p className="text-[11px] text-neutral-400 truncate">
                      {profile?.email || profile?.phone || authUser.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void signOutUser();
                  }}
                  aria-label="Cerrar sesión"
                  title="Cerrar sesión"
                  className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-800 hover:text-white transition-colors shrink-0 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* Mobile Drawer Overlay */}
      {accountRole && mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="fixed inset-y-0 left-0 w-72 bg-[#0a0c0f] border-r border-neutral-800/80 text-white p-4 flex flex-col justify-between shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="flex items-center justify-between h-12 mb-4 px-1">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-neutral-800/90 border border-neutral-700/60 text-emerald-400">
                    <Stamp className="h-4 w-4" />
                  </div>
                  <span className="font-display text-base font-semibold text-white">SelloClub</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Cerrar menú"
                  className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-800 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <SidebarNavigation
                accountRole={accountRole}
                activeSection={activeSection}
                onSelectSection={setActiveSection}
                onNavigateMobile={() => setMobileMenuOpen(false)}
              />
            </div>

            {authUser && (
              <div className="pt-4 border-t border-neutral-800/80">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    void signOutUser();
                    setMobileMenuOpen(false);
                  }}
                  className="w-full"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Cerrar sesión</span>
                </Button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 md:pl-[248px] flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-14 md:h-16 bg-[#0c0e12]/95 backdrop-blur-sm border-b border-neutral-800/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {accountRole && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Abrir navegación"
                className="md:hidden flex h-10 w-10 items-center justify-center rounded-lg text-neutral-300 hover:bg-neutral-800 shrink-0"
              >
                <Menu className="h-5 w-5" />
              </button>
            )}
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-neutral-400 hidden sm:inline whitespace-nowrap text-xs">
                {roleLabel}
              </span>
              <ChevronRight
                className="size-3.5 text-neutral-600 hidden sm:inline shrink-0"
                aria-hidden="true"
              />
              <h1 className="font-display text-base sm:text-xl font-semibold tracking-tight text-white truncate">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />
          </div>
        </header>

        {toastMessage && (
          <div className="fixed top-16 right-4 z-50 max-w-sm">
            <div
              role="status"
              className={
                toastMessage.type === 'error'
                  ? 'rounded-xl border border-rose-500/40 bg-neutral-900/95 backdrop-blur-md px-4 py-3 text-sm font-medium text-rose-200 shadow-xl'
                  : toastMessage.type === 'success'
                    ? 'rounded-xl border border-emerald-500/40 bg-neutral-900/95 backdrop-blur-md px-4 py-3 text-sm font-medium text-emerald-200 shadow-xl'
                    : 'rounded-xl border border-neutral-700 bg-neutral-900/95 backdrop-blur-md px-4 py-3 text-sm font-medium text-neutral-100 shadow-xl'
              }
            >
              {toastMessage.text}
            </div>
          </div>
        )}

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-8 max-w-7xl w-full mx-auto">
          <div ref={contentRef}>{children}</div>
        </main>
      </div>

      {accountRole && (
        <MobileBottomNavigation
          accountRole={accountRole}
          activeSection={activeSection}
          onSelectSection={setActiveSection}
        />
      )}

      <OfflineIndicator />
    </div>
  );
};
