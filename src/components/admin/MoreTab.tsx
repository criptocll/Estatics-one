import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  LogOut,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Settings,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import {
  formatMxn,
  WEEKDAY_NAMES_FULL,
  type ClientSummaryDTO,
  type OpeningHoursMap,
  type SalonDTO,
} from '../../shared/types.ts';
import { formatDateShortEs } from '../../shared/time.ts';

type MoreSubView = 'menu' | 'clientas' | 'estilistas' | 'config';

const WEEKDAY_BUTTONS = [
  { key: '0', short: 'D', full: 'domingo' },
  { key: '1', short: 'L', full: 'lunes' },
  { key: '2', short: 'M', full: 'martes' },
  { key: '3', short: 'Mi', full: 'miércoles' },
  { key: '4', short: 'J', full: 'jueves' },
  { key: '5', short: 'V', full: 'viernes' },
  { key: '6', short: 'S', full: 'sábado' },
];

interface MoreTabProps {
  salon: SalonDTO;
  onSalonUpdated: (salon: SalonDTO) => void;
  onOpenPublicView: (salonId: string) => void;
  onSignOut: () => void;
}

export function MoreTab({
  salon,
  onSalonUpdated,
  onOpenPublicView,
  onSignOut,
}: MoreTabProps) {
  const [subView, setSubView] = useState<MoreSubView>('menu');

  // Clientas state
  const [clients, setClients] = useState<ClientSummaryDTO[]>([]);
  const [clientSearch, setClientSearch] = useState('');
  const [loadingClients, setLoadingClients] = useState(false);

  // Estilistas state
  const [stylistModalOpen, setStylistModalOpen] = useState(false);
  const [editingStylist, setEditingStylist] = useState<string | null>(null);
  const [stylistNameInput, setStylistNameInput] = useState('');
  const [stylistSaving, setStylistSaving] = useState(false);
  const [stylistError, setStylistError] = useState<string | null>(null);

  // Configuracion state
  const [cfgName, setCfgName] = useState(salon.name);
  const [cfgAddress, setCfgAddress] = useState(salon.address);
  const [cfgPhone, setCfgPhone] = useState(salon.phoneWhatsapp);
  const [cfgFacebook, setCfgFacebook] = useState(salon.facebookUrl);
  const [cfgOpenTime, setCfgOpenTime] = useState(salon.openingHours['1']?.open ?? '09:00');
  const [cfgCloseTime, setCfgCloseTime] = useState(salon.openingHours['1']?.close ?? '19:00');
  const [cfgHours, setCfgHours] = useState<OpeningHoursMap>(salon.openingHours);
  const [cfgSaving, setCfgSaving] = useState(false);
  const [cfgMsg, setCfgMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const publicLink = `${window.location.origin}/?salon_id=${encodeURIComponent(salon.id)}`;

  useEffect(() => {
    setCfgName(salon.name);
    setCfgAddress(salon.address);
    setCfgPhone(salon.phoneWhatsapp);
    setCfgFacebook(salon.facebookUrl);
    setCfgHours(salon.openingHours);
    const firstOpen = WEEKDAY_BUTTONS.map((d) => salon.openingHours[d.key]).find(
      (s) => s && !s.closed,
    );
    if (firstOpen) {
      setCfgOpenTime(firstOpen.open);
      setCfgCloseTime(firstOpen.close);
    }
  }, [salon]);

  useEffect(() => {
    if (subView !== 'clientas') return;
    let active = true;
    setLoadingClients(true);
    const timer = window.setTimeout(() => {
      const qs = clientSearch.trim() ? `?q=${encodeURIComponent(clientSearch.trim())}` : '';
      authFetch(`/api/admin/clients${qs}`)
        .then(async (res) => {
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Error');
          return data.clients as ClientSummaryDTO[];
        })
        .then((list) => {
          if (active) setClients(list);
        })
        .catch(() => {
          if (active) setClients([]);
        })
        .finally(() => {
          if (active) setLoadingClients(false);
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [subView, clientSearch]);

  const handleSaveStylist = async (e: FormEvent) => {
    e.preventDefault();
    const clean = stylistNameInput.trim();
    if (!clean) return;
    setStylistSaving(true);
    setStylistError(null);

    try {
      let body: Record<string, unknown>;
      if (editingStylist) {
        body = {
          stylists: salon.stylists.map((s) => (s === editingStylist ? clean : s)),
          renameStylist: { from: editingStylist, to: clean },
        };
      } else {
        if (salon.stylists.some((s) => s.toLowerCase() === clean.toLowerCase())) {
          throw new Error('Esa estilista ya está en la lista.');
        }
        body = { stylists: [...salon.stylists, clean] };
      }

      const res = await authFetch('/api/admin/salon', {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo guardar.');
      onSalonUpdated(data.salon as SalonDTO);
      setStylistModalOpen(false);
      setEditingStylist(null);
      setStylistNameInput('');
    } catch (err) {
      setStylistError(err instanceof Error ? err.message : 'Error al guardar.');
    } finally {
      setStylistSaving(false);
    }
  };

  const handleRemoveStylist = async (name: string) => {
    if (salon.stylists.length <= 1) {
      setStylistError('Debe haber al menos una estilista activa.');
      return;
    }
    setStylistError(null);
    try {
      const res = await authFetch('/api/admin/salon', {
        method: 'PATCH',
        body: JSON.stringify({
          stylists: salon.stylists.filter((s) => s !== name),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo quitar.');
      onSalonUpdated(data.salon as SalonDTO);
    } catch (err) {
      setStylistError(err instanceof Error ? err.message : 'Error al quitar estilista.');
    }
  };

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    setCfgSaving(true);
    setCfgMsg(null);
    try {
      const updatedHours: OpeningHoursMap = {};
      for (const d of WEEKDAY_BUTTONS) {
        updatedHours[d.key] = {
          open: cfgOpenTime,
          close: cfgCloseTime,
          closed: cfgHours[d.key]?.closed ?? false,
        };
      }
      const res = await authFetch('/api/admin/salon', {
        method: 'PATCH',
        body: JSON.stringify({
          name: cfgName.trim(),
          address: cfgAddress.trim(),
          phoneWhatsapp: cfgPhone.trim(),
          facebookUrl: cfgFacebook.trim(),
          openingHours: updatedHours,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo guardar la configuración.');
      onSalonUpdated(data.salon as SalonDTO);
      setCfgMsg({ type: 'ok', text: 'Configuración guardada.' });
    } catch (err) {
      setCfgMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al guardar.',
      });
    } finally {
      setCfgSaving(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicLink);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      setCopiedLink(false);
    }
  };

  // MENU HOME
  if (subView === 'menu') {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#261d21]">Más</h1>

        <div className="divide-y divide-[#f2ecea] overflow-hidden rounded-3xl border border-[#efe8e5] bg-white shadow-xs">
          <button
            type="button"
            onClick={() => setSubView('clientas')}
            className="flex min-h-[68px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-[#f8f5f4]/70"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f5e7ec] text-[#9b4d6a]">
                <Users className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#261d21]">Clientas</p>
                <p className="text-xs text-[#6c5b62]">Directorio e historial de citas</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#8d7c83]" />
          </button>

          <button
            type="button"
            onClick={() => setSubView('estilistas')}
            className="flex min-h-[68px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-[#f8f5f4]/70"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f5e7ec] text-[#9b4d6a]">
                <Pencil className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#261d21]">Estilistas</p>
                <p className="text-xs text-[#6c5b62]">
                  {salon.stylists.length}{' '}
                  {salon.stylists.length === 1 ? 'activa' : 'activas'} en tu estética
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#8d7c83]" />
          </button>

          <button
            type="button"
            onClick={() => setSubView('config')}
            className="flex min-h-[68px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-[#f8f5f4]/70"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f5e7ec] text-[#9b4d6a]">
                <Settings className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#261d21]">Configuración del salón</p>
                <p className="text-xs text-[#6c5b62]">Contacto, Facebook y horarios</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#8d7c83]" />
          </button>
        </div>

        <div className="divide-y divide-[#f2ecea] overflow-hidden rounded-3xl border border-[#efe8e5] bg-white shadow-xs">
          <button
            type="button"
            onClick={() => onOpenPublicView(salon.id)}
            className="flex min-h-[58px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-[#f8f5f4]/70"
          >
            <div className="flex items-center gap-3.5">
              <ExternalLink className="h-4 w-4 text-[#9b4d6a]" />
              <span className="text-sm font-medium text-[#261d21]">Ver vista pública</span>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#8d7c83]" />
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="flex min-h-[58px] w-full items-center justify-between gap-3 px-4 py-3 text-left text-[#9c3246] transition hover:bg-[#fdf3f5]"
          >
            <div className="flex items-center gap-3.5">
              <LogOut className="h-4 w-4" />
              <span className="text-sm font-medium">Cerrar sesión</span>
            </div>
          </button>
        </div>
      </div>
    );
  }

  // SUBVIEW: CLIENTAS (clientas_13ba1e3a.PNG)
  if (subView === 'clientas') {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setSubView('menu')}
          className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-[#6c5b62] hover:text-[#261d21]"
        >
          <ArrowLeft className="h-4 w-4" />
          Más
        </button>

        <div>
          <h1 className="font-display text-3xl font-semibold text-[#261d21]">Clientas</h1>
          <p className="text-xs text-[#6c5b62]">
            {clients.length} {clients.length === 1 ? 'clienta registrada' : 'clientas registradas'}
          </p>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#8d7c83]" />
          <input
            type="text"
            value={clientSearch}
            onChange={(e) => setClientSearch(e.target.value)}
            placeholder="Buscar por nombre o teléfono"
            className="min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-white py-2.5 pr-4 pl-11 text-sm text-[#261d21] placeholder:text-[#a6969c] focus:border-[#9b4d6a] focus:outline-none"
          />
        </div>

        {loadingClients ? (
          <div className="space-y-2.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-3xl bg-white" />
            ))}
          </div>
        ) : clients.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#e2d8db] bg-white px-6 py-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f5e7ec] text-[#9b4d6a]">
              <Users className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-sm font-semibold text-[#261d21]">Aún no tienes clientas</h2>
            <p className="mt-1 text-xs text-[#6c5b62]">
              Aquí verás a todas las personas que agenden contigo.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {clients.map((c) => {
              const phoneDigits = c.phone.replace(/\D/g, '');
              return (
                <article
                  key={c.key}
                  className="flex items-center justify-between gap-3 rounded-3xl border border-[#efe8e5] bg-white p-4 shadow-xs"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="font-display flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f5e7ec] text-base font-semibold text-[#9b4d6a]">
                      {c.name.trim().charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#261d21]">{c.name}</p>
                      <p className="truncate text-xs text-[#6c5b62]">
                        {c.phone || 'Sin teléfono'} · {c.totalVisits}{' '}
                        {c.totalVisits === 1 ? 'cita' : 'citas'}
                      </p>
                      <p className="tabular-nums mt-0.5 text-[11px] text-[#8d7c83]">
                        Última: {formatDateShortEs(c.lastVisitAt.slice(0, 10))} ·{' '}
                        {formatMxn(c.totalSpentMxn)}
                      </p>
                    </div>
                  </div>
                  {phoneDigits.length >= 7 && (
                    <a
                      href={`https://wa.me/${phoneDigits}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Escribir a ${c.name} por WhatsApp`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f5e7ec] text-[#9b4d6a] hover:bg-[#ebd7e1]"
                    >
                      <MessageCircle className="h-4 w-4" />
                    </a>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // SUBVIEW: ESTILISTAS (estilistas_02616da6.PNG)
  if (subView === 'estilistas') {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setSubView('menu')}
          className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-[#6c5b62] hover:text-[#261d21]"
        >
          <ArrowLeft className="h-4 w-4" />
          Más
        </button>

        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-semibold text-[#261d21]">Estilistas</h1>
            <p className="text-xs text-[#6c5b62]">
              {salon.stylists.length}{' '}
              {salon.stylists.length === 1 ? 'activa' : 'activas'} en tu estética
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingStylist(null);
              setStylistNameInput('');
              setStylistError(null);
              setStylistModalOpen(true);
            }}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full bg-[#9b4d6a] px-4 text-xs font-semibold text-white transition hover:bg-[#833e58]"
          >
            <Plus className="h-4 w-4" />
            Agregar
          </button>
        </div>

        {stylistError && (
          <div
            role="alert"
            className="rounded-2xl border border-[#e7c4cd] bg-[#fdf3f5] px-4 py-3 text-xs text-[#7f2f45]"
          >
            {stylistError}
          </div>
        )}

        <div className="space-y-2.5">
          {salon.stylists.map((name) => (
            <div
              key={name}
              className="flex items-center justify-between gap-3 rounded-3xl border border-[#efe8e5] bg-white p-4 shadow-xs"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="font-display flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f5e7ec] text-base font-semibold text-[#9b4d6a]">
                  {name.trim().charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#261d21]">{name}</p>
                  <p className="text-xs text-[#6c5b62]">Disponible para citas</p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditingStylist(name);
                    setStylistNameInput(name);
                    setStylistError(null);
                    setStylistModalOpen(true);
                  }}
                  aria-label={`Editar ${name}`}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-[#efe8e5] text-[#6c5b62] hover:bg-[#f2ecea]"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleRemoveStylist(name)}
                  aria-label={`Quitar a ${name}`}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-[#efe8e5] text-[#6c5b62] hover:bg-[#fcecef] hover:text-[#9c3246]"
                >
                  <UserMinus className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {stylistModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-[#261d21]/45 backdrop-blur-xs sm:items-center sm:p-4"
            onClick={() => setStylistModalOpen(false)}
          >
            <div
              className="w-full max-w-sm rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-2xl font-semibold text-[#261d21]">
                  {editingStylist ? 'Editar estilista' : 'Nueva estilista'}
                </h3>
                <button
                  type="button"
                  onClick={() => setStylistModalOpen(false)}
                  aria-label="Cerrar"
                  className="flex h-10 w-10 items-center justify-center rounded-full text-[#6c5b62] hover:bg-[#f2ecea]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <form onSubmit={(e) => void handleSaveStylist(e)} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#4f4147]">Nombre *</label>
                  <input
                    type="text"
                    required
                    value={stylistNameInput}
                    onChange={(e) => setStylistNameInput(e.target.value)}
                    placeholder="Ej. Andrea"
                    className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4]/60 px-3.5 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={stylistSaving}
                  className="flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-[#9b4d6a] text-sm font-semibold text-white hover:bg-[#833e58] disabled:opacity-60"
                >
                  {stylistSaving ? 'Guardando...' : 'Guardar'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // SUBVIEW: CONFIGURACIÓN DEL SALÓN (configuracion_del_salon_0e8d2a25.PNG)
  const closedLabels = WEEKDAY_BUTTONS.filter((d) => cfgHours[d.key]?.closed).map(
    (d) => WEEKDAY_NAMES_FULL[d.key]?.toLowerCase() ?? d.full,
  );

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => setSubView('menu')}
        className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-[#6c5b62] hover:text-[#261d21]"
      >
        <ArrowLeft className="h-4 w-4" />
        Más
      </button>

      <h1 className="font-display text-3xl font-semibold text-[#261d21]">
        Configuración del salón
      </h1>

      <form onSubmit={(e) => void handleSaveConfig(e)} className="space-y-4">
        <section className="rounded-3xl border border-[#efe8e5] bg-white p-5 shadow-xs">
          <p className="text-[11px] font-medium tracking-[0.12em] text-[#9b4d6a] uppercase">
            Datos de contacto
          </p>

          <div className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-[#4f4147]">Nombre del salón</label>
              <input
                type="text"
                required
                value={cfgName}
                onChange={(e) => setCfgName(e.target.value)}
                className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-white px-3.5 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4f4147]">Dirección</label>
              <input
                type="text"
                value={cfgAddress}
                onChange={(e) => setCfgAddress(e.target.value)}
                placeholder="Col. Roma Norte, CDMX"
                className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-white px-3.5 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4f4147]">WhatsApp del salón</label>
              <input
                type="text"
                value={cfgPhone}
                onChange={(e) => setCfgPhone(e.target.value)}
                placeholder="525512345678"
                className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-white px-3.5 text-sm text-[#261d21] focus:border-[#9b4d6a] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-[#6c5b62]">
                Con código de país, para el botón de confirmación.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4f4147]">Página de Facebook</label>
              <input
                type="url"
                value={cfgFacebook}
                onChange={(e) => setCfgFacebook(e.target.value)}
                placeholder="https://facebook.com/tuestetica"
                className="mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-white px-3.5 text-sm text-[#261d21] placeholder:text-[#a6969c] focus:border-[#9b4d6a] focus:outline-none"
              />
            </div>
          </div>
        </section>

        <section className="rounded-3xl border border-[#efe8e5] bg-white p-5 shadow-xs">
          <p className="text-[11px] font-medium tracking-[0.12em] text-[#9b4d6a] uppercase">
            Horario de atención
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4f4147]">Abre</label>
              <input
                type="time"
                value={cfgOpenTime}
                onChange={(e) => setCfgOpenTime(e.target.value)}
                className="tabular-nums mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-white px-3 text-sm text-[#261d21]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4f4147]">Cierra</label>
              <input
                type="time"
                value={cfgCloseTime}
                onChange={(e) => setCfgCloseTime(e.target.value)}
                className="tabular-nums mt-1 min-h-[46px] w-full rounded-2xl border border-[#e8e0dd] bg-white px-3 text-sm text-[#261d21]"
              />
            </div>
          </div>

          <div className="mt-4">
            <label className="block text-xs font-medium text-[#4f4147]">Días de atención</label>
            <div className="mt-2 grid grid-cols-7 gap-1.5">
              {WEEKDAY_BUTTONS.map((d) => {
                const isClosed = cfgHours[d.key]?.closed ?? false;
                return (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() =>
                      setCfgHours((prev) => ({
                        ...prev,
                        [d.key]: {
                          open: cfgOpenTime,
                          close: cfgCloseTime,
                          closed: !isClosed,
                        },
                      }))
                    }
                    aria-label={d.full}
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
        </section>

        {/* Shareable Booking Link */}
        <section className="rounded-3xl border border-[#efe8e5] bg-white p-5 shadow-xs">
          <p className="text-[11px] font-medium tracking-[0.12em] text-[#9b4d6a] uppercase">
            Enlace para clientas
          </p>
          <div className="mt-3 flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={publicLink}
              className="min-h-[44px] min-w-0 flex-1 rounded-2xl border border-[#e8e0dd] bg-[#f8f5f4] px-3 text-xs text-[#4f4147]"
            />
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-2xl border border-[#e8e0dd] bg-white px-3.5 text-xs font-semibold text-[#261d21]"
            >
              {copiedLink ? <Check className="h-4 w-4 text-[#246842]" /> : <Copy className="h-4 w-4 text-[#9b4d6a]" />}
              {copiedLink ? 'Copiado' : 'Copiar'}
            </button>
          </div>
        </section>

        {cfgMsg && (
          <div
            role="status"
            className={`rounded-2xl px-4 py-2.5 text-xs font-medium ${
              cfgMsg.type === 'ok'
                ? 'bg-[#e7f4ec] text-[#22613d]'
                : 'bg-[#fdf3f5] text-[#7f2f45]'
            }`}
          >
            {cfgMsg.text}
          </div>
        )}

        <button
          type="submit"
          disabled={cfgSaving}
          className="flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-[#9b4d6a] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#833e58] disabled:opacity-60"
        >
          {cfgSaving ? 'Guardando...' : 'Guardar cambios'}
        </button>
      </form>
    </div>
  );
}
