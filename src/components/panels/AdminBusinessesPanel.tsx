import React, { useMemo, useState } from 'react';
import { Building2, Clock, CreditCard, Pencil, Plus, Power, Search } from 'lucide-react';
import { getBusinessTrialInfo, useLoyalty } from '@/context/LoyaltyContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FancyButton } from '@/components/ui/fancy-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LogoUploader } from '@/components/ui/logo-uploader';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCurrencyCOP, sanitizeImageUrl } from '@/lib/utils';
import type { Business, PlanStatus } from '@/types/loyalty';

export const AdminBusinessesPanel: React.FC = () => {
  const {
    businesses,
    createBusiness,
    updateBusiness,
    toggleBusinessActive,
    assignTrialPeriod,
    activatePaidPlan,
  } = useLoyalty();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'trial' | 'inactive'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBiz, setEditingBiz] = useState<Business | null>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [monthlyFee, setMonthlyFee] = useState('119000');
  const [rewardTitle, setRewardTitle] = useState('1 bebida gratis');
  const [logoUrl, setLogoUrl] = useState('');
  const [planStatus, setPlanStatus] = useState<PlanStatus>('trial');
  const [trialDays, setTrialDays] = useState('7');
  const [saving, setSaving] = useState(false);

  const filteredBusinesses = useMemo(() => {
    return businesses.filter((b) => {
      const matchesSearch =
        b.name.toLowerCase().includes(search.toLowerCase()) ||
        b.category.toLowerCase().includes(search.toLowerCase());
      const matchesStatus =
        statusFilter === 'all'
          ? true
          : statusFilter === 'active'
            ? b.isActive && b.planStatus !== 'trial'
            : statusFilter === 'trial'
              ? b.isActive && b.planStatus === 'trial'
              : !b.isActive;
      return matchesSearch && matchesStatus;
    });
  }, [businesses, search, statusFilter]);

  const openCreateModal = () => {
    setEditingBiz(null);
    setName('');
    setCategory('Cafetería');
    setMonthlyFee('119000');
    setRewardTitle('1 bebida de especialidad gratis');
    setLogoUrl('');
    setPlanStatus('trial');
    setTrialDays('7');
    setModalOpen(true);
  };

  const openEditModal = (biz: Business) => {
    setEditingBiz(biz);
    setName(biz.name);
    setCategory(biz.category);
    setMonthlyFee(String(biz.monthlyFee));
    setRewardTitle(biz.rewardTitle);
    setLogoUrl(biz.logoUrl || '');
    setPlanStatus(biz.planStatus || 'paid');
    setTrialDays(String(biz.trialDays > 0 ? biz.trialDays : 7));
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !category.trim()) return;
    setSaving(true);
    const parsedTrialDays = planStatus === 'trial' ? Math.max(1, Number(trialDays) || 7) : 0;
    try {
      if (editingBiz) {
        await updateBusiness(editingBiz.id, {
          name: name.trim(),
          category: category.trim(),
          monthlyFee: Number(monthlyFee) || 0,
          rewardTitle: rewardTitle.trim(),
          logoUrl: logoUrl.trim(),
          planStatus,
          trialDays: parsedTrialDays,
        });
      } else {
        await createBusiness({
          name,
          category,
          monthlyFee: Number(monthlyFee) || 119000,
          rewardTitle,
          logoUrl: logoUrl.trim() || undefined,
          planStatus,
          trialDays: parsedTrialDays,
        });
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Gestión de negocios contratados
          </h2>
          <p className="text-sm text-[#8C8C8C]">
            Da de alta comercios, asigna periodos de prueba de 7 días, ajusta mensualidades o
            desactiva cuentas.
          </p>
        </div>

        <FancyButton type="button" onClick={openCreateModal}>
          <Plus className="h-4 w-4" />
          <span>Nuevo negocio</span>
        </FancyButton>
      </div>

      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="h-4 w-4 text-[#6E6E6E] absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Buscar por nombre o giro..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#111113] p-1 self-start overflow-x-auto">
              {(
                [
                  { key: 'all', label: 'Todos' },
                  { key: 'trial', label: 'Prueba 7 días' },
                  { key: 'active', label: 'Plan pagado' },
                  { key: 'inactive', label: 'Desactivados' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={
                    statusFilter === tab.key
                      ? 'rounded-md bg-[#1D1D1D] px-3 py-1.5 text-xs font-semibold text-white shadow-xs cursor-pointer whitespace-nowrap'
                      : 'rounded-md px-3 py-1.5 text-xs font-medium text-[#8C8C8C] hover:text-white cursor-pointer whitespace-nowrap'
                  }
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Negocio</TableHead>
                <TableHead>Mensualidad</TableHead>
                <TableHead>Plan y periodo</TableHead>
                <TableHead>Tarjeta</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredBusinesses.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-[#8C8C8C]">
                    No se encontraron negocios con ese criterio.
                  </TableCell>
                </TableRow>
              ) : (
                filteredBusinesses.map((biz) => {
                  const safeLogo = sanitizeImageUrl(biz.logoUrl);
                  const trialInfo = getBusinessTrialInfo(biz);
                  const formattedEndDate = trialInfo.endsAtDate
                    ? new Intl.DateTimeFormat('es-CO', {
                        day: '2-digit',
                        month: 'short',
                      }).format(trialInfo.endsAtDate)
                    : '';

                  return (
                    <TableRow key={biz.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          {safeLogo ? (
                            <img
                              src={safeLogo}
                              alt={biz.name}
                              referrerPolicy="no-referrer"
                              className="h-9 w-9 rounded-lg object-cover border border-white/10 shrink-0"
                            />
                          ) : (
                            <div className="h-9 w-9 rounded-lg bg-[#1D1D1D] border border-white/[0.08] flex items-center justify-center text-[#8C8C8C] shrink-0">
                              <Building2 className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-white truncate">{biz.name}</p>
                            <p className="text-xs text-[#8C8C8C] truncate">{biz.category}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono-tabular font-semibold text-white">
                        {formatCurrencyCOP(biz.monthlyFee)}/mes
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {!biz.isActive ? (
                          <span className="text-xs font-semibold text-[#8C8C8C]">Desactivado</span>
                        ) : trialInfo.isTrial ? (
                          <div>
                            <p
                              className={
                                trialInfo.isExpired
                                  ? 'text-xs font-semibold text-[#C4B5FD]'
                                  : 'text-xs font-semibold text-[#A78BFA]'
                              }
                            >
                              {trialInfo.isExpired
                                ? 'Prueba vencida'
                                : `Prueba · ${trialInfo.daysRemaining} día(s) rest.`}
                            </p>
                            {formattedEndDate && (
                              <p className="text-[11px] text-[#6E6E6E] font-mono-tabular">
                                Vence {formattedEndDate}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs font-semibold text-[#7AA2FF]">
                            Plan mensual activo
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-[#8C8C8C] font-mono-tabular">
                        {biz.isPublished ? 'Publicada' : 'Borrador'} · {biz.totalStamps} sellos
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2 flex-nowrap">
                          {!biz.isActive ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => openEditModal(biz)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                <span>Editar</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="accent"
                                onClick={() => void toggleBusinessActive(biz.id, true)}
                              >
                                <Power className="h-3.5 w-3.5" />
                                <span>Reactivar</span>
                              </Button>
                            </>
                          ) : (
                            <>
                              {trialInfo.isTrial && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="accent"
                                  onClick={() => void activatePaidPlan(biz.id)}
                                  title="Convertir a suscripción mensual pagada"
                                >
                                  <CreditCard className="h-3.5 w-3.5" />
                                  <span>Activar plan</span>
                                </Button>
                              )}

                              <div
                                role="group"
                                aria-label={`Acciones para ${biz.name}`}
                                className="inline-flex items-center h-9 rounded-lg border border-white/10 bg-[#151517] divide-x divide-white/10 overflow-hidden shrink-0"
                              >
                                <button
                                  type="button"
                                  onClick={() => void assignTrialPeriod(biz.id, 7)}
                                  title="Asignar o reiniciar periodo de prueba de 7 días"
                                  className="inline-flex items-center gap-1.5 h-full px-2.5 text-xs font-medium text-[#C4B5FD] hover:bg-white/[0.06] hover:text-white transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2F6BFF]"
                                >
                                  <Clock className="h-3.5 w-3.5 shrink-0" />
                                  <span>{trialInfo.isTrial ? '+7d' : 'Prueba 7d'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(biz)}
                                  title="Editar configuración del negocio"
                                  className="inline-flex items-center gap-1.5 h-full px-2.5 text-xs font-medium text-[#E5E7EB] hover:bg-white/[0.06] hover:text-white transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2F6BFF]"
                                >
                                  <Pencil className="h-3.5 w-3.5 shrink-0" />
                                  <span>Editar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void toggleBusinessActive(biz.id, false)}
                                  title="Desactivar negocio"
                                  aria-label={`Desactivar ${biz.name}`}
                                  className="inline-flex items-center justify-center w-9 h-full text-[#8C8C8C] hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-rose-500"
                                >
                                  <Power className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent onClose={() => setModalOpen(false)}>
          <DialogHeader>
            <DialogTitle>
              {editingBiz ? `Editar ${editingBiz.name}` : 'Alta de nuevo negocio'}
            </DialogTitle>
            <DialogDescription>
              {editingBiz
                ? 'Actualiza los datos de suscripción, periodo de prueba y configuración del comercio.'
                : 'Registra un nuevo comercio cliente y elige si inicia con prueba gratuita de 7 días o plan pagado.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="biz-name">Nombre del negocio</Label>
              <Input
                id="biz-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Café Bruma Tostadores"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="biz-category">Giro o categoría</Label>
                <Input
                  id="biz-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Ej. Cafetería"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="biz-fee">Mensualidad (COP)</Label>
                <Input
                  id="biz-fee"
                  type="number"
                  min={0}
                  step={5000}
                  value={monthlyFee}
                  onChange={(e) => setMonthlyFee(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="biz-plan-status">Modalidad de acceso</Label>
                <select
                  id="biz-plan-status"
                  value={planStatus}
                  onChange={(e) => setPlanStatus(e.target.value as PlanStatus)}
                  className="flex h-10 w-full rounded-lg border border-white/10 bg-[#1A1A1E] px-3 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6BFF]"
                >
                  <option value="trial">Periodo de prueba gratuito</option>
                  <option value="paid">Plan mensual pagado</option>
                </select>
              </div>

              {planStatus === 'trial' && (
                <div className="space-y-1.5">
                  <Label htmlFor="biz-trial-days">Días de prueba</Label>
                  <Input
                    id="biz-trial-days"
                    type="number"
                    min={1}
                    max={90}
                    value={trialDays}
                    onChange={(e) => setTrialDays(e.target.value)}
                    required
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="biz-reward">Recompensa predeterminada</Label>
              <Input
                id="biz-reward"
                value={rewardTitle}
                onChange={(e) => setRewardTitle(e.target.value)}
                placeholder="Ej. 1 bebida gratis"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="biz-logo">Logo del negocio (PNG, JPG o URL)</Label>
              <LogoUploader id="biz-logo" value={logoUrl} onChange={setLogoUrl} />
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <FancyButton type="submit" disabled={saving}>
                {saving ? 'Guardando...' : editingBiz ? 'Guardar cambios' : 'Crear negocio'}
              </FancyButton>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};
