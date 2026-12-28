export type AppointmentStatus = 'scheduled' | 'completed' | 'no_show' | 'cancelled';

export type AppointmentChannel = 'messenger' | 'web' | 'panel' | 'walk_in';

export interface DaySchedule {
  open: string; // HH:mm (24h)
  close: string; // HH:mm (24h)
  closed: boolean;
}

/** Indexed by weekday string '0' (Domingo) .. '6' (Sábado) */
export type OpeningHoursMap = Record<string, DaySchedule>;

export interface SalonDTO {
  id: string;
  name: string;
  timezone: string;
  phoneWhatsapp: string;
  facebookUrl: string;
  address: string;
  stylists: string[];
  openingHours: OpeningHoursMap;
  createdAt?: string | null;
}

export interface ClientSummaryDTO {
  key: string;
  name: string;
  phone: string;
  totalVisits: number;
  completedVisits: number;
  totalSpentMxn: number;
  lastVisitAt: string;
  lastServiceName: string;
}

export interface ServiceDTO {
  id: string;
  salonId: string;
  name: string;
  priceMxn: number;
  durationMin: number;
  category: string;
  active: boolean;
  createdAt?: string | null;
}

export interface AppointmentDTO {
  id: string;
  salonId: string;
  stylistName: string;
  serviceId: string | null;
  serviceName: string;
  priceMxn: number;
  durationMin: number;
  clientName: string;
  clientPhone: string;
  notes: string;
  channel: AppointmentChannel;
  startsAt: string; // ISO UTC
  endsAt: string; // ISO UTC
  status: AppointmentStatus;
  isBlock: boolean;
  createdAt?: string | null;
}

export interface BusyRangeDTO {
  stylistName: string;
  startsAt: string;
  endsAt: string;
}

export interface TimeSlotOption {
  time: string; // HH:mm in salon timezone
  startsAt: string; // ISO UTC
  endsAt: string; // ISO UTC
  available: boolean;
  availableStylists: string[];
}

export interface AvailabilityResponse {
  salonId: string;
  date: string; // YYYY-MM-DD
  timezone: string;
  isClosed: boolean;
  openTime: string | null;
  closeTime: string | null;
  slots: TimeSlotOption[];
  busyRanges: BusyRangeDTO[];
}

export interface MetricsDayPoint {
  date: string; // YYYY-MM-DD
  label: string; // e.g. "Lun"
  count: number;
  revenueMxn: number;
}

export interface MetricsPeriodSummary {
  totalAppointments: number;
  completedServices: number;
  estimatedRevenueMxn: number;
  noShows: number;
  cancelled: number;
  scheduled: number;
  dailyBreakdown: MetricsDayPoint[];
}

export interface MetricsResponse {
  period: 'week' | 'month';
  rangeStart: string;
  rangeEnd: string;
  current: MetricsPeriodSummary;
  previous: {
    totalAppointments: number;
    completedServices: number;
    estimatedRevenueMxn: number;
    noShows: number;
  };
}

export const DEFAULT_OPENING_HOURS: OpeningHoursMap = {
  '0': { open: '10:00', close: '16:00', closed: true }, // Domingo
  '1': { open: '10:00', close: '19:00', closed: false }, // Lunes
  '2': { open: '10:00', close: '19:00', closed: false }, // Martes
  '3': { open: '10:00', close: '19:00', closed: false }, // Miércoles
  '4': { open: '10:00', close: '19:30', closed: false }, // Jueves
  '5': { open: '10:00', close: '19:30', closed: false }, // Viernes
  '6': { open: '09:30', close: '18:00', closed: false }, // Sábado
};

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: 'Agendada',
  completed: 'Completada',
  no_show: 'No asistió',
  cancelled: 'Cancelada',
};

export const CHANNEL_LABELS: Record<AppointmentChannel, string> = {
  messenger: 'Messenger',
  web: 'Web',
  panel: 'Panel',
  walk_in: 'Sin cita',
};

export const WEEKDAY_NAMES_FULL: Record<string, string> = {
  '0': 'Domingo',
  '1': 'Lunes',
  '2': 'Martes',
  '3': 'Miércoles',
  '4': 'Jueves',
  '5': 'Viernes',
  '6': 'Sábado',
};

export function formatMxn(amount: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
  }).format(amount);
}
