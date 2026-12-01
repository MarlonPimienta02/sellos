import React, { useState } from 'react';
import { ShieldCheck, ShieldPlus, Trash2 } from 'lucide-react';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '@/lib/firebase';
import { useLoyalty } from '@/context/LoyaltyContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FancyButton } from '@/components/ui/fancy-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export const AdminUsersPanel: React.FC = () => {
  const { adminInvites, inviteAdminByEmail, removeAdminInvite } = useLoyalty();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await inviteAdminByEmail(email);
      setEmail('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo autorizar el correo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-white">
          Gestión de administradores
        </h2>
        <p className="text-sm text-[#8C8C8C]">
          Solo un administrador existente puede autorizar nuevos usuarios administradores. Cualquier
          otra cuenta creada en la plataforma se asigna automáticamente como Negocio.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldPlus className="h-4 w-4 text-[#7AA2FF]" />
              <span>Crear usuario administrador</span>
            </CardTitle>
            <CardDescription>
              Ingresa el correo Google de la persona a la que deseas otorgar rol Administrador.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleCreateAdmin(e)} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="admin-email">Correo electrónico (Google)</Label>
                <Input
                  id="admin-email"
                  type="email"
                  placeholder="socio@tudominio.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              {errorMsg && (
                <p className="text-xs font-medium text-[#C4B5FD]" role="alert">
                  {errorMsg}
                </p>
              )}

              <FancyButton type="submit" className="w-full" disabled={submitting}>
                <ShieldPlus className="h-4 w-4" />
                <span>{submitting ? 'Autorizando...' : 'Autorizar como Administrador'}</span>
              </FancyButton>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Cuentas con acceso Administrador</CardTitle>
            <CardDescription>
              Al iniciar sesión con cualquiera de estos correos verificados, el sistema abrirá el
              Panel Administrador.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Correo autorizado</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell className="font-medium text-white">
                    {BOOTSTRAPPED_ADMIN_EMAIL}
                  </TableCell>
                  <TableCell className="text-xs text-[#7AA2FF] font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Principal
                    </span>
                  </TableCell>
                  <TableCell className="text-right text-xs text-[#6E6E6E]">Protegido</TableCell>
                </TableRow>

                {adminInvites.map((invite) => (
                  <TableRow key={invite.email}>
                    <TableCell className="font-medium text-white">{invite.email}</TableCell>
                    <TableCell className="text-xs text-[#8C8C8C]">Delegado</TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => void removeAdminInvite(invite.email)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[#A78BFA]" />
                        <span className="text-[#C4B5FD]">Revocar</span>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
