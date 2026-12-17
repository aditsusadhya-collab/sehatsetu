import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { extractDocumentWithVision, summarizeCheckinAnswers } from '@/lib/ai';
import {
  getAlertEscalationMinutes,
  MAX_ALERT_ESCALATION_MINUTES,
  MIN_ALERT_ESCALATION_MINUTES,
} from '@/lib/clinical/alerts';
import { detectMimeFromBytes } from '@/lib/files';
import { deliverAlertNotification, type AlertNotifyEvent } from '@/lib/notify';
import { hasActiveConsent } from '@/lib/patient-access';
import { refreshPharmacyForecasts } from '@/lib/pharmacy/service';
import type { Json } from '@/types/database';

const MAX_OUTBOX_ATTEMPTS = 5;

export interface OutboxRunSummary {
  processed: number;
  succeeded: number;
  retried: number;
  deadLettered: number;
  orphansCleaned: number;
}

export async function processOutboxBatch(
  limit = 10,
  options?: { now?: Date }
): Promise<OutboxRunSummary> {
  const admin = createAdminSupabaseClient();
  const nowIso = (options?.now ?? new Date()).toISOString();

  const { data: jobs } = await admin
    .schema('ops')
    .from('outbox')
    .select('*')
    .eq('status', 'pending')
    .lte('run_after', nowIso)
    .order('created_at', { ascending: true })
    .limit(limit);

  const summary: OutboxRunSummary = {
    processed: 0,
    succeeded: 0,
    retried: 0,
    deadLettered: 0,
    orphansCleaned: 0,
  };

  for (const job of jobs ?? []) {
    summary.processed += 1;

    await admin
      .schema('ops')
      .from('outbox')
      .update({ status: 'processing' })
      .eq('id', job.id);

    try {
      if (job.event_type === 'ocr.extract') {
        await handleOcrExtractJob(job.payload as { document_id?: string; patient_id?: string });
      } else if (job.event_type === 'alert.notify') {
        await handleAlertNotifyJob(
          job.payload as { alert_id?: string; event?: AlertNotifyEvent }
        );
      } else if (job.event_type === 'alert.escalate') {
        await handleAlertEscalateJob(job.payload as { alert_id?: string });
      } else if (job.event_type === 'checkin.summarize') {
        await handleCheckinSummarizeJob(
          job.payload as { checkin_id?: string; patient_id?: string }
        );
      } else if (job.event_type === 'forecast.refresh') {
        await handleForecastRefreshJob(
          job.payload as { pharmacy_id?: string; village_id?: string }
        );
      }

      await admin
        .schema('ops')
        .from('outbox')
        .update({
          status: 'done',
          processed_at: new Date().toISOString(),
          last_error: null,
        })
        .eq('id', job.id);
      summary.succeeded += 1;
    } catch (err) {
      const nextAttempts = job.attempts + 1;
      const isNonRetryable =
        typeof err === 'object' &&
        err !== null &&
        'nonRetryable' in err &&
        Boolean((err as { nonRetryable?: boolean }).nonRetryable);
      const isDead = isNonRetryable || nextAttempts >= MAX_OUTBOX_ATTEMPTS;
      const backoffSeconds = Math.min(3600, Math.pow(2, nextAttempts) * 15);
      const nextRunAfter = new Date(Date.now() + backoffSeconds * 1000).toISOString();
      const errMessage = err instanceof Error ? err.message.slice(0, 300) : 'Outbox processing error';

      await admin
        .schema('ops')
        .from('outbox')
        .update({
          attempts: nextAttempts,
          status: isDead ? 'dead_letter' : 'pending',
          run_after: nextRunAfter,
          last_error: errMessage,
        })
        .eq('id', job.id);

      if (isDead) {
        summary.deadLettered += 1;
      } else {
        summary.retried += 1;
      }
    }
  }

  // Clean up orphan pending uploads older than 24h
  const { data: orphans } = await admin.schema('clinical').rpc('mark_orphan_pending_documents');
  if (orphans && orphans.length > 0) {
    const paths = orphans.map((o) => o.storage_path);
    await admin.storage.from('patient-records').remove(paths);
    summary.orphansCleaned = orphans.length;
  }

  // Flag overdue referrals as missed so they appear in health worker follow-up tasks
  await admin.schema('clinical').rpc('flag_overdue_referrals');

  return summary;
}

async function handleOcrExtractJob(payload: {
  document_id?: string;
  patient_id?: string;
}): Promise<void> {
  const documentId = payload.document_id;
  if (!documentId) {
    throw new Error('Missing document_id in ocr.extract payload');
  }

  const admin = createAdminSupabaseClient();
  const { data: doc, error: docErr } = await admin
    .schema('clinical')
    .from('documents')
    .select('*')
    .eq('id', documentId)
    .is('deleted_at', null)
    .maybeSingle();

  if (docErr || !doc) {
    throw new Error('Document not found for OCR');
  }

  const { data: existingExtraction } = await admin
    .schema('clinical')
    .from('extractions')
    .select('id')
    .eq('document_id', documentId)
    .is('deleted_at', null)
    .maybeSingle();

  if (existingExtraction) {
    // Idempotent: already extracted
    return;
  }

  const consentGranted = await hasActiveConsent(doc.patient_id, 'ai_ocr');
  if (!consentGranted) {
    await admin
      .schema('clinical')
      .from('documents')
      .update({ status: 'failed' })
      .eq('id', doc.id);
    throw new Error('Patient revoked ai_ocr consent');
  }

  await admin
    .schema('clinical')
    .from('documents')
    .update({ status: 'processing' })
    .eq('id', doc.id);

  const { data: blob, error: dlErr } = await admin.storage
    .from('patient-records')
    .download(doc.storage_path);

  if (dlErr || !blob) {
    throw new Error('Unable to download uploaded record from private storage');
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const detectedMime = detectMimeFromBytes(bytes);
  if (!detectedMime) {
    await admin
      .schema('clinical')
      .from('documents')
      .update({ status: 'failed' })
      .eq('id', doc.id);
    throw new Error('Unsupported or corrupted file signature');
  }

  let extracted: Awaited<ReturnType<typeof extractDocumentWithVision>>;
  try {
    extracted = await extractDocumentWithVision({ bytes, mime: detectedMime });
  } catch (err) {
    await admin
      .schema('clinical')
      .from('documents')
      .update({ status: 'failed' })
      .eq('id', doc.id);
    throw err;
  }

  const { error: insertErr } = await admin
    .schema('clinical')
    .from('extractions')
    .insert({
      document_id: doc.id,
      raw_text: extracted.rawText,
      structured_json: extracted as unknown as Json,
      confidence: extracted.overallConfidence,
      review_status: 'unverified',
      created_by: doc.created_by,
    });

  if (insertErr) {
    await admin
      .schema('clinical')
      .from('documents')
      .update({ status: 'failed' })
      .eq('id', doc.id);
    throw new Error('Failed to store OCR extraction');
  }

  await admin
    .schema('clinical')
    .from('documents')
    .update({ status: 'extracted' })
    .eq('id', doc.id);
}

export async function scheduleAlertEscalationJob(
  alertId: string,
  patientId: string,
  admin = createAdminSupabaseClient(),
  options?: { nowMs?: number; delayMinutes?: number }
): Promise<string> {
  const delayMinutes = options?.delayMinutes ?? getAlertEscalationMinutes();
  const safeMinutes = Math.min(
    MAX_ALERT_ESCALATION_MINUTES,
    Math.max(MIN_ALERT_ESCALATION_MINUTES, Math.round(delayMinutes))
  );
  const nowMs = options?.nowMs ?? Date.now();
  const runAfterIso = new Date(nowMs + safeMinutes * 60 * 1000).toISOString();
  const idempotencyKey = `alert.escalate:${alertId}`;
  const table = admin.schema('ops').from('outbox') as unknown as {
    upsert?: (
      values: Record<string, unknown>,
      options: { onConflict: string; ignoreDuplicates?: boolean }
    ) => Promise<unknown>;
    update?: (patch: Record<string, unknown>) => {
      eq: (col: string, val: unknown) => {
        eq: (col: string, val: unknown) => Promise<unknown>;
      };
    };
  };

  if (typeof table.upsert === 'function') {
    await table.upsert(
      {
        event_type: 'alert.escalate',
        payload: { alert_id: alertId, patient_id: patientId },
        idempotency_key: idempotencyKey,
        status: 'pending',
        run_after: runAfterIso,
      },
      { onConflict: 'idempotency_key', ignoreDuplicates: true }
    );
  }
  if (typeof table.update === 'function') {
    await table
      .update({ run_after: runAfterIso })
      .eq('idempotency_key', idempotencyKey)
      .eq('status', 'pending');
  }

  return runAfterIso;
}

export async function enqueueAlertNotifyJob(
  alertId: string,
  event: AlertNotifyEvent,
  admin = createAdminSupabaseClient()
): Promise<void> {
  const idempotencyKey =
    event === 'escalated' ? `alert.notify.escalated:${alertId}` : `alert.notify:${alertId}`;
  const table = admin.schema('ops').from('outbox') as unknown as {
    upsert?: (
      values: Record<string, unknown>,
      options: { onConflict: string; ignoreDuplicates: boolean }
    ) => Promise<unknown>;
  };

  if (typeof table.upsert === 'function') {
    await table.upsert(
      {
        event_type: 'alert.notify',
        payload: { alert_id: alertId, event },
        idempotency_key: idempotencyKey,
        status: 'pending',
        run_after: new Date().toISOString(),
      },
      { onConflict: 'idempotency_key', ignoreDuplicates: true }
    );
  }
}

async function handleAlertNotifyJob(payload: {
  alert_id?: string;
  event?: AlertNotifyEvent;
}): Promise<void> {
  if (!payload.alert_id) {
    throw new Error('Missing alert_id in alert.notify payload');
  }
  const event: AlertNotifyEvent = payload.event === 'escalated' ? 'escalated' : 'created';
  const admin = createAdminSupabaseClient();
  const result = await deliverAlertNotification({
    admin,
    alertId: payload.alert_id,
    event,
  });

  if (!result.delivered && result.retryable) {
    throw new Error(result.error ?? `Notification delivery failed on ${result.channel}`);
  }
}

async function handleAlertEscalateJob(payload: { alert_id?: string }): Promise<void> {
  if (!payload.alert_id) {
    throw new Error('Missing alert_id in alert.escalate payload');
  }
  const admin = createAdminSupabaseClient();
  const { data: escalated, error } = await admin.schema('clinical').rpc('escalate_alert_if_open', {
    p_alert_id: payload.alert_id,
  });
  if (error) {
    throw new Error('Failed to escalate open alert');
  }
  if (escalated) {
    await enqueueAlertNotifyJob(payload.alert_id, 'escalated', admin).catch(() => undefined);
    await deliverAlertNotification({
      admin,
      alertId: payload.alert_id,
      event: 'escalated',
    }).catch(() => undefined);
  }
}

async function handleCheckinSummarizeJob(payload: {
  checkin_id?: string;
  patient_id?: string;
}): Promise<void> {
  if (!payload.checkin_id || !payload.patient_id) {
    throw new Error('Missing checkin_id or patient_id in checkin.summarize payload');
  }
  const consentGranted = await hasActiveConsent(payload.patient_id, 'ai_checkin_summary');
  if (!consentGranted) {
    return;
  }

  const admin = createAdminSupabaseClient();
  const { data: checkin } = await admin
    .schema('clinical')
    .from('checkins')
    .select('id, answers_json, side_effects, summary')
    .eq('id', payload.checkin_id)
    .is('deleted_at', null)
    .maybeSingle();

  if (!checkin || checkin.summary) {
    return;
  }

  const summary = await summarizeCheckinAnswers({
    answers: (checkin.answers_json as Record<string, unknown>) ?? {},
    sideEffects: checkin.side_effects ?? [],
  });

  await admin
    .schema('clinical')
    .from('checkins')
    .update({ summary })
    .eq('id', checkin.id);
}

async function handleForecastRefreshJob(payload: {
  pharmacy_id?: string;
  village_id?: string;
}): Promise<void> {
  const admin = createAdminSupabaseClient();
  let pharmacyIds: string[] = [];

  if (payload.pharmacy_id) {
    pharmacyIds = [payload.pharmacy_id];
  } else if (payload.village_id) {
    const { data } = await admin
      .schema('pharmacy')
      .from('pharmacies')
      .select('id')
      .eq('village_id', payload.village_id);
    pharmacyIds = (data ?? []).map((p) => p.id);
  }

  for (const phId of pharmacyIds) {
    await refreshPharmacyForecasts({ pharmacyId: phId });
  }
}


