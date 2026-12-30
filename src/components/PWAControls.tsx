import { useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#e8e0dd] bg-white px-3 text-[11px] font-medium text-[#5e4d54] transition hover:border-[#9b4d6a]/40 hover:text-[#261d21]"
      >
        <Download className="h-3.5 w-3.5 text-[#9b4d6a]" />
        {compact ? 'Instalar' : 'Instalar app'}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#e8e0dd] bg-white px-3 text-[11px] font-medium text-[#5e4d54] transition hover:border-[#9b4d6a]/40 hover:text-[#261d21]"
        >
          <Download className="h-3.5 w-3.5 text-[#9b4d6a]" />
          {compact ? 'Instalar' : 'Instalar iOS'}
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-[#261d21]/45 p-4 backdrop-blur-xs sm:items-center"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-3xl border border-[#efe8e5] bg-white p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <h3 className="font-display text-2xl font-semibold text-[#261d21]">
                  Agregar a inicio
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Cerrar"
                  className="flex h-10 w-10 items-center justify-center rounded-full text-[#6c5b62] hover:bg-[#f2ecea]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm leading-relaxed text-[#5e4d54]">
                <li className="flex items-center gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#f5e7ec] text-xs font-semibold text-[#9b4d6a]">
                    1
                  </span>
                  <span>
                    Toca <Share className="mx-0.5 inline h-4 w-4 text-[#9b4d6a]" />{' '}
                    <strong className="text-[#261d21]">Compartir</strong> en la barra de Safari.
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#f5e7ec] text-xs font-semibold text-[#9b4d6a]">
                    2
                  </span>
                  <span>
                    Selecciona <strong className="text-[#261d21]">Agregar a inicio</strong>.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 flex min-h-[46px] w-full items-center justify-center rounded-2xl bg-[#9b4d6a] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#833e58]"
              >
                Entendido
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-24 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-[#261d21] px-4 py-2 text-xs font-medium text-white shadow-xl"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#e8b4c5]" />
      <span className="whitespace-nowrap">Sin conexión · Caché activa</span>
    </div>
  );
}
