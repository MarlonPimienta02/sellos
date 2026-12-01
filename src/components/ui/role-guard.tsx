import React from 'react';
import { Lock, LogIn, ShieldCheck } from 'lucide-react';
import { useLoyalty } from '@/context/LoyaltyContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import type { AccountRole } from '@/types/loyalty';

export interface RoleGuardProps {
  allowedRoles: AccountRole[];
  children: React.ReactNode;
  fallbackTitle?: string;
  fallbackDescription?: string;
}

const ROLE_LABELS: Record<AccountRole, string> = {
  admin: 'Administrador',
  negocio: 'Negocio',
};

export const RoleGuard: React.FC<RoleGuardProps> = ({
  allowedRoles,
  children,
  fallbackTitle,
  fallbackDescription,
}) => {
  const { authUser, authReady, profile, accountRole, canAccessRole, signInWithGoogle } =
    useLoyalty();

  if (!authReady) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <div className="text-sm text-[#8C8C8C]">Verificando sesión y permisos...</div>
      </div>
    );
  }

  const hasPermission =
    accountRole !== null &&
    allowedRoles.some((r) => canAccessRole(r)) &&
    allowedRoles.includes(accountRole);

  if (hasPermission) {
    return <>{children}</>;
  }

  return (
    <div className="mx-auto max-w-lg py-10">
      <Card>
        <CardContent className="p-8 text-center space-y-5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#1D1D1D] border border-white/10 text-[#7AA2FF]">
            <Lock className="h-5 w-5" />
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-lg font-semibold text-white">
              {fallbackTitle || 'Acceso restringido por rol'}
            </h2>
            <p className="text-sm text-[#8C8C8C] leading-relaxed">
              {fallbackDescription ||
                `Esta sección requiere permisos de ${allowedRoles
                  .map((r) => ROLE_LABELS[r])
                  .join(' o ')}.`}
            </p>
          </div>

          {!authUser ? (
            <Button
              type="button"
              variant="accent"
              onClick={() => {
                void signInWithGoogle();
              }}
              className="w-full"
            >
              <LogIn className="h-4 w-4" />
              <span>Iniciar sesión con Google</span>
            </Button>
          ) : (
            <div className="rounded-lg bg-[#1A1A1E] border border-white/[0.08] px-4 py-3 text-xs text-[#8C8C8C] flex items-center justify-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#7AA2FF] shrink-0" />
              <span>
                Sesión activa: {profile?.email || profile?.phone || authUser.email} · Rol:{' '}
                {ROLE_LABELS[profile?.role || 'negocio']}
              </span>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
