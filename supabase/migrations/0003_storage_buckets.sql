-- SehatSetu Phase 1: Private Storage Bucket Setup
-- Private bucket for patient medical documents (10 MiB limit, signed URLs only)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'patient-records',
  'patient-records',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

-- Deny direct public/anon access; all uploads & reads go through server-issued signed URLs
-- and scoped clinical.documents RLS checks.
create policy patient_records_authenticated_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'patient-records'
    and exists (
      select 1 from clinical.documents d
      where d.storage_path = name
        and core.can_access_patient_clinical(d.patient_id)
    )
  );
