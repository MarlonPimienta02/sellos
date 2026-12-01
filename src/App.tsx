import React from 'react';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { LoyaltyProvider, useLoyalty } from '@/context/LoyaltyContext';
import { DashboardLayout } from '@/components/ui/dashboard-layout';
import { RoleGuard } from '@/components/ui/role-guard';
import { AdminMetrics } from '@/components/ui/admin-metrics';
import { AdminBusinessesPanel } from '@/components/panels/AdminBusinessesPanel';
import { AdminUsersPanel } from '@/components/panels/AdminUsersPanel';
import { BusinessDesignerPanel } from '@/components/panels/BusinessDesignerPanel';
import { AuthPortal } from '@/components/panels/AuthPortal';
import { StampScanner } from '@/components/ui/stamp-scanner';
import { BusinessMetrics } from '@/components/ui/business-metrics';
import { CustomerWallet } from '@/components/ui/customer-wallet';
import { GlassIrisOrb } from '@/components/ui/glass-iris-orb';

const AuthenticatedWorkspace: React.FC = () => {
  const {
    activeSection,
    adminMetrics,
    businesses,
    selectedBusiness,
    businessAnalytics,
  } = useLoyalty();

  switch (activeSection) {
    case 'admin-overview':
      return (
        <RoleGuard
          allowedRoles={['admin']}
          fallbackTitle="Panel exclusivo del Administrador"
          fallbackDescription="Solo los usuarios administradores autorizados pueden consultar las métricas globales."
        >
          <AdminMetrics metrics={adminMetrics} businesses={businesses} />
        </RoleGuard>
      );

    case 'admin-businesses':
      return (
        <RoleGuard
          allowedRoles={['admin']}
          fallbackTitle="Gestión de negocios contratados"
          fallbackDescription="Solo el administrador de la plataforma puede dar de alta, editar o desactivar comercios."
        >
          <AdminBusinessesPanel />
        </RoleGuard>
      );

    case 'admin-users':
      return (
        <RoleGuard
          allowedRoles={['admin']}
          fallbackTitle="Gestión de administradores"
          fallbackDescription="Solo un administrador existente puede crear otros usuarios administradores."
        >
          <AdminUsersPanel />
        </RoleGuard>
      );

    case 'business-scanner':
      return (
        <RoleGuard
          allowedRoles={['negocio']}
          fallbackTitle="Escáner exclusivo para Negocios"
          fallbackDescription="Inicia sesión con tu cuenta de Negocio para escanear códigos QR de clientes y asignar sellos."
        >
          <StampScanner />
        </RoleGuard>
      );

    case 'business-metrics':
      return (
        <RoleGuard
          allowedRoles={['negocio']}
          fallbackTitle="Métricas exclusivas del Negocio"
          fallbackDescription="Consulta aquí tus horarios de mayor afluencia y clientes poco frecuentes."
        >
          <BusinessMetrics
            businessName={selectedBusiness?.name || 'Tu negocio'}
            analytics={businessAnalytics}
          />
        </RoleGuard>
      );

    case 'business-designer':
    default:
      return (
        <RoleGuard
          allowedRoles={['negocio']}
          fallbackTitle="Diseñador exclusivo para Negocios"
          fallbackDescription="Personaliza y publica la tarjeta de sellos de tu negocio."
        >
          <BusinessDesignerPanel />
        </RoleGuard>
      );
  }
};

const RootRouter: React.FC = () => {
  const { authReady, authUser, isCustomerMode } = useLoyalty();

  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#0E0E0E] glass-iris-glow text-sm text-[#8C8C8C]">
        <GlassIrisOrb size="sm" />
        <span>Cargando SelloClub...</span>
      </div>
    );
  }

  // Customer QR Scan / Device Wallet flow (no user account, no dashboard sidebar)
  if (isCustomerMode) {
    return <CustomerWallet />;
  }

  // Unauthenticated Negocio / Admin Portal
  if (!authUser) {
    return <AuthPortal />;
  }

  // Strictly isolated Admin OR Negocio Dashboard
  return (
    <DashboardLayout>
      <AuthenticatedWorkspace />
    </DashboardLayout>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <LoyaltyProvider>
        <RootRouter />
      </LoyaltyProvider>
    </ErrorBoundary>
  );
}
