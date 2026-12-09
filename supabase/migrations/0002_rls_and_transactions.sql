-- SehatSetu Phase 1: Grants, Row Level Security (RLS), and Transactional Functions

-- ---------------------------------------------------------------------------
-- Schema & Table Privileges
-- ---------------------------------------------------------------------------

grant usage on schema core, clinical, pharmacy, ops to authenticated, service_role;
grant usage on schema core to anon;

-- Anonymous users can only read villages (for public registration village picker)
grant select on core.villages to anon;

-- Authenticated users get table access subject to RLS (no DELETE on clinical or ops.audit_log)
grant select, insert, update on all tables in schema core to authenticated;
grant select, insert, update on all tables in schema clinical to authenticated;
grant select, insert, update on all tables in schema pharmacy to authenticated;
grant select, insert, update on ops.outbox, ops.idempotency_keys to authenticated;
grant select, insert on ops.audit_log to authenticated;

revoke delete on all tables in schema clinical from anon, authenticated;
revoke update, delete on ops.audit_log from anon, authenticated;

grant all on all tables in schema core, clinical, pharmacy, ops to service_role;
grant all on all sequences in schema core, clinical, pharmacy, ops to service_role;

-- ---------------------------------------------------------------------------
-- Security-Definer RLS Helper Functions
-- ---------------------------------------------------------------------------

create or replace function core.current_user_id()
returns uuid
language sql
stable
security definer
set search_path = core, public
as $$
  select id from core.users where auth_id = auth.uid() limit 1;
$$;

create or replace function core.current_active_role()
returns text
language sql
stable
security definer
set search_path = core, public
as $$
  select role
  from core.users
  where auth_id = auth.uid()
    and status = 'active'
  limit 1;
$$;

create or replace function core.is_verified_staff(allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = core, public
as $$
  select exists (
    select 1
    from core.users u
    join core.staff s on s.user_id = u.id
    where u.auth_id = auth.uid()
      and u.status = 'active'
      and u.role = any(allowed_roles)
      and s.verified_at is not null
  );
$$;

create or replace function core.current_staff_villages()
returns uuid[]
language sql
stable
security definer
set search_path = core, public
as $$
  select coalesce(s.village_ids, '{}'::uuid[])
  from core.users u
  join core.staff s on s.user_id = u.id
  where u.auth_id = auth.uid()
    and u.status = 'active'
    and s.verified_at is not null
  limit 1;
$$;

create or replace function core.is_own_patient(p_patient_id uuid)
returns boolean
language sql
stable
security definer
set search_path = core, public
as $$
  select exists (
    select 1
    from core.patients p
    join core.users u on u.id = p.user_id
    where p.id = p_patient_id
      and u.auth_id = auth.uid()
      and u.status = 'active'
      and u.role = 'patient'
  );
$$;

create or replace function core.patient_in_staff_villages(p_patient_id uuid)
returns boolean
language sql
stable
security definer
set search_path = core, public
as $$
  select exists (
    select 1
    from core.patients p
    where p.id = p_patient_id
      and p.village_id = any(core.current_staff_villages())
  );
$$;

create or replace function core.can_access_patient_clinical(p_patient_id uuid)
returns boolean
language sql
stable
security definer
set search_path = core, public
as $$
  select
    core.is_own_patient(p_patient_id)
    or (
      core.is_verified_staff(array['health_worker', 'doctor'])
      and core.patient_in_staff_villages(p_patient_id)
    );
$$;

-- ---------------------------------------------------------------------------
-- Enable RLS on ALL tables
-- ---------------------------------------------------------------------------

alter table core.villages enable row level security;
alter table core.users enable row level security;
alter table core.patients enable row level security;
alter table core.staff enable row level security;
alter table core.consents enable row level security;

alter table clinical.documents enable row level security;
alter table clinical.extractions enable row level security;
alter table clinical.conditions enable row level security;
alter table clinical.allergies enable row level security;
alter table clinical.doctor_visits enable row level security;
alter table clinical.encounters enable row level security;
alter table clinical.prescriptions enable row level security;
alter table clinical.prescription_items enable row level security;
alter table clinical.dose_logs enable row level security;
alter table clinical.vitals enable row level security;
alter table clinical.thresholds enable row level security;
alter table clinical.checkins enable row level security;
alter table clinical.alerts enable row level security;
alter table clinical.appointments enable row level security;
alter table clinical.referrals enable row level security;
alter table clinical.referral_events enable row level security;

alter table pharmacy.medicines enable row level security;
alter table pharmacy.pharmacies enable row level security;
alter table pharmacy.batches enable row level security;
alter table pharmacy.stock_movements enable row level security;
alter table pharmacy.delivery_requests enable row level security;
alter table pharmacy.forecasts enable row level security;

alter table ops.outbox enable row level security;
alter table ops.audit_log enable row level security;
alter table ops.idempotency_keys enable row level security;

-- ---------------------------------------------------------------------------
-- CORE RLS Policies
-- ---------------------------------------------------------------------------

-- core.villages: readable by everyone (including anon for registration); writable only by active admin
create policy villages_select_all on core.villages
  for select using (true);

create policy villages_admin_insert on core.villages
  for insert with check (core.current_active_role() = 'admin');

create policy villages_admin_update on core.villages
  for update using (core.current_active_role() = 'admin')
  with check (core.current_active_role() = 'admin');

-- core.users: self read, admin read all, self safe insert (non-admin), self safe update (language/name/phone only), admin update
create policy users_select_self_or_admin on core.users
  for select using (
    auth_id = auth.uid()
    or core.current_active_role() = 'admin'
  );

create policy users_insert_self on core.users
  for insert with check (
    auth_id = auth.uid()
    and role <> 'admin'
    and (
      (role = 'patient' and status = 'active')
      or (role in ('health_worker', 'doctor', 'pharmacist') and status = 'pending')
    )
  );

create policy users_update_self_or_admin on core.users
  for update using (
    auth_id = auth.uid()
    or core.current_active_role() = 'admin'
  )
  with check (
    core.current_active_role() = 'admin'
    or (
      auth_id = auth.uid()
      and role = (select u.role from core.users u where u.auth_id = auth.uid())
      and status = (select u.status from core.users u where u.auth_id = auth.uid())
    )
  );

-- core.patients: patient reads/updates own row; active verified health_worker & doctor read/write patients in assigned villages.
-- Pharmacist and Admin have NO access to patient records by default.
create policy patients_select_scoped on core.patients
  for select using (
    user_id = core.current_user_id()
    or (
      core.is_verified_staff(array['health_worker', 'doctor'])
      and village_id = any(core.current_staff_villages())
    )
  );

create policy patients_insert_scoped on core.patients
  for insert with check (
    (
      core.current_active_role() = 'patient'
      and user_id = core.current_user_id()
    )
    or (
      core.is_verified_staff(array['health_worker', 'doctor'])
      and village_id = any(core.current_staff_villages())
    )
  );

create policy patients_update_scoped on core.patients
  for update using (
    (
      core.current_active_role() = 'patient'
      and user_id = core.current_user_id()
    )
    or (
      core.is_verified_staff(array['health_worker', 'doctor'])
      and village_id = any(core.current_staff_villages())
    )
  )
  with check (
    (
      core.current_active_role() = 'patient'
      and user_id = core.current_user_id()
    )
    or (
      core.is_verified_staff(array['health_worker', 'doctor'])
      and village_id = any(core.current_staff_villages())
    )
  );

-- core.staff: staff reads own row; admin reads/updates all; self can insert unverified staff row only
create policy staff_select_self_or_admin on core.staff
  for select using (
    user_id = core.current_user_id()
    or core.current_active_role() = 'admin'
  );

create policy staff_insert_self on core.staff
  for insert with check (
    user_id = core.current_user_id()
    and verified_at is null
    and verified_by is null
  );

create policy staff_update_admin on core.staff
  for update using (core.current_active_role() = 'admin')
  with check (core.current_active_role() = 'admin');

-- core.consents: patient manages own consents; verified health_worker/doctor in village can view consent status
create policy consents_select_scoped on core.consents
  for select using (
    core.can_access_patient_clinical(patient_id)
  );

create policy consents_insert_own on core.consents
  for insert with check (
    core.is_own_patient(patient_id)
  );

create policy consents_update_own on core.consents
  for update using (
    core.is_own_patient(patient_id)
  )
  with check (
    core.is_own_patient(patient_id)
  );

-- ---------------------------------------------------------------------------
-- CLINICAL RLS Policies (pharmacist and admin explicitly denied)
-- ---------------------------------------------------------------------------

-- clinical.documents
create policy documents_select on clinical.documents
  for select using (core.can_access_patient_clinical(patient_id));

create policy documents_insert on clinical.documents
  for insert with check (
    core.can_access_patient_clinical(patient_id)
    and created_by = core.current_user_id()
  );

create policy documents_update on clinical.documents
  for update using (core.can_access_patient_clinical(patient_id))
  with check (core.can_access_patient_clinical(patient_id));

-- clinical.extractions
create policy extractions_select on clinical.extractions
  for select using (
    exists (
      select 1 from clinical.documents d
      where d.id = document_id
        and core.can_access_patient_clinical(d.patient_id)
    )
  );

create policy extractions_staff_write on clinical.extractions
  for insert with check (
    core.is_verified_staff(array['health_worker', 'doctor'])
    and created_by = core.current_user_id()
    and exists (
      select 1 from clinical.documents d
      where d.id = document_id
        and core.patient_in_staff_villages(d.patient_id)
    )
  );

create policy extractions_staff_update on clinical.extractions
  for update using (
    core.is_verified_staff(array['health_worker', 'doctor'])
    and exists (
      select 1 from clinical.documents d
      where d.id = document_id
        and core.patient_in_staff_villages(d.patient_id)
    )
  );

-- clinical.conditions
create policy conditions_select on clinical.conditions
  for select using (core.can_access_patient_clinical(patient_id));

create policy conditions_staff_insert on clinical.conditions
  for insert with check (
    core.is_verified_staff(array['health_worker', 'doctor'])
    and core.patient_in_staff_villages(patient_id)
    and created_by = core.current_user_id()
  );

create policy conditions_staff_update on clinical.conditions
  for update using (
    core.is_verified_staff(array['health_worker', 'doctor'])
    and core.patient_in_staff_villages(patient_id)
  );

-- clinical.allergies
create policy allergies_select on clinical.allergies
  for select using (core.can_access_patient_clinical(patient_id));

create policy allergies_staff_insert on clinical.allergies
  for insert with check (
    core.is_verified_staff(array['health_worker', 'doctor'])
    and core.patient_in_staff_villages(patient_id)
    and created_by = core.current_user_id()
  );

create policy allergies_staff_update on clinical.allergies
  for update using (
    core.is_verified_staff(array['health_worker', 'doctor'])
    and core.patient_in_staff_villages(patient_id)
  );

-- clinical.doctor_visits
create policy doctor_visits_select on clinical.doctor_visits
  for select using (
    (
      core.is_verified_staff(array['health_worker', 'doctor'])
      and village_id = any(core.current_staff_villages())
    )
    or exists (
      select 1 from core.patients p
      where p.user_id = core.current_user_id()
        and p.village_id = village_id
        and core.current_active_role() = 'patient'
    )
  );

create policy doctor_visits_doctor_insert on clinical.doctor_visits
  for insert with check (
    core.is_verified_staff(array['doctor'])
    and village_id = any(core.current_staff_villages())
    and doctor_id = core.current_user_id()
    and created_by = core.current_user_id()
  );

create policy doctor_visits_doctor_update on clinical.doctor_visits
  for update using (
    core.is_verified_staff(array['doctor'])
    and village_id = any(core.current_staff_villages())
    and doctor_id = core.current_user_id()
  );

-- clinical.encounters
create policy encounters_select on clinical.encounters
  for select using (core.can_access_patient_clinical(patient_id));

create policy encounters_doctor_insert on clinical.encounters
  for insert with check (
    core.is_verified_staff(array['doctor'])
    and core.patient_in_staff_villages(patient_id)
    and doctor_id = core.current_user_id()
    and created_by = core.current_user_id()
  );

create policy encounters_doctor_update on clinical.encounters
  for update using (
    core.is_verified_staff(array['doctor'])
    and core.patient_in_staff_villages(patient_id)
    and doctor_id = core.current_user_id()
  );

-- clinical.prescriptions
create policy prescriptions_select on clinical.prescriptions
  for select using (core.can_access_patient_clinical(patient_id));

create policy prescriptions_doctor_insert on clinical.prescriptions
  for insert with check (
    core.is_verified_staff(array['doctor'])
    and core.patient_in_staff_villages(patient_id)
    and created_by = core.current_user_id()
  );

create policy prescriptions_doctor_update on clinical.prescriptions
  for update using (
    core.is_verified_staff(array['doctor'])
    and core.patient_in_staff_villages(patient_id)
  );

-- clinical.prescription_items
create policy prescription_items_select on clinical.prescription_items
  for select using (
    exists (
      select 1 from clinical.prescriptions pr
      where pr.id = prescription_id
        and core.can_access_patient_clinical(pr.patient_id)
    )
  );

create policy prescription_items_doctor_insert on clinical.prescription_items
  for insert with check (
    core.is_verified_staff(array['doctor'])
    and created_by = core.current_user_id()
    and exists (
      select 1 from clinical.prescriptions pr
      where pr.id = prescription_id
        and core.patient_in_staff_villages(pr.patient_id)
    )
  );

create policy prescription_items_doctor_update on clinical.prescription_items
  for update using (
    core.is_verified_staff(array['doctor'])
    and exists (
      select 1 from clinical.prescriptions pr
      where pr.id = prescription_id
        and core.patient_in_staff_villages(pr.patient_id)
    )
  );

-- clinical.dose_logs
create policy dose_logs_select on clinical.dose_logs
  for select using (
    exists (
      select 1
      from clinical.prescription_items pi
      join clinical.prescriptions pr on pr.id = pi.prescription_id
      where pi.id = item_id
        and core.can_access_patient_clinical(pr.patient_id)
    )
  );

create policy dose_logs_write on clinical.dose_logs
  for insert with check (
    created_by = core.current_user_id()
    and exists (
      select 1
      from clinical.prescription_items pi
      join clinical.prescriptions pr on pr.id = pi.prescription_id
      where pi.id = item_id
        and core.can_access_patient_clinical(pr.patient_id)
    )
  );

create policy dose_logs_update on clinical.dose_logs
  for update using (
    exists (
      select 1
      from clinical.prescription_items pi
      join clinical.prescriptions pr on pr.id = pi.prescription_id
      where pi.id = item_id
        and core.can_access_patient_clinical(pr.patient_id)
    )
  );

-- clinical.vitals
create policy vitals_select on clinical.vitals
  for select using (core.can_access_patient_clinical(patient_id));

create policy vitals_insert on clinical.vitals
  for insert with check (
    core.can_access_patient_clinical(patient_id)
    and entered_by = core.current_user_id()
    and created_by = core.current_user_id()
  );

-- clinical.thresholds (global defaults readable by patient/hw/doctor; patient overrides scoped)
create policy thresholds_select on clinical.thresholds
  for select using (
    (
      patient_id is null
      and (
        core.current_active_role() = 'patient'
        or core.is_verified_staff(array['health_worker', 'doctor'])
      )
    )
    or (patient_id is not null and core.can_access_patient_clinical(patient_id))
  );

create policy thresholds_doctor_insert on clinical.thresholds
  for insert with check (
    core.is_verified_staff(array['doctor'])
    and patient_id is not null
    and core.patient_in_staff_villages(patient_id)
    and created_by = core.current_user_id()
  );

create policy thresholds_doctor_update on clinical.thresholds
  for update using (
    core.is_verified_staff(array['doctor'])
    and patient_id is not null
    and core.patient_in_staff_villages(patient_id)
  );

-- clinical.checkins
create policy checkins_select on clinical.checkins
  for select using (core.can_access_patient_clinical(patient_id));

create policy checkins_insert on clinical.checkins
  for insert with check (
    core.can_access_patient_clinical(patient_id)
    and created_by = core.current_user_id()
  );

create policy checkins_update on clinical.checkins
  for update using (core.can_access_patient_clinical(patient_id));

-- clinical.alerts
create policy alerts_select on clinical.alerts
  for select using (core.can_access_patient_clinical(patient_id));

create policy alerts_insert on clinical.alerts
  for insert with check (
    core.can_access_patient_clinical(patient_id)
    and created_by = core.current_user_id()
  );

create policy alerts_staff_update on clinical.alerts
  for update using (
    core.is_verified_staff(array['health_worker', 'doctor'])
    and core.patient_in_staff_villages(patient_id)
  );

-- clinical.appointments
create policy appointments_select on clinical.appointments
  for select using (core.can_access_patient_clinical(patient_id));

create policy appointments_insert on clinical.appointments
  for insert with check (
    core.can_access_patient_clinical(patient_id)
    and created_by = core.current_user_id()
  );

create policy appointments_update on clinical.appointments
  for update using (core.can_access_patient_clinical(patient_id));

-- clinical.referrals
create policy referrals_select on clinical.referrals
  for select using (core.can_access_patient_clinical(patient_id));

create policy referrals_doctor_insert on clinical.referrals
  for insert with check (
    core.is_verified_staff(array['doctor'])
    and core.patient_in_staff_villages(patient_id)
    and from_doctor_id = core.current_user_id()
    and created_by = core.current_user_id()
  );

create policy referrals_update on clinical.referrals
  for update using (core.can_access_patient_clinical(patient_id));

-- clinical.referral_events
create policy referral_events_select on clinical.referral_events
  for select using (
    exists (
      select 1 from clinical.referrals r
      where r.id = referral_id
        and core.can_access_patient_clinical(r.patient_id)
    )
  );

create policy referral_events_insert on clinical.referral_events
  for insert with check (
    actor_id = core.current_user_id()
    and created_by = core.current_user_id()
    and exists (
      select 1 from clinical.referrals r
      where r.id = referral_id
        and core.can_access_patient_clinical(r.patient_id)
    )
  );

-- ---------------------------------------------------------------------------
-- PHARMACY RLS Policies (no clinical access for pharmacist)
-- ---------------------------------------------------------------------------

-- pharmacy.medicines: active users (patients, doctors, hw, pharmacists) can read catalog; pharmacists can add
create policy medicines_select on pharmacy.medicines
  for select using (core.current_active_role() in ('patient', 'health_worker', 'doctor', 'pharmacist'));

create policy medicines_pharmacist_insert on pharmacy.medicines
  for insert with check (core.is_verified_staff(array['pharmacist']));

-- pharmacy.pharmacies: readable by active users; writable by admin or pharmacist in village
create policy pharmacies_select on pharmacy.pharmacies
  for select using (core.current_active_role() in ('patient', 'health_worker', 'doctor', 'pharmacist', 'admin'));

create policy pharmacies_admin_write on pharmacy.pharmacies
  for insert with check (core.current_active_role() = 'admin');

-- pharmacy.batches: only verified pharmacists for assigned village
create policy batches_pharmacist_select on pharmacy.batches
  for select using (
    core.is_verified_staff(array['pharmacist'])
    and exists (
      select 1 from pharmacy.pharmacies ph
      where ph.id = pharmacy_id
        and ph.village_id = any(core.current_staff_villages())
    )
  );

create policy batches_pharmacist_insert on pharmacy.batches
  for insert with check (
    core.is_verified_staff(array['pharmacist'])
    and exists (
      select 1 from pharmacy.pharmacies ph
      where ph.id = pharmacy_id
        and ph.village_id = any(core.current_staff_villages())
    )
  );

create policy batches_pharmacist_update on pharmacy.batches
  for update using (
    core.is_verified_staff(array['pharmacist'])
    and exists (
      select 1 from pharmacy.pharmacies ph
      where ph.id = pharmacy_id
        and ph.village_id = any(core.current_staff_villages())
    )
  );

-- pharmacy.stock_movements: only verified pharmacists for assigned village
create policy stock_movements_pharmacist_select on pharmacy.stock_movements
  for select using (
    core.is_verified_staff(array['pharmacist'])
    and exists (
      select 1
      from pharmacy.batches b
      join pharmacy.pharmacies ph on ph.id = b.pharmacy_id
      where b.id = batch_id
        and ph.village_id = any(core.current_staff_villages())
    )
  );

create policy stock_movements_pharmacist_insert on pharmacy.stock_movements
  for insert with check (
    core.is_verified_staff(array['pharmacist'])
    and exists (
      select 1
      from pharmacy.batches b
      join pharmacy.pharmacies ph on ph.id = b.pharmacy_id
      where b.id = batch_id
        and ph.village_id = any(core.current_staff_villages())
    )
  );

-- pharmacy.delivery_requests: patient sees/creates own; pharmacist in village reads/updates
create policy delivery_requests_select on pharmacy.delivery_requests
  for select using (
    core.is_own_patient(patient_id)
    or (
      core.is_verified_staff(array['pharmacist'])
      and exists (
        select 1 from pharmacy.pharmacies ph
        where ph.id = pharmacy_id
          and ph.village_id = any(core.current_staff_villages())
      )
    )
  );

create policy delivery_requests_patient_insert on pharmacy.delivery_requests
  for insert with check (core.is_own_patient(patient_id));

create policy delivery_requests_pharmacist_update on pharmacy.delivery_requests
  for update using (
    core.is_verified_staff(array['pharmacist'])
    and exists (
      select 1 from pharmacy.pharmacies ph
      where ph.id = pharmacy_id
        and ph.village_id = any(core.current_staff_villages())
    )
  );

-- pharmacy.forecasts: only verified pharmacists in assigned village
create policy forecasts_pharmacist_select on pharmacy.forecasts
  for select using (
    core.is_verified_staff(array['pharmacist'])
    and exists (
      select 1 from pharmacy.pharmacies ph
      where ph.id = pharmacy_id
        and ph.village_id = any(core.current_staff_villages())
    )
  );

create policy forecasts_pharmacist_write on pharmacy.forecasts
  for insert with check (
    core.is_verified_staff(array['pharmacist'])
    and exists (
      select 1 from pharmacy.pharmacies ph
      where ph.id = pharmacy_id
        and ph.village_id = any(core.current_staff_villages())
    )
  );

create policy forecasts_pharmacist_update on pharmacy.forecasts
  for update using (
    core.is_verified_staff(array['pharmacist'])
    and exists (
      select 1 from pharmacy.pharmacies ph
      where ph.id = pharmacy_id
        and ph.village_id = any(core.current_staff_villages())
    )
  );

-- ---------------------------------------------------------------------------
-- OPS RLS Policies
-- ---------------------------------------------------------------------------

-- ops.outbox: admin only (plus service_role worker)
create policy outbox_admin_select on ops.outbox
  for select using (core.current_active_role() = 'admin');

create policy outbox_admin_update on ops.outbox
  for update using (core.current_active_role() = 'admin');

-- ops.audit_log: admin reads; authenticated can insert own actor_id via server/RPC
create policy audit_log_admin_select on ops.audit_log
  for select using (core.current_active_role() = 'admin');

create policy audit_log_insert_actor on ops.audit_log
  for insert with check (actor_id = core.current_user_id());

-- ops.idempotency_keys: actor reads/writes own keys
create policy idempotency_keys_actor on ops.idempotency_keys
  for all using (actor_id = core.current_user_id())
  with check (actor_id = core.current_user_id());

-- ---------------------------------------------------------------------------
-- Transactional Postgres Functions (Single-Transaction Multi-Table Writes)
-- ---------------------------------------------------------------------------

create or replace function ops.admin_verify_staff(
  p_target_user_id uuid,
  p_village_ids uuid[],
  p_status text,
  p_actor_id uuid,
  p_ip text default null
)
returns table (
  user_id uuid,
  role text,
  status text,
  village_ids uuid[],
  verified_at timestamptz,
  verified_by uuid
)
language plpgsql
security definer
set search_path = core, ops, public
as $$
declare
  v_role text;
  v_verified_at timestamptz;
begin
  if p_status not in ('active', 'suspended', 'pending') then
    raise exception 'Invalid target status: %', p_status using errcode = '22023';
  end if;

  if not exists (
    select 1 from core.users a
    where a.id = p_actor_id and a.role = 'admin' and a.status = 'active'
  ) then
    raise exception 'Only an active admin may verify staff' using errcode = '42501';
  end if;

  select u.role into v_role
  from core.users u
  where u.id = p_target_user_id
  for update;

  if v_role is null then
    raise exception 'Staff user not found' using errcode = 'P0002';
  end if;

  if v_role not in ('health_worker', 'doctor', 'pharmacist') then
    raise exception 'Target user is not a staff account' using errcode = '22023';
  end if;

  v_verified_at := case when p_status = 'active' then now() else null end;

  update core.users
  set status = p_status
  where id = p_target_user_id;

  update core.staff
  set village_ids = coalesce(p_village_ids, '{}'::uuid[]),
      verified_at = v_verified_at,
      verified_by = case when p_status = 'active' then p_actor_id else null end
  where core.staff.user_id = p_target_user_id;

  insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
  values (
    p_actor_id,
    case when p_status = 'active' then 'staff.approved' else 'staff.status_updated' end,
    'staff',
    p_target_user_id,
    p_ip
  );

  return query
  select u.id, u.role, u.status, s.village_ids, s.verified_at, s.verified_by
  from core.users u
  join core.staff s on s.user_id = u.id
  where u.id = p_target_user_id;
end;
$$;

revoke all on function ops.admin_verify_staff(uuid, uuid[], text, uuid, text) from public, anon, authenticated;
grant execute on function ops.admin_verify_staff(uuid, uuid[], text, uuid, text) to service_role;

create or replace function core.register_account_profile(
  p_auth_id uuid,
  p_role text,
  p_full_name text,
  p_phone text,
  p_language text,
  p_village_id uuid default null,
  p_dob date default null,
  p_sex text default null,
  p_blood_group text default null,
  p_emergency_contact text default null,
  p_registration_no text default null,
  p_ip text default null
)
returns table (
  user_id uuid,
  role text,
  status text,
  patient_id uuid,
  staff_id uuid
)
language plpgsql
security definer
set search_path = core, ops, public
as $$
declare
  v_user_id uuid;
  v_status text;
  v_patient_id uuid;
  v_staff_id uuid;
begin
  if p_role not in ('patient', 'health_worker', 'doctor', 'pharmacist') then
    raise exception 'Role % cannot self-register', p_role using errcode = '42501';
  end if;

  v_status := case when p_role = 'patient' then 'active' else 'pending' end;

  insert into core.users (auth_id, role, full_name, phone, status, language)
  values (p_auth_id, p_role, p_full_name, p_phone, v_status, coalesce(p_language, 'en'))
  returning id into v_user_id;

  if p_role = 'patient' then
    if p_village_id is null then
      raise exception 'village_id is required for patient registration' using errcode = '22023';
    end if;

    insert into core.patients (user_id, village_id, full_name, phone, dob, sex, blood_group, emergency_contact)
    values (v_user_id, p_village_id, p_full_name, p_phone, p_dob, p_sex, p_blood_group, p_emergency_contact)
    returning id into v_patient_id;
  else
    if p_registration_no is null or length(trim(p_registration_no)) = 0 then
      raise exception 'registration_no is required for staff registration' using errcode = '22023';
    end if;

    insert into core.staff (user_id, village_ids, registration_no, verified_at, verified_by)
    values (
      v_user_id,
      case when p_village_id is not null then array[p_village_id] else '{}'::uuid[] end,
      trim(p_registration_no),
      null,
      null
    )
    returning id into v_staff_id;
  end if;

  insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
  values (v_user_id, 'auth.registered', 'user', v_user_id, p_ip);

  return query
  select v_user_id, p_role, v_status, v_patient_id, v_staff_id;
end;
$$;

revoke all on function core.register_account_profile(uuid, text, text, text, text, uuid, date, text, text, text, text, text) from public, anon, authenticated;
grant execute on function core.register_account_profile(uuid, text, text, text, text, uuid, date, text, text, text, text, text) to service_role;
