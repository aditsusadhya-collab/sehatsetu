import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateRequest, hasAllowedRole } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { refreshPharmacyForecasts } from '@/lib/pharmacy/service';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/rate-limit';
import { apiError, createRequestId, extractClientIp } from '@/lib/security';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

const forecastQuerySchema = z.object({
  buffer: z.coerce.number().min(0).max(1).default(0.2),
});

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await authenticateRequest();
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status, requestId);
  }
  if (!hasAllowedRole(auth.actor, ['pharmacist'])) {
    return apiError('FORBIDDEN', 'Only verified pharmacists can view demand forecasts', 403, requestId);
  }

  const rl = await checkRateLimit('ai', auth.actor.userId);
  if (!rl.allowed) {
    return rateLimitErrorResponse(rl, requestId, 'Too many forecast computation requests');
  }

  if (auth.actor.villageIds.length === 0) {
    return NextResponse.json({ items: [], villageShares: [], bufferPct: 0.2, horizonDays: 30 });
  }

  const url = new URL(request.url);
  const parsedQuery = forecastQuerySchema.safeParse({
    buffer: url.searchParams.get('buffer') ?? 0.2,
  });
  if (!parsedQuery.success) {
    return apiError('VALIDATION_ERROR', 'buffer must be between 0 and 1', 400, requestId);
  }
  const bufferPct = parsedQuery.data.buffer;
  const horizonDays = 30;

  const admin = createAdminSupabaseClient();
  const { data: pharmacies } = await admin
    .schema('pharmacy')
    .from('pharmacies')
    .select('id, name, village_id')
    .in('village_id', auth.actor.villageIds)
    .limit(1);

  const pharmacy = pharmacies?.[0];
  if (!pharmacy) {
    return NextResponse.json({ items: [], villageShares: [], bufferPct, horizonDays });
  }

  try {
    const result = await refreshPharmacyForecasts({
      pharmacyId: pharmacy.id,
      horizonDays,
      bufferPct,
    });

    await writeAuditLog({
      actorId: auth.actor.userId,
      action: 'forecast.viewed',
      entity: 'pharmacy',
      entityId: pharmacy.id,
      ip: extractClientIp(request),
    });

    return NextResponse.json({
      pharmacyId: pharmacy.id,
      pharmacyName: pharmacy.name,
      horizonDays,
      bufferPct,
      items: result.items,
      villageShares: result.villageShares,
    });
  } catch {
    return apiError('FORECAST_ERROR', 'Unable to compute pharmacy forecast', 500, requestId);
  }
}
