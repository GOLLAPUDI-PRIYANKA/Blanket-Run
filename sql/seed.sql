-- =============================================================
-- Blanket Run  –  Delhi demo seed data
-- Run AFTER schema.sql and functions.sql.
-- Paste into the Supabase SQL editor, or save and run with:
--   supabase db reset   (wipes + re-runs migrations + this file)
-- =============================================================

-- ── Reset existing demo data ──────────────────────────────────
delete from need_units;
delete from collection_points;
delete from shelters;

-- ── Collection points (Delhi) ─────────────────────────────────
insert into collection_points
  (id, name, lat, lng,
   stock_available_blanket, stock_available_jacket,
   stock_reserved_blanket,  stock_reserved_jacket,
   stock_delivered_blanket, stock_delivered_jacket)
values
  ('a1b2c3d4-0001-0001-0001-000000000001',
   'Connaught Place Hub',    28.6315, 77.2167,
   50, 30,  -- available
    0,  0,  -- reserved  (adjusted below after CLAIMED units are inserted)
    0,  0), -- delivered
  ('a1b2c3d4-0002-0002-0002-000000000002',
   'Dwarka Community Centre', 28.5921, 77.0460,
   40, 25,
    0,  0,
    0,  0);

-- ── Shelters (Delhi) ──────────────────────────────────────────
insert into shelters (id, name, lat, lng) values
  ('b1b2c3d4-0001-0001-0001-000000000001', 'Nizamuddin Shelter',    28.5890, 77.2420),
  ('b1b2c3d4-0002-0002-0002-000000000002', 'Yamuna Pushta Shelter', 28.6720, 77.2250),
  ('b1b2c3d4-0003-0003-0003-000000000003', 'Okhla Night Shelter',   28.5470, 77.2900);

-- ── Need units across all statuses ───────────────────────────
-- OPEN units
insert into need_units
  (id, shelter_id, item_type, quantity, status, collection_point_id, needs_changed)
values
  ('c0000001-0000-0000-0000-000000000001',
   'b1b2c3d4-0001-0001-0001-000000000001', 'blanket', 10, 'OPEN',
   'a1b2c3d4-0001-0001-0001-000000000001', false),
  ('c0000002-0000-0000-0000-000000000002',
   'b1b2c3d4-0001-0001-0001-000000000001', 'jacket', 5, 'OPEN',
   'a1b2c3d4-0001-0001-0001-000000000001', false),
  ('c0000003-0000-0000-0000-000000000003',
   'b1b2c3d4-0002-0002-0002-000000000002', 'blanket', 10, 'OPEN',
   'a1b2c3d4-0002-0002-0002-000000000002', false),
  ('c0000004-0000-0000-0000-000000000004',
   'b1b2c3d4-0003-0003-0003-000000000003', 'jacket', 5, 'OPEN',
   'a1b2c3d4-0001-0001-0001-000000000001', false);

-- CLAIMED unit (future expiry, reserved stock must be reflected)
insert into need_units
  (id, shelter_id, item_type, quantity, status,
   claimed_by, volunteer_display_name,
   collection_point_id, claim_expires_at, needs_changed)
values
  ('c0000005-0000-0000-0000-000000000005',
   'b1b2c3d4-0001-0001-0001-000000000001', 'blanket', 10, 'CLAIMED',
   '00000000-0000-0000-0000-000000000099', 'Ravi Kumar',
   'a1b2c3d4-0001-0001-0001-000000000001',
   now() + interval '25 minutes', false);

-- CLAIMED unit with EXPIRED claim (for expiry sweep demo)
insert into need_units
  (id, shelter_id, item_type, quantity, status,
   claimed_by, volunteer_display_name,
   collection_point_id, claim_expires_at, needs_changed)
values
  ('c0000006-0000-0000-0000-000000000006',
   'b1b2c3d4-0002-0002-0002-000000000002', 'jacket', 5, 'CLAIMED',
   '00000000-0000-0000-0000-000000000098', 'Meera Singh',
   'a1b2c3d4-0002-0002-0002-000000000002',
   now() - interval '1 hour', false);

-- PICKED_UP unit with needs_changed=true (alert banner demo)
insert into need_units
  (id, shelter_id, item_type, quantity, status,
   claimed_by, volunteer_display_name,
   collection_point_id, needs_changed, alert_message)
values
  ('c0000007-0000-0000-0000-000000000007',
   'b1b2c3d4-0003-0003-0003-000000000003', 'blanket', 10, 'PICKED_UP',
   '00000000-0000-0000-0000-000000000099', 'Ravi Kumar',
   'a1b2c3d4-0001-0001-0001-000000000001', true,
   'Shelter reduced its need — please only deliver 5 blankets.');

-- DELIVERED unit
insert into need_units
  (id, shelter_id, item_type, quantity, status,
   claimed_by, volunteer_display_name,
   collection_point_id, needs_changed)
values
  ('c0000008-0000-0000-0000-000000000008',
   'b1b2c3d4-0001-0001-0001-000000000001', 'blanket', 10, 'DELIVERED',
   '00000000-0000-0000-0000-000000000099', 'Ravi Kumar',
   'a1b2c3d4-0001-0001-0001-000000000001', false);

-- ── Adjust reserved / delivered stock to match the units ──────
-- Connaught Place Hub:
--   CLAIMED blanket (c5): +10 reserved
--   PICKED_UP blanket (c7): +10 reserved  (still held until delivered)
--   DELIVERED blanket (c8): +10 delivered
--   CLAIMED jacket  (none at this CP in CLAIMED/PICKED_UP)
update collection_points set
  stock_reserved_blanket  = 20,   -- c5(10) + c7(10)
  stock_delivered_blanket = 10,   -- c8(10)
  stock_available_blanket = 50 - 20  -- leave surplus
where id = 'a1b2c3d4-0001-0001-0001-000000000001';

-- Dwarka Community Centre:
--   CLAIMED jacket (c6): +5 reserved
update collection_points set
  stock_reserved_jacket  = 5,
  stock_available_jacket = 25 - 5
where id = 'a1b2c3d4-0002-0002-0002-000000000002';
