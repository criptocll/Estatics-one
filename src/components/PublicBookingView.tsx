import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  Clock,
  Lock,
  MapPin,
  MessageCircle,
  Scissors,
  Send,
  Sparkles,
  User,
} from 'lucide-react';
import {
  formatMxn,
  type AppointmentChannel,
  type AppointmentDTO,
  type AvailabilityResponse,
  type SalonDTO,
  type ServiceDTO,
  type TimeSlotOption,
} from '../shared/types.ts';
import {
  addDaysToDateKey,
  formatClockLabel,
  formatDateKeyInTz,
  formatDateLongEs,
  formatTimeDisplay,
  getTodayOpenStatus,
  getWeekdayIndex,
} from '../shared/time.ts';
import { PWAInstallButton } from './PWAControls.tsx';

interface PublicBookingViewProps {
  salonId: string;
  initialChannel: AppointmentChannel;
  onOpenOwnerLogin: () => void;
  onSalonLoaded?: (name: string) => void;
}

const STEP_LABELS: Record<1 | 2 | 3 | 4, string> = {
  1: 'Servicio',
  2: 'Estilista',
  3: 'Fecha y hora',
  4: 'Tus datos',
};

const DAY_SHORT_ES = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
const MONTH_SHORT_ES = [
  'ENE',
  'FEB',
  'MAR',
  'ABR',
  'MAY',
  'JUN',
  'JUL',
  'AGO',
  'SEP',
  'OCT',
  'NOV',
  'DIC',
];

function getDateParts(dateKey: string) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const wd = getWeekdayIndex(dateKey);
  return {
    weekdayShort: DAY_SHORT_ES[wd] ?? '',
    dayNumber: d,
    monthShort: MONTH_SHORT_ES[(m ?? 1) - 1] ?? '',
    year: y,
  };
}

export function PublicBookingView({
  salonId,
  initialChannel,
  onOpenOwnerLogin,
  onSalonLoaded,
}: PublicBookingViewProps) {
  const [salon, setSalon] = useState<SalonDTO | null>(null);
  const [services, setServices] = useState<ServiceDTO[]>([]);
  const [loadingSalon, setLoadingSalon] = useState(true);
  const [salonError, setSalonError] = useState<string | null>(null);

  // 4-step wizard matching user's sketches
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [selectedService, setSelectedService] = useState<ServiceDTO | null>(null);
  const [selectedStylist, setSelectedStylist] = useState<string>('any');

  const [todayKey, setTodayKey] = useState<string>(() =>
    formatDateKeyInTz(new Date(), 'America/Mexico_City'),
  );
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<TimeSlotOption | null>(null);

  // Client form
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Confirmation
  const [confirmed, setConfirmed] = useState<AppointmentDTO | null>(null);
  const [copiedMsg, setCopiedMsg] = useState(false);

  // Load salon + services
  useEffect(() => {
    let active = true;
    setLoadingSalon(true);
    setSalonError(null);

    fetch(`/api/public/salon?salon_id=${encodeURIComponent(salonId)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo cargar la estética.');
        return data as { salon: SalonDTO; services: ServiceDTO[] };
      })
      .then((data) => {
        if (!active) return;
        setSalon(data.salon);
        setServices(data.services);
        onSalonLoaded?.(data.salon.name);

        const tzToday = formatDateKeyInTz(new Date(), data.salon.timezone);
        setTodayKey(tzToday);

        // Preselect the first open date starting today
        let candidate = tzToday;
        for (let i = 0; i < 14; i++) {
          const wd = String(getWeekdayIndex(candidate));
          if (data.salon.openingHours[wd] && !data.salon.openingHours[wd].closed) {
            break;
          }
          candidate = addDaysToDateKey(candidate, 1);
        }
        setSelectedDate(candidate);
      })
      .catch((err) => {
        if (!active) return;
        setSalonError(err instanceof Error ? err.message : 'Error cargando la estética.');
      })
      .finally(() => {
        if (active) setLoadingSalon(false);
      });

    return () => {
      active = false;
    };
  }, [salonId, onSalonLoaded]);

  // Build upcoming 21 days for the horizontal day strip
  const upcomingDays = useMemo(() => {
    const list: string[] = [];
    let cursor = todayKey;
    for (let i = 0; i < 21; i++) {
      list.push(cursor);
      cursor = addDaysToDateKey(cursor, 1);
    }
    return list;
  }, [todayKey]);

  const fetchSlots = async (
    svc: ServiceDTO,
    dateKey: string,
    stylist: string,
    clearSelection = true,
  ) => {
    setLoadingSlots(true);
    setSubmitError(null);
    if (clearSelection) setSelectedSlot(null);
    try {
      const qs = new URLSearchParams({
        salon_id: salonId,
        date: dateKey,
        service_id: svc.id,
        stylist,
      });
      const res = await fetch(`/api/public/availability?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo consultar disponibilidad.');
      setAvailability(data as AvailabilityResponse);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'No pudimos consultar horarios disponibles.',
      );
    } finally {
      setLoadingSlots(false);
    }
  };

  useEffect(() => {
    if (!selectedService || !selectedDate || !salon) return;
    if (step !== 3 && step !== 4) return;
    void fetchSlots(selectedService, selectedDate, selectedStylist, step === 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedService?.id, selectedDate, selectedStylist, salon?.id, step]);

  const openStatus = useMemo(() => {
    if (!salon) return null;
    return getTodayOpenStatus(salon.openingHours, salon.timezone);
  }, [salon]);

  const canContinue = useMemo(() => {
    if (step === 1) return Boolean(selectedService);
    if (step === 2) return Boolean(selectedStylist);
    if (step === 3) return Boolean(selectedSlot);
    return (
      Boolean(selectedService && selectedSlot) &&
      clientName.trim().length >= 2 &&
      clientPhone.trim().length >= 4 &&
      !submitting
    );
  }, [step, selectedService, selectedStylist, selectedSlot, clientName, clientPhone, submitting]);

  const goStep = (next: 1 | 2 | 3 | 4) => {
    setSubmitError(null);
    setStep(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmBooking = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!salon || !selectedService || !selectedSlot) return;

    setSubmitting(true);
    setSubmitError(null);

    try {
      const res = await fetch('/api/public/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          salonId: salon.id,
          serviceId: selectedService.id,
          stylistName: selectedStylist,
          clientName: clientName.trim(),
          clientPhone: clientPhone.trim(),
          notes: notes.trim(),
          channel: initialChannel === 'messenger' ? 'messenger' : 'web',
          startsAt: selectedSlot.startsAt,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409) {
          await fetchSlots(selectedService, selectedDate, selectedStylist, true);
          setStep(3);
        }
        throw new Error(data.error || 'No se pudo confirmar tu cita.');
      }
      setConfirmed(data.appointment as AppointmentDTO);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'No pudimos confirmar tu cita. Intenta de nuevo.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrimaryBottomAction = () => {
    if (!canContinue) return;
    if (step === 1) goStep(2);
    else if (step === 2) goStep(3);
    else if (step === 3) goStep(4);
    else void handleConfirmBooking();
  };

  const resetBooking = () => {
    setConfirmed(null);
    setStep(1);
    setSelectedService(null);
    setSelectedSlot(null);
    setSelectedStylist('any');
    setClientName('');
    setClientPhone('');
    setNotes('');
    setSubmitError(null);
    setCopiedMsg(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const buildConfirmationMessage = (appt: AppointmentDTO, s: SalonDTO) => {
    const localDate = formatDateKeyInTz(new Date(appt.startsAt), s.timezone);
    const startLabel = formatTimeDisplay(appt.startsAt, s.timezone);
    const endLabel = formatTimeDisplay(appt.endsAt, s.timezone);
    return [
      `Hola, confirmé mi cita en ${s.name}:`,
      `• Servicio: ${appt.serviceName}`,
      `• Estilista: ${appt.stylistName}`,
      `• Fecha: ${formatDateLongEs(localDate)}`,
      `• Horario: ${startLabel} a ${endLabel}`,
      `• Precio estimado: ${formatMxn(appt.priceMxn)} MXN (pago en la estética)`,
      `• Nombre: ${appt.clientName}`,
      appt.notes ? `• Nota: ${appt.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleCopyMessage = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg(true);
      window.setTimeout(() => setCopiedMsg(false), 2600);
    } catch {
      setCopiedMsg(false);
    }
  };

  if (loadingSalon) {
    return (
      <div className="min-h-screen bg-[#f8f5f4] px-4 py-6">
        <div className="mx-auto max-w-md space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 animate-pulse rounded-full bg-[#e8e0dd]" />
              <div className="space-y-1.5">
                <div className="h-4 w-28 animate-pulse rounded bg-[#e8e0dd]" />
                <div className="h-3 w-36 animate-pulse rounded bg-[#e8e0dd]" />
              </div>
            </div>
            <div className="h-9 w-28 animate-pulse rounded-full bg-white" />
          </div>
          <div className="h-16 w-3/4 animate-pulse rounded-2xl bg-[#efe8e5]" />
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-white" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (salonError || !salon) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#f8f5f4] px-4 text-center">
        <div className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-sm">
          <h1 className="font-display text-3xl font-semibold text-[#261d21]">
            Estética no disponible
          </h1>
          <p className="mt-2 text-sm text-[#6c5b62]">
            {salonError ?? 'Verifica el enlace de agendamiento o intenta más tarde.'}
          </p>
          <button
            type="button"
            onClick={onOpenOwnerLogin}
            className="mt-6 min-h-[44px] w-full rounded-xl bg-[#9b4d6a] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#833e58]"
          >
            Acceso dueña
          </button>
        </div>
      </div>
    );
  }

  const monogram = salon.name.trim().charAt(0).toUpperCase() || 'E';

  const SharedHeader = () => (
    <header className="pt-safe-top mx-auto flex max-w-md items-center justify-between gap-3 px-4 pt-5 pb-3 sm:max-w-lg sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <div className="font-display flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#9b4d6a] text-xl font-semibold text-white">
          {monogram}
        </div>
        <div className="min-w-0">
          <p className="font-display truncate text-lg font-semibold leading-tight text-[#261d21]">
            {salon.name}
          </p>
          {salon.address && (
            <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-[#6c5b62]">
              <MapPin className="h-3 w-3 shrink-0 text-[#9b4d6a]" />
              <span className="truncate">{salon.address}</span>
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <PWAInstallButton compact />
        <button
          type="button"
          onClick={onOpenOwnerLogin}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#e8e0dd] bg-white px-3 text-[11px] font-medium text-[#5e4d54] transition hover:border-[#9b4d6a]/40 hover:text-[#261d21] whitespace-nowrap"
        >
          <Lock className="h-3 w-3 text-[#8d7c83]" />
          Acceso dueña
        </button>
      </div>
    </header>
  );

  const SharedHero = () => (
    <section className="mx-auto max-w-md px-4 pt-3 pb-5 sm:max-w-lg sm:px-6">
      <p className="text-[11px] font-medium tracking-[0.14em] text-[#9b4d6a] uppercase">
        Reserva en línea
      </p>
      <h1 className="font-display mt-1.5 text-[2.35rem] font-medium leading-[1.06] text-[#261d21] sm:text-5xl [text-wrap:balance]">
        Tu próxima cita, sin llamadas.
      </h1>
      {openStatus && (
        <div className="mt-3.5 inline-flex items-center gap-2 rounded-full bg-[#f5e7ec] px-3.5 py-1.5 text-xs font-medium text-[#8f3f5d]">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span>{openStatus.label}</span>
        </div>
      )}
    </section>
  );

  // CONFIRMATION SCREEN (agendar_cita_5)
  if (confirmed) {
    const confirmMsg = buildConfirmationMessage(confirmed, salon);
    const localDateKey = formatDateKeyInTz(new Date(confirmed.startsAt), salon.timezone);
    const cleanPhone = salon.phoneWhatsapp.replace(/\D/g, '');
    const waHref = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(confirmMsg)}`
      : `https://wa.me/?text=${encodeURIComponent(confirmMsg)}`;

    return (
      <div className="min-h-screen bg-[#f8f5f4] pb-12">
        <SharedHeader />
        <SharedHero />

        <main className="mx-auto max-w-md px-4 sm:max-w-lg sm:px-6">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#e6f3eb] text-[#246842]">
              <Check className="h-7 w-7" strokeWidth={2.5} />
            </div>
            <h2 className="font-display mt-4 text-3xl font-semibold text-[#261d21]">
              ¡Cita confirmada!
            </h2>
            <p className="mt-1 text-sm text-[#6c5b62]">
              Te esperamos en {salon.name}. Guarda estos detalles.
            </p>
          </div>

          <div className="mt-6 rounded-3xl border border-[#efe8e5] bg-white p-5 shadow-xs">
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <Scissors className="mt-0.5 h-4 w-4 shrink-0 text-[#9b4d6a]" />
                <div>
                  <p className="text-[11px] font-medium tracking-[0.08em] text-[#8d7c83] uppercase">
                    Servicio
                  </p>
                  <p className="mt-0.5 text-sm font-medium text-[#261d21]">
                    {confirmed.serviceName}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <User className="mt-0.5 h-4 w-4 shrink-0 text-[#9b4d6a]" />
                <div>
                  <p className="text-[11px] font-medium tracking-[0.08em] text-[#8d7c83] uppercase">
                    Estilista
                  </p>
                  <p className="mt-0.5 text-sm font-medium text-[#261d21]">
                    {confirmed.stylistName}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#9b4d6a]" />
                <div>
                  <p className="text-[11px] font-medium tracking-[0.08em] text-[#8d7c83] uppercase">
                    Fecha
                  </p>
                  <p className="mt-0.5 text-sm font-medium capitalize text-[#261d21]">
                    {formatDateLongEs(localDateKey)}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#9b4d6a]" />
                <div>
                  <p className="text-[11px] font-medium tracking-[0.08em] text-[#8d7c83] uppercase">
                    Horario
                  </p>
                  <p className="tabular-nums mt-0.5 text-sm font-medium text-[#261d21]">
                    {formatTimeDisplay(confirmed.startsAt, salon.timezone)} –{' '}
                    {formatTimeDisplay(confirmed.endsAt, salon.timezone)}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-baseline justify-between border-t border-[#f2ecea] pt-4">
              <span className="text-xs text-[#6c5b62]">Precio estimado</span>
              <span className="tabular-nums font-display text-2xl font-semibold text-[#261d21]">
                {formatMxn(confirmed.priceMxn)} MXN
              </span>
            </div>
          </div>

          <div className="mt-4 rounded-2xl bg-[#f5e7ec]/70 px-4 py-3 text-center text-xs text-[#5e4d54]">
            El pago se realiza directamente en la estética. Llega 5 minutos antes.
          </div>

          <div className="mt-5 space-y-2.5">
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#9b4d6a] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#833e58]"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              Enviar confirmación por WhatsApp
            </a>

            <button
              type="button"
              onClick={() => void handleCopyMessage(confirmMsg)}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-[#e8e0dd] bg-white px-4 py-2.5 text-sm font-medium text-[#261d21] transition hover:bg-[#f2ecea]"
            >
              {copiedMsg ? (
                <>
                  <Check className="h-4 w-4 text-[#246842]" />
                  Mensaje copiado para Messenger
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 text-[#9b4d6a]" />
                  Copiar confirmación para Messenger
                </>
              )}
            </button>

            <button
              type="button"
              onClick={resetBooking}
              className="flex min-h-[48px] w-full items-center justify-center rounded-2xl border border-[#e8e0dd] bg-white px-4 py-2.5 text-sm font-semibold text-[#261d21] transition hover:bg-[#f2ecea]"
            >
              Agendar otra cita
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8f5f4] pb-28">
      <SharedHeader />
      <SharedHero />

      {/* 4-Segment Progress Bar */}
      <section className="mx-auto max-w-md px-4 sm:max-w-lg sm:px-6">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#6c5b62]">Paso {step} de 4</span>
          <span className="font-semibold text-[#261d21]">{STEP_LABELS[step]}</span>
        </div>
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {[1, 2, 3, 4].map((seg) => (
            <div
              key={seg}
              className={`h-1 rounded-full transition-colors ${
                seg <= step ? 'bg-[#9b4d6a]' : 'bg-[#e6dde0]'
              }`}
            />
          ))}
        </div>
      </section>

      <main className="mx-auto max-w-md px-4 pt-5 sm:max-w-lg sm:px-6">
        {step > 1 && (
          <button
            type="button"
            onClick={() => goStep((step - 1) as 1 | 2 | 3)}
            className="mb-3 inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-[#6c5b62] transition hover:text-[#261d21]"
          >
            <ChevronLeft className="h-4 w-4" />
            Atrás
          </button>
        )}

        {/* PASO 1 — SERVICIO */}
        {step === 1 && (
          <section>
            <p className="text-[11px] font-medium tracking-[0.12em] text-[#9b4d6a] uppercase">
              Paso 1
            </p>
            <h2 className="font-display mt-1 text-3xl font-semibold text-[#261d21]">
              ¿Qué te vas a hacer?
            </h2>
            <p className="mt-1 text-sm text-[#6c5b62]">
              Elige el servicio y verás los horarios que caben completos.
            </p>

            {services.length === 0 ? (
              <div className="mt-6 rounded-2xl border border-dashed border-[#d8cdd1] bg-white px-5 py-10 text-center text-sm text-[#6c5b62]">
                Esta estética aún no ha publicado servicios.
              </div>
            ) : (
              <div className="mt-5 space-y-2.5">
                {services.map((svc) => {
                  const isSelected = selectedService?.id === svc.id;
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => {
                        setSelectedService(svc);
                        setSelectedSlot(null);
                      }}
                      className={`flex min-h-[76px] w-full items-center justify-between gap-4 rounded-2xl border bg-white px-4 py-3.5 text-left transition ${
                        isSelected
                          ? 'border-[#9b4d6a] ring-1 ring-[#9b4d6a]/20'
                          : 'border-[#efe8e5] hover:border-[#d6c2c9]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-semibold text-[#261d21]">
                          {svc.name}
                        </p>
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-[#6c5b62]">
                          <Clock className="h-3.5 w-3.5 shrink-0 text-[#8d7c83]" />
                          <span className="tabular-nums">{svc.durationMin} minutos</span>
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <span className="tabular-nums font-display text-xl font-semibold text-[#261d21]">
                          {formatMxn(svc.priceMxn)}
                        </span>
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-full border transition ${
                            isSelected
                              ? 'border-[#9b4d6a] bg-[#9b4d6a] text-white'
                              : 'border-[#d6cbd0] bg-white'
                          }`}
                        >
                          {isSelected && <Check className="h-3 w-3" strokeWidth={3} />}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* PASO 2 — ESTILISTA */}
        {step === 2 && (
          <section>
            <p className="text-[11px] font-medium tracking-[0.12em] text-[#9b4d6a] uppercase">
              Paso 2
            </p>
            <h2 className="font-display mt-1 text-3xl font-semibold text-[#261d21]">
              ¿Con quién?
            </h2>
            <p className="mt-1 text-sm text-[#6c5b62]">
              Si no tienes preferencia, te asignamos a la primera estilista libre.
            </p>

            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedStylist('any');
                  setSelectedSlot(null);
                }}
                className={`flex min-h-[72px] w-full items-center justify-between gap-3 rounded-2xl border bg-white px-4 py-3 text-left transition ${
                  selectedStylist === 'any'
                    ? 'border-[#9b4d6a] ring-1 ring-[#9b4d6a]/20'
                    : 'border-[#efe8e5] hover:border-[#d6c2c9]'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f5e7ec] text-[#9b4d6a]">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#261d21]">Cualquiera disponible</p>
                    <p className="text-xs text-[#6c5b62]">Más horarios para elegir</p>
                  </div>
                </div>
                {selectedStylist === 'any' && (
                  <Check className="h-4 w-4 shrink-0 text-[#9b4d6a]" strokeWidth={2.5} />
                )}
              </button>

              {salon.stylists.map((name) => {
                const isSelected = selectedStylist === name;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => {
                      setSelectedStylist(name);
                      setSelectedSlot(null);
                    }}
                    className={`flex min-h-[68px] w-full items-center justify-between gap-3 rounded-2xl border bg-white px-4 py-3 text-left transition ${
                      isSelected
                        ? 'border-[#9b4d6a] ring-1 ring-[#9b4d6a]/20'
                        : 'border-[#efe8e5] hover:border-[#d6c2c9]'
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="font-display flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f5e7ec] text-base font-semibold text-[#9b4d6a]">
                        {name.trim().charAt(0).toUpperCase()}
                      </div>
                      <span className="text-sm font-semibold text-[#261d21]">{name}</span>
                    </div>
                    {isSelected && (
                      <Check className="h-4 w-4 shrink-0 text-[#9b4d6a]" strokeWidth={2.5} />
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* PASO 3 — FECHA Y HORA */}
        {step === 3 && (
          <section>
            <p className="text-[11px] font-medium tracking-[0.12em] text-[#9b4d6a] uppercase">
              Paso 3
            </p>
            <h2 className="font-display mt-1 text-3xl font-semibold text-[#261d21]">
              ¿Cuándo te queda?
            </h2>
            <p className="mt-1 text-sm text-[#6c5b62]">
              Los horarios que no alcanzan para tu servicio ({selectedService?.durationMin} min) se
              ocultan o deshabilitan automáticamente.
            </p>

            {/* Horizontal scrollable day cards */}
            <div className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6">
              {upcomingDays.map((dateKey) => {
                const { weekdayShort, dayNumber, monthShort } = getDateParts(dateKey);
                const wd = String(getWeekdayIndex(dateKey));
                const isClosed = salon.openingHours[wd]?.closed ?? false;
                const isSelected = selectedDate === dateKey;

                return (
                  <button
                    key={dateKey}
                    type="button"
                    disabled={isClosed}
                    onClick={() => setSelectedDate(dateKey)}
                    className={`flex min-h-[82px] min-w-[66px] shrink-0 flex-col items-center justify-center rounded-2xl border px-2 py-2.5 transition ${
                      isSelected
                        ? 'border-[#9b4d6a] bg-[#9b4d6a] text-white'
                        : isClosed
                          ? 'cursor-not-allowed border-[#efe8e5] bg-[#f2ecea]/60 text-[#b7a9ae]'
                          : 'border-[#efe8e5] bg-white text-[#261d21] hover:border-[#d6c2c9]'
                    }`}
                  >
                    <span
                      className={`text-[10px] font-semibold tracking-wider ${
                        isSelected ? 'text-white/90' : isClosed ? 'text-[#b7a9ae]' : 'text-[#8d7c83]'
                      }`}
                    >
                      {weekdayShort}
                    </span>
                    <span className="tabular-nums font-display mt-0.5 text-2xl font-semibold leading-none">
                      {dayNumber}
                    </span>
                    <span
                      className={`mt-1 text-[10px] font-medium ${
                        isSelected ? 'text-white/85' : isClosed ? 'text-[#b7a9ae]' : 'text-[#8d7c83]'
                      }`}
                    >
                      {isClosed ? 'CERR.' : monthShort}
                    </span>
                  </button>
                );
              })}
            </div>

            {submitError && (
              <div
                role="alert"
                className="mt-4 rounded-2xl border border-[#e7c4cd] bg-[#fdf3f5] px-4 py-3 text-xs text-[#7f2f45]"
              >
                {submitError}
              </div>
            )}

            {/* 3-Column Consistent Time Grid */}
            <div className="mt-5">
              {loadingSlots ? (
                <div className="grid grid-cols-3 gap-2">
                  {Array.from({ length: 12 }).map((_, idx) => (
                    <div key={idx} className="h-12 animate-pulse rounded-xl bg-white" />
                  ))}
                </div>
              ) : availability?.isClosed ? (
                <div className="rounded-2xl border border-[#efe8e5] bg-white px-4 py-8 text-center text-sm text-[#6c5b62]">
                  La estética permanece cerrada este día.
                </div>
              ) : !availability || availability.slots.filter((s) => s.available).length === 0 ? (
                <div className="rounded-2xl border border-[#efe8e5] bg-white px-4 py-8 text-center text-sm text-[#6c5b62]">
                  No quedan horarios disponibles para esta fecha. Prueba otro día o selecciona
                  "Cualquiera disponible".
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    {availability.slots.map((slot) => {
                      const isSelected = selectedSlot?.startsAt === slot.startsAt;
                      return (
                        <button
                          key={slot.startsAt}
                          type="button"
                          disabled={!slot.available}
                          onClick={() => {
                            setSelectedSlot(slot);
                            setSubmitError(null);
                          }}
                          className={`tabular-nums flex min-h-[46px] items-center justify-center rounded-xl border px-2 text-xs font-medium transition ${
                            isSelected
                              ? 'border-[#9b4d6a] bg-[#9b4d6a] text-white'
                              : slot.available
                                ? 'border-[#efe8e5] bg-white text-[#261d21] hover:border-[#9b4d6a]/50'
                                : 'cursor-not-allowed border-transparent bg-[#f0eaeb] text-[#b4a6ab] line-through'
                          }`}
                        >
                          {formatClockLabel(slot.time)}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 flex items-center gap-4 text-[11px] text-[#6c5b62]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#9b4d6a]" />
                      Disponible
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#ddd5d8]" />
                      Ocupado
                    </span>
                  </div>
                </>
              )}
            </div>
          </section>
        )}

        {/* PASO 4 — TUS DATOS */}
        {step === 4 && (
          <form onSubmit={(e) => void handleConfirmBooking(e)}>
            <p className="text-[11px] font-medium tracking-[0.12em] text-[#9b4d6a] uppercase">
              Paso 4
            </p>
            <h2 className="font-display mt-1 text-3xl font-semibold text-[#261d21]">Tus datos</h2>
            <p className="mt-1 text-sm text-[#6c5b62]">
              Solo los usamos para identificarte en la estética.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label htmlFor="client-name" className="block text-xs font-medium text-[#4f4147]">
                  Nombre completo *
                </label>
                <input
                  id="client-name"
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Ana Martínez"
                  className="mt-1.5 min-h-[48px] w-full rounded-2xl border border-[#e8e0dd] bg-white px-4 text-sm text-[#261d21] placeholder:text-[#a6969c] focus:border-[#9b4d6a] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="client-phone" className="block text-xs font-medium text-[#4f4147]">
                  WhatsApp o teléfono *
                </label>
                <input
                  id="client-phone"
                  type="text"
                  required
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="55 1234 5678 o @usuario"
                  className="mt-1.5 min-h-[48px] w-full rounded-2xl border border-[#e8e0dd] bg-white px-4 text-sm text-[#261d21] placeholder:text-[#a6969c] focus:border-[#9b4d6a] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="client-notes" className="block text-xs font-medium text-[#4f4147]">
                  Nota para tu estilista <span className="text-[#8d7c83]">(opcional)</span>
                </label>
                <textarea
                  id="client-notes"
                  rows={3}
                  maxLength={400}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Alergias, referencias o algo que debamos saber"
                  className="mt-1.5 w-full rounded-2xl border border-[#e8e0dd] bg-white px-4 py-3 text-sm text-[#261d21] placeholder:text-[#a6969c] focus:border-[#9b4d6a] focus:outline-none"
                />
              </div>
            </div>

            {/* Summary Card ("TU CITA") */}
            <div className="mt-5 rounded-3xl border border-[#efe8e5] bg-white p-5">
              <p className="text-[11px] font-medium tracking-[0.12em] text-[#9b4d6a] uppercase">
                Tu cita
              </p>
              <div className="mt-3 space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#6c5b62]">Servicio</span>
                  <span className="text-right font-semibold text-[#261d21]">
                    {selectedService?.name}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#6c5b62]">Estilista</span>
                  <span className="font-semibold text-[#261d21]">
                    {selectedStylist === 'any' ? 'Cualquiera disponible' : selectedStylist}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#6c5b62]">Cuándo</span>
                  <span className="text-right font-semibold capitalize text-[#261d21]">
                    {selectedDate && selectedSlot
                      ? `${formatDateLongEs(selectedDate)} · ${formatTimeDisplay(selectedSlot.startsAt, salon.timezone)}`
                      : '—'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between border-t border-[#f2ecea] pt-3">
                  <span className="text-xs text-[#6c5b62]">Precio estimado</span>
                  <span className="tabular-nums font-display text-xl font-semibold text-[#261d21]">
                    {selectedService ? `${formatMxn(selectedService.priceMxn)} MXN` : '—'}
                  </span>
                </div>
              </div>

              <div className="mt-3.5 rounded-xl bg-[#f8eff3] px-3.5 py-2.5 text-xs text-[#5e4d54]">
                El pago se realiza directamente en la estética el día de tu cita.
              </div>
            </div>

            {submitError && (
              <div
                role="alert"
                className="mt-4 rounded-2xl border border-[#e7c4cd] bg-[#fdf3f5] px-4 py-3 text-xs text-[#7f2f45]"
              >
                {submitError}
              </div>
            )}
          </form>
        )}
      </main>

      {/* Fixed Sticky Bottom CTA Bar (matching sketches) */}
      <div className="pb-safe-nav fixed right-0 bottom-0 left-0 z-40 border-t border-[#e8e0dd] bg-[#f8f5f4]/95 px-4 pt-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-md items-center gap-4 sm:max-w-lg">
          <div className="shrink-0">
            <p className="text-[10px] font-medium tracking-[0.1em] text-[#8d7c83] uppercase">
              Estimado
            </p>
            <p className="tabular-nums font-display text-xl font-semibold leading-tight text-[#261d21]">
              {selectedService ? formatMxn(selectedService.priceMxn) : '—'}{' '}
              <span className="font-sans text-[11px] font-medium text-[#6c5b62]">MXN</span>
            </p>
          </div>

          <button
            type="button"
            disabled={!canContinue}
            onClick={handlePrimaryBottomAction}
            className="flex min-h-[48px] flex-1 items-center justify-center rounded-2xl bg-[#9b4d6a] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#833e58] disabled:cursor-not-allowed disabled:bg-[#c8a3b2]"
          >
            {step === 4 ? (submitting ? 'Confirmando...' : 'Confirmar cita') : 'Continuar'}
          </button>
        </div>
      </div>
    </div>
  );
}
