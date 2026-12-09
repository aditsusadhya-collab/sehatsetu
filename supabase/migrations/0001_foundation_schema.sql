-- SehatSetu Phase 1 Foundation Migration
-- Schemas: core, clinical, pharmacy, ops
-- All tables include: id uuid, created_at timestamptz, updated_at timestamptz
-- Clinical tables additionally include created_by and block hard DELETEs.

create extension if not exists pgcrypto;

create schema if not exists core;
create schema if not exists clinical;
create schema if not exists pharmacy;
create schema if not exists ops;

-- ---------------------------------------------------------------------------
-- Shared trigger helpers
-- ---------------------------------------------------------------------------

create or replace function core.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function clinical.prevent_hard_delete()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Hard deletes are forbidden on clinical table %.%', tg_table_schema, tg_table_name
    using errcode = '42501';
end;
$$;

create or replace function ops.prevent_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'ops.audit_log is append-only; % is forbidden', tg_op
    using errcode = '42501';
end;
$$;

-- ---------------------------------------------------------------------------
-- CORE schema
-- ---------------------------------------------------------------------------

create table core.villages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  district text not null,
  state text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (name, district, state)
);

create table core.users (
  id uuid primary key default gen_random_uuid(),
  auth_id uuid not null unique references auth.users(id) on delete cascade,
  role text not null check (role in ('patient', 'health_worker', 'doctor', 'pharmacist', 'admin')),
  full_name text not null,
  phone text not null,
  status text not null default 'pending' check (status in ('pending', 'active', 'suspended')),
  language text not null default 'en' check (language in ('en', 'hi')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table core.patients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references core.users(id) on delete set null,
  village_id uuid not null references core.villages(id) on delete restrict,
  full_name text,
  phone text,
  dob date,
  sex text check (sex in ('female', 'male', 'other')),
  blood_group text check (blood_group in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown')),
  emergency_contact text,
  qr_token_hash text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table core.staff (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references core.users(id) on delete cascade,
  village_ids uuid[] not null default '{}',
  registration_no text not null,
  verified_at timestamptz,
  verified_by uuid references core.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table core.consents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references core.patients(id) on delete cascade,
  purpose text not null check (purpose in ('record_upload', 'ai_ocr', 'ai_checkin_summary', 'care_sharing')),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- PHARMACY schema (created before clinical.prescription_items references medicines)
-- ---------------------------------------------------------------------------

create table pharmacy.medicines (
  id uuid primary key default gen_random_uuid(),
  generic_name text not null,
  strength text not null,
  form text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (generic_name, strength, form)
);

create table pharmacy.pharmacies (
  id uuid primary key default gen_random_uuid(),
  village_id uuid not null references core.villages(id) on delete restrict,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table pharmacy.batches (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references pharmacy.pharmacies(id) on delete restrict,
  medicine_id uuid not null references pharmacy.medicines(id) on delete restrict,
  batch_no text not null,
  expiry_date date not null,
  quantity integer not null check (quantity >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (pharmacy_id, medicine_id, batch_no)
);

create table pharmacy.stock_movements (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references pharmacy.batches(id) on delete restrict,
  type text not null check (type in ('receive', 'dispense', 'adjust', 'expire')),
  quantity integer not null,
  ref_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- CLINICAL schema
-- ---------------------------------------------------------------------------

create table clinical.documents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references core.patients(id) on delete restrict,
  storage_path text not null unique,
  mime text not null,
  sha256 text,
  size_bytes bigint,
  file_name text,
  status text not null default 'pending' check (status in ('pending', 'uploaded', 'processing', 'extracted', 'failed', 'orphaned')),
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table clinical.extractions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references clinical.documents(id) on delete restrict,
  raw_text text not null default '',
  structured_json jsonb not null default '{}'::jsonb,
  confidence numeric(4, 3) check (confidence >= 0 and confidence <= 1),
  review_status text not null default 'unverified' check (review_status in ('unverified', 'verified', 'rejected')),
  reviewed_by uuid references core.users(id) on delete restrict,
  reviewed_at timestamptz,
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table clinical.conditions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references core.patients(id) on delete restrict,
  code text,
  name text not null,
  status text not null default 'active' check (status in ('active', 'resolved', 'inactive')),
  source text not null default 'clinician' check (source in ('ocr_verified', 'clinician', 'self_reported')),
  verified_by uuid references core.users(id) on delete restrict,
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table clinical.allergies (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references core.patients(id) on delete restrict,
  substance text not null,
  severity text not null default 'moderate' check (severity in ('mild', 'moderate', 'severe')),
  verified_by uuid references core.users(id) on delete restrict,
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table clinical.doctor_visits (
  id uuid primary key default gen_random_uuid(),
  village_id uuid not null references core.villages(id) on delete restrict,
  doctor_id uuid not null references core.users(id) on delete restrict,
  date date not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'in_progress', 'completed', 'cancelled')),
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table clinical.encounters (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references core.patients(id) on delete restrict,
  doctor_id uuid not null references core.users(id) on delete restrict,
  visit_id uuid references clinical.doctor_visits(id) on delete restrict,
  complaints text not null,
  diagnosis text not null,
  notes text not null default '',
  follow_up_on date,
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table clinical.prescriptions (
  id uuid primary key default gen_random_uuid(),
  encounter_id uuid not null references clinical.encounters(id) on delete restrict,
  patient_id uuid not null references core.patients(id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table clinical.prescription_items (
  id uuid primary key default gen_random_uuid(),
  prescription_id uuid not null references clinical.prescriptions(id) on delete restrict,
  medicine_id uuid not null references pharmacy.medicines(id) on delete restrict,
  dose text not null,
  times_per_day integer not null check (times_per_day > 0),
  units_per_dose numeric(6, 2) not null check (units_per_dose > 0),
  start_date date not null,
  end_date date not null,
  instructions text not null default '',
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table clinical.dose_logs (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references clinical.prescription_items(id) on delete restrict,
  due_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'taken', 'missed', 'skipped')),
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table clinical.vitals (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references core.patients(id) on delete restrict,
  type text not null check (type in ('bp', 'blood_glucose', 'temperature', 'spo2', 'heart_rate', 'weight')),
  systolic integer,
  diastolic integer,
  value numeric(8, 2),
  unit text not null,
  measured_at timestamptz not null default now(),
  entered_by uuid not null references core.users(id) on delete restrict,
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table clinical.thresholds (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid references core.patients(id) on delete restrict,
  type text not null check (type in ('bp_systolic', 'bp_diastolic', 'blood_glucose')),
  urgent_low numeric(8, 2),
  urgent_high numeric(8, 2),
  watch_low numeric(8, 2),
  watch_high numeric(8, 2),
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index thresholds_patient_type_unique
  on clinical.thresholds (coalesce(patient_id, '00000000-0000-0000-0000-000000000000'::uuid), type)
  where deleted_at is null;

create table clinical.checkins (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references core.patients(id) on delete restrict,
  due_on date not null,
  answers_json jsonb not null default '{}'::jsonb,
  side_effects text[] not null default '{}',
  summary text,
  status text not null default 'due' check (status in ('due', 'submitted', 'reviewed')),
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table clinical.alerts (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references core.patients(id) on delete restrict,
  severity text not null check (severity in ('watch', 'urgent')),
  reason text not null,
  source_id uuid,
  status text not null default 'open' check (status in ('open', 'acknowledged', 'escalated', 'resolved')),
  acknowledged_by uuid references core.users(id) on delete restrict,
  acknowledged_at timestamptz,
  resolution_note text,
  resolved_at timestamptz,
  escalated_at timestamptz,
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table clinical.appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references core.patients(id) on delete restrict,
  doctor_id uuid not null references core.users(id) on delete restrict,
  visit_id uuid not null references clinical.doctor_visits(id) on delete restrict,
  slot timestamptz not null,
  status text not null default 'booked' check (status in ('booked', 'checked_in', 'completed', 'cancelled', 'no_show')),
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table clinical.referrals (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references core.patients(id) on delete restrict,
  from_doctor_id uuid not null references core.users(id) on delete restrict,
  facility text not null,
  speciality text not null,
  urgency text not null check (urgency in ('routine', 'urgent', 'emergency')),
  due_by date not null,
  status text not null default 'created' check (status in ('created', 'booked', 'visited', 'report_received', 'closed', 'missed', 'cancelled')),
  outcome_note text,
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'closed' or (outcome_note is not null and length(trim(outcome_note)) > 0))
);

create table clinical.referral_events (
  id uuid primary key default gen_random_uuid(),
  referral_id uuid not null references clinical.referrals(id) on delete restrict,
  from_status text,
  to_status text not null,
  actor_id uuid not null references core.users(id) on delete restrict,
  note text,
  created_by uuid not null references core.users(id) on delete restrict,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Remaining pharmacy tables referencing prescriptions
create table pharmacy.delivery_requests (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references core.patients(id) on delete restrict,
  pharmacy_id uuid not null references pharmacy.pharmacies(id) on delete restrict,
  prescription_id uuid not null references clinical.prescriptions(id) on delete restrict,
  status text not null default 'requested' check (status in ('requested', 'packed', 'dispatched', 'delivered', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table pharmacy.forecasts (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references pharmacy.pharmacies(id) on delete restrict,
  medicine_id uuid not null references pharmacy.medicines(id) on delete restrict,
  horizon_days integer not null default 30 check (horizon_days > 0),
  predicted_need numeric(10, 2) not null check (predicted_need >= 0),
  usable_stock integer not null check (usable_stock >= 0),
  reorder_qty integer not null check (reorder_qty >= 0),
  explanation text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (pharmacy_id, medicine_id, horizon_days)
);

-- ---------------------------------------------------------------------------
-- OPS schema
-- ---------------------------------------------------------------------------

create table ops.outbox (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  idempotency_key text not null unique,
  attempts integer not null default 0,
  status text not null default 'pending' check (status in ('pending', 'processing', 'done', 'dead_letter')),
  run_after timestamptz not null default now(),
  last_error text,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table ops.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references core.users(id) on delete set null,
  action text not null,
  entity text not null,
  entity_id uuid,
  ip text,
  at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table ops.idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  route text not null,
  actor_id uuid references core.users(id) on delete cascade,
  status_code integer not null,
  response_json jsonb not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (key, route, actor_id)
);

-- ---------------------------------------------------------------------------
-- Triggers: updated_at, clinical no-hard-delete, audit append-only
-- ---------------------------------------------------------------------------

do $$
declare
  rec record;
begin
  for rec in
    select table_schema, table_name
    from information_schema.tables
    where table_schema in ('core', 'clinical', 'pharmacy', 'ops')
      and table_type = 'BASE TABLE'
  loop
    execute format(
      'create trigger set_updated_at before update on %I.%I for each row execute function core.set_updated_at();',
      rec.table_schema, rec.table_name
    );
  end loop;

  for rec in
    select table_schema, table_name
    from information_schema.tables
    where table_schema = 'clinical'
      and table_type = 'BASE TABLE'
  loop
    execute format(
      'create trigger prevent_hard_delete before delete on %I.%I for each row execute function clinical.prevent_hard_delete();',
      rec.table_schema, rec.table_name
    );
  end loop;
end;
$$;

create trigger audit_log_immutable
  before update or delete on ops.audit_log
  for each row execute function ops.prevent_audit_mutation();

-- ---------------------------------------------------------------------------
-- Useful indexes
-- ---------------------------------------------------------------------------

create index idx_core_patients_village on core.patients(village_id);
create index idx_core_patients_qr_hash on core.patients(qr_token_hash) where qr_token_hash is not null;
create index idx_clinical_documents_patient on clinical.documents(patient_id);
create index idx_clinical_vitals_patient_time on clinical.vitals(patient_id, measured_at desc);
create index idx_clinical_alerts_status_patient on clinical.alerts(status, patient_id);
create index idx_clinical_referrals_status_due on clinical.referrals(status, due_by);
create index idx_ops_outbox_pending on ops.outbox(status, run_after);
create index idx_ops_audit_at on ops.audit_log(at desc);
create index idx_ops_audit_entity on ops.audit_log(entity, entity_id);
