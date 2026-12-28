-- =============================================================
-- Blanket Run  –  Supabase schema
-- Paste this entire file into the Supabase SQL editor and Run.
-- =============================================================

-- ── Extensions ───────────────────────────────────────────────
create extension if not exists "uuid-ossp";

-- ── Drop tables in dependency order (safe re-run) ────────────
drop table if exists need_units   cascade;
drop table if exists user_profiles cascade;
drop table if exists shelters      cascade;
drop table if exists collection_points cascade;

-- ── collection_points ─────────────────────────────────────────
create table collection_points (
  id                      uuid primary key default uuid_generate_v4(),
  name                    text not null,
  lat                     double precision not null,
  lng                     double precision not null,
  stock_available_blanket integer not null default 0,
  stock_available_jacket  integer not null default 0,
  stock_reserved_blanket  integer not null default 0,
  stock_reserved_jacket   integer not null default 0,
  stock_delivered_blanket integer not null default 0,
  stock_delivered_jacket  integer not null default 0,
  -- Stock can never go negative
  constraint stock_available_blanket_non_negative check (stock_available_blanket >= 0),
  constraint stock_available_jacket_non_negative  check (stock_available_jacket  >= 0),
  constraint stock_reserved_blanket_non_negative  check (stock_reserved_blanket  >= 0),
  constraint stock_reserved_jacket_non_negative   check (stock_reserved_jacket   >= 0),
  constraint stock_delivered_blanket_non_negative check (stock_delivered_blanket >= 0),
  constraint stock_delivered_jacket_non_negative  check (stock_delivered_jacket  >= 0)
);

-- ── shelters ──────────────────────────────────────────────────
create table shelters (
  id   uuid primary key default uuid_generate_v4(),
  name text not null,
  lat  double precision not null,
  lng  double precision not null
);

-- ── need_units ────────────────────────────────────────────────
create type unit_status as enum ('OPEN','CLAIMED','PICKED_UP','DELIVERED','CANCELLED');
create type item_type   as enum ('blanket','jacket');

create table need_units (
  id                    uuid primary key default uuid_generate_v4(),
  shelter_id            uuid not null references shelters(id) on delete cascade,
  item_type             item_type not null,
  quantity              integer not null check (quantity > 0),
  status                unit_status not null default 'OPEN',
  claimed_by            uuid,          -- auth.users.id of claiming volunteer
  volunteer_display_name text,
  collection_point_id   uuid references collection_points(id),
  claim_expires_at      timestamptz,
  needs_changed         boolean not null default false,
  alert_message         text,
  last_status_change_at timestamptz,
  created_at            timestamptz not null default now()
);

create index need_units_shelter_id_idx        on need_units(shelter_id);
create index need_units_collection_point_idx  on need_units(collection_point_id);
create index need_units_status_idx            on need_units(status);
create index need_units_claimed_by_idx        on need_units(claimed_by);

-- ── user_profiles ─────────────────────────────────────────────
create type user_role as enum ('volunteer','shelter','collection_point');

create table user_profiles (
  user_id      uuid primary key,  -- matches auth.users.id
  role         user_role not null,
  display_name text not null,
  place_id     uuid          -- shelter or collection_point id for those roles
);

-- ── Row-Level Security ────────────────────────────────────────
alter table collection_points enable row level security;
alter table shelters           enable row level security;
alter table need_units         enable row level security;
alter table user_profiles      enable row level security;

-- Everyone can read reference data
create policy "Public read collection_points" on collection_points for select using (true);
create policy "Public read shelters"          on shelters           for select using (true);
create policy "Public read need_units"        on need_units         for select using (true);

-- Only authenticated users can write need_units directly (shelter creates units)
create policy "Auth insert need_units" on need_units for insert with check (auth.uid() is not null);

-- Collection points update their own stock
create policy "Auth update collection_points" on collection_points for update using (
  exists (select 1 from user_profiles where user_id = auth.uid() and place_id = collection_points.id)
);

-- Users manage their own profile
create policy "Own profile read"   on user_profiles for select using (auth.uid() = user_id);
create policy "Own profile insert" on user_profiles for insert with check (auth.uid() = user_id);
create policy "Own profile update" on user_profiles for update using (auth.uid() = user_id);
