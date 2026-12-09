-- SehatSetu Phase 6: Pharmacy Inventory, Expiry, Dispensing, Forecast, Delivery

-- Extend medicines catalog with condition grouping & transparent Jan Aushadhi vs market prices (INR)
alter table pharmacy.medicines
  add column if not exists condition_tag text,
  add column if not exists unit_price_inr numeric(10, 2) not null default 1.00,
  add column if not exists market_price_inr numeric(10, 2) not null default 5.00,
  add column if not exists is_jan_aushadhi boolean not null default true;

-- ---------------------------------------------------------------------------
-- Transactional batch receive (+ stock movement + audit + forecast refresh)
-- ---------------------------------------------------------------------------

create or replace function pharmacy.receive_batch(
  p_pharmacy_id uuid,
  p_medicine_id uuid,
  p_batch_no text,
  p_expiry_date date,
  p_quantity integer,
  p_actor_id uuid,
  p_ip text default null
)
returns table (
  batch_id uuid,
  pharmacy_id uuid,
  medicine_id uuid,
  batch_no text,
  expiry_date date,
  quantity integer
)
language plpgsql
security definer
set search_path = pharmacy, ops, public
as $$
declare
  v_batch pharmacy.batches%rowtype;
begin
  if p_quantity <= 0 then
    raise exception 'Receive quantity must be positive' using errcode = '22023';
  end if;

  insert into pharmacy.batches (pharmacy_id, medicine_id, batch_no, expiry_date, quantity)
  values (p_pharmacy_id, p_medicine_id, trim(p_batch_no), p_expiry_date, p_quantity)
  on conflict (pharmacy_id, medicine_id, batch_no) do update
  set quantity = pharmacy.batches.quantity + excluded.quantity,
      expiry_date = excluded.expiry_date
  returning * into v_batch;

  insert into pharmacy.stock_movements (batch_id, type, quantity, ref_id)
  values (v_batch.id, 'receive', p_quantity, null);

  insert into ops.outbox (event_type, payload, idempotency_key, status)
  values (
    'forecast.refresh',
    jsonb_build_object('pharmacy_id', p_pharmacy_id, 'medicine_id', p_medicine_id),
    'forecast.refresh:batch:' || v_batch.id::text || ':' || extract(epoch from now())::text,
    'pending'
  )
  on conflict (idempotency_key) do nothing;

  insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
  values (p_actor_id, 'batch.received', 'batch', v_batch.id, p_ip);

  return query
  select v_batch.id, v_batch.pharmacy_id, v_batch.medicine_id, v_batch.batch_no, v_batch.expiry_date, v_batch.quantity;
end;
$$;

revoke all on function pharmacy.receive_batch(uuid, uuid, text, date, integer, uuid, text) from public, anon, authenticated;
grant execute on function pharmacy.receive_batch(uuid, uuid, text, date, integer, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- Transactional dispense (+ stock movement + audit + forecast refresh)
-- ---------------------------------------------------------------------------

create or replace function pharmacy.dispense_stock(
  p_batch_id uuid,
  p_quantity integer,
  p_ref_id uuid default null,
  p_actor_id uuid default null,
  p_ip text default null
)
returns table (
  batch_id uuid,
  pharmacy_id uuid,
  medicine_id uuid,
  remaining_quantity integer
)
language plpgsql
security definer
set search_path = pharmacy, ops, public
as $$
declare
  v_batch pharmacy.batches%rowtype;
begin
  if p_quantity <= 0 then
    raise exception 'Dispense quantity must be positive' using errcode = '22023';
  end if;

  select * into v_batch
  from pharmacy.batches
  where id = p_batch_id
  for update;

  if v_batch.id is null then
    raise exception 'Batch not found' using errcode = 'P0002';
  end if;

  if v_batch.expiry_date < current_date then
    raise exception 'Cannot dispense from an expired batch' using errcode = '22023';
  end if;

  if v_batch.quantity < p_quantity then
    raise exception 'Insufficient stock in batch' using errcode = '22023';
  end if;

  update pharmacy.batches
  set quantity = quantity - p_quantity
  where id = p_batch_id
  returning * into v_batch;

  insert into pharmacy.stock_movements (batch_id, type, quantity, ref_id)
  values (p_batch_id, 'dispense', p_quantity, p_ref_id);

  insert into ops.outbox (event_type, payload, idempotency_key, status)
  values (
    'forecast.refresh',
    jsonb_build_object('pharmacy_id', v_batch.pharmacy_id, 'medicine_id', v_batch.medicine_id),
    'forecast.refresh:dispense:' || p_batch_id::text || ':' || extract(epoch from now())::text,
    'pending'
  )
  on conflict (idempotency_key) do nothing;

  insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
  values (p_actor_id, 'stock.dispensed', 'batch', p_batch_id, p_ip);

  return query
  select v_batch.id, v_batch.pharmacy_id, v_batch.medicine_id, v_batch.quantity;
end;
$$;

revoke all on function pharmacy.dispense_stock(uuid, integer, uuid, uuid, text) from public, anon, authenticated;
grant execute on function pharmacy.dispense_stock(uuid, integer, uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- Aggregated prescription + non-Rx demand inputs (NO clinical row exposure)
-- ---------------------------------------------------------------------------

create or replace function pharmacy.get_aggregated_demand_inputs(
  p_pharmacy_id uuid,
  p_horizon_days integer default 30
)
returns table (
  medicine_id uuid,
  active_rx_units numeric,
  avg_non_rx_units numeric
)
language sql
stable
security definer
set search_path = core, clinical, pharmacy, public
as $$
  with ph as (
    select village_id from pharmacy.pharmacies where id = p_pharmacy_id
  ),
  rx_demand as (
    select
      pi.medicine_id,
      sum(
        pi.times_per_day * pi.units_per_dose *
        greatest(
          0,
          (least(pi.end_date, current_date + p_horizon_days) - greatest(pi.start_date, current_date)) + 1
        )
      )::numeric as total_units
    from clinical.prescription_items pi
    join clinical.prescriptions pr on pr.id = pi.prescription_id
    join core.patients pt on pt.id = pr.patient_id
    join ph on ph.village_id = pt.village_id
    where pr.status = 'active'
      and pr.deleted_at is null
      and pi.deleted_at is null
      and pi.end_date >= current_date
      and pi.start_date <= current_date + p_horizon_days
    group by pi.medicine_id
  ),
  non_rx_dispense as (
    select
      b.medicine_id,
      coalesce(sum(sm.quantity), 0)::numeric as total_dispensed
    from pharmacy.stock_movements sm
    join pharmacy.batches b on b.id = sm.batch_id
    where b.pharmacy_id = p_pharmacy_id
      and sm.type = 'dispense'
      and sm.ref_id is null
      and sm.created_at >= now() - interval '30 days'
    group by b.medicine_id
  )
  select
    m.id as medicine_id,
    coalesce(rx.total_units, 0)::numeric as active_rx_units,
    round((coalesce(nrx.total_dispensed, 0) / 30.0) * p_horizon_days, 2) as avg_non_rx_units
  from pharmacy.medicines m
  left join rx_demand rx on rx.medicine_id = m.id
  left join non_rx_dispense nrx on nrx.medicine_id = m.id;
$$;

revoke all on function pharmacy.get_aggregated_demand_inputs(uuid, integer) from public, anon, authenticated;
grant execute on function pharmacy.get_aggregated_demand_inputs(uuid, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Aggregated village disease share (hides any group with < 5 patients)
-- ---------------------------------------------------------------------------

create or replace function pharmacy.get_village_disease_shares(
  p_village_id uuid
)
returns table (
  condition_name text,
  patient_count bigint,
  share_pct numeric
)
language sql
stable
security definer
set search_path = core, clinical, public
as $$
  with village_total as (
    select count(*)::numeric as total_patients
    from core.patients
    where village_id = p_village_id
  ),
  grouped as (
    select
      c.name as condition_name,
      count(distinct c.patient_id) as patient_count
    from clinical.conditions c
    join core.patients pt on pt.id = c.patient_id
    where pt.village_id = p_village_id
      and c.status = 'active'
      and c.deleted_at is null
      and c.verified_by is not null
    group by c.name
    having count(distinct c.patient_id) >= 5
  )
  select
    g.condition_name,
    g.patient_count,
    case
      when vt.total_patients > 0 then round((g.patient_count::numeric / vt.total_patients) * 100, 1)
      else 0
    end as share_pct
  from grouped g
  cross join village_total vt
  order by g.patient_count desc;
$$;

revoke all on function pharmacy.get_village_disease_shares(uuid) from public, anon, authenticated;
grant execute on function pharmacy.get_village_disease_shares(uuid) to service_role;
