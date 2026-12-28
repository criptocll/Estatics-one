import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRightLeft,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  RotateCcw,
  Trash2,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import {
  CHANNEL_LABELS,
  formatMxn,
  STATUS_LABELS,
  type AppointmentChannel,
  type AppointmentDTO,
  type AppointmentStatus,
  type SalonDTO,
  type ServiceDTO,
} from '../../shared/types.ts';
import {
  addDaysToDateKey,
  clockToMinutes,
  formatDateKeyInTz,
  formatDateLongEs,
  formatTimeDisplay,
  formatTimeInTz,
  minutesToClock,
  zonedDateTimeToUtc,
} from '../../shared/time.ts';

interface AgendaTabProps {
  salon: SalonDTO;
  services: ServiceDTO[];
}

function getStatusStyles(status: AppointmentStatus, isBlock: boolean): string {
  if (isBlock) {
    return 'bg-[#f2ecea] text-[#5c4f54]';
  }
  if (status === 'completed') {
    return 'bg-[#e7f4ec] text-[#22613d]';
  }
  if (status === 'cancelled' || status === 'no_show') {
    return 'bg-[#fcecef] text-[#9c3246]';
  }
  return 'bg-[#f5ebf0] text-[#833e58]';
}

const TIME_OPTIONS: string[] = [];
for (let m = 7 * 60; m <= 22 * 60; m += 30) {
  TIME_OPTIONS.push(minutesToClock(m));
}

export function AgendaTab({ salon, services }: AgendaTabProps) {
  const todayKey = formatDateKeyInTz(new Date(), salon.timezone);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [stylistFilter, setStylistFilter] = useState<string>('all');
  const [appointments, setAppointments] = useState<AppointmentDTO[]>([]);
  const [activeScheduledCount, setActiveScheduledCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const [undoState, setUndoState] = useState<{
    appointmentId: string;
    previousStatus: AppointmentStatus;
    label: string;
  } | null>(null);

  const [modalMode, setModalMode] = useState<'new_appt' | 'block' | 'move' | null>(null);
  const [movingTarget, setMovingTarget] = useState<AppointmentDTO | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalSaving, setModalSaving] = useState(false);

  const [formServiceId, setFormServiceId] = useState<string>(services[0]?.id ?? '');
  const [formStylist, setFormStylist] = useState<string>(salon.stylists[0] ?? 'Principal');
  const [formDate, setFormDate] = useState<string>(selectedDate);
  const [formStartTime, setFormStartTime] = useState<string>('11:00');
  const [formEndTime, setFormEndTime] = useState<string>('12:00');
  const [formClientName, setFormClientName] = useState('');
  const [formClientPhone, setFormClientPhone] = useState('');
  const [formChannel, setFormChannel] = useState<AppointmentChannel>('panel');
  const [formNotes, setFormNotes] = useState('');

  useEffect(() => {
    if (!formServiceId && services.length > 0) {
      setFormServiceId(services[0].id);
    }
  }, [services, formServiceId]);

  const loadAgenda = async (dateKey = selectedDate, stylist = stylistFilter) => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ date: dateKey, stylist });
      const res = await authFetch(`/api/admin/appointments?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo cargar la agenda.');
      setAppointments(data.appointments as AppointmentDTO[]);
      setActiveScheduledCount(Number(data.activeScheduledCount ?? 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando agenda.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAgenda(selectedDate, stylistFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, stylistFilter, salon.id]);

  const totalNonBlocks = appointments.filter((a) => !a.isBlock).length;
  const totalBlocks = appointments.filter((a) => a.isBlock).length;

  const handleStatusChange = async (
    appt: AppointmentDTO,
    nextStatus: AppointmentStatus,
    skipUndo = false,
  ) => {
    setBusyActionId(appt.id);
    setError(null);
    const prevStatus = appt.status;
    try {
      const res = await authFetch(`/api/admin/appointments/${appt.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo cambiar el estado.');
      await loadAgenda(selectedDate, stylistFilter);
      if (!skipUndo) {
        setUndoState({
          appointmentId: appt.id,
          previousStatus: prevStatus,
          label: `Estado cambiado a ${STATUS_LABELS[nextStatus]}`,
        });
      } else {
        setUndoState(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la cita.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDeleteBlock = async (appt: AppointmentDTO) => {
    setBusyActionId(appt.id);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/appointments/${appt.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo eliminar el bloqueo.');
      await loadAgenda(selectedDate, stylistFilter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al eliminar.');
    } finally {
      setBusyActionId(null);
    }
  };

  const openNewAppointmentModal = () => {
    setModalError(null);
    setFormDate(selectedDate);
    setFormServiceId(services[0]?.id ?? '');
    setFormStylist(
      stylistFilter !== 'all' ? stylistFilter : (salon.stylists[0] ?? 'Principal'),
    );
    setFormStartTime('11:00');
    setFormClientName('');
    setFormClientPhone('');
    setFormChannel('panel');
    setFormNotes('');
    setModalMode('new_appt');
  };

  const openBlockModal = () => {
    setModalError(null);
    setFormDate(selectedDate);
    setFormStylist(
      stylistFilter !== 'all' ? stylistFilter : (salon.stylists[0] ?? 'Principal'),
    );
    setFormStartTime('14:00');
    setFormEndTime('15:00');
    setFormClientName('');
    setFormNotes('');
    setModalMode('block');
  };

  const openMoveModal = (appt: AppointmentDTO) => {
    setModalError(null);
    setMovingTarget(appt);
    const localDate = formatDateKeyInTz(new Date(appt.startsAt), salon.timezone);
    const localTime = formatTimeInTz(new Date(appt.startsAt), salon.timezone);
    setFormDate(localDate);
    setFormStartTime(localTime);
    setFormStylist(appt.stylistName);
    setModalMode('move');
  };

  const closeModal = () => {
    setModalMode(null);
    setMovingTarget(null);
    setModalError(null);
  };

  const handleSaveModal = async (e: FormEvent) => {
    e.preventDefault();
    setModalSaving(true);
    setModalError(null);

    try {
      const startsAt = zonedDateTimeToUtc(formDate, formStartTime, salon.timezone).toISOString();

      if (modalMode === 'new_appt') {
        if (!formServiceId) throw new Error('Selecciona un servicio.');
        const res = await authFetch('/api/admin/appointments', {
          method: 'POST',
          body: JSON.stringify({
            isBlock: false,
            serviceId: formServiceId,
            stylistName: formStylist,
            clientName: formClientName.trim(),
            clientPhone: formClientPhone.trim(),
            channel: formChannel,
            notes: formNotes.trim(),
            startsAt,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo agendar la cita.');
      } else if (modalMode === 'block') {
        if (clockToMinutes(formEndTime) <= clockToMinutes(formStartTime)) {
          throw new Error('La hora de fin debe ser posterior a la hora de inicio.');
        }
        const endsAt = zonedDateTimeToUtc(formDate, formEndTime, salon.timezone).toISOString();
        const res = await authFetch('/api/admin/appointments', {
          method: 'POST',
          body: JSON.stringify({
            isBlock: true,
            stylistName: formStylist,
            clientName: formClientName.trim() || 'Tiempo bloqueado',
            clientPhone: '',
            channel: 'panel',
            notes: formNotes.trim(),
            startsAt,
            endsAt,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo bloquear el horario.');
      } else if (modalMode === 'move' && movingTarget) {
        const res = await authFetch(`/api/admin/appointments/${movingTarget.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            startsAt,
            stylistName: formStylist,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo mover la cita.');
      }

      closeModal();
      setSelectedDate(formDate);
      await loadAgenda(formDate, stylistFilter);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Ocurrió un error al guardar.');
    } finally {
      setModalSaving(false);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Date Selector Pill Card (matching orden_del_dia sketch) */}
      <div className="flex items-center justify-between gap-2 rounded-3xl border border-[#efe8e5] bg-white px-2 py-2.5 shadow-xs">
        <button
          type="button"
          onClick={() => setSelectedDate((d) => addDaysToDateKey(d, -1))}
          aria-label="Día anterior"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#5e4d54] transition hover:bg-[#f8f5f4]"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => setSelectedDate(todayKey)}
          className="min-w-0 text-center"
        >
          <p className="font-display text-xl font-semibold leading-tight text-[#261d21]">
            {selectedDate === todayKey ? 'Hoy' : 'Ir a hoy'}
          </p>
          <p className="truncate text-xs capitalize text-[#6c5b62]">
            {formatDateLongEs(selectedDate)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setSelectedDate((d) => addDaysToDateKey(d, 1))}
          aria-label="Día siguiente"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#5e4d54] transition hover:bg-[#f8f5f4]"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      {/* Signature Wine-Mauve Active Appointments Counter Card */}
      <section className="flex items-center justify-between gap-4 rounded-3xl bg-[#9b4d6a] px-5 py-4 text-white shadow-xs">
        <div>
          <p className="text-[11px] font-medium tracking-[0.12em] text-white/85 uppercase">
            Citas activas
          </p>
          <p className="tabular-nums font-display mt-0.5 text-5xl font-semibold leading-none">
            {activeScheduledCount}
          </p>
        </div>

        <div className="space-y-1 text-right text-xs text-white/90">
          <p className="tabular-nums">
            {totalNonBlocks} {totalNonBlocks === 1 ? 'programada' : 'programadas'} en total
          </p>
          <p className="tabular-nums">
            {totalBlocks} {totalBlocks === 1 ? 'bloqueo' : 'bloqueos'}
          </p>
        </div>
      </section>

      {/* Stylist Filter Chips */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
        <button
          type="button"
          onClick={() => setStylistFilter('all')}
          className={`min-h-[36px] shrink-0 rounded-full px-4 text-xs font-semibold transition whitespace-nowrap ${
            stylistFilter === 'all'
              ? 'bg-[#9b4d6a] text-white'
              : 'border border-[#e8e0dd] bg-white text-[#5e4d54] hover:border-[#d6c2c9]'
          }`}
        >
          Todo
        </button>
        {salon.stylists.map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStylistFilter(st)}
            className={`min-h-[36px] shrink-0 rounded-full px-4 text-xs font-medium transition whitespace-nowrap ${
              stylistFilter === st
                ? 'bg-[#9b4d6a] text-white'
                : 'border border-[#e8e0dd] bg-white text-[#5e4d54] hover:border-[#d6c2c9]'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Side-by-side Action Buttons */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={openNewAppointmentModal}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#9b4d6a] px-3 text-sm font-semibold text-white transition hover:bg-[#833e58]"
        >
          <CalendarPlus className="h-4 w-4 shrink-0" />
          Nueva cita
        </button>
        <button
          type="button"
          onClick={openBlockModal}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-[#e8e0dd] bg-white px-3 text-sm font-semibold text-[#261d21] transition hover:bg-[#f2ecea]"
        >
          <Clock className="h-4 w-4 shrink-0 text-[#5e4d54]" />
          Bloquear
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-[#e7c4cd] bg-[#fdf3f5] px-4 py-3 text-xs text-[#7f2f45]"
        >
          {error}
        </div>
      )}

      {/* Chronological List */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="h-28 animate-pulse rounded-3xl bg-white" />
          ))}
        </div>
      ) : appointments.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#e2d8db] bg-white/80 px-6 py-12 text-center">
          <h3 className="text-sm font-semibold text-[#261d21]">Sin citas este día</h3>
          <p className="mt-1 text-xs text-[#6c5b62]">
            Agrega una cita o bloquea un horario.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {appointments.map((appt) => {
            const isBusy = busyActionId === appt.id;
            const statusClass = getStatusStyles(appt.status, appt.isBlock);
            const startText = formatTimeDisplay(appt.startsAt, salon.timezone);
            const endText = formatTimeDisplay(appt.endsAt, salon.timezone);

            return (
              <article
                key={appt.id}
                className={`rounded-3xl border border-[#efe8e5] bg-white p-4 shadow-xs transition sm:p-5 ${
                  appt.status === 'cancelled' ? 'opacity-70' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span className="tabular-nums font-semibold text-[#261d21]">
                        {startText} – {endText}
                      </span>
                      <span aria-hidden="true" className="text-[#c6b9be]">
                        ·
                      </span>
                      <span className="text-[#6c5b62]">{appt.stylistName}</span>
                      {!appt.isBlock && (
                        <>
                          <span aria-hidden="true" className="text-[#c6b9be]">
                            ·
                          </span>
                          <span className="text-[#6c5b62]">
                            {CHANNEL_LABELS[appt.channel] ?? appt.channel}
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="mt-1.5 flex items-center gap-2 text-base font-semibold text-[#261d21]">
                      {appt.isBlock && <Lock className="h-4 w-4 shrink-0 text-[#6c5b62]" />}
                      <span className="truncate">{appt.clientName}</span>
                    </h3>

                    {!appt.isBlock && (
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-[#5e4d54]">
                        <span>{appt.serviceName}</span>
                        <span aria-hidden="true" className="text-[#c6b9be]">
                          ·
                        </span>
                        <span className="tabular-nums font-semibold text-[#9b4d6a]">
                          {formatMxn(appt.priceMxn)}
                        </span>
                      </div>
                    )}

                    {appt.clientPhone && !appt.isBlock && (
                      <p className="mt-1 text-xs text-[#6c5b62]">Contacto: {appt.clientPhone}</p>
                    )}

                    {appt.notes && (
                      <p className="mt-2 rounded-xl bg-[#f8f5f4] px-3 py-1.5 text-xs text-[#5e4d54]">
                        {appt.notes}
                      </p>
                    )}
                  </div>

                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${statusClass}`}
                  >
                    {appt.isBlock ? 'Bloqueo' : STATUS_LABELS[appt.status]}
                  </span>
                </div>

                {/* Quick Actions */}
                <div className="mt-3.5 flex flex-wrap gap-1.5 border-t border-[#f2ecea] pt-3">
                  {appt.isBlock ? (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openMoveModal(appt)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#f8f5f4] px-3 text-xs font-medium text-[#261d21] transition hover:bg-[#efe8e5]"
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5 text-[#6c5b62]" />
                        Mover
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteBlock(appt)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#fcecef] px-3 text-xs font-medium text-[#9c3246] transition hover:bg-[#f7d8de]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Quitar
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openMoveModal(appt)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#f8f5f4] px-3 text-xs font-medium text-[#261d21] transition hover:bg-[#efe8e5]"
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5 text-[#6c5b62]" />
                        Mover
                      </button>

                      {appt.status !== 'completed' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusChange(appt, 'completed')}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#e7f4ec] px-3 text-xs font-medium text-[#22613d] transition hover:bg-[#d5ebd9]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Completada
                        </button>
                      )}

                      {appt.status !== 'no_show' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusChange(appt, 'no_show')}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#fcecef] px-3 text-xs font-medium text-[#9c3246] transition hover:bg-[#f7d8de]"
                        >
                          <UserX className="h-3.5 w-3.5" />
                          No asistió
                        </button>
                      )}

                      {appt.status !== 'cancelled' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusChange(appt, 'cancelled')}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#fcecef] px-3 text-xs font-medium text-[#9c3246] transition hover:bg-[#f7d8de]"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancelar
                        </button>
                      )}

                      {appt.status !== 'scheduled' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusChange(appt, 'scheduled', true)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#f5ebf0] px-3 text-xs font-medium text-[#833e58] transition hover:bg-[#ebd7e1]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reactivar
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Undo Snackbar */}
      {undoState && (
        <div className="fixed bottom-24 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 items-center justify-between gap-3 rounded-2xl bg-[#261d21] px-4 py-3 text-xs text-white shadow-xl">
          <span className="truncate">{undoState.label}</span>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const target = appointments.find((a) => a.id === undoState.appointmentId);
                if (target) {
                  void handleStatusChange(target, undoState.previousStatus, true);
                } else {
                  setUndoState(null);
                }
              }}
              className="rounded-lg bg-[#9b4d6a] px-2.5 py-1.5 font-semibold text-white hover:bg-[#b05b7a]"
            >
              Deshacer
            </button>
            <button
              type="button"
              onClick={() => setUndoState(null)}
              aria-label="Cerrar aviso"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-white/70 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Modal: Nueva cita / Bloquear / Mover */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#261d21]/45 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={closeModal}
        >
          <div
            className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#e8e0dd] sm:hidden" />
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-2xl font-semibold text-[#261d21]">
                {modalMode === 'new_appt'
                  ? 'Nueva cita'
                  : modalMode === 'block'
                    ? 'Bloquear horario'
                    : 'Mover horario'}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Cerrar"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#6c5b62] hover:bg-[#f2ecea]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="mt-3 rounded-2xl border border-[#e7c4cd] bg-[#fdf3f5] px-3.5 py-2.5 text-xs text-[#7f2f45]"
              >
                {modalError}
              </div>
            )}

            <form onSubmit={(e) => void handleSaveModal(e)} className="mt-4 space-y-3.5">
              {modalMode === 'new_appt' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-[#4f4147]">Servicio</label>
                    <select
                      required
                      value={formServiceId}
                      onChange={(e) => setFormServiceId(e.target.value)}
                      className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4]/60 px-3 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:bg-white focus:outline-none"
                    >
                      {services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} — {formatMxn(s.priceMxn)} ({s.durationMin} min)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#4f4147]">
                      Nombre de la clienta *
                    </label>
                    <input
                      type="text"
                      required
                      value={formClientName}
                      onChange={(e) => setFormClientName(e.target.value)}
                      placeholder="Ej. María López"
                      className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4]/60 px-3.5 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#4f4147]">
                        WhatsApp / contacto
                      </label>
                      <input
                        type="text"
                        value={formClientPhone}
                        onChange={(e) => setFormClientPhone(e.target.value)}
                        placeholder="Opcional"
                        className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4]/60 px-3.5 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#4f4147]">Canal</label>
                      <select
                        value={formChannel}
                        onChange={(e) => setFormChannel(e.target.value as AppointmentChannel)}
                        className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4]/60 px-3 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:bg-white focus:outline-none"
                      >
                        <option value="panel">Panel</option>
                        <option value="walk_in">Sin cita (walk-in)</option>
                        <option value="messenger">Messenger</option>
                        <option value="web">Web</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {modalMode === 'block' && (
                <div>
                  <label className="block text-xs font-medium text-[#4f4147]">
                    Motivo del bloqueo *
                  </label>
                  <input
                    type="text"
                    required
                    value={formClientName}
                    onChange={(e) => setFormClientName(e.target.value)}
                    placeholder="Ej. Comida, walk-in, capacitación..."
                    className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4]/60 px-3.5 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:bg-white focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4f4147]">Estilista</label>
                  <select
                    value={formStylist}
                    onChange={(e) => setFormStylist(e.target.value)}
                    className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4]/60 px-3 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:bg-white focus:outline-none"
                  >
                    {salon.stylists.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#4f4147]">Fecha</label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4]/60 px-3 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className={`grid gap-3 ${modalMode === 'block' ? 'grid-cols-2' : 'grid-cols-1'}`}>
                <div>
                  <label className="block text-xs font-medium text-[#4f4147]">Hora inicio</label>
                  <select
                    value={formStartTime}
                    onChange={(e) => setFormStartTime(e.target.value)}
                    className="tabular-nums mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4]/60 px-3 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:bg-white focus:outline-none"
                  >
                    {TIME_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                {modalMode === 'block' && (
                  <div>
                    <label className="block text-xs font-medium text-[#4f4147]">Hora fin</label>
                    <select
                      value={formEndTime}
                      onChange={(e) => setFormEndTime(e.target.value)}
                      className="tabular-nums mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4]/60 px-3 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:bg-white focus:outline-none"
                    >
                      {TIME_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {modalMode !== 'move' && (
                <div>
                  <label className="block text-xs font-medium text-[#4f4147]">Nota opcional</label>
                  <textarea
                    rows={2}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Detalles adicionales..."
                    className="mt-1 w-full rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4]/60 px-3.5 py-2.5 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:bg-white focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={modalSaving}
                className="mt-2 flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-[#9b4d6a] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#833e58] disabled:opacity-60"
              >
                {modalSaving
                  ? 'Validando horario...'
                  : modalMode === 'new_appt'
                    ? 'Guardar cita'
                    : modalMode === 'block'
                      ? 'Confirmar bloqueo'
                      : 'Guardar nuevo horario'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
