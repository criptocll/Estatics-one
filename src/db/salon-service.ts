import { and, asc, eq, gt, gte, lt, ne, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { appointments, salons, services } from './schema.ts';
import {
  DEFAULT_OPENING_HOURS,
  type AppointmentChannel,
  type AppointmentDTO,
  type AppointmentStatus,
  type AvailabilityResponse,
  type ClientSummaryDTO,
  type MetricsDayPoint,
  type MetricsResponse,
  type OpeningHoursMap,
  type SalonDTO,
  type ServiceDTO,
  type TimeSlotOption,
} from '../shared/types.ts';
import {
  addDaysToDateKey,
  clockToMinutes,
  formatDateKeyInTz,
  formatTimeInTz,
  getWeekdayIndex,
  intervalsOverlap,
  minutesToClock,
  zonedDateTimeToUtc,
} from '../shared/time.ts';

export const DEFAULT_SALON_ID = 'estudio-malva';

export class SlotConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SlotConflictError';
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

function mapSalonRow(row: typeof salons.$inferSelect): SalonDTO {
  return {
    id: row.id,
    name: row.name,
    timezone: row.timezone,
    phoneWhatsapp: row.phoneWhatsapp,
    facebookUrl: row.facebookUrl ?? '',
    address: row.address,
    stylists: Array.isArray(row.stylists) ? row.stylists : [],
    openingHours: row.openingHours ?? DEFAULT_OPENING_HOURS,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
  };
}

function mapServiceRow(row: typeof services.$inferSelect): ServiceDTO {
  return {
    id: row.id,
    salonId: row.salonId,
    name: row.name,
    priceMxn: row.priceMxn,
    durationMin: row.durationMin,
    category: row.category,
    active: row.active,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
  };
}

function mapAppointmentRow(row: typeof appointments.$inferSelect): AppointmentDTO {
  return {
    id: row.id,
    salonId: row.salonId,
    stylistName: row.stylistName,
    serviceId: row.serviceId,
    serviceName: row.serviceNameSnapshot || (row.isBlock ? 'Tiempo bloqueado' : 'Servicio'),
    priceMxn: row.priceMxnSnapshot,
    durationMin: row.durationMinSnapshot,
    clientName: row.clientName,
    clientPhone: row.clientPhone,
    notes: row.notes,
    channel: row.channel as AppointmentChannel,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    status: row.status as AppointmentStatus,
    isBlock: row.isBlock,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
  };
}

const STARTER_SERVICES = [
  { name: 'Corte y peinado', priceMxn: 450, durationMin: 60, category: 'Cabello' },
  { name: 'Balayage luminoso', priceMxn: 1950, durationMin: 120, category: 'Color' },
  { name: 'Tinte raíz y brillo', priceMxn: 890, durationMin: 90, category: 'Color' },
  { name: 'Alaciado orgánico', priceMxn: 1650, durationMin: 120, category: 'Cabello' },
  { name: 'Manicure gel semipermanente', priceMxn: 380, durationMin: 60, category: 'Uñas' },
  { name: 'Pedicure spa botánico', priceMxn: 520, durationMin: 60, category: 'Uñas' },
];

/**
 * Ensures the default salon exists in PostgreSQL (idempotent, never wipes user edits).
 */
export async function ensureDefaultSalonSeeded(): Promise<void> {
  try {
    const existing = await db
      .select({ id: salons.id })
      .from(salons)
      .where(eq(salons.id, DEFAULT_SALON_ID))
      .limit(1);

    if (existing.length > 0) {
      return;
    }

    await db
      .insert(salons)
      .values({
        id: DEFAULT_SALON_ID,
        name: 'Estudio Malva',
        timezone: 'America/Mexico_City',
        ownerUid: null,
        ownerEmail: null,
        phoneWhatsapp: '525512345678',
        address: 'Col. Roma Norte, CDMX',
        stylists: ['Sofía', 'Camila', 'Valeria'],
        openingHours: DEFAULT_OPENING_HOURS,
      })
      .onConflictDoNothing();

    const svcCount = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(services)
      .where(eq(services.salonId, DEFAULT_SALON_ID));

    if ((svcCount[0]?.count ?? 0) === 0) {
      await db.insert(services).values(
        STARTER_SERVICES.map((svc) => ({
          salonId: DEFAULT_SALON_ID,
          name: svc.name,
          priceMxn: svc.priceMxn,
          durationMin: svc.durationMin,
          category: svc.category,
          active: true,
        })),
      );
    }
  } catch (error) {
    console.error('Database seed failed:', error);
    throw new Error('No fue posible inicializar la estética.', { cause: error });
  }
}

export async function getPublicSalonWithServices(salonIdRaw: string): Promise<{
  salon: SalonDTO;
  services: ServiceDTO[];
}> {
  const salonId = salonIdRaw.trim() || DEFAULT_SALON_ID;
  if (salonId === DEFAULT_SALON_ID) {
    await ensureDefaultSalonSeeded();
  }

  try {
    const [salonRow] = await db
      .select()
      .from(salons)
      .where(eq(salons.id, salonId))
      .limit(1);

    if (!salonRow) {
      throw new NotFoundError('No encontramos una estética con ese identificador.');
    }

    const serviceRows = await db
      .select()
      .from(services)
      .where(and(eq(services.salonId, salonRow.id), eq(services.active, true)))
      .orderBy(asc(services.category), asc(services.priceMxn));

    return {
      salon: mapSalonRow(salonRow),
      services: serviceRows.map(mapServiceRow),
    };
  } catch (error) {
    if (error instanceof NotFoundError) throw error;
    console.error('Failed to load public salon:', error);
    throw new Error('No pudimos cargar los datos de la estética.', { cause: error });
  }
}

/**
 * Resolves the authenticated owner's isolated salon.
 * First owner to sign in claims the default seeded salon if unclaimed;
 * any additional account receives its own separate salon record.
 */
export async function getOrCreateSalonForOwner(
  ownerUid: string,
  ownerEmail: string,
): Promise<SalonDTO> {
  await ensureDefaultSalonSeeded();

  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('owner_salon_claim'))`);

      const [existing] = await tx
        .select()
        .from(salons)
        .where(eq(salons.ownerUid, ownerUid))
        .limit(1);

      if (existing) {
        return mapSalonRow(existing);
      }

      // Claim the initial seeded salon if it has no owner yet
      const [unclaimed] = await tx
        .select()
        .from(salons)
        .where(and(eq(salons.id, DEFAULT_SALON_ID), sql`${salons.ownerUid} IS NULL`))
        .limit(1);

      if (unclaimed) {
        const [claimed] = await tx
          .update(salons)
          .set({ ownerUid, ownerEmail })
          .where(eq(salons.id, unclaimed.id))
          .returning();
        return mapSalonRow(claimed);
      }

      // Otherwise create a completely isolated salon for this new owner
      const shortSlug = ownerUid.slice(0, 8).toLowerCase().replace(/[^a-z0-9]/g, 'x');
      const newSalonId = `salon-${shortSlug}-${Date.now().toString(36).slice(-4)}`;
      const localName = ownerEmail ? ownerEmail.split('@')[0] : 'Mi Estética';
      const formattedName = `Estética ${localName.charAt(0).toUpperCase()}${localName.slice(1)}`;

      const [created] = await tx
        .insert(salons)
        .values({
          id: newSalonId,
          name: formattedName,
          timezone: 'America/Mexico_City',
          ownerUid,
          ownerEmail,
          phoneWhatsapp: '',
          address: '',
          stylists: ['Principal'],
          openingHours: DEFAULT_OPENING_HOURS,
        })
        .returning();

      await tx.insert(services).values(
        STARTER_SERVICES.slice(0, 3).map((svc) => ({
          salonId: created.id,
          name: svc.name,
          priceMxn: svc.priceMxn,
          durationMin: svc.durationMin,
          category: svc.category,
          active: true,
        })),
      );

      return mapSalonRow(created);
    });
  } catch (error) {
    console.error('Failed to resolve owner salon:', error);
    throw new Error('No pudimos cargar tu estética.', { cause: error });
  }
}

export async function getPublicAvailability(params: {
  salonId: string;
  date: string;
  serviceId: string;
  stylist: string;
  excludeAppointmentId?: string;
}): Promise<AvailabilityResponse> {
  const { salonId, date, serviceId, stylist, excludeAppointmentId } = params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new ValidationError('Formato de fecha inválido.');
  }

  if (salonId === DEFAULT_SALON_ID) {
    await ensureDefaultSalonSeeded();
  }

  try {
    const [salonRow] = await db
      .select()
      .from(salons)
      .where(eq(salons.id, salonId))
      .limit(1);

    if (!salonRow) {
      throw new NotFoundError('Estética no encontrada.');
    }

    const [serviceRow] = await db
      .select()
      .from(services)
      .where(and(eq(services.id, serviceId), eq(services.salonId, salonId)))
      .limit(1);

    if (!serviceRow) {
      throw new NotFoundError('Servicio no encontrado.');
    }

    const durationMin = serviceRow.durationMin;
    const tz = salonRow.timezone;
    const weekday = String(getWeekdayIndex(date));
    const schedule = salonRow.openingHours?.[weekday];

    if (!schedule || schedule.closed) {
      return {
        salonId,
        date,
        timezone: tz,
        isClosed: true,
        openTime: null,
        closeTime: null,
        slots: [],
        busyRanges: [],
      };
    }

    const dayStartUtc = zonedDateTimeToUtc(date, '00:00', tz);
    const nextDay = addDaysToDateKey(date, 1);
    const dayEndUtc = zonedDateTimeToUtc(nextDay, '00:00', tz);

    const conditions = [
      eq(appointments.salonId, salonId),
      ne(appointments.status, 'cancelled'),
      lt(appointments.startsAt, dayEndUtc),
      gt(appointments.endsAt, dayStartUtc),
    ];
    if (excludeAppointmentId) {
      conditions.push(ne(appointments.id, excludeAppointmentId));
    }

    // Select ONLY non-PII occupancy columns
    const busyRows = await db
      .select({
        stylistName: appointments.stylistName,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
      })
      .from(appointments)
      .where(and(...conditions));

    const allStylists = Array.isArray(salonRow.stylists) ? salonRow.stylists : [];
    const targetStylists =
      stylist === 'any' || !stylist
        ? allStylists
        : allStylists.includes(stylist)
          ? [stylist]
          : [];

    const openMin = clockToMinutes(schedule.open);
    const closeMin = clockToMinutes(schedule.close);
    // Align first slot to 30-min boundary if needed
    const startMin = openMin;
    const nowMs = Date.now();
    const slots: TimeSlotOption[] = [];

    for (let m = startMin; m + durationMin <= closeMin; m += 30) {
      const timeStr = minutesToClock(m);
      const slotStart = zonedDateTimeToUtc(date, timeStr, tz);
      const slotEnd = new Date(slotStart.getTime() + durationMin * 60000);
      const slotStartMs = slotStart.getTime();
      const slotEndMs = slotEnd.getTime();

      const freeStylists = targetStylists.filter((st) => {
        return !busyRows.some(
          (b) =>
            b.stylistName === st &&
            intervalsOverlap(slotStartMs, slotEndMs, b.startsAt.getTime(), b.endsAt.getTime()),
        );
      });

      const isFuture = slotStartMs > nowMs + 5 * 60 * 1000;

      slots.push({
        time: timeStr,
        startsAt: slotStart.toISOString(),
        endsAt: slotEnd.toISOString(),
        available: isFuture && freeStylists.length > 0,
        availableStylists: isFuture ? freeStylists : [],
      });
    }

    return {
      salonId,
      date,
      timezone: tz,
      isClosed: false,
      openTime: schedule.open,
      closeTime: schedule.close,
      slots,
      busyRanges: busyRows
        .filter((b) => targetStylists.includes(b.stylistName))
        .map((b) => ({
          stylistName: b.stylistName,
          startsAt: b.startsAt.toISOString(),
          endsAt: b.endsAt.toISOString(),
        })),
    };
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ValidationError) throw error;
    console.error('Failed to compute availability:', error);
    throw new Error('No pudimos consultar la disponibilidad.', { cause: error });
  }
}

export async function createAppointmentTransactional(input: {
  salonId: string;
  serviceId: string | null;
  stylistName: string; // 'any' or exact name
  clientName: string;
  clientPhone: string;
  notes?: string;
  channel: AppointmentChannel;
  startsAtIso: string;
  customEndsAtIso?: string;
  isBlock?: boolean;
  allowPast?: boolean;
}): Promise<AppointmentDTO> {
  const startsAt = new Date(input.startsAtIso);
  if (Number.isNaN(startsAt.getTime())) {
    throw new ValidationError('Hora de inicio inválida.');
  }

  try {
    return await db.transaction(async (tx) => {
      // Advisory lock scoped to the salon prevents double-booking race conditions
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${input.salonId}))`);

      const [salonRow] = await tx
        .select()
        .from(salons)
        .where(eq(salons.id, input.salonId))
        .limit(1);

      if (!salonRow) {
        throw new NotFoundError('Estética no encontrada.');
      }

      const stylists = Array.isArray(salonRow.stylists) ? salonRow.stylists : [];
      if (stylists.length === 0) {
        throw new ValidationError('La estética aún no tiene estilistas configuradas.');
      }

      let serviceNameSnapshot = input.isBlock ? 'Tiempo bloqueado' : 'Servicio';
      let priceMxnSnapshot = 0;
      let durationMinSnapshot = 30;
      let resolvedServiceId: string | null = null;
      let endsAt: Date;

      if (input.isBlock) {
        if (!input.customEndsAtIso) {
          throw new ValidationError('Indica la hora de fin del bloqueo.');
        }
        endsAt = new Date(input.customEndsAtIso);
        if (Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
          throw new ValidationError('La hora de fin debe ser posterior a la de inicio.');
        }
        durationMinSnapshot = Math.round((endsAt.getTime() - startsAt.getTime()) / 60000);
        serviceNameSnapshot = input.clientName.trim() || 'Tiempo bloqueado';
      } else {
        if (!input.serviceId) {
          throw new ValidationError('Selecciona un servicio.');
        }
        const [serviceRow] = await tx
          .select()
          .from(services)
          .where(and(eq(services.id, input.serviceId), eq(services.salonId, input.salonId)))
          .limit(1);

        if (!serviceRow) {
          throw new NotFoundError('El servicio seleccionado no existe.');
        }
        resolvedServiceId = serviceRow.id;
        serviceNameSnapshot = serviceRow.name;
        priceMxnSnapshot = serviceRow.priceMxn;
        durationMinSnapshot = serviceRow.durationMin;
        endsAt = new Date(startsAt.getTime() + durationMinSnapshot * 60000);
      }

      if (!input.allowPast && startsAt.getTime() <= Date.now()) {
        throw new ValidationError('No puedes agendar en una fecha u hora que ya pasó.');
      }

      // Check salon opening hours for public bookings
      if (!input.allowPast && !input.isBlock) {
        const tz = salonRow.timezone;
        const localDate = formatDateKeyInTz(startsAt, tz);
        const weekday = String(getWeekdayIndex(localDate));
        const schedule = salonRow.openingHours?.[weekday];
        if (!schedule || schedule.closed) {
          throw new ValidationError('La estética permanece cerrada el día seleccionado.');
        }
        const startMin = clockToMinutes(formatTimeInTz(startsAt, tz));
        const endDate = formatDateKeyInTz(endsAt, tz);
        const endMin =
          endDate === localDate
            ? clockToMinutes(formatTimeInTz(endsAt, tz))
            : clockToMinutes(formatTimeInTz(endsAt, tz)) + 24 * 60;
        const openMin = clockToMinutes(schedule.open);
        const closeMin = clockToMinutes(schedule.close);
        if (startMin < openMin || endMin > closeMin) {
          throw new ValidationError('El horario elegido queda fuera del horario de atención.');
        }
      }

      // Query all active overlapping appointments for [startsAt, endsAt)
      const overlapping = await tx
        .select({
          stylistName: appointments.stylistName,
          startsAt: appointments.startsAt,
          endsAt: appointments.endsAt,
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.salonId, input.salonId),
            ne(appointments.status, 'cancelled'),
            lt(appointments.startsAt, endsAt),
            gt(appointments.endsAt, startsAt),
          ),
        );

      const busySet = new Set(overlapping.map((o) => o.stylistName));
      let chosenStylist = input.stylistName;

      if (chosenStylist === 'any') {
        const freeCandidates = stylists.filter((s) => !busySet.has(s));
        if (freeCandidates.length === 0) {
          throw new SlotConflictError(
            'Lo sentimos, este horario acaba de ocuparse. Por favor elige otro disponible.',
          );
        }

        // Fair load balancing: pick free stylist with fewest active appointments on that local day
        const localDate = formatDateKeyInTz(startsAt, salonRow.timezone);
        const dayStartUtc = zonedDateTimeToUtc(localDate, '00:00', salonRow.timezone);
        const dayEndUtc = zonedDateTimeToUtc(
          addDaysToDateKey(localDate, 1),
          '00:00',
          salonRow.timezone,
        );
        const dayRows = await tx
          .select({ stylistName: appointments.stylistName })
          .from(appointments)
          .where(
            and(
              eq(appointments.salonId, input.salonId),
              ne(appointments.status, 'cancelled'),
              gte(appointments.startsAt, dayStartUtc),
              lt(appointments.startsAt, dayEndUtc),
            ),
          );
        const counts = new Map<string, number>();
        for (const r of dayRows) {
          counts.set(r.stylistName, (counts.get(r.stylistName) ?? 0) + 1);
        }
        freeCandidates.sort((a, b) => (counts.get(a) ?? 0) - (counts.get(b) ?? 0));
        chosenStylist = freeCandidates[0];
      } else {
        if (!stylists.includes(chosenStylist)) {
          throw new ValidationError('La estilista seleccionada no pertenece a esta estética.');
        }
        if (busySet.has(chosenStylist)) {
          throw new SlotConflictError(
            `El horario elegido ya está ocupado con ${chosenStylist}. Selecciona otra hora.`,
          );
        }
      }

      const [inserted] = await tx
        .insert(appointments)
        .values({
          salonId: input.salonId,
          stylistName: chosenStylist,
          serviceId: resolvedServiceId,
          serviceNameSnapshot,
          priceMxnSnapshot,
          durationMinSnapshot,
          clientName: input.clientName.trim(),
          clientPhone: input.clientPhone.trim(),
          notes: (input.notes ?? '').trim(),
          channel: input.channel,
          startsAt,
          endsAt,
          status: 'scheduled',
          isBlock: Boolean(input.isBlock),
        })
        .returning();

      return mapAppointmentRow(inserted);
    });
  } catch (error) {
    if (
      error instanceof SlotConflictError ||
      error instanceof ValidationError ||
      error instanceof NotFoundError
    ) {
      throw error;
    }
    console.error('Failed to create appointment:', error);
    throw new Error('No fue posible guardar la cita. Intenta nuevamente.', { cause: error });
  }
}

export async function getAdminAppointmentsForDate(params: {
  salonId: string;
  timezone: string;
  date: string;
  stylist?: string;
}): Promise<{
  appointments: AppointmentDTO[];
  activeScheduledCount: number;
}> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
    throw new ValidationError('Fecha inválida.');
  }
  const dayStartUtc = zonedDateTimeToUtc(params.date, '00:00', params.timezone);
  const nextDay = addDaysToDateKey(params.date, 1);
  const dayEndUtc = zonedDateTimeToUtc(nextDay, '00:00', params.timezone);

  const conditions = [
    eq(appointments.salonId, params.salonId),
    lt(appointments.startsAt, dayEndUtc),
    gt(appointments.endsAt, dayStartUtc),
  ];

  if (params.stylist && params.stylist !== 'all') {
    conditions.push(eq(appointments.stylistName, params.stylist));
  }

  try {
    const rows = await db
      .select()
      .from(appointments)
      .where(and(...conditions))
      .orderBy(asc(appointments.startsAt));

    const mapped = rows.map(mapAppointmentRow);
    // Strict counter rule: ONLY status === 'scheduled' AND not a block
    const activeScheduledCount = mapped.filter(
      (a) => a.status === 'scheduled' && !a.isBlock,
    ).length;

    return {
      appointments: mapped,
      activeScheduledCount,
    };
  } catch (error) {
    console.error('Failed to fetch admin appointments:', error);
    throw new Error('No pudimos cargar la agenda del día.', { cause: error });
  }
}

export async function updateAdminAppointment(params: {
  salonId: string;
  appointmentId: string;
  status?: AppointmentStatus;
  startsAtIso?: string;
  stylistName?: string;
  notes?: string;
  clientName?: string;
  clientPhone?: string;
}): Promise<AppointmentDTO> {
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${params.salonId}))`);

      const [existing] = await tx
        .select()
        .from(appointments)
        .where(
          and(
            eq(appointments.id, params.appointmentId),
            eq(appointments.salonId, params.salonId),
          ),
        )
        .limit(1);

      if (!existing) {
        throw new NotFoundError('No encontramos esa cita en tu estética.');
      }

      const [salonRow] = await tx
        .select()
        .from(salons)
        .where(eq(salons.id, params.salonId))
        .limit(1);

      const newStylist = params.stylistName ?? existing.stylistName;
      if (params.stylistName && salonRow && !salonRow.stylists.includes(newStylist)) {
        throw new ValidationError('La estilista seleccionada no está en tu lista.');
      }

      const newStartsAt = params.startsAtIso ? new Date(params.startsAtIso) : existing.startsAt;
      if (Number.isNaN(newStartsAt.getTime())) {
        throw new ValidationError('Hora inválida.');
      }

      const durationMs = existing.endsAt.getTime() - existing.startsAt.getTime();
      const newEndsAt = new Date(newStartsAt.getTime() + durationMs);
      const newStatus = params.status ?? (existing.status as AppointmentStatus);

      // Re-validate overlap whenever moving time/stylist OR restoring from cancelled to active
      const needsOverlapCheck =
        newStatus !== 'cancelled' &&
        (Boolean(params.startsAtIso) ||
          Boolean(params.stylistName) ||
          existing.status === 'cancelled');

      if (needsOverlapCheck) {
        const conflicts = await tx
          .select({ id: appointments.id })
          .from(appointments)
          .where(
            and(
              eq(appointments.salonId, params.salonId),
              eq(appointments.stylistName, newStylist),
              ne(appointments.id, existing.id),
              ne(appointments.status, 'cancelled'),
              lt(appointments.startsAt, newEndsAt),
              gt(appointments.endsAt, newStartsAt),
            ),
          )
          .limit(1);

        if (conflicts.length > 0) {
          throw new SlotConflictError(
            `Ese horario choca con otra cita o bloqueo de ${newStylist}.`,
          );
        }
      }

      const [updated] = await tx
        .update(appointments)
        .set({
          status: newStatus,
          stylistName: newStylist,
          startsAt: newStartsAt,
          endsAt: newEndsAt,
          notes: params.notes !== undefined ? params.notes.trim() : existing.notes,
          clientName:
            params.clientName !== undefined ? params.clientName.trim() : existing.clientName,
          clientPhone:
            params.clientPhone !== undefined ? params.clientPhone.trim() : existing.clientPhone,
        })
        .where(
          and(
            eq(appointments.id, existing.id),
            eq(appointments.salonId, params.salonId),
          ),
        )
        .returning();

      return mapAppointmentRow(updated);
    });
  } catch (error) {
    if (
      error instanceof SlotConflictError ||
      error instanceof ValidationError ||
      error instanceof NotFoundError
    ) {
      throw error;
    }
    console.error('Failed to update appointment:', error);
    throw new Error('No fue posible actualizar la cita.', { cause: error });
  }
}

export async function deleteAdminAppointment(salonId: string, appointmentId: string): Promise<void> {
  try {
    const deleted = await db
      .delete(appointments)
      .where(and(eq(appointments.id, appointmentId), eq(appointments.salonId, salonId)))
      .returning({ id: appointments.id });
    if (deleted.length === 0) {
      throw new NotFoundError('Registro no encontrado.');
    }
  } catch (error) {
    if (error instanceof NotFoundError) throw error;
    console.error('Failed to delete appointment:', error);
    throw new Error('No fue posible eliminar el registro.', { cause: error });
  }
}

export async function getAdminMetrics(params: {
  salonId: string;
  timezone: string;
  period: 'week' | 'month';
}): Promise<MetricsResponse> {
  const { salonId, timezone, period } = params;
  const todayKey = formatDateKeyInTz(new Date(), timezone);

  let rangeStartKey: string;
  let rangeEndKey: string; // inclusive
  let prevStartKey: string;
  let prevEndKey: string; // inclusive

  if (period === 'week') {
    const dow = getWeekdayIndex(todayKey); // 0=Sun..6=Sat
    const mondayOffset = dow === 0 ? -6 : 1 - dow;
    rangeStartKey = addDaysToDateKey(todayKey, mondayOffset);
    rangeEndKey = addDaysToDateKey(rangeStartKey, 6);
    prevStartKey = addDaysToDateKey(rangeStartKey, -7);
    prevEndKey = addDaysToDateKey(rangeStartKey, -1);
  } else {
    const [yy, mm] = todayKey.split('-').map(Number);
    rangeStartKey = `${yy}-${String(mm).padStart(2, '0')}-01`;
    const lastDayCurr = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    rangeEndKey = `${yy}-${String(mm).padStart(2, '0')}-${String(lastDayCurr).padStart(2, '0')}`;
    const prevMonthDate = new Date(Date.UTC(yy, mm - 2, 1));
    const py = prevMonthDate.getUTCFullYear();
    const pm = prevMonthDate.getUTCMonth() + 1;
    prevStartKey = `${py}-${String(pm).padStart(2, '0')}-01`;
    const lastDayPrev = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    prevEndKey = `${py}-${String(pm).padStart(2, '0')}-${String(lastDayPrev).padStart(2, '0')}`;
  }

  const currStartUtc = zonedDateTimeToUtc(rangeStartKey, '00:00', timezone);
  const currEndUtc = zonedDateTimeToUtc(addDaysToDateKey(rangeEndKey, 1), '00:00', timezone);
  const prevStartUtc = zonedDateTimeToUtc(prevStartKey, '00:00', timezone);
  const prevEndUtc = zonedDateTimeToUtc(addDaysToDateKey(prevEndKey, 1), '00:00', timezone);

  try {
    const rows = await db
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.salonId, salonId),
          eq(appointments.isBlock, false),
          gte(appointments.startsAt, prevStartUtc),
          lt(appointments.startsAt, currEndUtc),
        ),
      );

    const currRows = rows.filter(
      (r) => r.startsAt >= currStartUtc && r.startsAt < currEndUtc,
    );
    const prevRows = rows.filter(
      (r) => r.startsAt >= prevStartUtc && r.startsAt < prevEndUtc,
    );

    const summarize = (list: typeof rows) => {
      const nonCancelled = list.filter((r) => r.status !== 'cancelled');
      const completed = list.filter((r) => r.status === 'completed');
      const noShows = list.filter((r) => r.status === 'no_show');
      const cancelled = list.filter((r) => r.status === 'cancelled');
      const scheduled = list.filter((r) => r.status === 'scheduled');
      const revenue = completed.reduce((acc, r) => acc + r.priceMxnSnapshot, 0);
      return {
        totalAppointments: nonCancelled.length,
        completedServices: completed.length,
        estimatedRevenueMxn: revenue,
        noShows: noShows.length,
        cancelled: cancelled.length,
        scheduled: scheduled.length,
      };
    };

    const currSummary = summarize(currRows);
    const prevSummary = summarize(prevRows);

    // Build daily buckets
    const weekdayShort = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const bucketMap = new Map<string, MetricsDayPoint>();
    let cursor = rangeStartKey;
    while (cursor <= rangeEndKey) {
      const label =
        period === 'week'
          ? weekdayShort[getWeekdayIndex(cursor)]
          : String(Number(cursor.split('-')[2]));
      bucketMap.set(cursor, { date: cursor, label, count: 0, revenueMxn: 0 });
      cursor = addDaysToDateKey(cursor, 1);
    }

    for (const row of currRows) {
      if (row.status === 'cancelled') continue;
      const key = formatDateKeyInTz(row.startsAt, timezone);
      const bucket = bucketMap.get(key);
      if (bucket) {
        bucket.count += 1;
        if (row.status === 'completed') {
          bucket.revenueMxn += row.priceMxnSnapshot;
        }
      }
    }

    return {
      period,
      rangeStart: rangeStartKey,
      rangeEnd: rangeEndKey,
      current: {
        ...currSummary,
        dailyBreakdown: Array.from(bucketMap.values()),
      },
      previous: {
        totalAppointments: prevSummary.totalAppointments,
        completedServices: prevSummary.completedServices,
        estimatedRevenueMxn: prevSummary.estimatedRevenueMxn,
        noShows: prevSummary.noShows,
      },
    };
  } catch (error) {
    console.error('Failed to compute metrics:', error);
    throw new Error('No pudimos calcular las métricas.', { cause: error });
  }
}

export async function getAdminServices(salonId: string): Promise<ServiceDTO[]> {
  try {
    const rows = await db
      .select()
      .from(services)
      .where(and(eq(services.salonId, salonId), eq(services.active, true)))
      .orderBy(asc(services.category), asc(services.name));
    return rows.map(mapServiceRow);
  } catch (error) {
    console.error('Failed to load services:', error);
    throw new Error('No pudimos cargar los servicios.', { cause: error });
  }
}

export async function createAdminService(input: {
  salonId: string;
  name: string;
  priceMxn: number;
  durationMin: number;
  category: string;
}): Promise<ServiceDTO> {
  try {
    const [row] = await db
      .insert(services)
      .values({
        salonId: input.salonId,
        name: input.name.trim(),
        priceMxn: input.priceMxn,
        durationMin: input.durationMin,
        category: input.category.trim() || 'General',
        active: true,
      })
      .returning();
    return mapServiceRow(row);
  } catch (error) {
    console.error('Failed to create service:', error);
    throw new Error('No pudimos crear el servicio.', { cause: error });
  }
}

export async function updateAdminService(input: {
  salonId: string;
  serviceId: string;
  name?: string;
  priceMxn?: number;
  durationMin?: number;
  category?: string;
}): Promise<ServiceDTO> {
  try {
    const [existing] = await db
      .select()
      .from(services)
      .where(and(eq(services.id, input.serviceId), eq(services.salonId, input.salonId)))
      .limit(1);

    if (!existing) {
      throw new NotFoundError('Servicio no encontrado.');
    }

    const [updated] = await db
      .update(services)
      .set({
        name: input.name !== undefined ? input.name.trim() : existing.name,
        priceMxn: input.priceMxn !== undefined ? input.priceMxn : existing.priceMxn,
        durationMin: input.durationMin !== undefined ? input.durationMin : existing.durationMin,
        category: input.category !== undefined ? input.category.trim() : existing.category,
      })
      .where(and(eq(services.id, existing.id), eq(services.salonId, input.salonId)))
      .returning();

    return mapServiceRow(updated);
  } catch (error) {
    if (error instanceof NotFoundError) throw error;
    console.error('Failed to update service:', error);
    throw new Error('No pudimos actualizar el servicio.', { cause: error });
  }
}

export async function archiveAdminService(salonId: string, serviceId: string): Promise<void> {
  try {
    const [updated] = await db
      .update(services)
      .set({ active: false })
      .where(and(eq(services.id, serviceId), eq(services.salonId, salonId)))
      .returning({ id: services.id });
    if (!updated) {
      throw new NotFoundError('Servicio no encontrado.');
    }
  } catch (error) {
    if (error instanceof NotFoundError) throw error;
    console.error('Failed to archive service:', error);
    throw new Error('No pudimos eliminar el servicio.', { cause: error });
  }
}

export async function updateAdminSalon(input: {
  salonId: string;
  name?: string;
  phoneWhatsapp?: string;
  facebookUrl?: string;
  address?: string;
  timezone?: string;
  stylists?: string[];
  openingHours?: OpeningHoursMap;
  renameStylist?: { from: string; to: string };
}): Promise<SalonDTO> {
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(salons)
        .where(eq(salons.id, input.salonId))
        .limit(1);

      if (!existing) {
        throw new NotFoundError('Estética no encontrada.');
      }

      let nextStylists = input.stylists
        ? Array.from(new Set(input.stylists.map((s) => s.trim()).filter(Boolean)))
        : existing.stylists;

      if (input.renameStylist) {
        const fromName = input.renameStylist.from.trim();
        const toName = input.renameStylist.to.trim();
        if (fromName && toName && fromName !== toName) {
          nextStylists = Array.from(
            new Set(nextStylists.map((s) => (s === fromName ? toName : s))),
          );
          await tx
            .update(appointments)
            .set({ stylistName: toName })
            .where(
              and(
                eq(appointments.salonId, input.salonId),
                eq(appointments.stylistName, fromName),
              ),
            );
        }
      }

      if (nextStylists.length === 0) {
        throw new ValidationError('Debe haber al menos una estilista activa.');
      }

      const [updated] = await tx
        .update(salons)
        .set({
          name: input.name !== undefined ? input.name.trim() : existing.name,
          phoneWhatsapp:
            input.phoneWhatsapp !== undefined
              ? input.phoneWhatsapp.trim()
              : existing.phoneWhatsapp,
          facebookUrl:
            input.facebookUrl !== undefined
              ? input.facebookUrl.trim()
              : existing.facebookUrl,
          address: input.address !== undefined ? input.address.trim() : existing.address,
          timezone: input.timezone !== undefined ? input.timezone : existing.timezone,
          stylists: nextStylists,
          openingHours: input.openingHours ?? existing.openingHours,
        })
        .where(eq(salons.id, input.salonId))
        .returning();

      return mapSalonRow(updated);
    });
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ValidationError) throw error;
    console.error('Failed to update salon settings:', error);
    throw new Error('No pudimos guardar la configuración de la estética.', { cause: error });
  }
}

export async function getAdminClients(
  salonId: string,
  searchQuery = '',
): Promise<ClientSummaryDTO[]> {
  try {
    const rows = await db
      .select({
        clientName: appointments.clientName,
        clientPhone: appointments.clientPhone,
        serviceNameSnapshot: appointments.serviceNameSnapshot,
        priceMxnSnapshot: appointments.priceMxnSnapshot,
        status: appointments.status,
        startsAt: appointments.startsAt,
      })
      .from(appointments)
      .where(and(eq(appointments.salonId, salonId), eq(appointments.isBlock, false)))
      .orderBy(asc(appointments.startsAt));

    const map = new Map<string, ClientSummaryDTO>();

    for (const r of rows) {
      const normalizedPhone = r.clientPhone.replace(/\D/g, '');
      const normalizedName = r.clientName.trim().toLowerCase();
      const key = normalizedPhone.length >= 6 ? `tel:${normalizedPhone}` : `name:${normalizedName}`;

      const prev = map.get(key);
      const isCancelled = r.status === 'cancelled';
      const isCompleted = r.status === 'completed';

      if (!prev) {
        map.set(key, {
          key,
          name: r.clientName.trim(),
          phone: r.clientPhone.trim(),
          totalVisits: isCancelled ? 0 : 1,
          completedVisits: isCompleted ? 1 : 0,
          totalSpentMxn: isCompleted ? r.priceMxnSnapshot : 0,
          lastVisitAt: r.startsAt.toISOString(),
          lastServiceName: r.serviceNameSnapshot || 'Servicio',
        });
      } else {
        prev.name = r.clientName.trim() || prev.name;
        if (r.clientPhone.trim()) prev.phone = r.clientPhone.trim();
        if (!isCancelled) prev.totalVisits += 1;
        if (isCompleted) {
          prev.completedVisits += 1;
          prev.totalSpentMxn += r.priceMxnSnapshot;
        }
        if (r.startsAt.toISOString() >= prev.lastVisitAt) {
          prev.lastVisitAt = r.startsAt.toISOString();
          prev.lastServiceName = r.serviceNameSnapshot || prev.lastServiceName;
        }
      }
    }

    const q = searchQuery.trim().toLowerCase();
    const list = Array.from(map.values()).sort((a, b) =>
      b.lastVisitAt.localeCompare(a.lastVisitAt),
    );

    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.phone.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '___'),
    );
  } catch (error) {
    console.error('Failed to load clients directory:', error);
    throw new Error('No pudimos cargar el directorio de clientas.', { cause: error });
  }
}
