import React, { useState } from 'react';
import { CloudOff, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDateTimeEs } from '@/lib/utils';
import type { OfflineStampOperation } from '@/types/loyalty';

export interface OfflineSyncIndicatorProps {
  isOnline: boolean;
  isSyncing: boolean;
  queue: OfflineStampOperation[];
  onSyncNow: () => Promise<void>;
}

export const OfflineSyncIndicator: React.FC<OfflineSyncIndicatorProps> = ({
  isOnline,
  isSyncing,
  queue,
  onSyncNow,
}) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className={
        !isOnline
          ? 'rounded-xl border border-[#7C48F0]/45 bg-[#1B1528] px-4 py-3 text-xs space-y-2'
          : queue.length > 0
            ? 'rounded-xl border border-[#2F6BFF]/40 bg-[#121829] px-4 py-3 text-xs space-y-2'
            : 'rounded-xl border border-white/[0.08] bg-[#151515] px-4 py-2.5 text-xs'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {isOnline ? (
            <Wifi className="h-4 w-4 text-[#34D399] shrink-0" />
          ) : (
            <WifiOff className="h-4 w-4 text-[#A78BFA] shrink-0" />
          )}
          <div className="min-w-0">
            <p className="font-semibold text-white">
              {isOnline
                ? queue.length > 0
                  ? `${queue.length} sello(s) pendientes por sincronizar`
                  : 'Modo caja conectado · Sincronización en tiempo real'
                : 'Modo sin conexión activo · Escáner operativo'}
            </p>
            <p className="text-[11px] text-[#8C8C8C] mt-0.5">
              {isOnline
                ? queue.length > 0
                  ? 'Conecta y sincroniza los sellos capturados sin internet.'
                  : 'Si falla internet en caja, puedes seguir escaneando QR normalmente.'
                : 'Los sellos se guardan en este dispositivo y se enviarán automáticamente al volver la red.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {queue.length > 0 && (
            <>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setExpanded((v) => !v)}
              >
                <CloudOff className="h-3.5 w-3.5" />
                <span>{expanded ? 'Ocultar cola' : `Ver cola (${queue.length})`}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!isOnline || isSyncing}
                onClick={() => void onSyncNow()}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Sincronizando...' : 'Sincronizar ahora'}</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {expanded && queue.length > 0 && (
        <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
          {queue.map((op) => (
            <div
              key={op.operationId}
              className="flex items-center justify-between gap-2 text-[11px] text-[#B8C2E0]"
            >
              <span className="truncate font-medium text-white">
                {op.customerName} · {op.action === 'redeem' ? 'Canje' : '+1 Sello'}
              </span>
              <span className="font-mono-tabular text-[#8C8C8C] shrink-0">
                {formatDateTimeEs(op.createdAt)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
