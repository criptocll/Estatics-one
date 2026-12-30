import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  archiveAdminService,
  createAdminService,
  createAppointmentTransactional,
  DEFAULT_SALON_ID,
  deleteAdminAppointment,
  getAdminAppointmentsForDate,
  getAdminClients,
  getAdminMetrics,
  getAdminServices,
  getOrCreateSalonForOwner,
  getPublicAvailability,
  getPublicSalonWithServices,
  NotFoundError,
  SlotConflictError,
  updateAdminAppointment,
  updateAdminSalon,
  updateAdminService,
  ValidationError,
} from './src/db/salon-service.ts';
import { formatDateKeyInTz } from './src/shared/time.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Validation Schemas
const publicBookingSchema = z.object({
  salonId: z.string().min(1).max(80).default(DEFAULT_SALON_ID),
  serviceId: z.string().uuid('Servicio inválido.'),
  stylistName: z.string().min(1).max(80),
  clientName: z.string().trim().min(2, 'Ingresa tu nombre completo.').max(120),
  clientPhone: z.string().trim().min(4, 'Ingresa un teléfono, WhatsApp o usuario.').max(80),
  notes: z.string().max(400).optional(),
  channel: z.enum(['messenger', 'web']).default('web'),
  startsAt: z.string().datetime({ offset: true }),
});

const adminCreateAppointmentSchema = z.object({
  isBlock: z.boolean().default(false),
  serviceId: z.string().uuid().nullable().optional(),
  stylistName: z.string().min(1).max(80),
  clientName: z.string().trim().min(1, 'Ingresa el nombre o motivo.').max(120),
  clientPhone: z.string().trim().max(80).default(''),
  notes: z.string().max(400).optional(),
  channel: z.enum(['messenger', 'web', 'panel', 'walk_in']).default('panel'),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }).optional(),
});

const adminUpdateAppointmentSchema = z.object({
  status: z.enum(['scheduled', 'completed', 'no_show', 'cancelled']).optional(),
  startsAt: z.string().datetime({ offset: true }).optional(),
  stylistName: z.string().min(1).max(80).optional(),
  notes: z.string().max(400).optional(),
  clientName: z.string().trim().min(1).max(120).optional(),
  clientPhone: z.string().trim().max(80).optional(),
});

const serviceCreateSchema = z.object({
  name: z.string().trim().min(2, 'Ingresa el nombre del servicio.').max(100),
  priceMxn: z.number().int().min(0).max(100000),
  durationMin: z.number().int().min(15).max(480),
  category: z.string().trim().min(1).max(50).default('Cabello'),
});

const serviceUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  priceMxn: z.number().int().min(0).max(100000).optional(),
  durationMin: z.number().int().min(15).max(480).optional(),
  category: z.string().trim().min(1).max(50).optional(),
});

const dayScheduleSchema = z.object({
  open: z.string().regex(/^\d{2}:\d{2}$/),
  close: z.string().regex(/^\d{2}:\d{2}$/),
  closed: z.boolean(),
});

const salonUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phoneWhatsapp: z.string().trim().max(30).optional(),
  facebookUrl: z
    .string()
    .trim()
    .max(240)
    .refine(
      (val) => val === '' || /^https?:\/\//i.test(val),
      'La página de Facebook debe comenzar con https:// o http://',
    )
    .optional(),
  address: z.string().trim().max(180).optional(),
  timezone: z.string().trim().min(3).max(60).optional(),
  stylists: z.array(z.string().trim().min(1).max(60)).min(1).max(20).optional(),
  openingHours: z.record(z.string(), dayScheduleSchema).optional(),
  renameStylist: z
    .object({
      from: z.string().trim().min(1).max(60),
      to: z.string().trim().min(1).max(60),
    })
    .optional(),
});

function handleRouteError(res: Response, error: unknown): void {
  if (error instanceof z.ZodError) {
    res.status(400).json({
      error: error.issues[0]?.message ?? 'Datos inválidos.',
    });
    return;
  }
  if (error instanceof ValidationError) {
    res.status(400).json({ error: error.message });
    return;
  }
  if (error instanceof NotFoundError) {
    res.status(404).json({ error: error.message });
    return;
  }
  if (error instanceof SlotConflictError) {
    res.status(409).json({ error: error.message, code: 'SLOT_CONFLICT' });
    return;
  }
  console.error('Unhandled API error:', error);
  res.status(500).json({
    error: error instanceof Error ? error.message : 'Error interno del servidor.',
  });
}

// ---------- PUBLIC BOOKING ROUTES (No login, zero PII exposure) ----------

app.get('/api/public/salon', async (req: Request, res: Response) => {
  try {
    const salonId = typeof req.query.salon_id === 'string' ? req.query.salon_id : DEFAULT_SALON_ID;
    const data = await getPublicSalonWithServices(salonId);
    res.json(data);
  } catch (error) {
    handleRouteError(res, error);
  }
});

app.get('/api/public/availability', async (req: Request, res: Response) => {
  try {
    const salonId = typeof req.query.salon_id === 'string' ? req.query.salon_id : DEFAULT_SALON_ID;
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    const serviceId = typeof req.query.service_id === 'string' ? req.query.service_id : '';
    const stylist = typeof req.query.stylist === 'string' ? req.query.stylist : 'any';

    if (!serviceId || !date) {
      res.status(400).json({ error: 'Faltan parámetros de fecha o servicio.' });
      return;
    }

    const result = await getPublicAvailability({ salonId, date, serviceId, stylist });
    res.json(result);
  } catch (error) {
    handleRouteError(res, error);
  }
});

app.post('/api/public/appointments', async (req: Request, res: Response) => {
  try {
    const parsed = publicBookingSchema.parse(req.body);
    const created = await createAppointmentTransactional({
      salonId: parsed.salonId,
      serviceId: parsed.serviceId,
      stylistName: parsed.stylistName,
      clientName: parsed.clientName,
      clientPhone: parsed.clientPhone,
      notes: parsed.notes,
      channel: parsed.channel,
      startsAtIso: parsed.startsAt,
      isBlock: false,
      allowPast: false,
    });
    res.status(201).json({ appointment: created });
  } catch (error) {
    handleRouteError(res, error);
  }
});

// ---------- PROTECTED OWNER ADMIN ROUTES (Firebase Auth + Salon Isolation) ----------

async function resolveOwnerSalon(req: AuthRequest) {
  const uid = req.user!.uid;
  const email = req.user!.email ?? '';
  return getOrCreateSalonForOwner(uid, email);
}

app.get('/api/admin/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const salon = await resolveOwnerSalon(req);
    const servicesList = await getAdminServices(salon.id);
    res.json({
      user: {
        uid: req.user!.uid,
        email: req.user!.email ?? '',
        name: req.user!.name ?? '',
      },
      salon,
      services: servicesList,
    });
  } catch (error) {
    handleRouteError(res, error);
  }
});

app.patch('/api/admin/salon', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const salon = await resolveOwnerSalon(req);
    const parsed = salonUpdateSchema.parse(req.body);
    const updated = await updateAdminSalon({
      salonId: salon.id,
      ...parsed,
    });
    res.json({ salon: updated });
  } catch (error) {
    handleRouteError(res, error);
  }
});

app.get('/api/admin/clients', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const salon = await resolveOwnerSalon(req);
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const clients = await getAdminClients(salon.id, q);
    res.json({ clients });
  } catch (error) {
    handleRouteError(res, error);
  }
});

app.get('/api/admin/appointments', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const salon = await resolveOwnerSalon(req);
    const date =
      typeof req.query.date === 'string' && req.query.date
        ? req.query.date
        : formatDateKeyInTz(new Date(), salon.timezone);
    const stylist = typeof req.query.stylist === 'string' ? req.query.stylist : 'all';

    const result = await getAdminAppointmentsForDate({
      salonId: salon.id,
      timezone: salon.timezone,
      date,
      stylist,
    });
    res.json(result);
  } catch (error) {
    handleRouteError(res, error);
  }
});

app.post('/api/admin/appointments', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const salon = await resolveOwnerSalon(req);
    const parsed = adminCreateAppointmentSchema.parse(req.body);
    const created = await createAppointmentTransactional({
      salonId: salon.id,
      serviceId: parsed.isBlock ? null : (parsed.serviceId ?? null),
      stylistName: parsed.stylistName,
      clientName: parsed.clientName,
      clientPhone: parsed.clientPhone,
      notes: parsed.notes,
      channel: parsed.channel,
      startsAtIso: parsed.startsAt,
      customEndsAtIso: parsed.endsAt,
      isBlock: parsed.isBlock,
      allowPast: true,
    });
    res.status(201).json({ appointment: created });
  } catch (error) {
    handleRouteError(res, error);
  }
});

app.get('/api/admin/availability', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const salon = await resolveOwnerSalon(req);
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    const serviceId = typeof req.query.service_id === 'string' ? req.query.service_id : '';
    const stylist = typeof req.query.stylist === 'string' ? req.query.stylist : 'any';
    const excludeId =
      typeof req.query.exclude_id === 'string' ? req.query.exclude_id : undefined;
    const result = await getPublicAvailability({
      salonId: salon.id,
      date,
      serviceId,
      stylist,
      excludeAppointmentId: excludeId,
    });
    res.json(result);
  } catch (error) {
    handleRouteError(res, error);
  }
});

app.patch('/api/admin/appointments/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const salon = await resolveOwnerSalon(req);
    const appointmentId = z.string().uuid().parse(req.params.id);
    const parsed = adminUpdateAppointmentSchema.parse(req.body);
    const updated = await updateAdminAppointment({
      salonId: salon.id,
      appointmentId,
      status: parsed.status,
      startsAtIso: parsed.startsAt,
      stylistName: parsed.stylistName,
      notes: parsed.notes,
      clientName: parsed.clientName,
      clientPhone: parsed.clientPhone,
    });
    res.json({ appointment: updated });
  } catch (error) {
    handleRouteError(res, error);
  }
});

app.delete('/api/admin/appointments/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const salon = await resolveOwnerSalon(req);
    const appointmentId = z.string().uuid().parse(req.params.id);
    await deleteAdminAppointment(salon.id, appointmentId);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

app.get('/api/admin/metrics', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const salon = await resolveOwnerSalon(req);
    const period = req.query.period === 'month' ? 'month' : 'week';
    const metrics = await getAdminMetrics({
      salonId: salon.id,
      timezone: salon.timezone,
      period,
    });
    res.json(metrics);
  } catch (error) {
    handleRouteError(res, error);
  }
});

app.get('/api/admin/services', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const salon = await resolveOwnerSalon(req);
    const list = await getAdminServices(salon.id);
    res.json({ services: list });
  } catch (error) {
    handleRouteError(res, error);
  }
});

app.post('/api/admin/services', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const salon = await resolveOwnerSalon(req);
    const parsed = serviceCreateSchema.parse(req.body);
    const created = await createAdminService({
      salonId: salon.id,
      ...parsed,
    });
    res.status(201).json({ service: created });
  } catch (error) {
    handleRouteError(res, error);
  }
});

app.patch('/api/admin/services/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const salon = await resolveOwnerSalon(req);
    const serviceId = z.string().uuid().parse(req.params.id);
    const parsed = serviceUpdateSchema.parse(req.body);
    const updated = await updateAdminService({
      salonId: salon.id,
      serviceId,
      ...parsed,
    });
    res.json({ service: updated });
  } catch (error) {
    handleRouteError(res, error);
  }
});

app.delete('/api/admin/services/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const salon = await resolveOwnerSalon(req);
    const serviceId = z.string().uuid().parse(req.params.id);
    await archiveAdminService(salon.id, serviceId);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    // Serve a WebSocket-free /@vite/client shim in dev mode when HMR/WS is disabled
    // so Vite 8's injected client script never attempts a failing WebSocket connection.
    const viteClientShim = `
const sheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return \`\${pathname}?\${queryToInject}\${search ? "&" + search.slice(1) : ""}\${hash || ""}\`;
}
export class ErrorOverlay extends HTMLElement {}
`;
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.set('Cache-Control', 'no-store').type('application/javascript').send(viteClientShim);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
