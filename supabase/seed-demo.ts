import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/database';
import { DEMO_KEY_CONDITIONS, DEMO_VILLAGE_SECTORS } from '../src/lib/demo-catalog';
import {
  DEMO_ACCOUNTS,
  deterministicDemoUuid,
  type DemoAccountSpec,
} from '../src/lib/demo-accounts';
import {
  buildDemoPharmacyBatches,
  createRelativeWindowDates,
  extractTargetProjectHost,
  hasConfirmDemoDbFlag,
} from '../src/lib/demo-seed-data';
import { hashQrToken } from '../src/lib/qr';
import { generateTotpCode, parseDemoTotpSecretsMap } from '../src/lib/totp';
import {
  buildEffectiveThresholdMap,
  evaluateVitalAlert,
} from '../src/lib/clinical/alerts';

const NETWORK_TIMEOUT_MS = 60_000;

interface StepCounts {
  created: number;
  updated: number;
}

class SeedError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'SeedError';
    this.code = code;
  }
}

function formatSafeError(err: unknown): { message: string; code: string } {
  if (err && typeof err === 'object') {
    const rec = err as { message?: unknown; code?: unknown; status?: unknown };
    const message =
      typeof rec.message === 'string' && rec.message.trim().length > 0
        ? rec.message
        : err instanceof Error
        ? err.message
        : 'Unknown error';
    const code =
      typeof rec.code === 'string' && rec.code.trim().length > 0
        ? rec.code
        : typeof rec.status === 'number'
        ? `HTTP_${rec.status}`
        : 'UNKNOWN';
    return { message, code };
  }
  return { message: String(err), code: 'UNKNOWN' };
}

function createTimedFetch(getCurrentStep: () => string): typeof fetch {
  return async (input, init) => {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, NETWORK_TIMEOUT_MS);

    if (init?.signal) {
      if (init.signal.aborted) controller.abort();
      else init.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }

    try {
      return await fetch(input, { ...init, signal: controller.signal });
    } catch (err) {
      if (timedOut || (err instanceof Error && err.name === 'AbortError')) {
        throw new SeedError(`Step ${getCurrentStep()} timed out after 60s`, 'ETIMEDOUT');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };
}

async function withStepTimeout<T>(
  promise: Promise<T>,
  stepName: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new SeedError(`Step ${stepName} timed out after 60s`, 'ETIMEDOUT'));
        }, NETWORK_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function assertDbResult<T>(
  res: { data: T; error: { message: string; code?: string } | null },
  context: string
): NonNullable<T> {
  if (res.error) {
    throw new SeedError(`${context}: ${res.error.message}`, res.error.code ?? 'DB_ERROR');
  }
  return res.data as NonNullable<T>;
}

function assertDbNullable<T>(
  res: { data: T | null; error: { message: string; code?: string } | null },
  context: string
): T | null {
  if (res.error) {
    throw new SeedError(`${context}: ${res.error.message}`, res.error.code ?? 'DB_ERROR');
  }
  return res.data;
}

async function listAllAuthUsers(admin: ReturnType<typeof createClient<Database>>) {
  const users: Array<{ id: string; email?: string }> = [];
  let page = 1;
  while (page <= 10) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) {
      throw new SeedError(`auth.admin.listUsers failed: ${error.message}`, error.code ?? 'AUTH_LIST');
    }
    users.push(...data.users);
    if (data.users.length < 200) break;
    page += 1;
  }
  return users;
}

async function upsertDemoAuthUser(
  admin: ReturnType<typeof createClient<Database>>,
  existingUsers: Array<{ id: string; email?: string }>,
  account: DemoAccountSpec,
  password: string
): Promise<{ authId: string; created: boolean }> {
  const appMetadata = {
    is_demo: true,
    demo_account_key: account.accountKey,
    division: account.divisionOrVillage,
    display_code: account.displayCode,
    patient_code: account.patientCode ?? null,
  };

  const legacyEmail =
    account.accountKey === 'patient-adreesha' ? 'sunita.patient@sehatsafe.example' : null;
  const existing = existingUsers.find(
    (u) =>
      u.email?.toLowerCase() === account.email.toLowerCase() ||
      (legacyEmail !== null && u.email?.toLowerCase() === legacyEmail)
  );

  if (existing) {
    const { error } = await admin.auth.admin.updateUserById(existing.id, {
      email: account.email,
      email_confirm: true,
      password,
      app_metadata: appMetadata,
    });
    if (error) {
      throw new SeedError(
        `auth.admin.updateUserById(${account.accountKey}): ${error.message}`,
        error.code ?? 'AUTH_UPDATE'
      );
    }
    existing.email = account.email;
    return { authId: existing.id, created: false };
  }

  const { data: created, error } = await admin.auth.admin.createUser({
    email: account.email,
    password,
    email_confirm: true,
    app_metadata: appMetadata,
  });
  if (error || !created.user) {
    throw new SeedError(
      `auth.admin.createUser(${account.accountKey}): ${error?.message ?? 'missing user'}`,
      error?.code ?? 'AUTH_CREATE'
    );
  }
  existingUsers.push({ id: created.user.id, email: account.email });
  return { authId: created.user.id, created: true };
}

async function ensureDemoMfaTotp(
  supabaseUrl: string,
  anonKey: string,
  admin: ReturnType<typeof createClient<Database>>,
  authUserId: string,
  account: DemoAccountSpec,
  password: string,
  existingSecret: string | undefined,
  timedFetch: typeof fetch
): Promise<{ secret: string; rotated: boolean }> {
  const userClient = createClient<Database>(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: timedFetch },
  });

  const { error: signInErr } = await userClient.auth.signInWithPassword({
    email: account.email,
    password,
  });
  if (signInErr) {
    throw new SeedError(
      `TOTP signInWithPassword(${account.accountKey}): ${signInErr.message}`,
      signInErr.code ?? 'MFA_SIGNIN'
    );
  }

  const { data: factors, error: listFactorErr } = await userClient.auth.mfa.listFactors();
  if (listFactorErr) {
    throw new SeedError(
      `mfa.listFactors(${account.accountKey}): ${listFactorErr.message}`,
      listFactorErr.code ?? 'MFA_LIST'
    );
  }
  const verifiedFactor = factors?.totp?.find((f) => f.status === 'verified');

  if (verifiedFactor && existingSecret) {
    try {
      const code = generateTotpCode(existingSecret);
      const { data: ch, error: chErr } = await userClient.auth.mfa.challenge({
        factorId: verifiedFactor.id,
      });
      if (!chErr && ch?.id) {
        const { error: vErr } = await userClient.auth.mfa.verify({
          factorId: verifiedFactor.id,
          challengeId: ch.id,
          code,
        });
        if (!vErr) {
          return { secret: existingSecret, rotated: false };
        }
      }
    } catch {
      // Fall through to re-enroll cleanly
    }
  }

  for (const oldFactor of factors?.all ?? []) {
    const { error: delErr } = await admin.auth.admin.mfa.deleteFactor({
      id: oldFactor.id,
      userId: authUserId,
    });
    if (delErr) {
      throw new SeedError(
        `mfa.deleteFactor(${account.accountKey}): ${delErr.message}`,
        delErr.code ?? 'MFA_DELETE'
      );
    }
  }

  const { data: enrolled, error: enrollErr } = await userClient.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: `Demo TOTP ${account.accountKey}`,
  });
  if (enrollErr || !enrolled?.totp?.secret) {
    throw new SeedError(
      `mfa.enroll(${account.accountKey}): ${enrollErr?.message ?? 'no secret returned'}`,
      enrollErr?.code ?? 'MFA_ENROLL'
    );
  }

  const secret = enrolled.totp.secret;
  const code = generateTotpCode(secret);
  const { data: ch, error: chErr } = await userClient.auth.mfa.challenge({
    factorId: enrolled.id,
  });
  if (chErr || !ch?.id) {
    throw new SeedError(
      `mfa.challenge(${account.accountKey}): ${chErr?.message ?? 'no challenge returned'}`,
      chErr?.code ?? 'MFA_CHALLENGE'
    );
  }

  const { error: verifyErr } = await userClient.auth.mfa.verify({
    factorId: enrolled.id,
    challengeId: ch.id,
    code,
  });
  if (verifyErr) {
    throw new SeedError(
      `mfa.verify(${account.accountKey}): ${verifyErr.message}`,
      verifyErr.code ?? 'MFA_VERIFY'
    );
  }

  return { secret, rotated: true };
}

async function countAndUpsertById<TRow extends { id: string }>(
  admin: ReturnType<typeof createClient<Database>>,
  schema: 'core' | 'clinical' | 'pharmacy',
  table: string,
  rows: TRow[]
): Promise<StepCounts> {
  if (rows.length === 0) return { created: 0, updated: 0 };
  const ids = rows.map((r) => r.id);
  const existingRes = await (admin as unknown as {
    schema: (s: string) => {
      from: (t: string) => {
        select: (cols: string) => {
          in: (col: string, vals: string[]) => Promise<{ data: Array<{ id: string }> | null; error: { message: string; code?: string } | null }>;
        };
      };
    };
  })
    .schema(schema)
    .from(table)
    .select('id')
    .in('id', ids);

  const existing = assertDbResult(existingRes, `select ${schema}.${table}`);
  const existingIds = new Set((existing ?? []).map((r) => r.id));

  const upsertRes = await (admin as unknown as {
    schema: (s: string) => {
      from: (t: string) => {
        upsert: (payload: TRow[], opts: { onConflict: string }) => Promise<{ data: unknown; error: { message: string; code?: string } | null }>;
      };
    };
  })
    .schema(schema)
    .from(table)
    .upsert(rows, { onConflict: 'id' });

  assertDbResult(upsertRes, `upsert ${schema}.${table}`);
  return {
    created: rows.length - existingIds.size,
    updated: existingIds.size,
  };
}

function addCounts(total: StepCounts, delta: StepCounts): void {
  total.created += delta.created;
  total.updated += delta.updated;
}

async function main() {
  let currentStep = 'env';

  try {
    // Load .env.local first and print ONLY variable NAMES (never values)
    const envLocalPath = path.resolve(process.cwd(), '.env.local');
    if (fs.existsSync(envLocalPath)) {
      const parsedLocal = dotenv.parse(fs.readFileSync(envLocalPath, 'utf8'));
      dotenv.config({ path: envLocalPath });
      const varNames = Object.keys(parsedLocal);
      console.info(
        `Loaded env from .env.local (variables: ${varNames.length > 0 ? varNames.join(', ') : 'none'})`
      );
    } else {
      console.info('No .env.local found; using process environment variables');
    }
    dotenv.config();

    if (!hasConfirmDemoDbFlag(process.argv)) {
      throw new SeedError(
        'Refusing to run demo seed without --confirm-demo-db. Usage: npm run seed:demo -- --confirm-demo-db',
        'CONFIRM_FLAG_REQUIRED'
      );
    }
    if (process.env.NODE_ENV === 'production' && !process.argv.includes('--allow-production-seed')) {
      throw new SeedError(
        'Refusing to run demo seed in NODE_ENV=production without --allow-production-seed.',
        'PRODUCTION_BLOCKED'
      );
    }

    const requiredEnvNames = [
      'NEXT_PUBLIC_SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_ANON_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
      'SEED_DEFAULT_PASSWORD',
    ] as const;
    const missingVars = requiredEnvNames.filter((name) => !process.env[name]?.trim());
    if (missingVars.length > 0) {
      throw new SeedError(
        `Missing required environment variable(s): ${missingVars.join(', ')}`,
        'MISSING_ENV'
      );
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim();
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim();
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
    const seedPassword = process.env.SEED_DEFAULT_PASSWORD!.trim();

    const targetHost = extractTargetProjectHost(url);
    console.info(`Target Supabase host: ${targetHost}`);

    const timedFetch = createTimedFetch(() => currentStep);
    const admin = createClient<Database>(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: timedFetch },
    });

    const nowMs = Date.now();
    const d = createRelativeWindowDates(nowMs);
    const retiredTimestamp = new Date(nowMs).toISOString();

    const runStep = async <T>(stepName: string, fn: () => Promise<{ result: T; counts: StepCounts }>): Promise<T> => {
      currentStep = stepName;
      const { result, counts } = await withStepTimeout(fn(), stepName);
      console.info(`[seed] ${stepName}: created=${counts.created}, updated=${counts.updated}`);
      return result;
    };

    // Prerequisite A: 6 demo village sectors & 13 medicines
    const { villageIdBySectorCode, medByName } = await runStep('villages and medicines', async () => {
      const counts: StepCounts = { created: 0, updated: 0 };
      const vMap = new Map<string, string>();
      for (const sector of DEMO_VILLAGE_SECTORS) {
        const existingRes = await admin
          .schema('core')
          .from('villages')
          .select('id')
          .eq('name', sector.name)
          .eq('district', sector.district)
          .eq('state', sector.state)
          .order('created_at', { ascending: true })
          .limit(1);
        const existingRows = assertDbResult(existingRes, 'select core.villages');
        const existing = existingRows[0];
        if (existing) {
          vMap.set(sector.sectorCode, existing.id);
          counts.updated += 1;
        } else {
          const insertRes = await admin
            .schema('core')
            .from('villages')
            .insert({ name: sector.name, district: sector.district, state: sector.state })
            .select('id')
            .single();
          const inserted = assertDbResult(insertRes, 'insert core.villages');
          vMap.set(sector.sectorCode, inserted.id);
          counts.created += 1;
        }
      }

      const [cDiabetes, cHypertension, cFever, cDiarrhoea, cInfection] = DEMO_KEY_CONDITIONS;
      const medicinesSeed: Array<{
        generic_name: string;
        strength: string;
        form: string;
        condition_tag: string;
        unit_price_inr: number;
        market_price_inr: number;
        is_jan_aushadhi: boolean;
      }> = [
        { generic_name: 'Metformin', strength: '500 mg', form: 'tablet', condition_tag: cDiabetes, unit_price_inr: 0.75, market_price_inr: 3.2, is_jan_aushadhi: true },
        { generic_name: 'Glimepiride', strength: '1 mg', form: 'tablet', condition_tag: cDiabetes, unit_price_inr: 0.9, market_price_inr: 4.8, is_jan_aushadhi: true },
        { generic_name: 'Metformin SR', strength: '1000 mg', form: 'tablet', condition_tag: cDiabetes, unit_price_inr: 1.4, market_price_inr: 6.0, is_jan_aushadhi: true },
        { generic_name: 'Amlodipine', strength: '5 mg', form: 'tablet', condition_tag: cHypertension, unit_price_inr: 0.55, market_price_inr: 3.5, is_jan_aushadhi: true },
        { generic_name: 'Telmisartan', strength: '40 mg', form: 'tablet', condition_tag: cHypertension, unit_price_inr: 1.3, market_price_inr: 8.5, is_jan_aushadhi: true },
        { generic_name: 'Losartan', strength: '50 mg', form: 'tablet', condition_tag: cHypertension, unit_price_inr: 1.1, market_price_inr: 6.8, is_jan_aushadhi: true },
        { generic_name: 'Paracetamol', strength: '500 mg', form: 'tablet', condition_tag: cFever, unit_price_inr: 0.45, market_price_inr: 2.0, is_jan_aushadhi: true },
        { generic_name: 'Ibuprofen', strength: '400 mg', form: 'tablet', condition_tag: cFever, unit_price_inr: 0.7, market_price_inr: 3.1, is_jan_aushadhi: true },
        { generic_name: 'Oral Rehydration Salts', strength: '20.5 g', form: 'sachet', condition_tag: cDiarrhoea, unit_price_inr: 4.5, market_price_inr: 22.0, is_jan_aushadhi: true },
        { generic_name: 'Zinc Sulfate', strength: '20 mg', form: 'tablet', condition_tag: cDiarrhoea, unit_price_inr: 0.85, market_price_inr: 4.0, is_jan_aushadhi: true },
        { generic_name: 'Amoxicillin', strength: '500 mg', form: 'capsule', condition_tag: cInfection, unit_price_inr: 2.1, market_price_inr: 9.5, is_jan_aushadhi: true },
        { generic_name: 'Azithromycin', strength: '500 mg', form: 'tablet', condition_tag: cInfection, unit_price_inr: 6.5, market_price_inr: 24.0, is_jan_aushadhi: true },
        { generic_name: 'Co-trimoxazole', strength: '160/800 mg', form: 'tablet', condition_tag: cInfection, unit_price_inr: 1.25, market_price_inr: 4.5, is_jan_aushadhi: true },
      ];
      for (const med of medicinesSeed) {
        const upRes = await admin
          .schema('pharmacy')
          .from('medicines')
          .upsert(med, { onConflict: 'generic_name,strength,form' });
        assertDbResult(upRes, `upsert pharmacy.medicines(${med.generic_name})`);
      }

      const catalogRes = await admin.schema('pharmacy').from('medicines').select('id, generic_name');
      const catalog = assertDbResult(catalogRes, 'select pharmacy.medicines');
      const mMap = new Map((catalog ?? []).map((m) => [m.generic_name, m.id]));
      return { result: { villageIdBySectorCode: vMap, medByName: mMap }, counts };
    });

    const rampurVillageId = villageIdBySectorCode.get('S-6')!;
    const devipurVillageId = villageIdBySectorCode.get('S-5')!;

    // Prerequisite B: Pharmacies
    const { rampurPharmacyId, devipurPharmacyId } = await runStep('pharmacies', async () => {
      const counts: StepCounts = { created: 0, updated: 0 };
      const ensurePharmacy = async (name: string, villageId: string): Promise<string> => {
        const scopedRes = await admin
          .schema('pharmacy')
          .from('pharmacies')
          .select('id, village_id')
          .eq('name', name)
          .eq('village_id', villageId)
          .order('created_at', { ascending: true })
          .limit(1);
        const scopedRows = assertDbResult(scopedRes, `select pharmacy(${name}, sector)`);
        if (scopedRows[0]) {
          counts.updated += 1;
          return scopedRows[0].id;
        }

        const anyRes = await admin
          .schema('pharmacy')
          .from('pharmacies')
          .select('id, village_id')
          .eq('name', name)
          .order('created_at', { ascending: true })
          .limit(1);
        const anyRows = assertDbResult(anyRes, `select pharmacy(${name})`);
        const match = anyRows[0];
        if (match) {
          if (match.village_id !== villageId) {
            const upd = await admin
              .schema('pharmacy')
              .from('pharmacies')
              .update({ village_id: villageId })
              .eq('id', match.id);
            assertDbResult(upd, `update pharmacy(${name})`);
          }
          counts.updated += 1;
          return match.id;
        }

        const ins = await admin
          .schema('pharmacy')
          .from('pharmacies')
          .insert({ name, village_id: villageId })
          .select('id')
          .single();
        const created = assertDbResult(ins, `insert pharmacy(${name})`);
        counts.created += 1;
        return created.id;
      };

      const rId = await ensurePharmacy('Rampur Gram Pharmacy', rampurVillageId);
      const dId = await ensurePharmacy('Devipur Gram Pharmacy', devipurVillageId);
      return { result: { rampurPharmacyId: rId, devipurPharmacyId: dId }, counts };
    });

    // Step: pharmacy batches
    await runStep('pharmacy batches', async () => {
      const batchRows = buildDemoPharmacyBatches(nowMs)
        .map((batch) => {
          const medId = medByName.get(batch.genericName);
          if (!medId) return null;
          return {
            id: batch.id,
            pharmacy_id: batch.pharmacySectorCode === 'S-6' ? rampurPharmacyId : devipurPharmacyId,
            medicine_id: medId,
            batch_no: batch.batchNo,
            expiry_date: batch.expiryDate,
            quantity: batch.quantity,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const counts = await countAndUpsertById(admin, 'pharmacy', 'batches', batchRows);
      return { result: null, counts };
    });

    const existingUsers = await withStepTimeout(listAllAuthUsers(admin), 'auth listUsers');
    const userIdByAccountKey = new Map<string, string>();
    const existingTotpSecrets = parseDemoTotpSecretsMap(process.env.DEMO_TOTP_SECRETS);
    const finalTotpSecrets: Record<string, string> = {};
    let anyTotpRotated = false;

    // Step: admin
    const adminUserId = await runStep('admin', async () => {
      const counts: StepCounts = { created: 0, updated: 0 };
      const adminAccount = DEMO_ACCOUNTS.find((a) => a.accountKey === 'admin-demo')!;
      const { authId, created: authCreated } = await upsertDemoAuthUser(
        admin,
        existingUsers,
        adminAccount,
        seedPassword
      );
      const existingAdminRes = await admin
        .schema('core')
        .from('users')
        .select('id')
        .eq('auth_id', authId)
        .maybeSingle();
      const existingAdminUser = assertDbNullable(existingAdminRes, 'select core.users(admin)');

      let userId = existingAdminUser?.id;
      if (!userId) {
        const insRes = await admin
          .schema('core')
          .from('users')
          .insert({
            auth_id: authId,
            role: adminAccount.role,
            full_name: adminAccount.name,
            phone: adminAccount.phone,
            status: 'active',
            language: adminAccount.language,
          })
          .select('id')
          .single();
        userId = assertDbResult(insRes, 'insert core.users(admin)').id;
        counts.created += 1;
      } else {
        const updRes = await admin
          .schema('core')
          .from('users')
          .update({ role: adminAccount.role, full_name: adminAccount.name, status: 'active' })
          .eq('id', userId);
        assertDbResult(updRes, 'update core.users(admin)');
        counts.updated += authCreated ? 0 : 1;
      }
      userIdByAccountKey.set(adminAccount.accountKey, userId);

      const adminMfa = await ensureDemoMfaTotp(
        url,
        anonKey,
        admin,
        authId,
        adminAccount,
        seedPassword,
        existingTotpSecrets[adminAccount.accountKey],
        timedFetch
      );
      finalTotpSecrets[adminAccount.accountKey] = adminMfa.secret;
      if (adminMfa.rotated) anyTotpRotated = true;
      return { result: userId, counts };
    });

    const upsertStaffRoleStep = async (
      stepName: string,
      role: 'doctor' | 'health_worker' | 'pharmacist'
    ): Promise<void> => {
      await runStep(stepName, async () => {
        const counts: StepCounts = { created: 0, updated: 0 };
        for (const acc of DEMO_ACCOUNTS.filter((a) => a.role === role)) {
          const { authId } = await upsertDemoAuthUser(admin, existingUsers, acc, seedPassword);
          const existingUserRes = await admin
            .schema('core')
            .from('users')
            .select('id')
            .eq('auth_id', authId)
            .maybeSingle();
          const existingUser = assertDbNullable(existingUserRes, `select core.users(${acc.accountKey})`);

          let userId = existingUser?.id;
          if (!userId) {
            const insRes = await admin
              .schema('core')
              .from('users')
              .insert({
                auth_id: authId,
                role: acc.role,
                full_name: acc.name,
                phone: acc.phone,
                status: 'active',
                language: acc.language,
              })
              .select('id')
              .single();
            userId = assertDbResult(insRes, `insert core.users(${acc.accountKey})`).id;
            counts.created += 1;
          } else {
            const updRes = await admin
              .schema('core')
              .from('users')
              .update({ role: acc.role, full_name: acc.name, status: 'active' })
              .eq('id', userId);
            assertDbResult(updRes, `update core.users(${acc.accountKey})`);
            counts.updated += 1;
          }
          userIdByAccountKey.set(acc.accountKey, userId);

          const villageIds = acc.sectorCodes
            .map((code) => villageIdBySectorCode.get(code)!)
            .filter(Boolean);
          const staffUpRes = await admin.schema('core').from('staff').upsert(
            {
              user_id: userId,
              village_ids: villageIds,
              registration_no: acc.regNo ?? `DEMO-${acc.accountKey.toUpperCase()}`,
              verified_at: d.daysAgoTimestamp(15),
              verified_by: adminUserId,
            },
            { onConflict: 'user_id' }
          );
          assertDbResult(staffUpRes, `upsert core.staff(${acc.accountKey})`);

          if (acc.requiresMfa) {
            const mfaResult = await ensureDemoMfaTotp(
              url,
              anonKey,
              admin,
              authId,
              acc,
              seedPassword,
              existingTotpSecrets[acc.accountKey],
              timedFetch
            );
            finalTotpSecrets[acc.accountKey] = mfaResult.secret;
            if (mfaResult.rotated) anyTotpRotated = true;
          }
        }
        return { result: null, counts };
      });
    };

    // Steps: doctors, health workers, pharmacy users
    await upsertStaffRoleStep('doctors', 'doctor');
    await upsertStaffRoleStep('health workers', 'health_worker');
    await upsertStaffRoleStep('pharmacy users', 'pharmacist');

    // Step: patients
    const patientIdByKey = await runStep('patients', async () => {
      const counts: StepCounts = { created: 0, updated: 0 };
      const pMap = new Map<string, string>();
      for (const p of DEMO_ACCOUNTS.filter((a) => a.role === 'patient')) {
        const { authId } = await upsertDemoAuthUser(admin, existingUsers, p, seedPassword);
        const existingUserRes = await admin
          .schema('core')
          .from('users')
          .select('id')
          .eq('auth_id', authId)
          .maybeSingle();
        const existingUser = assertDbNullable(existingUserRes, `select core.users(${p.accountKey})`);

        let userId = existingUser?.id;
        if (!userId) {
          const insRes = await admin
            .schema('core')
            .from('users')
            .insert({
              auth_id: authId,
              role: 'patient',
              full_name: p.name,
              phone: p.phone,
              status: 'active',
              language: p.language,
            })
            .select('id')
            .single();
          userId = assertDbResult(insRes, `insert core.users(${p.accountKey})`).id;
        } else {
          const updRes = await admin
            .schema('core')
            .from('users')
            .update({ full_name: p.name, status: 'active' })
            .eq('id', userId);
          assertDbResult(updRes, `update core.users(${p.accountKey})`);
        }
        userIdByAccountKey.set(p.accountKey, userId);

        const patientId = p.deterministicPatientId!;
        const villageId = villageIdBySectorCode.get(p.sectorCodes[0]!)!;
        const qrHash = hashQrToken(p.deterministicQrSeed!);

        const byUserRes = await admin
          .schema('core')
          .from('patients')
          .select('id')
          .eq('user_id', userId)
          .maybeSingle();
        const byUserId = assertDbNullable(byUserRes, `select core.patients(${p.accountKey})`);
        if (byUserId && byUserId.id !== patientId) {
          const unlinkRes = await admin
            .schema('core')
            .from('patients')
            .update({ user_id: null, qr_token_hash: null })
            .eq('id', byUserId.id);
          assertDbResult(unlinkRes, `unlink duplicate core.patients(${p.accountKey})`);
        }

        const pUpCount = await countAndUpsertById(admin, 'core', 'patients', [
          {
            id: patientId,
            user_id: userId,
            village_id: villageId,
            full_name: p.name,
            phone: p.phone,
            dob: p.dob ?? null,
            sex: p.sex ?? null,
            blood_group: p.bloodGroup ?? 'unknown',
            emergency_contact: '108 / 112',
            qr_token_hash: qrHash,
          },
        ]);
        addCounts(counts, pUpCount);
        pMap.set(p.accountKey, patientId);

        const purposes = ['record_upload', 'ai_ocr', 'ai_checkin_summary', 'care_sharing'] as const;
        await countAndUpsertById(
          admin,
          'core',
          'consents',
          purposes.map((purpose) => ({
            id: deterministicDemoUuid(`consent-${p.accountKey}-${purpose}`),
            patient_id: patientId,
            purpose,
            granted_at: d.daysAgoTimestamp(15),
            revoked_at: null,
          }))
        );
      }
      return { result: pMap, counts };
    });

    const docAId = userIdByAccountKey.get('doctor-a')!;
    const docBId = userIdByAccountKey.get('doctor-b')!;
    const docCId = userIdByAccountKey.get('doctor-c')!;
    const hwSavitaId = userIdByAccountKey.get('hw-savita')!;
    const hwMohanId = userIdByAccountKey.get('hw-mohan')!;

    const meenaId = patientIdByKey.get('patient-meena')!;
    const meenaUserId = userIdByAccountKey.get('patient-meena')!;
    const rameshId = patientIdByKey.get('patient-ramesh')!;
    const rameshUserId = userIdByAccountKey.get('patient-ramesh')!;
    const adreeshaId = patientIdByKey.get('patient-adreesha')!;
    const adreeshaUserId = userIdByAccountKey.get('patient-adreesha')!;
    const gopalId = patientIdByKey.get('patient-gopal')!;
    const gopalUserId = userIdByAccountKey.get('patient-gopal')!;
    const fatimaId = patientIdByKey.get('patient-fatima')!;
    const fatimaUserId = userIdByAccountKey.get('patient-fatima')!;

    // Soft-delete any retired Sunita Yadav bacterial-infection records cleanly (never hard-delete)
    await withStepTimeout(
      (async () => {
        currentStep = 'cleanup retired demo rows';
        assertDbResult(
          await admin.schema('clinical').from('conditions').update({ deleted_at: retiredTimestamp }).in('id', [deterministicDemoUuid('cond-sunita-inf')]),
          'soft-delete retired conditions'
        );
        assertDbResult(
          await admin.schema('clinical').from('vitals').update({ deleted_at: retiredTimestamp }).in('id', [deterministicDemoUuid('vital-sunita-temp-1'), deterministicDemoUuid('vital-sunita-temp-2')]),
          'soft-delete retired vitals'
        );
        assertDbResult(
          await admin.schema('clinical').from('prescription_items').update({ deleted_at: retiredTimestamp }).in('id', [deterministicDemoUuid('rxi-sunita-azm')]),
          'soft-delete retired prescription_items'
        );
        assertDbResult(
          await admin.schema('clinical').from('prescriptions').update({ deleted_at: retiredTimestamp }).in('id', [deterministicDemoUuid('rx-sunita-1')]),
          'soft-delete retired prescriptions'
        );
        assertDbResult(
          await admin.schema('clinical').from('dose_logs').update({ deleted_at: retiredTimestamp }).in('id', [deterministicDemoUuid('dose-sunita-1')]),
          'soft-delete retired dose_logs'
        );
        assertDbResult(
          await admin.schema('clinical').from('checkins').update({ deleted_at: retiredTimestamp }).in('id', [deterministicDemoUuid('checkin-sunita-prev'), deterministicDemoUuid('checkin-sunita-recent')]),
          'soft-delete retired checkins'
        );
      })(),
      'cleanup retired demo rows'
    );

    // Step: vitals (global thresholds + Adreesha low-BP override + all 5 patients' vitals & urgent alerts)
    await runStep('vitals', async () => {
      const counts: StepCounts = { created: 0, updated: 0 };

      const defaultThresholds = [
        { type: 'bp_systolic' as const, urgent_high: 180, urgent_low: null, watch_high: 140, watch_low: 90 },
        { type: 'bp_diastolic' as const, urgent_high: 120, urgent_low: null, watch_high: 90, watch_low: null },
        { type: 'blood_glucose' as const, urgent_high: 300, urgent_low: 70, watch_high: 200, watch_low: null },
      ];
      for (const th of defaultThresholds) {
        const existingRes = await admin
          .schema('clinical')
          .from('thresholds')
          .select('id')
          .is('patient_id', null)
          .eq('type', th.type)
          .is('deleted_at', null)
          .maybeSingle();
        const existing = assertDbNullable(existingRes, `select global threshold(${th.type})`);
        if (!existing) {
          assertDbResult(
            await admin.schema('clinical').from('thresholds').insert({
              patient_id: null,
              type: th.type,
              urgent_low: th.urgent_low,
              urgent_high: th.urgent_high,
              watch_low: th.watch_low,
              watch_high: th.watch_high,
              created_by: adminUserId,
            }),
            `insert global threshold(${th.type})`
          );
        }
      }

      // Per-patient low-BP override for Adreesha Das set by Doctor A (demo values, pending clinician review)
      const adreeshaThreshRes = await admin
        .schema('clinical')
        .from('thresholds')
        .select('id')
        .eq('patient_id', adreeshaId)
        .eq('type', 'bp_systolic')
        .is('deleted_at', null)
        .maybeSingle();
      const existingAdreeshaThresh = assertDbNullable(adreeshaThreshRes, 'select adreesha threshold');
      const adreeshaThreshPayload = {
        patient_id: adreeshaId,
        type: 'bp_systolic' as const,
        urgent_low: 80, // demo values, pending clinician review
        urgent_high: null,
        watch_low: 90, // demo values, pending clinician review
        watch_high: null,
        created_by: docAId,
        deleted_at: null,
      };
      if (existingAdreeshaThresh) {
        assertDbResult(
          await admin.schema('clinical').from('thresholds').update(adreeshaThreshPayload).eq('id', existingAdreeshaThresh.id),
          'update adreesha threshold'
        );
      } else {
        assertDbResult(
          await admin.schema('clinical').from('thresholds').insert({
            id: deterministicDemoUuid('thresh-adreesha-bp-sys'),
            ...adreeshaThreshPayload,
          }),
          'insert adreesha threshold'
        );
      }

      const meenaUrgentBpId = deterministicDemoUuid('vital-meena-bp-urgent');
      const rameshUrgentGluId = deterministicDemoUuid('vital-ramesh-glucose-urgent');
      const adreeshaUrgentBpId = deterministicDemoUuid('vital-adreesha-bp-7-urgent');

      const vitalsCounts = await countAndUpsertById(admin, 'clinical', 'vitals', [
        // Meena Devi
        { id: deterministicDemoUuid('vital-meena-bp-1'), patient_id: meenaId, type: 'bp', systolic: 142, diastolic: 90, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(14), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
        { id: deterministicDemoUuid('vital-meena-bp-2'), patient_id: meenaId, type: 'bp', systolic: 154, diastolic: 96, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(9), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
        { id: deterministicDemoUuid('vital-meena-bp-3'), patient_id: meenaId, type: 'bp', systolic: 166, diastolic: 104, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(4), entered_by: meenaUserId, created_by: meenaUserId, deleted_at: null },
        { id: meenaUrgentBpId, patient_id: meenaId, type: 'bp', systolic: 188, diastolic: 122, value: null, unit: 'mmHg', measured_at: d.hoursAgoTimestamp(1), entered_by: meenaUserId, created_by: meenaUserId, deleted_at: null },
        { id: deterministicDemoUuid('vital-meena-glu-1'), patient_id: meenaId, type: 'blood_glucose', systolic: null, diastolic: null, value: 186, unit: 'mg/dL', measured_at: d.daysAgoTimestamp(2), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
        // Ramesh Kumar
        { id: deterministicDemoUuid('vital-ramesh-glu-1'), patient_id: rameshId, type: 'blood_glucose', systolic: null, diastolic: null, value: 185, unit: 'mg/dL', measured_at: d.daysAgoTimestamp(11), entered_by: hwMohanId, created_by: hwMohanId, deleted_at: null },
        { id: deterministicDemoUuid('vital-ramesh-glu-2'), patient_id: rameshId, type: 'blood_glucose', systolic: null, diastolic: null, value: 235, unit: 'mg/dL', measured_at: d.daysAgoTimestamp(5), entered_by: rameshUserId, created_by: rameshUserId, deleted_at: null },
        { id: rameshUrgentGluId, patient_id: rameshId, type: 'blood_glucose', systolic: null, diastolic: null, value: 342, unit: 'mg/dL', measured_at: d.hoursAgoTimestamp(2), entered_by: rameshUserId, created_by: rameshUserId, deleted_at: null },
        // Adreesha Das (15d trending down, zero high-BP readings)
        { id: deterministicDemoUuid('vital-adreesha-bp-1'), patient_id: adreeshaId, type: 'bp', systolic: 98, diastolic: 62, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(14), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
        { id: deterministicDemoUuid('vital-adreesha-bp-2'), patient_id: adreeshaId, type: 'bp', systolic: 96, diastolic: 60, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(11), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
        { id: deterministicDemoUuid('vital-adreesha-bp-3'), patient_id: adreeshaId, type: 'bp', systolic: 94, diastolic: 60, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(8), entered_by: adreeshaUserId, created_by: adreeshaUserId, deleted_at: null },
        { id: deterministicDemoUuid('vital-adreesha-bp-4'), patient_id: adreeshaId, type: 'bp', systolic: 92, diastolic: 58, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(5), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
        { id: deterministicDemoUuid('vital-adreesha-bp-5-watch'), patient_id: adreeshaId, type: 'bp', systolic: 88, diastolic: 56, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(3), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
        { id: deterministicDemoUuid('vital-adreesha-bp-6-watch'), patient_id: adreeshaId, type: 'bp', systolic: 86, diastolic: 54, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(1), entered_by: adreeshaUserId, created_by: adreeshaUserId, deleted_at: null },
        { id: adreeshaUrgentBpId, patient_id: adreeshaId, type: 'bp', systolic: 80, diastolic: 52, value: null, unit: 'mmHg', measured_at: d.hoursAgoTimestamp(1), entered_by: adreeshaUserId, created_by: adreeshaUserId, deleted_at: null },
        // Gopal Prasad
        { id: deterministicDemoUuid('vital-gopal-bp-1'), patient_id: gopalId, type: 'bp', systolic: 146, diastolic: 90, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(10), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
        { id: deterministicDemoUuid('vital-gopal-bp-2'), patient_id: gopalId, type: 'bp', systolic: 142, diastolic: 88, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(3), entered_by: gopalUserId, created_by: gopalUserId, deleted_at: null },
        // Fatima Khatun
        { id: deterministicDemoUuid('vital-fatima-temp-1'), patient_id: fatimaId, type: 'temperature', systolic: null, diastolic: null, value: 38.3, unit: 'C', measured_at: d.daysAgoTimestamp(2), entered_by: hwMohanId, created_by: hwMohanId, deleted_at: null },
        { id: deterministicDemoUuid('vital-fatima-spo2-1'), patient_id: fatimaId, type: 'spo2', systolic: null, diastolic: null, value: 97, unit: '%', measured_at: d.daysAgoTimestamp(1), entered_by: hwMohanId, created_by: hwMohanId, deleted_at: null },
      ]);
      addCounts(counts, vitalsCounts);

      const adreeshaThresholds = buildEffectiveThresholdMap([], [
        { type: 'bp_systolic', urgent_low: 80, urgent_high: null, watch_low: 90, watch_high: null },
      ]);
      const adreeshaAlertEval = evaluateVitalAlert(
        { type: 'bp', systolic: 80, diastolic: 52 },
        adreeshaThresholds
      );

      await countAndUpsertById(admin, 'clinical', 'alerts', [
        {
          id: deterministicDemoUuid('alert-meena-bp-urgent'),
          patient_id: meenaId,
          severity: 'urgent',
          reason: 'BP 188/122 mmHg exceeds urgent limit (180/120)',
          source_id: meenaUrgentBpId,
          status: 'open',
          escalated_at: null,
          created_by: meenaUserId,
          created_at: d.hoursAgoTimestamp(1),
          deleted_at: null,
        },
        {
          id: deterministicDemoUuid('alert-ramesh-glucose-urgent'),
          patient_id: rameshId,
          severity: 'urgent',
          reason: 'Blood glucose 342 mg/dL exceeds urgent limit (300 mg/dL)',
          source_id: rameshUrgentGluId,
          status: 'open',
          escalated_at: null,
          created_by: rameshUserId,
          created_at: d.hoursAgoTimestamp(2),
          deleted_at: null,
        },
        {
          id: deterministicDemoUuid('alert-adreesha-bp-low-urgent'),
          patient_id: adreeshaId,
          severity: adreeshaAlertEval.severity ?? 'urgent',
          reason: adreeshaAlertEval.reason ?? 'Urgent blood pressure reading: 80/52 mmHg',
          source_id: adreeshaUrgentBpId,
          status: 'open',
          escalated_at: null,
          created_by: adreeshaUserId,
          created_at: d.hoursAgoTimestamp(1),
          deleted_at: null,
        },
      ]);

      return { result: null, counts };
    });

    // Step: check-ins
    await runStep('check-ins', async () => {
      const counts = await countAndUpsertById(admin, 'clinical', 'checkins', [
        { id: deterministicDemoUuid('checkin-meena-1'), patient_id: meenaId, due_on: d.daysAgoIso(1), answers_json: { symptoms: 'Mild dizziness this morning', adherence: 'Took morning tablets' }, side_effects: ['Mild dizziness'], summary: 'Meena reported mild dizziness while tracking blood pressure; clinician review advised.', status: 'submitted', created_by: meenaUserId, deleted_at: null },
        { id: deterministicDemoUuid('checkin-ramesh-1'), patient_id: rameshId, due_on: d.daysAgoIso(2), answers_json: { symptoms: 'Increased thirst', adherence: 'Took morning dose' }, side_effects: [], status: 'submitted', created_by: rameshUserId, deleted_at: null },
        { id: deterministicDemoUuid('checkin-adreesha-1'), patient_id: adreeshaId, due_on: d.daysAgoIso(14), answers_json: { symptoms: 'slept badly', energy: 'low' }, side_effects: [], status: 'reviewed', created_by: adreeshaUserId, deleted_at: null },
        { id: deterministicDemoUuid('checkin-adreesha-2'), patient_id: adreeshaId, due_on: d.daysAgoIso(10), answers_json: { symptoms: 'low mood', energy: 'low' }, side_effects: [], status: 'reviewed', created_by: adreeshaUserId, deleted_at: null },
        { id: deterministicDemoUuid('checkin-adreesha-3'), patient_id: adreeshaId, due_on: d.daysAgoIso(6), answers_json: { symptoms: 'tired and dizzy', energy: 'fatigued' }, side_effects: [], status: 'reviewed', created_by: adreeshaUserId, deleted_at: null },
        { id: deterministicDemoUuid('checkin-adreesha-4'), patient_id: adreeshaId, due_on: d.daysAgoIso(3), answers_json: { symptoms: 'felt a bit better after a walk', sleep: 'still light' }, side_effects: [], status: 'reviewed', created_by: adreeshaUserId, deleted_at: null },
        { id: deterministicDemoUuid('checkin-adreesha-5-today'), patient_id: adreeshaId, due_on: d.todayIso, answers_json: { symptoms: 'tired and dizzy, low mood', note: 'hydration helped slightly' }, side_effects: [], status: 'submitted', created_by: adreeshaUserId, deleted_at: null },
        { id: deterministicDemoUuid('checkin-gopal-1'), patient_id: gopalId, due_on: d.daysAgoIso(3), answers_json: { symptoms: 'Walking comfortably', adherence: 'Regular doses' }, side_effects: [], status: 'submitted', created_by: gopalUserId, deleted_at: null },
        { id: deterministicDemoUuid('checkin-fatima-1'), patient_id: fatimaId, due_on: d.todayIso, answers_json: { symptoms: 'Hydrating better today', adherence: 'Taking ORS sips' }, side_effects: [], status: 'submitted', created_by: fatimaUserId, deleted_at: null },
      ]);
      return { result: null, counts };
    });

    // Scheduled 15-day doctor visits (shared between encounters & appointments)
    const visitRampurId = deterministicDemoUuid('visit-rampur');
    const visitKishanpurId = deterministicDemoUuid('visit-kishanpur');
    const visitChandanpurId = deterministicDemoUuid('visit-chandanpur');
    const visitSuryapurId = deterministicDemoUuid('visit-suryapur');
    const visitDevipurId = deterministicDemoUuid('visit-devipur');

    const doctorVisitRows = [
      { id: visitRampurId, village_id: rampurVillageId, doctor_id: docAId, date: d.daysAheadIso(2), status: 'scheduled' as const, created_by: docAId, deleted_at: null },
      { id: visitKishanpurId, village_id: villageIdBySectorCode.get('S-1')!, doctor_id: docAId, date: d.daysAheadIso(5), status: 'scheduled' as const, created_by: docAId, deleted_at: null },
      { id: visitChandanpurId, village_id: villageIdBySectorCode.get('S-4')!, doctor_id: docBId, date: d.daysAheadIso(4), status: 'scheduled' as const, created_by: docBId, deleted_at: null },
      { id: visitSuryapurId, village_id: villageIdBySectorCode.get('S-3')!, doctor_id: docBId, date: d.daysAheadIso(7), status: 'scheduled' as const, created_by: docBId, deleted_at: null },
      { id: visitDevipurId, village_id: devipurVillageId, doctor_id: docCId, date: d.daysAheadIso(3), status: 'scheduled' as const, created_by: docCId, deleted_at: null },
    ];
    await countAndUpsertById(admin, 'clinical', 'doctor_visits', doctorVisitRows);

    // Step: prescriptions (conditions, allergies, encounters, prescriptions, prescription_items, dose_logs)
    const fatimaRxId = deterministicDemoUuid('rx-fatima-1');
    await runStep('prescriptions', async () => {
      const counts: StepCounts = { created: 0, updated: 0 };

      await countAndUpsertById(admin, 'clinical', 'conditions', [
        { id: deterministicDemoUuid('cond-meena-htn'), patient_id: meenaId, code: 'I10', name: 'Hypertension', status: 'active', source: 'clinician', verified_by: docAId, created_by: docAId, deleted_at: null },
        { id: deterministicDemoUuid('cond-meena-t2d'), patient_id: meenaId, code: 'E11', name: 'Type 2 Diabetes', status: 'active', source: 'clinician', verified_by: docAId, created_by: docAId, deleted_at: null },
        { id: deterministicDemoUuid('cond-ramesh-t2d'), patient_id: rameshId, code: 'E11', name: 'Type 2 Diabetes', status: 'active', source: 'clinician', verified_by: docCId, created_by: docCId, deleted_at: null },
        { id: deterministicDemoUuid('cond-adreesha-hypotension'), patient_id: adreeshaId, code: 'I95', name: 'Symptomatic Low Blood Pressure', status: 'active', source: 'clinician', verified_by: docAId, created_by: docAId, deleted_at: null },
        { id: deterministicDemoUuid('cond-gopal-htn'), patient_id: gopalId, code: 'I10', name: 'Hypertension', status: 'active', source: 'clinician', verified_by: docBId, created_by: docBId, deleted_at: null },
        { id: deterministicDemoUuid('cond-fatima-gi'), patient_id: fatimaId, code: 'A09', name: 'Diarrhoea / Dehydration', status: 'active', source: 'clinician', verified_by: docBId, created_by: docBId, deleted_at: null },
      ]);

      await countAndUpsertById(admin, 'clinical', 'allergies', [
        { id: deterministicDemoUuid('allergy-meena-penicillin'), patient_id: meenaId, substance: 'Penicillin', severity: 'severe', verified_by: docAId, created_by: docAId, deleted_at: null },
      ]);

      const meenaEncId = deterministicDemoUuid('enc-meena-1');
      const rameshEncId = deterministicDemoUuid('enc-ramesh-1');
      const adreeshaEncId = deterministicDemoUuid('enc-adreesha-1');
      const gopalEncId = deterministicDemoUuid('enc-gopal-1');
      const fatimaEncId = deterministicDemoUuid('enc-fatima-1');

      await countAndUpsertById(admin, 'clinical', 'encounters', [
        { id: meenaEncId, patient_id: meenaId, doctor_id: docAId, visit_id: visitRampurId, complaints: 'Morning headache and occasional dizziness over 2 weeks', diagnosis: 'Uncontrolled Hypertension + Type 2 Diabetes', notes: 'Verified severe Penicillin allergy. Referred to Cardiology; continue low-salt diet.', follow_up_on: d.daysAheadIso(15), created_by: docAId, created_at: d.daysAgoTimestamp(14), deleted_at: null },
        { id: rameshEncId, patient_id: rameshId, doctor_id: docCId, visit_id: visitDevipurId, complaints: 'Increased thirst and fatigue', diagnosis: 'Type 2 Diabetes requiring titration check', notes: 'Diabetology review in Devipur sector.', follow_up_on: d.daysAheadIso(14), created_by: docCId, created_at: d.daysAgoTimestamp(13), deleted_at: null },
        { id: adreeshaEncId, patient_id: adreeshaId, doctor_id: docAId, visit_id: visitKishanpurId, complaints: 'Dizziness on standing, daytime fatigue, poor sleep, and low mood over 2 weeks', diagnosis: 'Low blood pressure trend with persistent low mood and poor sleep', notes: 'Per-patient BP override set (demo values, pending clinician review: watch <=90, urgent <=80 mmHg). Referred to Psychiatry at District Mental Health Clinic (demo) — Low mood, poor sleep, needs specialist assessment.', follow_up_on: d.daysAheadIso(5), created_by: docAId, created_at: d.daysAgoTimestamp(12), deleted_at: null },
        { id: gopalEncId, patient_id: gopalId, doctor_id: docBId, visit_id: visitChandanpurId, complaints: 'Occasional mild ankle swelling', diagnosis: 'Elderly Hypertension — stable on Telmisartan', notes: 'Booked Cardiology echo follow-up with Dr. Kavita Rao.', follow_up_on: d.daysAheadIso(12), created_by: docBId, created_at: d.daysAgoTimestamp(11), deleted_at: null },
        { id: fatimaEncId, patient_id: fatimaId, doctor_id: docBId, visit_id: visitSuryapurId, complaints: 'Acute fever and loose stools for 2 days', diagnosis: 'Acute gastroenteritis with mild dehydration', notes: 'Requested pharmacy ORS + Paracetamol delivery to Suryapur.', follow_up_on: d.daysAheadIso(4), created_by: docBId, created_at: d.daysAgoTimestamp(2), deleted_at: null },
      ]);

      const meenaRxId = deterministicDemoUuid('rx-meena-1');
      const rameshRxId = deterministicDemoUuid('rx-ramesh-1');
      const gopalRxId = deterministicDemoUuid('rx-gopal-1');

      const rxCounts = await countAndUpsertById(admin, 'clinical', 'prescriptions', [
        { id: meenaRxId, encounter_id: meenaEncId, patient_id: meenaId, status: 'active', created_by: docAId, deleted_at: null },
        { id: rameshRxId, encounter_id: rameshEncId, patient_id: rameshId, status: 'active', created_by: docCId, deleted_at: null },
        { id: gopalRxId, encounter_id: gopalEncId, patient_id: gopalId, status: 'active', created_by: docBId, deleted_at: null },
        { id: fatimaRxId, encounter_id: fatimaEncId, patient_id: fatimaId, status: 'active', created_by: docBId, deleted_at: null },
      ]);
      addCounts(counts, rxCounts);

      const meenaItem1 = deterministicDemoUuid('rxi-meena-aml');
      const meenaItem2 = deterministicDemoUuid('rxi-meena-met');
      const rameshItemId = deterministicDemoUuid('rxi-ramesh-glim');
      const gopalItemId = deterministicDemoUuid('rxi-gopal-telm');
      const fatimaItemOrs = deterministicDemoUuid('rxi-fatima-ors');
      const fatimaItemPcm = deterministicDemoUuid('rxi-fatima-pcm');

      await countAndUpsertById(admin, 'clinical', 'prescription_items', [
        { id: meenaItem1, prescription_id: meenaRxId, medicine_id: medByName.get('Amlodipine')!, dose: '1 tablet', times_per_day: 1, units_per_dose: 1, start_date: d.daysAgoIso(12), end_date: d.daysAheadIso(18), instructions: 'Take every morning after breakfast', created_by: docAId, deleted_at: null },
        { id: meenaItem2, prescription_id: meenaRxId, medicine_id: medByName.get('Metformin')!, dose: '1 tablet', times_per_day: 2, units_per_dose: 1, start_date: d.daysAgoIso(12), end_date: d.daysAheadIso(18), instructions: 'Twice daily with meals', created_by: docAId, deleted_at: null },
        { id: rameshItemId, prescription_id: rameshRxId, medicine_id: medByName.get('Glimepiride')!, dose: '1 tablet', times_per_day: 1, units_per_dose: 1, start_date: d.daysAgoIso(10), end_date: d.daysAheadIso(20), instructions: 'Before breakfast', created_by: docCId, deleted_at: null },
        { id: gopalItemId, prescription_id: gopalRxId, medicine_id: medByName.get('Telmisartan')!, dose: '1 tablet', times_per_day: 1, units_per_dose: 1, start_date: d.daysAgoIso(11), end_date: d.daysAheadIso(19), instructions: 'Once daily in the morning', created_by: docBId, deleted_at: null },
        { id: fatimaItemOrs, prescription_id: fatimaRxId, medicine_id: medByName.get('Oral Rehydration Salts')!, dose: '1 sachet in 1L water', times_per_day: 2, units_per_dose: 1, start_date: d.daysAgoIso(2), end_date: d.daysAheadIso(3), instructions: 'Sip steadily throughout day', created_by: docBId, deleted_at: null },
        { id: fatimaItemPcm, prescription_id: fatimaRxId, medicine_id: medByName.get('Paracetamol')!, dose: '1 tablet', times_per_day: 2, units_per_dose: 1, start_date: d.daysAgoIso(2), end_date: d.daysAheadIso(2), instructions: 'Only if fever persists', created_by: docBId, deleted_at: null },
      ]);

      await countAndUpsertById(admin, 'clinical', 'dose_logs', [
        { id: deterministicDemoUuid('dose-meena-1'), item_id: meenaItem1, due_at: d.daysAgoTimestamp(2), status: 'taken', created_by: meenaUserId, deleted_at: null },
        { id: deterministicDemoUuid('dose-meena-2'), item_id: meenaItem2, due_at: d.daysAgoTimestamp(1), status: 'taken', created_by: meenaUserId, deleted_at: null },
        { id: deterministicDemoUuid('dose-ramesh-1'), item_id: rameshItemId, due_at: d.daysAgoTimestamp(1), status: 'taken', created_by: rameshUserId, deleted_at: null },
        { id: deterministicDemoUuid('dose-gopal-1'), item_id: gopalItemId, due_at: d.daysAgoTimestamp(1), status: 'taken', created_by: gopalUserId, deleted_at: null },
        { id: deterministicDemoUuid('dose-fatima-1'), item_id: fatimaItemOrs, due_at: d.daysAgoTimestamp(1), status: 'taken', created_by: fatimaUserId, deleted_at: null },
      ]);

      return { result: null, counts };
    });

    // Step: referrals
    await runStep('referrals', async () => {
      const meenaRefId = deterministicDemoUuid('referral-meena-cardiology');
      const adreeshaRefId = deterministicDemoUuid('referral-adreesha-psychiatry-booked');
      const gopalRefId = deterministicDemoUuid('referral-gopal-cardiology-booked');

      const counts = await countAndUpsertById(admin, 'clinical', 'referrals', [
        { id: meenaRefId, patient_id: meenaId, from_doctor_id: docAId, facility: 'District Cardiology Clinic', speciality: 'Cardiology', urgency: 'urgent', due_by: d.daysAgoIso(2), status: 'missed', outcome_note: null, created_by: docAId, deleted_at: null },
        { id: adreeshaRefId, patient_id: adreeshaId, from_doctor_id: docAId, facility: 'District Mental Health Clinic (demo)', speciality: 'Psychiatry', urgency: 'routine', due_by: d.daysAheadIso(5), status: 'booked', outcome_note: null, created_by: docAId, deleted_at: null },
        { id: gopalRefId, patient_id: gopalId, from_doctor_id: docBId, facility: 'District Cardiology Unit (Dr. Kavita Rao)', speciality: 'Cardiology', urgency: 'routine', due_by: d.daysAheadIso(4), status: 'booked', outcome_note: null, created_by: docBId, deleted_at: null },
      ]);

      await countAndUpsertById(admin, 'clinical', 'referral_events', [
        { id: deterministicDemoUuid('refevt-adreesha-psychiatry-booked'), referral_id: adreeshaRefId, from_status: 'created', to_status: 'booked', actor_id: docAId, note: 'Low mood, poor sleep, needs specialist assessment', created_by: docAId, deleted_at: null },
      ]);

      return { result: null, counts };
    });

    // Step: appointments (plus baseline patient documents/extractions)
    await runStep('appointments', async () => {
      const counts = await countAndUpsertById(admin, 'clinical', 'appointments', [
        { id: deterministicDemoUuid('appt-meena-1'), patient_id: meenaId, doctor_id: docAId, visit_id: visitRampurId, slot: d.daysAheadTimestamp(2), status: 'booked', created_by: hwSavitaId, deleted_at: null },
        { id: deterministicDemoUuid('appt-ramesh-1'), patient_id: rameshId, doctor_id: docCId, visit_id: visitDevipurId, slot: d.daysAheadTimestamp(3), status: 'booked', created_by: hwMohanId, deleted_at: null },
        { id: deterministicDemoUuid('appt-adreesha-1'), patient_id: adreeshaId, doctor_id: docAId, visit_id: visitKishanpurId, slot: d.daysAheadTimestamp(5), status: 'booked', created_by: hwSavitaId, deleted_at: null },
        { id: deterministicDemoUuid('appt-gopal-1'), patient_id: gopalId, doctor_id: docBId, visit_id: visitChandanpurId, slot: d.daysAheadTimestamp(4), status: 'booked', created_by: hwSavitaId, deleted_at: null },
        { id: deterministicDemoUuid('appt-fatima-1'), patient_id: fatimaId, doctor_id: docBId, visit_id: visitSuryapurId, slot: d.daysAheadTimestamp(7), status: 'booked', created_by: hwMohanId, deleted_at: null },
      ]);

      const docSpecs = [
        { key: 'patient-meena', patientId: meenaId, uploader: meenaUserId, reviewer: hwSavitaId, summary: 'Previous prescription note: Penicillin allergy (severe). BP follow-up recommended.', file: 'meena-baseline-rx.pdf' },
        { key: 'patient-ramesh', patientId: rameshId, uploader: rameshUserId, reviewer: hwMohanId, summary: 'HbA1c lab report (demo): 9.1%. Continue diabetes monitoring.', file: 'ramesh-lab-hba1c.pdf' },
        { key: 'patient-adreesha', patientId: adreeshaId, uploader: adreeshaUserId, reviewer: hwSavitaId, summary: 'OPD summary (demo): BP trending low (92/58 to 86/54 mmHg); fatigue, dizziness, poor sleep noted.', file: 'adreesha-opd-note.pdf' },
        { key: 'patient-gopal', patientId: gopalId, uploader: gopalUserId, reviewer: hwSavitaId, summary: 'ECG screening summary (demo): elderly hypertension follow-up.', file: 'gopal-ecg-note.pdf' },
        { key: 'patient-fatima', patientId: fatimaId, uploader: fatimaUserId, reviewer: hwMohanId, summary: 'Outreach note (demo): Acute diarrhoea & fever, ORS sachet requested.', file: 'fatima-outreach-note.pdf' },
      ];

      await countAndUpsertById(
        admin,
        'clinical',
        'documents',
        docSpecs.map((s) => ({
          id: deterministicDemoUuid(`doc-${s.key}`),
          patient_id: s.patientId,
          storage_path: `demo/${s.key}/${s.file}`,
          mime: 'application/pdf',
          sha256: crypto.createHash('sha256').update(`demo-doc:${s.key}`).digest('hex'),
          size_bytes: 24576,
          file_name: s.file,
          status: 'extracted' as const,
          created_by: s.uploader,
          deleted_at: null,
        }))
      );

      await countAndUpsertById(
        admin,
        'clinical',
        'extractions',
        docSpecs.map((s) => ({
          id: deterministicDemoUuid(`ext-${s.key}`),
          document_id: deterministicDemoUuid(`doc-${s.key}`),
          raw_text: s.summary,
          structured_json: { summary: s.summary, demo: true },
          confidence: 0.94,
          review_status: 'verified' as const,
          reviewed_by: s.reviewer,
          reviewed_at: d.daysAgoTimestamp(10),
          created_by: s.uploader,
          deleted_at: null,
        }))
      );

      return { result: null, counts };
    });

    // Step: delivery requests
    await runStep('delivery requests', async () => {
      const counts = await countAndUpsertById(admin, 'pharmacy', 'delivery_requests', [
        {
          id: deterministicDemoUuid('delivery-fatima-inprogress'),
          patient_id: fatimaId,
          pharmacy_id: devipurPharmacyId,
          prescription_id: fatimaRxId,
          status: 'dispatched',
        },
      ]);
      return { result: null, counts };
    });

    // Summary table
    currentStep = 'summary';
    const roleGroups = [
      { label: 'Admins', role: 'admin' as const },
      { label: 'Doctors', role: 'doctor' as const },
      { label: 'Health Workers', role: 'health_worker' as const },
      { label: 'Pharmacy Users', role: 'pharmacist' as const },
      { label: 'Patients', role: 'patient' as const },
    ];

    console.info('\n=== Demo Seed Summary ===');
    console.info(`Window: ${d.daysAgoIso(15)} -> ${d.todayIso}`);
    console.info('Role           | Count | First 3 Display Names');
    console.info('---------------+-------+----------------------------------------------');
    for (const g of roleGroups) {
      const members = DEMO_ACCOUNTS.filter((a) => a.role === g.role);
      const preview = members.slice(0, 3).map((m) => m.name).join(', ');
      console.info(`${g.label.padEnd(14)} | ${String(members.length).padStart(5)} | ${preview}`);
    }

    if (anyTotpRotated) {
      console.info(
        `DEMO_TOTP_SECRETS (paste into server .env.local & Vercel; NEVER commit to git): ${JSON.stringify(finalTotpSecrets)}`
      );
    }

    console.info('SEED COMPLETE');
  } catch (err) {
    const safe = formatSafeError(err);
    console.error(`SEED FAILED at step ${currentStep}: ${safe.message} (code=${safe.code})`);
    process.exit(1);
  }
}

void main();
