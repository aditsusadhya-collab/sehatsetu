-- SehatSetu Phase 4: Remote Care (Vitals, Deterministic Alerts, Escalation, Check-ins)

-- ---------------------------------------------------------------------------
-- Transactional vital insert + optional immediate alert + 15-min escalation
-- ---------------------------------------------------------------------------

create or replace function clinical.record_vital_and_evaluate(
  p_patient_id uuid,
  p_actor_id uuid,
  p_type text,
  p_systolic integer,
  p_diastolic integer,
  p_value numeric,
  p_unit text,
  p_measured_at timestamptz,
  p_alert_severity text default null,
  p_alert_reason text default null,
  p_ip text default null
)
returns table (
  vital_id uuid,
  alert_id uuid,
  alert_severity text,
  alert_reason text
)
language plpgsql
security definer
set search_path = core, clinical, ops, public
as $$
declare
  v_vital_id uuid;
  v_alert_id uuid;
begin
  insert into clinical.vitals (
    patient_id, type, systolic, diastolic, value, unit, measured_at, entered_by, created_by
  )
  values (
    p_patient_id,
    p_type,
    p_systolic,
    p_diastolic,
    p_value,
    p_unit,
    coalesce(p_measured_at, now()),
    p_actor_id,
    p_actor_id
  )
  returning id into v_vital_id;

  if p_alert_severity in ('watch', 'urgent') and p_alert_reason is not null then
    insert into clinical.alerts (
      patient_id, severity, reason, source_id, status, created_by
    )
    values (
      p_patient_id, p_alert_severity, p_alert_reason, v_vital_id, 'open', p_actor_id
    )
    returning id into v_alert_id;

    insert into ops.outbox (event_type, payload, idempotency_key, status)
    values (
      'alert.notify',
      jsonb_build_object('alert_id', v_alert_id, 'patient_id', p_patient_id, 'severity', p_alert_severity),
      'alert.notify:' || v_alert_id::text,
      'pending'
    )
    on conflict (idempotency_key) do nothing;

    if p_alert_severity = 'urgent' then
      insert into ops.outbox (event_type, payload, idempotency_key, status, run_after)
      values (
        'alert.escalate',
        jsonb_build_object('alert_id', v_alert_id, 'patient_id', p_patient_id),
        'alert.escalate:' || v_alert_id::text,
        'pending',
        now() + interval '15 minutes'
      )
      on conflict (idempotency_key) do nothing;
    end if;
  end if;

  insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
  values (p_actor_id, 'vital.recorded', 'vital', v_vital_id, p_ip);

  return query
  select v_vital_id, v_alert_id, p_alert_severity, p_alert_reason;
end;
$$;

revoke all on function clinical.record_vital_and_evaluate(uuid, uuid, text, integer, integer, numeric, text, timestamptz, text, text, text) from public, anon, authenticated;
grant execute on function clinical.record_vital_and_evaluate(uuid, uuid, text, integer, integer, numeric, text, timestamptz, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Transactional check-in submission + urgent symptom alert + summary job
-- ---------------------------------------------------------------------------

create or replace function clinical.submit_checkin_and_evaluate(
  p_checkin_id uuid,
  p_patient_id uuid,
  p_actor_id uuid,
  p_answers_json jsonb,
  p_side_effects text[],
  p_urgent_reason text default null,
  p_enqueue_summary boolean default false,
  p_ip text default null
)
returns table (
  checkin_id uuid,
  alert_id uuid,
  status text
)
language plpgsql
security definer
set search_path = core, clinical, ops, public
as $$
declare
  v_checkin_id uuid;
  v_alert_id uuid;
begin
  if p_checkin_id is not null then
    update clinical.checkins
    set answers_json = coalesce(p_answers_json, '{}'::jsonb),
        side_effects = coalesce(p_side_effects, '{}'::text[]),
        status = 'submitted'
    where id = p_checkin_id
      and patient_id = p_patient_id
      and deleted_at is null
    returning id into v_checkin_id;
  end if;

  if v_checkin_id is null then
    insert into clinical.checkins (
      patient_id, due_on, answers_json, side_effects, status, created_by
    )
    values (
      p_patient_id,
      current_date,
      coalesce(p_answers_json, '{}'::jsonb),
      coalesce(p_side_effects, '{}'::text[]),
      'submitted',
      p_actor_id
    )
    returning id into v_checkin_id;
  end if;

  if p_urgent_reason is not null and length(trim(p_urgent_reason)) > 0 then
    insert into clinical.alerts (
      patient_id, severity, reason, source_id, status, created_by
    )
    values (
      p_patient_id, 'urgent', p_urgent_reason, v_checkin_id, 'open', p_actor_id
    )
    returning id into v_alert_id;

    insert into ops.outbox (event_type, payload, idempotency_key, status)
    values (
      'alert.notify',
      jsonb_build_object('alert_id', v_alert_id, 'patient_id', p_patient_id, 'severity', 'urgent'),
      'alert.notify:' || v_alert_id::text,
      'pending'
    )
    on conflict (idempotency_key) do nothing;

    insert into ops.outbox (event_type, payload, idempotency_key, status, run_after)
    values (
      'alert.escalate',
      jsonb_build_object('alert_id', v_alert_id, 'patient_id', p_patient_id),
      'alert.escalate:' || v_alert_id::text,
      'pending',
      now() + interval '15 minutes'
    )
    on conflict (idempotency_key) do nothing;
  end if;

  if p_enqueue_summary then
    insert into ops.outbox (event_type, payload, idempotency_key, status)
    values (
      'checkin.summarize',
      jsonb_build_object('checkin_id', v_checkin_id, 'patient_id', p_patient_id),
      'checkin.summarize:' || v_checkin_id::text,
      'pending'
    )
    on conflict (idempotency_key) do nothing;
  end if;

  insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
  values (p_actor_id, 'checkin.submitted', 'checkin', v_checkin_id, p_ip);

  return query
  select v_checkin_id, v_alert_id, 'submitted'::text;
end;
$$;

revoke all on function clinical.submit_checkin_and_evaluate(uuid, uuid, uuid, jsonb, text[], text, boolean, text) from public, anon, authenticated;
grant execute on function clinical.submit_checkin_and_evaluate(uuid, uuid, uuid, jsonb, text[], text, boolean, text) to service_role;

-- ---------------------------------------------------------------------------
-- Alert acknowledgement / resolution & 15-minute escalation
-- ---------------------------------------------------------------------------

create or replace function clinical.update_alert_status(
  p_alert_id uuid,
  p_actor_id uuid,
  p_status text,
  p_resolution_note text default null,
  p_ip text default null
)
returns table (
  alert_id uuid,
  patient_id uuid,
  status text,
  acknowledged_by uuid,
  acknowledged_at timestamptz,
  resolution_note text,
  resolved_at timestamptz
)
language plpgsql
security definer
set search_path = core, clinical, ops, public
as $$
declare
  v_alert clinical.alerts%rowtype;
begin
  if p_status not in ('acknowledged', 'resolved') then
    raise exception 'Invalid alert status transition: %', p_status using errcode = '22023';
  end if;

  select * into v_alert
  from clinical.alerts
  where id = p_alert_id
    and deleted_at is null
  for update;

  if v_alert.id is null then
    raise exception 'Alert not found' using errcode = 'P0002';
  end if;

  update clinical.alerts
  set status = p_status,
      acknowledged_by = coalesce(v_alert.acknowledged_by, p_actor_id),
      acknowledged_at = coalesce(v_alert.acknowledged_at, now()),
      resolution_note = case when p_status = 'resolved' then p_resolution_note else v_alert.resolution_note end,
      resolved_at = case when p_status = 'resolved' then now() else v_alert.resolved_at end
  where id = p_alert_id
  returning * into v_alert;

  insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
  values (p_actor_id, 'alert.' || p_status, 'alert', p_alert_id, p_ip);

  return query
  select v_alert.id, v_alert.patient_id, v_alert.status, v_alert.acknowledged_by, v_alert.acknowledged_at, v_alert.resolution_note, v_alert.resolved_at;
end;
$$;

revoke all on function clinical.update_alert_status(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function clinical.update_alert_status(uuid, uuid, text, text, text) to service_role;

create or replace function clinical.escalate_alert_if_open(p_alert_id uuid)
returns boolean
language plpgsql
security definer
set search_path = clinical, ops, public
as $$
declare
  v_updated uuid;
begin
  update clinical.alerts
  set status = 'escalated',
      escalated_at = now()
  where id = p_alert_id
    and status = 'open'
    and deleted_at is null
  returning id into v_updated;

  if v_updated is not null then
    insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
    values (null, 'alert.escalated', 'alert', p_alert_id, 'outbox-worker');
    return true;
  end if;

  return false;
end;
$$;

revoke all on function clinical.escalate_alert_if_open(uuid) from public, anon, authenticated;
grant execute on function clinical.escalate_alert_if_open(uuid) to service_role;
