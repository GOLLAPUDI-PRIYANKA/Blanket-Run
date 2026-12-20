-- =============================================================
-- Blanket Run  –  Postgres RPC functions
-- Paste into the Supabase SQL editor AFTER schema.sql.
-- Every state-changing function runs inside a transaction with
-- row-level locking to prevent double-claims.
-- =============================================================

-- ── Helper: build a JSON result ───────────────────────────────
create or replace function _br_ok(data jsonb default null)
returns jsonb language sql immutable as $$
  select case when data is null then '{"ok":true}'::jsonb
              else jsonb_build_object('ok', true, 'data', data) end;
$$;

create or replace function _br_err(code text, msg text)
returns jsonb language sql immutable as $$
  select jsonb_build_object('ok', false, 'errorCode', code, 'message', msg);
$$;

-- ── claim_unit ────────────────────────────────────────────────
-- Two simultaneous calls for the same unit: exactly one succeeds.
-- The SELECT ... FOR UPDATE row-lock plus the status check guarantee
-- atomicity. The stock CHECK constraints catch negative-stock bugs.
create or replace function claim_unit(
  p_unit_id             uuid,
  p_volunteer_id        uuid,
  p_collection_point_id uuid,
  p_display_name        text
) returns jsonb
  language plpgsql
  security definer
as $$
declare
  v_unit   need_units%rowtype;
  v_cp     collection_points%rowtype;
  v_avail  integer;
  v_col    text;
  v_res    text;
  v_expiry timestamptz := now() + interval '30 minutes';
begin
  -- Lock the unit row to prevent concurrent claims
  select * into v_unit
    from need_units
   where id = p_unit_id
   for update;

  if not found then
    return _br_err('UNIT_NOT_FOUND', 'That need unit does not exist.');
  end if;

  if v_unit.status <> 'OPEN' then
    return _br_err('UNIT_ALREADY_CLAIMED',
      'Another volunteer just claimed this unit – pick a different one.');
  end if;

  -- Lock the collection point row
  select * into v_cp
    from collection_points
   where id = p_collection_point_id
   for update;

  if not found then
    return _br_err('UNIT_NOT_FOUND', 'Collection point not found.');
  end if;

  -- Choose the right stock column
  if v_unit.item_type = 'blanket' then
    v_avail := v_cp.stock_available_blanket;
    v_col   := 'stock_available_blanket';
    v_res   := 'stock_reserved_blanket';
  else
    v_avail := v_cp.stock_available_jacket;
    v_col   := 'stock_available_jacket';
    v_res   := 'stock_reserved_jacket';
  end if;

  if v_avail < v_unit.quantity then
    return _br_err('INSUFFICIENT_STOCK',
      'The collection point does not have enough stock for this unit.');
  end if;

  -- Claim the unit
  update need_units set
    status                = 'CLAIMED',
    claimed_by            = p_volunteer_id,
    volunteer_display_name = p_display_name,
    collection_point_id   = p_collection_point_id,
    claim_expires_at      = v_expiry,
    needs_changed         = false,
    alert_message         = null,
    last_status_change_at = now()
  where id = p_unit_id;

  -- Move stock available → reserved (CHECK constraints enforce >= 0)
  if v_unit.item_type = 'blanket' then
    update collection_points set
      stock_available_blanket = stock_available_blanket - v_unit.quantity,
      stock_reserved_blanket  = stock_reserved_blanket  + v_unit.quantity
    where id = p_collection_point_id;
  else
    update collection_points set
      stock_available_jacket = stock_available_jacket - v_unit.quantity,
      stock_reserved_jacket  = stock_reserved_jacket  + v_unit.quantity
    where id = p_collection_point_id;
  end if;

  return _br_ok(jsonb_build_object('unit_id', p_unit_id, 'expires_at', v_expiry));
end;
$$;

-- ── pick_up_unit ──────────────────────────────────────────────
create or replace function pick_up_unit(
  p_unit_id  uuid,
  p_caller_id uuid
) returns jsonb
  language plpgsql
  security definer
as $$
declare
  v_unit need_units%rowtype;
begin
  select * into v_unit from need_units where id = p_unit_id for update;
  if not found then
    return _br_err('UNIT_NOT_FOUND', 'That need unit does not exist.');
  end if;
  if v_unit.status <> 'CLAIMED' then
    return _br_err('INVALID_TRANSITION',
      format('Cannot pick up: unit is %s, not CLAIMED.', v_unit.status));
  end if;
  -- Caller must be the claiming volunteer or the collection point manager
  if v_unit.claimed_by <> p_caller_id then
    declare v_cp_role text;
    begin
      select role into v_cp_role from user_profiles
       where user_id = p_caller_id and place_id = v_unit.collection_point_id;
      if v_cp_role is null then
        return _br_err('FORBIDDEN', 'You may not pick up this unit.');
      end if;
    end;
  end if;

  update need_units set
    status                = 'PICKED_UP',
    last_status_change_at = now()
  where id = p_unit_id;

  return _br_ok();
end;
$$;

-- ── deliver_unit ──────────────────────────────────────────────
create or replace function deliver_unit(
  p_unit_id   uuid,
  p_caller_id uuid
) returns jsonb
  language plpgsql
  security definer
as $$
declare
  v_unit need_units%rowtype;
begin
  select * into v_unit from need_units where id = p_unit_id for update;
  if not found then
    return _br_err('UNIT_NOT_FOUND', 'That need unit does not exist.');
  end if;
  if v_unit.status <> 'PICKED_UP' then
    return _br_err('INVALID_TRANSITION',
      format('Cannot deliver: unit is %s, not PICKED_UP.', v_unit.status));
  end if;
  if v_unit.claimed_by <> p_caller_id then
    return _br_err('FORBIDDEN', 'You may not deliver this unit.');
  end if;

  update need_units set
    status                = 'DELIVERED',
    claim_expires_at      = null,
    last_status_change_at = now()
  where id = p_unit_id;

  -- Move stock reserved → delivered
  if v_unit.item_type = 'blanket' then
    update collection_points set
      stock_reserved_blanket  = stock_reserved_blanket  - v_unit.quantity,
      stock_delivered_blanket = stock_delivered_blanket + v_unit.quantity
    where id = v_unit.collection_point_id;
  else
    update collection_points set
      stock_reserved_jacket  = stock_reserved_jacket  - v_unit.quantity,
      stock_delivered_jacket = stock_delivered_jacket + v_unit.quantity
    where id = v_unit.collection_point_id;
  end if;

  return _br_ok();
end;
$$;

-- ── release_expired_claims ────────────────────────────────────
create or replace function release_expired_claims()
returns jsonb
  language plpgsql
  security definer
as $$
declare
  v_unit  need_units%rowtype;
  v_count integer := 0;
begin
  for v_unit in
    select * from need_units
     where status = 'CLAIMED'
       and claim_expires_at < now()
     for update skip locked
  loop
    update need_units set
      status                = 'OPEN',
      claimed_by            = null,
      volunteer_display_name = null,
      collection_point_id   = null,
      claim_expires_at      = null,
      needs_changed         = false,
      alert_message         = null,
      last_status_change_at = now()
    where id = v_unit.id;

    if v_unit.item_type = 'blanket' then
      update collection_points set
        stock_reserved_blanket  = stock_reserved_blanket  - v_unit.quantity,
        stock_available_blanket = stock_available_blanket + v_unit.quantity
      where id = v_unit.collection_point_id;
    else
      update collection_points set
        stock_reserved_jacket  = stock_reserved_jacket  - v_unit.quantity,
        stock_available_jacket = stock_available_jacket + v_unit.quantity
      where id = v_unit.collection_point_id;
    end if;

    v_count := v_count + 1;
  end loop;

  return _br_ok(jsonb_build_object('released', v_count));
end;
$$;

-- ── edit_need ─────────────────────────────────────────────────
create or replace function edit_need(
  p_unit_ids     uuid[],
  p_caller_id    uuid,
  p_operation    text,     -- 'CANCEL' | 'REDUCE_TO_UNITS'
  p_keep_unit_ids uuid[],  -- ids to keep when REDUCE_TO_UNITS
  p_reason       text
) returns jsonb
  language plpgsql
  security definer
as $$
declare
  v_profile  user_profiles%rowtype;
  v_unit     need_units%rowtype;
  v_targets  uuid[];
  v_uid      uuid;
  v_msg      text;
  v_updated  integer := 0;
begin
  -- Verify caller is a shelter manager
  select * into v_profile from user_profiles where user_id = p_caller_id;
  if not found or v_profile.role <> 'shelter' or v_profile.place_id is null then
    return _br_err('FORBIDDEN', 'Only a shelter manager may edit needs.');
  end if;

  -- Build target list
  if p_operation = 'REDUCE_TO_UNITS' then
    select array_agg(u) into v_targets
      from unnest(p_unit_ids) u
     where u <> all(coalesce(p_keep_unit_ids, '{}'));
  else
    v_targets := p_unit_ids;
  end if;

  if v_targets is null or array_length(v_targets, 1) = 0 then
    return _br_ok(jsonb_build_object('updated', 0));
  end if;

  foreach v_uid in array v_targets loop
    select * into v_unit from need_units where id = v_uid for update;
    if not found then
      return _br_err('UNIT_NOT_FOUND', format('Unit %s not found.', v_uid));
    end if;
    if v_unit.shelter_id <> v_profile.place_id then
      return _br_err('FORBIDDEN', 'That unit belongs to a different shelter.');
    end if;

    v_msg := coalesce(
      nullif(trim(p_reason), ''),
      format('Shelter changed its need: the %s %s unit is no longer required.',
             v_unit.quantity, v_unit.item_type)
    );

    if v_unit.status = 'OPEN' then
      update need_units set status = 'CANCELLED', last_status_change_at = now() where id = v_uid;

    elsif v_unit.status = 'CLAIMED' then
      -- Release back to OPEN and restore stock
      update need_units set
        status                = 'OPEN',
        needs_changed         = false,
        alert_message         = v_msg,
        claimed_by            = null,
        volunteer_display_name = null,
        collection_point_id   = null,
        claim_expires_at      = null,
        last_status_change_at = now()
      where id = v_uid;

      if v_unit.item_type = 'blanket' then
        update collection_points set
          stock_reserved_blanket  = stock_reserved_blanket  - v_unit.quantity,
          stock_available_blanket = stock_available_blanket + v_unit.quantity
        where id = v_unit.collection_point_id;
      else
        update collection_points set
          stock_reserved_jacket  = stock_reserved_jacket  - v_unit.quantity,
          stock_available_jacket = stock_available_jacket + v_unit.quantity
        where id = v_unit.collection_point_id;
      end if;

    elsif v_unit.status = 'PICKED_UP' then
      -- Volunteer is already en route — flag only
      update need_units set
        needs_changed         = true,
        alert_message         = v_msg,
        last_status_change_at = now()
      where id = v_uid;

    -- DELIVERED / CANCELLED: no-op
    end if;

    v_updated := v_updated + 1;
  end loop;

  return _br_ok(jsonb_build_object('updated', v_updated));
end;
$$;

-- ── Grant execute to authenticated users ──────────────────────
grant execute on function claim_unit            to authenticated;
grant execute on function pick_up_unit          to authenticated;
grant execute on function deliver_unit          to authenticated;
grant execute on function release_expired_claims to authenticated;
grant execute on function edit_need             to authenticated;
