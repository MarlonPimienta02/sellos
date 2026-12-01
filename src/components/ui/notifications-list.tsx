import React from 'react';
import { Bell, BellRing, Check, Gift, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDateTimeEs } from '@/lib/utils';
import type { CustomerNotification } from '@/types/loyalty';

export interface NotificationsListProps {
  notifications: CustomerNotification[];
  onMarkRead: (id: string) => Promise<void>;
  title?: string;
}

const TYPE_ICON: Record<
  CustomerNotification['type'],
  React.ComponentType<{ className?: string }>
> = {
  almost_full: BellRing,
  reward_ready: Gift,
  referral: UserPlus,
};

export const NotificationsList: React.FC<NotificationsListProps> = ({
  notifications,
  onMarkRead,
  title = 'Notificaciones',
}) => {
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Bell className="h-4 w-4 text-[#7AA2FF]" />
            <span>{title}</span>
          </CardTitle>
          <CardDescription>
            {unreadCount > 0
              ? `${unreadCount} notificación(es) sin leer`
              : 'Todas las notificaciones leídas'}
          </CardDescription>
        </div>
        {unreadCount > 0 && (
          <span className="font-mono-tabular text-xs font-semibold text-[#7AA2FF]">
            {unreadCount} nuevas
          </span>
        )}
      </CardHeader>
      <CardContent className="space-y-2.5">
        {notifications.length === 0 ? (
          <p className="text-xs text-[#8C8C8C] py-4 text-center">
            No tienes notificaciones pendientes en esta tarjeta.
          </p>
        ) : (
          notifications.map((notif) => {
            const Icon = TYPE_ICON[notif.type] || BellRing;
            return (
              <div
                key={notif.id}
                className={
                  notif.isRead
                    ? 'rounded-xl border border-white/[0.06] bg-[#141416] p-3 flex items-start justify-between gap-3 opacity-75'
                    : 'rounded-xl border border-[#2F6BFF]/35 bg-[#121829] p-3 flex items-start justify-between gap-3'
                }
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Icon
                    className={
                      notif.isRead
                        ? 'h-4 w-4 text-[#6E6E6E] shrink-0 mt-0.5'
                        : 'h-4 w-4 text-[#7AA2FF] shrink-0 mt-0.5'
                    }
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-xs font-semibold text-white">{notif.title}</p>
                      <span className="font-mono-tabular text-[10px] text-[#8C8C8C]">
                        · {formatDateTimeEs(notif.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#B8C2E0] mt-0.5 leading-relaxed">
                      {notif.message}
                    </p>
                  </div>
                </div>
                {!notif.isRead ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="shrink-0 h-8 px-2 text-xs text-[#7AA2FF]"
                    onClick={() => void onMarkRead(notif.id)}
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Leída</span>
                  </Button>
                ) : (
                  <span className="text-[11px] text-[#6E6E6E] shrink-0 pt-0.5">Leída</span>
                )}
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
};
