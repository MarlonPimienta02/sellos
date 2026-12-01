import React, { useState } from 'react';
import { Download, WifiOff, Share, X } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-b from-[#2F6BFF] to-[#5A4CF5] px-3.5 py-2 text-xs font-semibold text-white hover:brightness-110 ring-1 ring-white/15 transition-all whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>Instalar App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#151515] px-3 py-2 text-xs font-medium text-white hover:bg-[#1D1D1D] transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
        >
          <Share className="h-3.5 w-3.5 text-[#7AA2FF]" />
          <span>Instalar PWA</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-md p-4">
            <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#151515] p-6 text-white shadow-2xl">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-semibold text-white">
                  Instalar SelloClub en iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Cerrar guía"
                  className="rounded-lg p-1.5 text-[#8C8C8C] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="space-y-2 text-sm text-[#8C8C8C]">
                <li>
                  1. Toca el botón <strong className="text-white">Compartir</strong> en la barra
                  inferior de Safari.
                </li>
                <li>
                  2. Desliza hacia abajo y selecciona{' '}
                  <strong className="text-white">Agregar a inicio</strong>.
                </li>
                <li>3. Confirma para usar tu wallet de sellos sin conexión.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-gradient-to-b from-[#2F6BFF] to-[#5A4CF5] py-2.5 text-sm font-medium text-white hover:brightness-110 transition-all cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-[#2F6BFF]/35 bg-[#151828]/95 backdrop-blur-md px-3.5 py-2 text-xs font-medium text-[#C7D7FF] shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 text-[#7AA2FF] shrink-0" />
      <span>Modo sin conexión — Mostrando tarjetas guardadas localmente</span>
    </div>
  );
};
