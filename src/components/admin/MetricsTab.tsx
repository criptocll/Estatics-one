import { useEffect, useState } from 'react';
import { authFetch } from '../../lib/firebase.ts';
import { formatMxn, type MetricsDayPoint, type MetricsResponse } from '../../shared/types.ts';
import { formatDateShortEs } from '../../shared/time.ts';

function formatSlashDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  return `${d}/${m}/${y}`;
}

function formatComparison(current: number, previous: number, isCurrency = false): string {
  const diff = current - previous;
  if (diff === 0) return 'Igual que el periodo anterior';
  const sign = diff > 0 ? '+' : '';
  const val = isCurrency ? formatMxn(diff) : String(diff);
  return `${sign}${val} vs periodo anterior`;
}

export function MetricsTab() {
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [metrics, setMetrics] = useState<MetricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeBar, setActiveBar] = useState<MetricsDayPoint | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setActiveBar(null);

    authFetch(`/api/admin/metrics?period=${period}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudieron cargar las métricas.');
        return data as MetricsResponse;
      })
      .then((data) => {
        if (!active) return;
        setMetrics(data);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Error cargando métricas.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [period]);

  const maxCount = Math.max(
    4,
    ...(metrics?.current.dailyBreakdown.map((d) => d.count) ?? [0]),
  );
  const yTicks = [maxCount, Math.round((maxCount * 3) / 4), Math.round(maxCount / 2), Math.round(maxCount / 4), 0];
  const uniqueTicks = Array.from(new Set(yTicks)).sort((a, b) => b - a);

  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl font-semibold text-[#261d21]">Métrica</h1>

      {/* Rounded Segmented Pill Switch (matching metricas sketch) */}
      <div className="grid grid-cols-2 gap-1 rounded-full border border-[#efe8e5] bg-white p-1 shadow-xs">
        <button
          type="button"
          onClick={() => setPeriod('week')}
          className={`min-h-[42px] rounded-full text-xs font-semibold transition ${
            period === 'week'
              ? 'bg-[#9b4d6a] text-white'
              : 'text-[#6c5b62] hover:text-[#261d21]'
          }`}
        >
          Esta semana
        </button>
        <button
          type="button"
          onClick={() => setPeriod('month')}
          className={`min-h-[42px] rounded-full text-xs font-semibold transition ${
            period === 'month'
              ? 'bg-[#9b4d6a] text-white'
              : 'text-[#6c5b62] hover:text-[#261d21]'
          }`}
        >
          Este mes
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

      {loading || !metrics ? (
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-3xl bg-white" />
          ))}
        </div>
      ) : (
        <>
          {/* 2x2 KPI Grid */}
          <section className="grid grid-cols-2 gap-3">
            <div className="rounded-3xl border border-[#efe8e5] bg-white p-4 shadow-xs">
              <p className="text-[10px] font-medium tracking-[0.08em] text-[#8d7c83] uppercase">
                Total de citas
              </p>
              <p className="tabular-nums font-display mt-2 text-4xl font-semibold leading-none text-[#261d21]">
                {metrics.current.totalAppointments}
              </p>
              <p className="mt-2 text-[11px] text-[#6c5b62]">
                {formatComparison(
                  metrics.current.totalAppointments,
                  metrics.previous.totalAppointments,
                )}
              </p>
            </div>

            <div className="rounded-3xl border border-[#efe8e5] bg-white p-4 shadow-xs">
              <p className="text-[10px] font-medium tracking-[0.08em] text-[#8d7c83] uppercase">
                Servicios realizados
              </p>
              <p className="tabular-nums font-display mt-2 text-4xl font-semibold leading-none text-[#261d21]">
                {metrics.current.completedServices}
              </p>
              <p className="mt-2 text-[11px] text-[#6c5b62]">
                {formatComparison(
                  metrics.current.completedServices,
                  metrics.previous.completedServices,
                )}
              </p>
            </div>

            <div className="rounded-3xl border border-[#efe8e5] bg-white p-4 shadow-xs">
              <p className="text-[10px] font-medium tracking-[0.08em] text-[#8d7c83] uppercase">
                Ingresos estimados
              </p>
              <p className="tabular-nums font-display mt-2 text-3xl font-semibold leading-none text-[#261d21] sm:text-4xl">
                {formatMxn(metrics.current.estimatedRevenueMxn)}{' '}
                <span className="font-sans text-[11px] font-medium text-[#6c5b62]">MXN</span>
              </p>
              <p className="mt-2 text-[11px] text-[#6c5b62]">
                {formatComparison(
                  metrics.current.estimatedRevenueMxn,
                  metrics.previous.estimatedRevenueMxn,
                  true,
                )}
              </p>
            </div>

            <div className="rounded-3xl border border-[#efe8e5] bg-white p-4 shadow-xs">
              <p className="text-[10px] font-medium tracking-[0.08em] text-[#8d7c83] uppercase">
                No asistieron
              </p>
              <p className="tabular-nums font-display mt-2 text-4xl font-semibold leading-none text-[#261d21]">
                {metrics.current.noShows}
              </p>
              <p className="mt-2 text-[11px] text-[#6c5b62]">
                {formatComparison(metrics.current.noShows, metrics.previous.noShows)}
              </p>
            </div>
          </section>

          {/* Dashed-grid Bar Chart Card */}
          <section className="rounded-3xl border border-[#efe8e5] bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#261d21]">Citas por día</h2>
              <span className="tabular-nums text-[11px] text-[#6c5b62]">
                {formatSlashDate(metrics.rangeStart)} → {formatSlashDate(metrics.rangeEnd)}
              </span>
            </div>

            {activeBar && (
              <div className="mt-3 inline-flex rounded-xl bg-[#f5e7ec] px-3 py-1 text-xs font-medium text-[#8f3f5d]">
                {formatDateShortEs(activeBar.date)} · {activeBar.count}{' '}
                {activeBar.count === 1 ? 'cita' : 'citas'} · {formatMxn(activeBar.revenueMxn)} MXN
              </div>
            )}

            <div className="mt-5 flex gap-2.5">
              {/* Y-Axis Labels */}
              <div className="flex h-40 flex-col justify-between pb-6 text-right text-[10px] text-[#8d7c83] tabular-nums">
                {uniqueTicks.map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </div>

              {/* Plot Area */}
              <div className="no-scrollbar relative flex-1 overflow-x-auto">
                <div
                  className="relative h-40"
                  style={{ minWidth: period === 'month' ? '620px' : '100%' }}
                >
                  {/* Dashed gridlines */}
                  <div className="pointer-events-none absolute inset-x-0 top-1 bottom-6 flex flex-col justify-between">
                    {uniqueTicks.map((t) => (
                      <div key={t} className="w-full border-t border-dashed border-[#efe8e5]" />
                    ))}
                  </div>

                  {/* Bars + X labels */}
                  <div className="relative z-10 flex h-full items-end gap-1.5 sm:gap-2.5">
                    {metrics.current.dailyBreakdown.map((day) => {
                      const heightPct = day.count === 0 ? 0 : Math.max(8, (day.count / maxCount) * 100);
                      const isActive = activeBar?.date === day.date;
                      const dayNum = Number(day.date.split('-')[2]);
                      const xLabel = period === 'week' ? `${day.label} ${dayNum}` : day.label;

                      return (
                        <button
                          key={day.date}
                          type="button"
                          onClick={() => setActiveBar(day)}
                          className="group flex h-full flex-1 flex-col items-center justify-end focus:outline-none"
                        >
                          <div className="flex h-[calc(100%-1.5rem)] w-full items-end justify-center pt-1">
                            {day.count > 0 && (
                              <div
                                className={`w-full max-w-[28px] rounded-t-lg transition-all ${
                                  isActive ? 'bg-[#7d3a53]' : 'bg-[#9b4d6a] group-hover:bg-[#833e58]'
                                }`}
                                style={{ height: `${heightPct}%` }}
                              />
                            )}
                          </div>
                          <span className="tabular-nums mt-1.5 h-4 whitespace-nowrap text-[10px] text-[#6c5b62]">
                            {xLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <p className="px-1 text-xs leading-relaxed text-[#6c5b62]">
            Los ingresos estimados suman el precio de las citas completadas. No incluyen cobros en
            línea: el pago se recibe en el salón.
          </p>
        </>
      )}
    </div>
  );
}
