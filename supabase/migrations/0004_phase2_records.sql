-- SehatSetu Phase 2: Records, QR, Consent, Documents, Extractions, Outbox Transactions

-- ---------------------------------------------------------------------------
-- Transactional document confirm + outbox enqueue
-- ---------------------------------------------------------------------------

create or replace function clinical.confirm_document_upload(
  p_document_id uuid,
  p_actor_id uuid,
  p_sha256 text,
  p_mime text,
  p_size_bytes bigint,
  p_enqueue_ocr boolean,
  p_ip text default null
)
returns table (
  document_id uuid,
  patient_id uuid,
  status text,
  outbox_id uuid
)
language plpgsql
security definer
set search_path = core, clinical, ops, public
as $$
declare
  v_doc clinical.documents%rowtype;
  v_outbox_id uuid;
begin
  select * into v_doc
  from clinical.documents
  where id = p_document_id
    and deleted_at is null
  for update;

  if v_doc.id is null then
    raise exception 'Document not found' using errcode = 'P0002';
  end if;

  if v_doc.status <> 'pending' then
    -- Idempotent return if already confirmed
    return query
    select v_doc.id, v_doc.patient_id, v_doc.status, null::uuid;
    return;
  end if;

  update clinical.documents
  set status = 'uploaded',
      sha256 = p_sha256,
      mime = p_mime,
      size_bytes = p_size_bytes
  where id = p_document_id;

  if p_enqueue_ocr then
    insert into ops.outbox (event_type, payload, idempotency_key, status)
    values (
      'ocr.extract',
      jsonb_build_object('document_id', p_document_id, 'patient_id', v_doc.patient_id),
      'ocr.extract:' || p_document_id::text,
      'pending'
    )
    on conflict (idempotency_key) do nothing
    returning id into v_outbox_id;
  end if;

  insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
  values (p_actor_id, 'document.confirmed', 'document', p_document_id, p_ip);

  return query
  select v_doc.id, v_doc.patient_id, 'uploaded'::text, v_outbox_id;
end;
$$;

revoke all on function clinical.confirm_document_upload(uuid, uuid, text, text, bigint, boolean, text) from public, anon, authenticated;
grant execute on function clinical.confirm_document_upload(uuid, uuid, text, text, bigint, boolean, text) to service_role;

-- ---------------------------------------------------------------------------
-- Transactional extraction review: promotes verified conditions & allergies
-- ---------------------------------------------------------------------------

create or replace function clinical.review_extraction(
  p_extraction_id uuid,
  p_reviewer_id uuid,
  p_decision text,
  p_conditions jsonb default '[]'::jsonb,
  p_allergies jsonb default '[]'::jsonb,
  p_ip text default null
)
returns table (
  extraction_id uuid,
  document_id uuid,
  patient_id uuid,
  review_status text,
  conditions_added integer,
  allergies_added integer
)
language plpgsql
security definer
set search_path = core, clinical, ops, public
as $$
declare
  v_ext clinical.extractions%rowtype;
  v_patient_id uuid;
  v_cond jsonb;
  v_allergy jsonb;
  v_cond_count integer := 0;
  v_allergy_count integer := 0;
begin
  if p_decision not in ('verified', 'rejected') then
    raise exception 'Invalid review decision: %', p_decision using errcode = '22023';
  end if;

  select * into v_ext
  from clinical.extractions
  where id = p_extraction_id
    and deleted_at is null
  for update;

  if v_ext.id is null then
    raise exception 'Extraction not found' using errcode = 'P0002';
  end if;

  select d.patient_id into v_patient_id
  from clinical.documents d
  where d.id = v_ext.document_id
    and d.deleted_at is null;

  if v_patient_id is null then
    raise exception 'Parent document not found' using errcode = 'P0002';
  end if;

  update clinical.extractions
  set review_status = p_decision,
      reviewed_by = p_reviewer_id,
      reviewed_at = now()
  where id = p_extraction_id;

  if p_decision = 'verified' then
    for v_cond in select * from jsonb_array_elements(coalesce(p_conditions, '[]'::jsonb))
    loop
      if length(trim(coalesce(v_cond->>'name', ''))) > 0 then
        insert into clinical.conditions (
          patient_id, code, name, status, source, verified_by, created_by
        )
        values (
          v_patient_id,
          nullif(trim(coalesce(v_cond->>'code', '')), ''),
          trim(v_cond->>'name'),
          coalesce(nullif(v_cond->>'status', ''), 'active'),
          'ocr_verified',
          p_reviewer_id,
          p_reviewer_id
        );
        v_cond_count := v_cond_count + 1;
      end if;
    end loop;

    for v_allergy in select * from jsonb_array_elements(coalesce(p_allergies, '[]'::jsonb))
    loop
      if length(trim(coalesce(v_allergy->>'substance', ''))) > 0 then
        insert into clinical.allergies (
          patient_id, substance, severity, verified_by, created_by
        )
        values (
          v_patient_id,
          trim(v_allergy->>'substance'),
          coalesce(nullif(v_allergy->>'severity', ''), 'moderate'),
          p_reviewer_id,
          p_reviewer_id
        );
        v_allergy_count := v_allergy_count + 1;
      end if;
    end loop;
  end if;

  insert into ops.audit_log (actor_id, action, entity, entity_id, ip)
  values (
    p_reviewer_id,
    case when p_decision = 'verified' then 'extraction.verified' else 'extraction.rejected' end,
    'extraction',
    p_extraction_id,
    p_ip
  );

  return query
  select v_ext.id, v_ext.document_id, v_patient_id, p_decision, v_cond_count, v_allergy_count;
end;
$$;

revoke all on function clinical.review_extraction(uuid, uuid, text, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function clinical.review_extraction(uuid, uuid, text, jsonb, jsonb, text) to service_role;

-- ---------------------------------------------------------------------------
-- Transactional orphan upload cleanup (marks stale pending docs > 24h)
-- ---------------------------------------------------------------------------

create or replace function clinical.mark_orphan_pending_documents()
returns table (
  document_id uuid,
  storage_path text
)
language plpgsql
security definer
set search_path = clinical, public
as $$
begin
  return query
  update clinical.documents
  set status = 'orphaned',
      deleted_at = now()
  where status = 'pending'
    and deleted_at is null
    and created_at < now() - interval '24 hours'
  returning id, clinical.documents.storage_path;
end;
$$;

revoke all on function clinical.mark_orphan_pending_documents() from public, anon, authenticated;
grant execute on function clinical.mark_orphan_pending_documents() to service_role;
