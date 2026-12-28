import { useEffect, useState, type FormEvent } from 'react';
import { Clock, Pencil, Plus, Scissors, Trash2, X } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import {
  formatMxn,
  WEEKDAY_NAMES_FULL,
  type OpeningHoursMap,
  type SalonDTO,
  type ServiceDTO,
} from '../../shared/types.ts';

interface ServicesTabProps {
  salon: SalonDTO;
  services: ServiceDTO[];
  onSalonUpdated: (salon: SalonDTO) => void;
  onServicesUpdated: (services: ServiceDTO[]) => void;
}

const WEEKDAY_BUTTONS = [
  { key: '0', short: 'D', full: 'domingo' },
  { key: '1', short: 'L', full: 'lunes' },
  { key: '2', short: 'M', full: 'martes' },
  { key: '3', short: 'Mi', full: 'miércoles' },
  { key: '4', short: 'J', full: 'jueves' },
  { key: '5', short: 'V', full: 'viernes' },
  { key: '6', short: 'S', full: 'sábado' },
];

export function ServicesTab({
  salon,
  services,
  onSalonUpdated,
  onServicesUpdated,
}: ServicesTabProps) {
  const [svcModalOpen, setSvcModalOpen] = useState(false);
  const [editingSvc, setEditingSvc] = useState<ServiceDTO | null>(null);
  const [svcName, setSvcName] = useState('');
  const [svcPrice, setSvcPrice] = useState('450');
  const [svcDuration, setSvcDuration] = useState('60');
  const [svcCategory, setSvcCategory] = useState('Cabello');
  const [svcSaving, setSvcSaving] = useState(false);
  const [svcError, setSvcError] = useState<string | null>(null);

  // Tu salón quick settings (matching servicios sketch)
  const [salonName, setSalonName] = useState(salon.name);
  const [salonAddress, setSalonAddress] = useState(salon.address);
  const [salonPhone, setSalonPhone] = useState(salon.phoneWhatsapp);
  const [openTime, setOpenTime] = useState(salon.openingHours['1']?.open ?? '09:00');
  const [closeTime, setCloseTime] = useState(salon.openingHours['1']?.close ?? '19:00');
  const [hours, setHours] = useState<OpeningHoursMap>(salon.openingHours);
  const [savingSalon, setSavingSalon] = useState(false);
  const [salonMsg, setSalonMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setSalonName(salon.name);
    setSalonAddress(salon.address);
    setSalonPhone(salon.phoneWhatsapp);
    setHours(salon.openingHours);
    const firstOpen = WEEKDAY_BUTTONS.map((d) => salon.openingHours[d.key]).find((s) => s && !s.closed);
    if (firstOpen) {
      setOpenTime(firstOpen.open);
      setCloseTime(firstOpen.close);
    }
  }, [salon]);

  const closedLabels = WEEKDAY_BUTTONS.filter((d) => hours[d.key]?.closed).map(
    (d) => WEEKDAY_NAMES_FULL[d.key]?.toLowerCase() ?? d.full,
  );

  const toggleDay = (dayKey: string) => {
    setHours((prev) => {
      const curr = prev[dayKey] ?? { open: openTime, close: closeTime, closed: false };
      return {
        ...prev,
        [dayKey]: {
          open: openTime,
          close: closeTime,
          closed: !curr.closed,
        },
      };
    });
  };

  const handleSaveSalon = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSalon(true);
    setSalonMsg(null);
    try {
      const updatedHours: OpeningHoursMap = {};
      for (const d of WEEKDAY_BUTTONS) {
        updatedHours[d.key] = {
          open: openTime,
          close: closeTime,
          closed: hours[d.key]?.closed ?? false,
        };
      }
      const res = await authFetch('/api/admin/salon', {
        method: 'PATCH',
        body: JSON.stringify({
          name: salonName.trim(),
          address: salonAddress.trim(),
          phoneWhatsapp: salonPhone.trim(),
          openingHours: updatedHours,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudieron guardar los cambios.');
      onSalonUpdated(data.salon as SalonDTO);
      setSalonMsg({ type: 'ok', text: 'Cambios guardados.' });
    } catch (err) {
      setSalonMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al guardar.',
      });
    } finally {
      setSavingSalon(false);
    }
  };

  const openNewService = () => {
    setEditingSvc(null);
    setSvcName('');
    setSvcPrice('450');
    setSvcDuration('60');
    setSvcCategory('Cabello');
    setSvcError(null);
    setSvcModalOpen(true);
  };

  const openEditService = (svc: ServiceDTO) => {
    setEditingSvc(svc);
    setSvcName(svc.name);
    setSvcPrice(String(svc.priceMxn));
    setSvcDuration(String(svc.durationMin));
    setSvcCategory(svc.category);
    setSvcError(null);
    setSvcModalOpen(true);
  };

  const handleSaveService = async (e: FormEvent) => {
    e.preventDefault();
    setSvcSaving(true);
    setSvcError(null);
    try {
      const payload = {
        name: svcName.trim(),
        priceMxn: Math.max(0, Math.round(Number(svcPrice))),
        durationMin: Math.max(15, Math.round(Number(svcDuration))),
        category: svcCategory.trim() || 'General',
      };

      const res = editingSvc
        ? await authFetch(`/api/admin/services/${editingSvc.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : await authFetch('/api/admin/services', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo guardar el servicio.');

      const listRes = await authFetch('/api/admin/services');
      const listData = await listRes.json();
      if (listRes.ok) {
        onServicesUpdated(listData.services as ServiceDTO[]);
      }
      setSvcModalOpen(false);
    } catch (err) {
      setSvcError(err instanceof Error ? err.message : 'Error guardando servicio.');
    } finally {
      setSvcSaving(false);
    }
  };

  const handleDeleteService = async (svc: ServiceDTO) => {
    setSvcError(null);
    try {
      const res = await authFetch(`/api/admin/services/${svc.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'No se pudo eliminar el servicio.');
      }
      onServicesUpdated(services.filter((s) => s.id !== svc.id));
    } catch (err) {
      setSvcError(err instanceof Error ? err.message : 'Error eliminando servicio.');
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl font-semibold text-[#261d21]">Servicios y horarios</h1>

      {/* TU SALÓN card matching servicios sketch */}
      <form
        onSubmit={(e) => void handleSaveSalon(e)}
        className="rounded-3xl border border-[#efe8e5] bg-white p-5 shadow-xs"
      >
        <p className="text-[11px] font-medium tracking-[0.12em] text-[#9b4d6a] uppercase">
          Tu salón
        </p>

        <div className="mt-4 space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[#4f4147]">Nombre</label>
            <input
              type="text"
              required
              value={salonName}
              onChange={(e) => setSalonName(e.target.value)}
              className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-white px-3.5 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4f4147]">Dirección</label>
            <input
              type="text"
              value={salonAddress}
              onChange={(e) => setSalonAddress(e.target.value)}
              placeholder="Col. Roma Norte, CDMX"
              className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-white px-3.5 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4f4147]">WhatsApp</label>
            <input
              type="text"
              value={salonPhone}
              onChange={(e) => setSalonPhone(e.target.value)}
              placeholder="525512345678"
              className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-white px-3.5 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4f4147]">Abre</label>
              <input
                type="time"
                value={openTime}
                onChange={(e) => setOpenTime(e.target.value)}
                className="tabular-nums mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-white px-3 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4f4147]">Cierra</label>
              <input
                type="time"
                value={closeTime}
                onChange={(e) => setCloseTime(e.target.value)}
                className="tabular-nums mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-white px-3 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4f4147]">Días abiertos</label>
            <div className="mt-2 grid grid-cols-7 gap-1.5">
              {WEEKDAY_BUTTONS.map((d) => {
                const isClosed = hours[d.key]?.closed ?? false;
                return (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => toggleDay(d.key)}
                    aria-label={d.full}
                    aria-pressed={!isClosed}
                    className={`flex min-h-[42px] items-center justify-center rounded-2xl border text-xs font-semibold transition ${
                      isClosed
                        ? 'border-[#e8e0dd] bg-white text-[#6c5b62]'
                        : 'border-[#9b4d6a] bg-[#9b4d6a] text-white'
                    }`}
                  >
                    {d.short}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-[#6c5b62]">
              {closedLabels.length === 0
                ? 'Abierto todos los días.'
                : `Descanso: ${closedLabels.join(', ')}.`}
            </p>
          </div>
        </div>

        {salonMsg && (
          <div
            role="status"
            className={`mt-3.5 rounded-2xl px-4 py-2.5 text-xs font-medium ${
              salonMsg.type === 'ok'
                ? 'bg-[#e7f4ec] text-[#22613d]'
                : 'bg-[#fdf3f5] text-[#7f2f45]'
            }`}
          >
            {salonMsg.text}
          </div>
        )}

        <button
          type="submit"
          disabled={savingSalon}
          className="mt-4 flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-[#9b4d6a] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#833e58] disabled:opacity-60"
        >
          {savingSalon ? 'Guardando...' : 'Guardar cambios'}
        </button>
      </form>

      {/* Servicios (N) card matching servicios sketch */}
      <section className="rounded-3xl border border-[#efe8e5] bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#261d21]">
            Servicios ({services.length})
          </h2>
          <button
            type="button"
            onClick={openNewService}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-full border border-[#e8e0dd] bg-white px-3.5 text-xs font-semibold text-[#261d21] transition hover:border-[#9b4d6a]/40"
          >
            <Plus className="h-3.5 w-3.5" />
            Agregar
          </button>
        </div>

        <div className="mt-3 divide-y divide-[#f2ecea]">
          {services.map((svc) => (
            <div key={svc.id} className="flex items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f5e7ec] text-[#9b4d6a]">
                  <Scissors className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#261d21]">{svc.name}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#6c5b62]">
                    <Clock className="h-3 w-3 shrink-0" />
                    <span className="tabular-nums">{svc.durationMin} minutos</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums font-medium text-[#261d21]">
                      {formatMxn(svc.priceMxn)}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => openEditService(svc)}
                  aria-label={`Editar ${svc.name}`}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#6c5b62] hover:bg-[#f2ecea]"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteService(svc)}
                  aria-label={`Eliminar ${svc.name}`}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#6c5b62] hover:bg-[#fcecef] hover:text-[#9c3246]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Service Create / Edit Modal */}
      {svcModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#261d21]/45 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setSvcModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#e8e0dd] sm:hidden" />
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-2xl font-semibold text-[#261d21]">
                {editingSvc ? 'Editar servicio' : 'Nuevo servicio'}
              </h3>
              <button
                type="button"
                onClick={() => setSvcModalOpen(false)}
                aria-label="Cerrar"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#6c5b62] hover:bg-[#f2ecea]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {svcError && (
              <div
                role="alert"
                className="mt-3 rounded-2xl border border-[#e7c4cd] bg-[#fdf3f5] px-3.5 py-2.5 text-xs text-[#7f2f45]"
              >
                {svcError}
              </div>
            )}

            <form onSubmit={(e) => void handleSaveService(e)} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#4f4147]">Nombre *</label>
                <input
                  type="text"
                  required
                  value={svcName}
                  onChange={(e) => setSvcName(e.target.value)}
                  placeholder="Ej. Corte y peinado"
                  className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4]/60 px-3.5 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4f4147]">Precio (MXN) *</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={svcPrice}
                    onChange={(e) => setSvcPrice(e.target.value)}
                    className="tabular-nums mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4]/60 px-3.5 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4f4147]">
                    Duración (min) *
                  </label>
                  <select
                    value={svcDuration}
                    onChange={(e) => setSvcDuration(e.target.value)}
                    className="tabular-nums mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4]/60 px-3 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:bg-white focus:outline-none"
                  >
                    <option value="30">30 min</option>
                    <option value="45">45 min</option>
                    <option value="60">60 min</option>
                    <option value="75">75 min</option>
                    <option value="90">90 min</option>
                    <option value="120">120 min</option>
                    <option value="150">150 min</option>
                    <option value="180">180 min</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4f4147]">Categoría</label>
                <input
                  type="text"
                  value={svcCategory}
                  onChange={(e) => setSvcCategory(e.target.value)}
                  placeholder="Cabello, Color, Uñas..."
                  className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4]/60 px-3.5 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={svcSaving}
                className="mt-2 flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-[#9b4d6a] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#833e58] disabled:opacity-60"
              >
                {svcSaving ? 'Guardando...' : 'Guardar servicio'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
