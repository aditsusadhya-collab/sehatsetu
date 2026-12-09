-- SehatSetu Phase 5: Appointments & Referral Tracking

-- ---------------------------------------------------------------------------
-- Transactional appointment booking
-- ---------------------------------------------------------------------------

create or replace function clinical.book_appointment(
  p_patient_id uuid,
  p_visit_id uuid,
  p_slot timestamptz,
  p_actor_id uuid,
  p_ip text default null
)
returns table (
  appointment_id uuid,
  patient_id uuid,
  doctor_id uuid,
  visit_id uuid,
  slot timestamptz,
  status text
)
language plpgsql
security definer
set search_path = core, clinical, ops, public
as $$
declare
  v_visit clinical.doctor_visits%rowtype;
  v_appt clinical.appointments%rowtype;
begin
  select * into v_visit
  from clinical.doctor_visits
  where id = p_visit_id
    and deleted_at is null
    and status in ('scheduled', 'in_progress');

  if v_visit.id is null then
    raise exception 'Doctor visit is not available for booking' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from clinical.appointments a
    where a.visit_id = p_visit_id
      and a.slot = p_slot
      and a.status in ('booked', 'checked_in')
      and a.deleted_at is null
  ) then
    raise exception 'Selected slot is already booked' using errcode = '23505';
  end if;

  insert into clinical.appointments (
    patient_id, doctor_id, visit_id, slot, status, created_by
  )
  values (
    p_patient_id, v_visit.doctor_id, p_visit_id, p_slot, 'booked', p_actor_id
  )
  returning * into v_appt;

  insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
  values (p_actor_id, 'appointment.booked', 'appointment', v_appt.id, p_ip);

  return query
  select v_appt.id, v_appt.patient_id, v_appt.doctor_id, v_appt.visit_id, v_appt.slot, v_appt.status;
end;
$$;

revoke all on function clinical.book_appointment(uuid, uuid, timestamptz, uuid, text) from public, anon, authenticated;
grant execute on function clinical.book_appointment(uuid, uuid, timestamptz, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- Transactional referral creation (+ initial referral_events row)
-- ---------------------------------------------------------------------------

create or replace function clinical.create_referral(
  p_patient_id uuid,
  p_from_doctor_id uuid,
  p_facility text,
  p_speciality text,
  p_urgency text,
  p_due_by date,
  p_note text default '',
  p_ip text default null
)
returns table (
  referral_id uuid,
  patient_id uuid,
  status text,
  due_by date
)
language plpgsql
security definer
set search_path = core, clinical, ops, public
as $$
declare
  v_ref clinical.referrals%rowtype;
begin
  insert into clinical.referrals (
    patient_id, from_doctor_id, facility, speciality, urgency, due_by, status, created_by
  )
  values (
    p_patient_id,
    p_from_doctor_id,
    trim(p_facility),
    trim(p_speciality),
    p_urgency,
    p_due_by,
    'created',
    p_from_doctor_id
  )
  returning * into v_ref;

  insert into clinical.referral_events (
    referral_id, from_status, to_status, actor_id, note, created_by
  )
  values (
    v_ref.id,
    null,
    'created',
    p_from_doctor_id,
    nullif(trim(coalesce(p_note, '')), ''),
    p_from_doctor_id
  );

  insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
  values (p_from_doctor_id, 'referral.created', 'referral', v_ref.id, p_ip);

  return query
  select v_ref.id, v_ref.patient_id, v_ref.status, v_ref.due_by;
end;
$$;

revoke all on function clinical.create_referral(uuid, uuid, text, text, text, date, text, text) from public, anon, authenticated;
grant execute on function clinical.create_referral(uuid, uuid, text, text, text, date, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Transactional referral status transition + health worker task on missed
-- ---------------------------------------------------------------------------

create or replace function clinical.transition_referral_status(
  p_referral_id uuid,
  p_actor_id uuid,
  p_to_status text,
  p_note text default null,
  p_outcome_note text default null,
  p_ip text default null
)
returns table (
  referral_id uuid,
  patient_id uuid,
  from_status text,
  to_status text,
  outcome_note text
)
language plpgsql
security definer
set search_path = core, clinical, ops, public
as $$
declare
  v_ref clinical.referrals%rowtype;
  v_final_outcome text;
begin
  select * into v_ref
  from clinical.referrals
  where id = p_referral_id
    and deleted_at is null
  for update;

  if v_ref.id is null then
    raise exception 'Referral not found' using errcode = 'P0002';
  end if;

  if p_to_status = 'closed' and length(trim(coalesce(p_outcome_note, ''))) = 0 then
    raise exception 'A referral cannot close without an outcome note' using errcode = '22023';
  end if;

  v_final_outcome := case
    when p_outcome_note is not null and length(trim(p_outcome_note)) > 0 then trim(p_outcome_note)
    else v_ref.outcome_note
  end;

  update clinical.referrals
  set status = p_to_status,
      outcome_note = v_final_outcome
  where id = p_referral_id;

  insert into clinical.referral_events (
    referral_id, from_status, to_status, actor_id, note, created_by
  )
  values (
    p_referral_id,
    v_ref.status,
    p_to_status,
    p_actor_id,
    nullif(trim(coalesce(p_note, '')), ''),
    p_actor_id
  );

  if p_to_status = 'missed' then
    insert into clinical.alerts (
      patient_id, severity, reason, source_id, status, created_by
    )
    values (
      v_ref.patient_id,
      'watch',
      'Missed referral follow-up needed: ' || v_ref.speciality || ' at ' || v_ref.facility,
      p_referral_id,
      'open',
      p_actor_id
    );
  end if;

  insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
  values (p_actor_id, 'referral.status_' || p_to_status, 'referral', p_referral_id, p_ip);

  return query
  select v_ref.id, v_ref.patient_id, v_ref.status, p_to_status, v_final_outcome;
end;
$$;

revoke all on function clinical.transition_referral_status(uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function clinical.transition_referral_status(uuid, uuid, text, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Automatic overdue referral detection for outbox worker
-- ---------------------------------------------------------------------------

create or replace function clinical.flag_overdue_referrals()
returns integer
language plpgsql
security definer
set search_path = clinical, ops, public
as $$
declare
  v_rec record;
  v_count integer := 0;
begin
  for v_rec in
    select r.id, r.patient_id, r.status, r.speciality, r.facility, r.from_doctor_id
    from clinical.referrals r
    where r.status in ('created', 'booked')
      and r.due_by < current_date
      and r.deleted_at is null
    for update
  loop
    update clinical.referrals
    set status = 'missed'
    where id = v_rec.id;

    insert into clinical.referral_events (
      referral_id, from_status, to_status, actor_id, note, created_by
    )
    values (
      v_rec.id,
      v_rec.status,
      'missed',
      v_rec.from_doctor_id,
      'Automatically marked missed after due date passed',
      v_rec.from_doctor_id
    );

    insert into clinical.alerts (
      patient_id, severity, reason, source_id, status, created_by
    )
    values (
      v_rec.patient_id,
      'watch',
      'Missed overdue referral: ' || v_rec.speciality || ' at ' || v_rec.facility,
      v_rec.id,
      'open',
      v_rec.from_doctor_id
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function clinical.flag_overdue_referrals() from public, anon, authenticated;
grant execute on function clinical.flag_overdue_referrals() to service_role;
