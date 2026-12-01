import React from 'react';
import { UserPlus } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatShortDateEs } from '@/lib/utils';
import type { ReferralRecord } from '@/types/loyalty';

export interface ReferralTableProps {
  referrals: ReferralRecord[];
  title?: string;
  description?: string;
}

export const ReferralTable: React.FC<ReferralTableProps> = ({
  referrals,
  title = 'Programa de referidos',
  description = 'Invitaciones registradas y sellos extra otorgados al completar la primera visita',
}) => {
  const completedCount = referrals.filter((r) => r.status === 'completed').length;
  const totalBonusStamps = referrals.reduce((sum, r) => sum + (r.bonusStampsAwarded || 0), 0);

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[#7AA2FF]" />
            <span>{title}</span>
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <div className="flex items-center gap-4 text-xs text-[#8C8C8C] font-mono-tabular shrink-0">
          <span>
            Completados: <strong className="text-white">{completedCount}</strong>
          </span>
          <span>·</span>
          <span>
            Sellos extra: <strong className="text-[#7AA2FF]">+{totalBonusStamps}</strong>
          </span>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Cliente que invitó</TableHead>
              <TableHead>Cliente invitado</TableHead>
              <TableHead>Fecha de registro</TableHead>
              <TableHead className="text-right">Sellos ganados</TableHead>
              <TableHead className="text-right">Estado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {referrals.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-[#8C8C8C]">
                  Aún no hay invitaciones por código de referido registradas.
                </TableCell>
              </TableRow>
            ) : (
              referrals.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium text-white">
                    <div>{row.referrerName}</div>
                    <div className="text-[11px] font-mono-tabular text-[#6E6E6E]">
                      {row.referralCode}
                    </div>
                  </TableCell>
                  <TableCell className="text-[#E5E7EB]">{row.referredName}</TableCell>
                  <TableCell className="font-mono-tabular text-xs text-[#8C8C8C]">
                    {formatShortDateEs(row.referredCreatedAt)}
                  </TableCell>
                  <TableCell className="text-right font-mono-tabular font-semibold text-[#7AA2FF]">
                    {row.bonusStampsAwarded > 0 ? `+${row.bonusStampsAwarded}` : '0'}
                  </TableCell>
                  <TableCell className="text-right text-xs font-semibold">
                    {row.status === 'completed' ? (
                      <span className="text-[#34D399]">Completado</span>
                    ) : (
                      <span className="text-[#A78BFA]">Pendiente</span>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
};
