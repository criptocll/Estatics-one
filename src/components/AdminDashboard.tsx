import { useEffect, useState } from 'react';
import { BarChart3, CalendarDays, LogOut, Menu, Sparkles } from 'lucide-react';
import { authFetch, logOut } from '../lib/firebase.ts';
import type { SalonDTO, ServiceDTO } from '../shared/types.ts';
import { AgendaTab } from './admin/AgendaTab.tsx';
import { MetricsTab } from './admin/MetricsTab.tsx';
import { ServicesTab } from './admin/ServicesTab.tsx';
import { MoreTab } from './admin/MoreTab.tsx';
import { PWAInstallButton } from './PWAControls.tsx';

type AdminTabId = 'agenda' | 'metricas' | 'servicios' | 'mas';

interface AdminDashboardProps {
  onOpenPublicView: (salonId: string) => void;
  onSignedOut: () => void;
}

export function AdminDashboard({ onOpenPublicView, onSignedOut }: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTabId>('agenda');
  const [salon, setSalon] = useState<SalonDTO | null>(null);
  const [services, setServices] = useState<ServiceDTO[]>([]);
  const [ownerEmail, setOwnerEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    authFetch('/api/admin/me')
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo cargar tu cuenta.');
        return data as {
          user: { email: string };
          salon: SalonDTO;
          services: ServiceDTO[];
        };
      })
      .then((data) => {
        if (!active) return;
        setOwnerEmail(data.user.email);
        setSalon(data.salon);
        setServices(data.services);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Error cargando panel.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSignOut = async () => {
    await logOut();
    onSignedOut();
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8f5f4] p-4">
        <div className="mx-auto max-w-md space-y-4">
          <div className="h-14 animate-pulse rounded-2xl bg-white" />
          <div className="h-28 animate-pulse rounded-3xl bg-white" />
          <div className="h-32 animate-pulse rounded-3xl bg-white" />
        </div>
      </div>
    );
  }

  if (error || !salon) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8f5f4] p-4">
        <div className="max-w-sm rounded-3xl bg-white p-6 text-center shadow-sm">
          <h1 className="font-display text-2xl font-semibold text-[#261d21]">
            No pudimos abrir el panel
          </h1>
          <p className="mt-2 text-sm text-[#6c5b62]">
            {error ?? 'Intenta iniciar sesión de nuevo.'}
          </p>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="mt-5 min-h-[44px] w-full rounded-2xl bg-[#9b4d6a] px-4 text-sm font-medium text-white"
          >
            Volver a iniciar sesión
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8f5f4]">
      {/* Compact Sticky Top Header (matching sketches: PANEL / Salon Name + Logout circle) */}
      <header className="pt-safe-top sticky top-0 z-30 border-b border-[#e8e0dd]/70 bg-[#f8f5f4]/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-md items-center justify-between gap-3 px-4 sm:max-w-2xl sm:px-6">
          <div className="min-w-0">
            <p className="text-[10px] font-medium tracking-[0.14em] text-[#8d7c83] uppercase">
              Panel
            </p>
            <span className="font-display block truncate text-xl font-semibold leading-tight text-[#261d21]">
              {salon.name}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => void handleSignOut()}
              title={`Cerrar sesión (${ownerEmail})`}
              aria-label="Cerrar sesión"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#e8e0dd] bg-white text-[#5e4d54] transition hover:text-[#9c3246]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="pb-safe-content mx-auto max-w-md px-4 pt-4 sm:max-w-2xl sm:px-6">
        {activeTab === 'agenda' && <AgendaTab salon={salon} services={services} />}
        {activeTab === 'metricas' && <MetricsTab />}
        {activeTab === 'servicios' && (
          <ServicesTab
            salon={salon}
            services={services}
            onSalonUpdated={setSalon}
            onServicesUpdated={setServices}
          />
        )}
        {activeTab === 'mas' && (
          <MoreTab
            salon={salon}
            onSalonUpdated={setSalon}
            onOpenPublicView={onOpenPublicView}
            onSignOut={() => void handleSignOut()}
          />
        )}
      </main>

      {/* Rounded 4-tab Bottom Navigation Bar (Orden del día | Métrica | Servicios | Más) */}
      <nav
        aria-label="Navegación del panel"
        className="pb-safe-nav fixed right-0 bottom-0 left-0 z-40 rounded-t-3xl border-t border-[#efe8e5] bg-white/95 px-2 pt-2 shadow-[0_-4px_20px_rgba(38,29,33,0.04)] backdrop-blur-md"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('agenda')}
            className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 transition ${
              activeTab === 'agenda'
                ? 'bg-[#f5e7ec] text-[#9b4d6a]'
                : 'text-[#6c5b62] hover:text-[#261d21]'
            }`}
          >
            <CalendarDays className="h-4 w-4" strokeWidth={activeTab === 'agenda' ? 2.2 : 1.8} />
            <span className="whitespace-nowrap text-[10px] font-semibold">Orden del día</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('metricas')}
            className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 transition ${
              activeTab === 'metricas'
                ? 'bg-[#f5e7ec] text-[#9b4d6a]'
                : 'text-[#6c5b62] hover:text-[#261d21]'
            }`}
          >
            <BarChart3 className="h-4 w-4" strokeWidth={activeTab === 'metricas' ? 2.2 : 1.8} />
            <span className="whitespace-nowrap text-[10px] font-semibold">Métrica</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('servicios')}
            className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 transition ${
              activeTab === 'servicios'
                ? 'bg-[#f5e7ec] text-[#9b4d6a]'
                : 'text-[#6c5b62] hover:text-[#261d21]'
            }`}
          >
            <Sparkles className="h-4 w-4" strokeWidth={activeTab === 'servicios' ? 2.2 : 1.8} />
            <span className="whitespace-nowrap text-[10px] font-semibold">Servicios</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('mas')}
            className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 transition ${
              activeTab === 'mas'
                ? 'bg-[#f5e7ec] text-[#9b4d6a]'
                : 'text-[#6c5b62] hover:text-[#261d21]'
            }`}
          >
            <Menu className="h-4 w-4" strokeWidth={activeTab === 'mas' ? 2.2 : 1.8} />
            <span className="whitespace-nowrap text-[10px] font-semibold">Más</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
