import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export interface AuditEntryInput {
  actorId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  ip?: string | null;
}

/**
 * Appends an immutable audit entry to ops.audit_log.
 * Never store medical content or personal identifiers in audit metadata.
 */
export async function writeAuditLog(entry: AuditEntryInput): Promise<void> {
  const admin = createAdminSupabaseClient();
  const { error } = await admin
    .schema('ops')
    .from('audit_log')
    .insert({
      actor_id: entry.actorId,
      action: entry.action,
      entity: entry.entity,
      entity_id: entry.entityId ?? null,
      ip: entry.ip ?? null,
    });

  if (error) {
    throw new Error(`Failed to write audit log: ${error.code ?? 'UNKNOWN'}`);
  }
}
