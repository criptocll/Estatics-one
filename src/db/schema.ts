import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { OpeningHoursMap } from '../shared/types.ts';

export const salons = pgTable('salons', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  timezone: text('timezone').notNull().default('America/Mexico_City'),
  ownerUid: text('owner_uid').unique(),
  ownerEmail: text('owner_email'),
  phoneWhatsapp: text('phone_whatsapp').notNull().default(''),
  facebookUrl: text('facebook_url').notNull().default(''),
  address: text('address').notNull().default(''),
  stylists: jsonb('stylists').$type<string[]>().notNull(),
  openingHours: jsonb('opening_hours').$type<OpeningHoursMap>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const services = pgTable(
  'services',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    salonId: text('salon_id')
      .notNull()
      .references(() => salons.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    priceMxn: integer('price_mxn').notNull(),
    durationMin: integer('duration_min').notNull(),
    category: text('category').notNull().default('Cabello'),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('services_salon_id_idx').on(table.salonId)],
);

export const appointments = pgTable(
  'appointments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    salonId: text('salon_id')
      .notNull()
      .references(() => salons.id, { onDelete: 'cascade' }),
    stylistName: text('stylist_name').notNull(),
    serviceId: uuid('service_id').references(() => services.id, {
      onDelete: 'set null',
    }),
    serviceNameSnapshot: text('service_name_snapshot').notNull().default(''),
    priceMxnSnapshot: integer('price_mxn_snapshot').notNull().default(0),
    durationMinSnapshot: integer('duration_min_snapshot').notNull().default(30),
    clientName: text('client_name').notNull(),
    clientPhone: text('client_phone').notNull().default(''),
    notes: text('notes').notNull().default(''),
    channel: text('channel').notNull().default('web'), // messenger | web | panel | walk_in
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    status: text('status').notNull().default('scheduled'), // scheduled | completed | no_show | cancelled
    isBlock: boolean('is_block').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('appointments_salon_starts_idx').on(table.salonId, table.startsAt),
    index('appointments_salon_stylist_starts_idx').on(
      table.salonId,
      table.stylistName,
      table.startsAt,
    ),
  ],
);
