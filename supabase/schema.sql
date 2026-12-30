-- Estudio Malva — Esquema SQL para Supabase PostgreSQL
-- Ejecutar en: Supabase Dashboard -> SQL Editor -> New query
-- Nota: El backend se conecta directamente mediante DATABASE_URL (server-side only)
-- y aplica autenticación y aislamiento por estética. Se habilita RLS para bloquear
-- el acceso directo sin autorización desde el navegador con la llave anon.

create extension if not exists pgcrypto;

create table if not exists public.salons (
  id text primary key,
  name text not null,
  timezone text not null default 'America/Mexico_City',
  owner_uid text unique,
  owner_email text,
  phone_whatsapp text not null default '',
  facebook_url text not null default '',
  address text not null default '',
  stylists jsonb not null,
  opening_hours jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  salon_id text not null references public.salons(id) on delete cascade,
  name text not null,
  price_mxn integer not null,
  duration_min integer not null,
  category text not null default 'Cabello',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists services_salon_id_idx on public.services(salon_id);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  salon_id text not null references public.salons(id) on delete cascade,
  stylist_name text not null,
  service_id uuid references public.services(id) on delete set null,
  service_name_snapshot text not null default '',
  price_mxn_snapshot integer not null default 0,
  duration_min_snapshot integer not null default 30,
  client_name text not null,
  client_phone text not null default '',
  notes text not null default '',
  channel text not null default 'web',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'scheduled',
  is_block boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists appointments_salon_starts_idx
  on public.appointments(salon_id, starts_at);

create index if not exists appointments_salon_stylist_starts_idx
  on public.appointments(salon_id, stylist_name, starts_at);

-- Bloqueo por defecto del acceso directo público mediante Supabase Data API
alter table public.salons enable row level security;
alter table public.services enable row level security;
alter table public.appointments enable row level security;
