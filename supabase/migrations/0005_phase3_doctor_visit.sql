-- SehatSetu Phase 3: Doctor Visit, Encounters, Prescriptions, Dose Logs, Thresholds

-- ---------------------------------------------------------------------------
-- Transactional encounter creation (+ optional appointment completion)
-- ---------------------------------------------------------------------------

create or replace function clinical.record_encounter(
  p_patient_id uuid,
  p_doctor_id uuid,
  p_visit_id uuid default null,
  p_appointment_id uuid default null,
  p_complaints text default '',
  p_diagnosis text default '',
  p_notes text default '',
  p_follow_up_on date default null,
  p_ip text default null
)
returns table (
  encounter_id uuid,
  patient_id uuid,
  doctor_id uuid,
  visit_id uuid,
  diagnosis text,
  follow_up_on date,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = core, clinical, ops, public
as $$
declare
  v_enc clinical.encounters%rowtype;
begin
  insert into clinical.encounters (
    patient_id, doctor_id, visit_id, complaints, diagnosis, notes, follow_up_on, created_by
  )
  values (
    p_patient_id,
    p_doctor_id,
    p_visit_id,
    trim(p_complaints),
    trim(p_diagnosis),
    coalesce(trim(p_notes), ''),
    p_follow_up_on,
    p_doctor_id
  )
  returning * into v_enc;

  if p_appointment_id is not null then
    update clinical.appointments
    set status = 'completed'
    where id = p_appointment_id
      and patient_id = p_patient_id
      and deleted_at is null;
  end if;

  insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
  values (p_doctor_id, 'encounter.created', 'encounter', v_enc.id, p_ip);

  return query
  select v_enc.id, v_enc.patient_id, v_enc.doctor_id, v_enc.visit_id, v_enc.diagnosis, v_enc.follow_up_on, v_enc.created_at;
end;
$$;

revoke all on function clinical.record_encounter(uuid, uuid, uuid, uuid, text, text, text, date, text) from public, anon, authenticated;
grant execute on function clinical.record_encounter(uuid, uuid, uuid, uuid, text, text, text, date, text) to service_role;

-- ---------------------------------------------------------------------------
-- Transactional prescription + items + dose logs + outbox events
-- ---------------------------------------------------------------------------

create or replace function clinical.issue_prescription(
  p_encounter_id uuid,
  p_patient_id uuid,
  p_doctor_id uuid,
  p_items jsonb,
  p_ip text default null
)
returns table (
  prescription_id uuid,
  encounter_id uuid,
  patient_id uuid,
  item_count integer,
  dose_log_count integer
)
language plpgsql
security definer
set search_path = core, clinical, pharmacy, ops, public
as $$
declare
  v_rx_id uuid;
  v_item jsonb;
  v_item_id uuid;
  v_start date;
  v_end date;
  v_times integer;
  v_day integer;
  v_slot integer;
  v_days integer;
  v_due timestamptz;
  v_item_count integer := 0;
  v_dose_count integer := 0;
  v_village_id uuid;
begin
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Prescription must include at least one medicine item' using errcode = '22023';
  end if;

  insert into clinical.prescriptions (encounter_id, patient_id, status, created_by)
  values (p_encounter_id, p_patient_id, 'active', p_doctor_id)
  returning id into v_rx_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_start := (v_item->>'startDate')::date;
    v_end := (v_item->>'endDate')::date;
    v_times := (v_item->>'timesPerDay')::integer;

    if v_end < v_start then
      raise exception 'Prescription endDate must be >= startDate' using errcode = '22023';
    end if;

    insert into clinical.prescription_items (
      prescription_id,
      medicine_id,
      dose,
      times_per_day,
      units_per_dose,
      start_date,
      end_date,
      instructions,
      created_by
    )
    values (
      v_rx_id,
      (v_item->>'medicineId')::uuid,
      trim(v_item->>'dose'),
      v_times,
      (v_item->>'unitsPerDose')::numeric,
      v_start,
      v_end,
      coalesce(trim(v_item->>'instructions'), ''),
      p_doctor_id
    )
    returning id into v_item_id;

    v_item_count := v_item_count + 1;

    -- Cap upfront dose log generation at 30 days per item to keep transactions bounded
    v_days := least(30, (v_end - v_start) + 1);
    for v_day in 0..(v_days - 1)
    loop
      for v_slot in 1..v_times
      loop
        v_due := ((v_start + v_day)::timestamp + make_interval(hours => (8 + ((v_slot - 1) * greatest(1, 12 / greatest(1, v_times)))))) at time zone 'UTC';
        insert into clinical.dose_logs (item_id, due_at, status, created_by)
        values (v_item_id, v_due, 'pending', p_doctor_id);
        v_dose_count := v_dose_count + 1;
      end loop;
    end loop;
  end loop;

  select village_id into v_village_id from core.patients where id = p_patient_id;

  insert into ops.outbox (event_type, payload, idempotency_key, status)
  values (
    'reminders.schedule',
    jsonb_build_object('prescription_id', v_rx_id, 'patient_id', p_patient_id),
    'reminders.schedule:' || v_rx_id::text,
    'pending'
  )
  on conflict (idempotency_key) do nothing;

  insert into ops.outbox (event_type, payload, idempotency_key, status)
  values (
    'forecast.refresh',
    jsonb_build_object('village_id', v_village_id, 'prescription_id', v_rx_id),
    'forecast.refresh:' || v_rx_id::text,
    'pending'
  )
  on conflict (idempotency_key) do nothing;

  insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
  values (p_doctor_id, 'prescription.created', 'prescription', v_rx_id, p_ip);

  return query
  select v_rx_id, p_encounter_id, p_patient_id, v_item_count, v_dose_count;
end;
$$;

revoke all on function clinical.issue_prescription(uuid, uuid, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function clinical.issue_prescription(uuid, uuid, uuid, jsonb, text) to service_role;

-- ---------------------------------------------------------------------------
-- Transactional patient thresholds upsert
-- ---------------------------------------------------------------------------

create or replace function clinical.upsert_patient_threshold(
  p_patient_id uuid,
  p_doctor_id uuid,
  p_type text,
  p_urgent_low numeric,
  p_urgent_high numeric,
  p_watch_low numeric,
  p_watch_high numeric,
  p_ip text default null
)
returns table (
  id uuid,
  patient_id uuid,
  type text,
  urgent_low numeric,
  urgent_high numeric,
  watch_low numeric,
  watch_high numeric
)
language plpgsql
security definer
set search_path = core, clinical, ops, public
as $$
declare
  v_id uuid;
begin
  select t.id into v_id
  from clinical.thresholds t
  where t.patient_id = p_patient_id
    and t.type = p_type
    and t.deleted_at is null
  limit 1;

  if v_id is null then
    insert into clinical.thresholds (
      patient_id, type, urgent_low, urgent_high, watch_low, watch_high, created_by
    )
    values (
      p_patient_id, p_type, p_urgent_low, p_urgent_high, p_watch_low, p_watch_high, p_doctor_id
    )
    returning clinical.thresholds.id into v_id;
  else
    update clinical.thresholds
    set urgent_low = p_urgent_low,
        urgent_high = p_urgent_high,
        watch_low = p_watch_low,
        watch_high = p_watch_high
    where clinical.thresholds.id = v_id;
  end if;

  insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
  values (p_doctor_id, 'threshold.updated', 'patient', p_patient_id, p_ip);

  return query
  select t.id, t.patient_id, t.type, t.urgent_low, t.urgent_high, t.watch_low, t.watch_high
  from clinical.thresholds t
  where t.id = v_id;
end;
$$;

revoke all on function clinical.upsert_patient_threshold(uuid, uuid, text, numeric, numeric, numeric, numeric, text) from public, anon, authenticated;
grant execute on function clinical.upsert_patient_threshold(uuid, uuid, text, numeric, numeric, numeric, numeric, text) to service_role;
