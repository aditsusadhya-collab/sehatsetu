import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import crypto from 'node:crypto';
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

function requireEnv(name: string): string {
  const val = process.env[name];
  if (!val) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return val;
}

async function listAllAuthUsers(admin: ReturnType<typeof createClient<Database>>) {
  const users: Array<{ id: string; email?: string }> = [];
  let page = 1;
  while (page <= 10) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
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
): Promise<string> {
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
    if (error) throw error;
    existing.email = account.email;
    return existing.id;
  }

  const { data: created, error } = await admin.auth.admin.createUser({
    email: account.email,
    password,
    email_confirm: true,
    app_metadata: appMetadata,
  });
  if (error || !created.user) {
    throw error ?? new Error(`Failed to create auth user for ${account.accountKey}`);
  }
  existingUsers.push({ id: created.user.id, email: account.email });
  return created.user.id;
}

async function ensureDemoMfaTotp(
  supabaseUrl: string,
  anonKey: string,
  admin: ReturnType<typeof createClient<Database>>,
  authUserId: string,
  account: DemoAccountSpec,
  password: string,
  existingSecret: string | undefined
): Promise<{ secret: string; rotated: boolean }> {
  const userClient = createClient<Database>(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { error: signInErr } = await userClient.auth.signInWithPassword({
    email: account.email,
    password,
  });
  if (signInErr) {
    throw new Error(`Unable to sign in demo MFA user ${account.accountKey}: ${signInErr.message}`);
  }

  const { data: factors } = await userClient.auth.mfa.listFactors();
  const verifiedFactor = factors?.totp?.find((f) => f.status === 'verified');

  // Preserve existing verified factor if configured secret verifies cleanly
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
      // Fall through and enroll fresh verified factor
    }
  }

  // Clean stale factors via admin MFA API before enrolling fresh verified factor
  for (const oldFactor of factors?.all ?? []) {
    await admin.auth.admin.mfa.deleteFactor({
      id: oldFactor.id,
      userId: authUserId,
    });
  }

  const { data: enrolled, error: enrollErr } = await userClient.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: `Demo TOTP ${account.accountKey}`,
  });
  if (enrollErr || !enrolled?.totp?.secret) {
    throw new Error(`Failed to enroll demo TOTP factor for ${account.accountKey}: ${enrollErr?.message}`);
  }

  const secret = enrolled.totp.secret;
  const code = generateTotpCode(secret);
  const { data: ch, error: chErr } = await userClient.auth.mfa.challenge({
    factorId: enrolled.id,
  });
  if (chErr || !ch?.id) {
    throw new Error(`Failed to challenge demo TOTP factor for ${account.accountKey}: ${chErr?.message}`);
  }

  const { error: verifyErr } = await userClient.auth.mfa.verify({
    factorId: enrolled.id,
    challengeId: ch.id,
    code,
  });
  if (verifyErr) {
    throw new Error(`Failed to verify demo TOTP factor for ${account.accountKey}: ${verifyErr.message}`);
  }

  return { secret, rotated: true };
}

async function seedDemo() {
  if (!hasConfirmDemoDbFlag(process.argv)) {
    console.error(
      'Refusing to run demo seed without --confirm-demo-db.\nUsage: npm run seed:demo -- --confirm-demo-db'
    );
    process.exit(1);
  }
  if (process.env.NODE_ENV === 'production' && !process.argv.includes('--allow-production-seed')) {
    throw new Error(
      'Refusing to run demo seed in NODE_ENV=production without --allow-production-seed.'
    );
  }

  const url = requireEnv('NEXT_PUBLIC_SUPABASE_URL');
  const anonKey = requireEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  const targetHost = extractTargetProjectHost(url);
  console.info(`Target Supabase host: ${targetHost}`);

  const generatedPassword = !process.env.SEED_DEFAULT_PASSWORD?.trim();
  const seedPassword =
    process.env.SEED_DEFAULT_PASSWORD?.trim() || crypto.randomBytes(16).toString('hex');

  const admin = createClient<Database>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const nowMs = Date.now();
  const d = createRelativeWindowDates(nowMs);

  // 1. Ensure the 6 demo village sectors exist cleanly (non-destructive)
  const villageIdBySectorCode = new Map<string, string>();
  for (const sector of DEMO_VILLAGE_SECTORS) {
    const { data: existing } = await admin
      .schema('core')
      .from('villages')
      .select('id')
      .eq('name', sector.name)
      .eq('district', sector.district)
      .eq('state', sector.state)
      .maybeSingle();

    if (existing) {
      villageIdBySectorCode.set(sector.sectorCode, existing.id);
    } else {
      const { data: inserted, error } = await admin
        .schema('core')
        .from('villages')
        .insert({ name: sector.name, district: sector.district, state: sector.state })
        .select('id')
        .single();
      if (error) throw error;
      villageIdBySectorCode.set(sector.sectorCode, inserted.id);
    }
  }

  const rampurVillageId = villageIdBySectorCode.get('S-6')!;
  const devipurVillageId = villageIdBySectorCode.get('S-5')!;

  // 2. Ensure the 13 generic medicines catalog exists cleanly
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
    await admin
      .schema('pharmacy')
      .from('medicines')
      .upsert(med, { onConflict: 'generic_name,strength,form' });
  }

  const { data: catalog } = await admin.schema('pharmacy').from('medicines').select('id, generic_name');
  const medByName = new Map((catalog ?? []).map((m) => [m.generic_name, m.id]));

  // 3. Ensure Rampur Gram Pharmacy (S-6) & Devipur Gram Pharmacy (S-5) exist and match demo sectors
  const ensurePharmacy = async (name: string, villageId: string): Promise<string> => {
    const { data: byName } = await admin
      .schema('pharmacy')
      .from('pharmacies')
      .select('id, village_id')
      .eq('name', name)
      .maybeSingle();
    if (byName) {
      if (byName.village_id !== villageId) {
        await admin
          .schema('pharmacy')
          .from('pharmacies')
          .update({ village_id: villageId })
          .eq('id', byName.id);
      }
      return byName.id;
    }

    const { data: created, error } = await admin
      .schema('pharmacy')
      .from('pharmacies')
      .insert({ name, village_id: villageId })
      .select('id')
      .single();
    if (error) throw error;
    return created.id;
  };

  const rampurPharmacyId = await ensurePharmacy('Rampur Gram Pharmacy', rampurVillageId);
  const devipurPharmacyId = await ensurePharmacy('Devipur Gram Pharmacy', devipurVillageId);

  // Upsert relative-date batches (including near-expiry & low-stock items)
  for (const batch of buildDemoPharmacyBatches(nowMs)) {
    const medId = medByName.get(batch.genericName);
    if (!medId) continue;
    const pharmacyId = batch.pharmacySectorCode === 'S-6' ? rampurPharmacyId : devipurPharmacyId;
    await admin.schema('pharmacy').from('batches').upsert(
      {
        id: batch.id,
        pharmacy_id: pharmacyId,
        medicine_id: medId,
        batch_no: batch.batchNo,
        expiry_date: batch.expiryDate,
        quantity: batch.quantity,
      },
      { onConflict: 'id' }
    );
  }

  // 4. Upsert all 13 demo auth & profile accounts
  const existingUsers = await listAllAuthUsers(admin);
  const userIdByAccountKey = new Map<string, string>();
  const existingTotpSecrets = parseDemoTotpSecretsMap(process.env.DEMO_TOTP_SECRETS);
  const finalTotpSecrets: Record<string, string> = {};
  let anyTotpRotated = false;

  // Admin first (needed for verified_by)
  const adminAccount = DEMO_ACCOUNTS.find((a) => a.accountKey === 'admin-demo')!;
  const adminAuthId = await upsertDemoAuthUser(admin, existingUsers, adminAccount, seedPassword);
  const { data: existingAdminUser } = await admin
    .schema('core')
    .from('users')
    .select('id')
    .eq('auth_id', adminAuthId)
    .maybeSingle();

  let adminUserId = existingAdminUser?.id;
  if (!adminUserId) {
    const { data: createdAdmin, error } = await admin
      .schema('core')
      .from('users')
      .insert({
        auth_id: adminAuthId,
        role: adminAccount.role,
        full_name: adminAccount.name,
        phone: adminAccount.phone,
        status: 'active',
        language: adminAccount.language,
      })
      .select('id')
      .single();
    if (error) throw error;
    adminUserId = createdAdmin.id;
  } else {
    await admin
      .schema('core')
      .from('users')
      .update({ role: adminAccount.role, full_name: adminAccount.name, status: 'active' })
      .eq('id', adminUserId);
  }
  userIdByAccountKey.set(adminAccount.accountKey, adminUserId);

  const adminMfa = await ensureDemoMfaTotp(
    url,
    anonKey,
    admin,
    adminAuthId,
    adminAccount,
    seedPassword,
    existingTotpSecrets[adminAccount.accountKey]
  );
  finalTotpSecrets[adminAccount.accountKey] = adminMfa.secret;
  if (adminMfa.rotated) anyTotpRotated = true;

  // Remaining staff (doctors, health workers, pharmacists)
  for (const acc of DEMO_ACCOUNTS.filter((a) => a.role !== 'admin' && a.role !== 'patient')) {
    const authId = await upsertDemoAuthUser(admin, existingUsers, acc, seedPassword);
    const { data: existingUser } = await admin
      .schema('core')
      .from('users')
      .select('id')
      .eq('auth_id', authId)
      .maybeSingle();

    let userId = existingUser?.id;
    if (!userId) {
      const { data: createdUser, error } = await admin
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
      if (error) throw error;
      userId = createdUser.id;
    } else {
      await admin
        .schema('core')
        .from('users')
        .update({ role: acc.role, full_name: acc.name, status: 'active' })
        .eq('id', userId);
    }
    userIdByAccountKey.set(acc.accountKey, userId);

    const villageIds = acc.sectorCodes.map((code) => villageIdBySectorCode.get(code)!).filter(Boolean);
    await admin.schema('core').from('staff').upsert(
      {
        user_id: userId,
        village_ids: villageIds,
        registration_no: acc.regNo ?? `DEMO-${acc.accountKey.toUpperCase()}`,
        verified_at: d.daysAgoTimestamp(15),
        verified_by: adminUserId,
      },
      { onConflict: 'user_id' }
    );

    if (acc.requiresMfa) {
      const mfaResult = await ensureDemoMfaTotp(
        url,
        anonKey,
        admin,
        authId,
        acc,
        seedPassword,
        existingTotpSecrets[acc.accountKey]
      );
      finalTotpSecrets[acc.accountKey] = mfaResult.secret;
      if (mfaResult.rotated) anyTotpRotated = true;
    }
  }

  // Upsert 5 fictional patients with deterministic UUID IDs and deterministic QR hashes
  const patientIdByKey = new Map<string, string>();
  for (const p of DEMO_ACCOUNTS.filter((a) => a.role === 'patient')) {
    const authId = await upsertDemoAuthUser(admin, existingUsers, p, seedPassword);
    const { data: existingUser } = await admin
      .schema('core')
      .from('users')
      .select('id')
      .eq('auth_id', authId)
      .maybeSingle();

    let userId = existingUser?.id;
    if (!userId) {
      const { data: createdUser, error } = await admin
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
      if (error) throw error;
      userId = createdUser.id;
    } else {
      await admin
        .schema('core')
        .from('users')
        .update({ full_name: p.name, status: 'active' })
        .eq('id', userId);
    }
    userIdByAccountKey.set(p.accountKey, userId);

    const patientId = p.deterministicPatientId!;
    const villageId = villageIdBySectorCode.get(p.sectorCodes[0]!)!;
    const qrHash = hashQrToken(p.deterministicQrSeed!);

    const { data: byUserId } = await admin
      .schema('core')
      .from('patients')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();

    if (byUserId && byUserId.id !== patientId) {
      await admin
        .schema('core')
        .from('patients')
        .update({ user_id: null, qr_token_hash: null })
        .eq('id', byUserId.id);
    }

    await admin.schema('core').from('patients').upsert(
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
      { onConflict: 'id' }
    );
    patientIdByKey.set(p.accountKey, patientId);

    // Grant demo consents deterministically
    const purposes = ['record_upload', 'ai_ocr', 'ai_checkin_summary', 'care_sharing'] as const;
    for (const purpose of purposes) {
      await admin.schema('core').from('consents').upsert(
        {
          id: deterministicDemoUuid(`consent-${p.accountKey}-${purpose}`),
          patient_id: patientId,
          purpose,
          granted_at: d.daysAgoTimestamp(15),
          revoked_at: null,
        },
        { onConflict: 'id' }
      );
    }
  }

  // 5. Global deterministic vital thresholds (non-destructive)
  const defaultThresholds = [
    { type: 'bp_systolic' as const, urgent_high: 180, urgent_low: null, watch_high: 140, watch_low: 90 },
    { type: 'bp_diastolic' as const, urgent_high: 120, urgent_low: null, watch_high: 90, watch_low: null },
    { type: 'blood_glucose' as const, urgent_high: 300, urgent_low: 70, watch_high: 200, watch_low: null },
  ];
  for (const th of defaultThresholds) {
    const { data: existing } = await admin
      .schema('clinical')
      .from('thresholds')
      .select('id')
      .is('patient_id', null)
      .eq('type', th.type)
      .is('deleted_at', null)
      .maybeSingle();
    if (!existing) {
      await admin.schema('clinical').from('thresholds').insert({
        patient_id: null,
        type: th.type,
        urgent_low: th.urgent_low,
        urgent_high: th.urgent_high,
        watch_low: th.watch_low,
        watch_high: th.watch_high,
        created_by: adminUserId,
      });
    }
  }

  const docAId = userIdByAccountKey.get('doctor-a')!;
  const docBId = userIdByAccountKey.get('doctor-b')!;
  const docCId = userIdByAccountKey.get('doctor-c')!;
  const hwSavitaId = userIdByAccountKey.get('hw-savita')!;
  const hwMohanId = userIdByAccountKey.get('hw-mohan')!;

  // Upcoming 15-day doctor visits across demo sectors
  const doctorVisitSchedule = [
    { key: 'visit-rampur', villageId: rampurVillageId, doctorId: docAId, date: d.daysAheadIso(2), status: 'scheduled' as const },
    { key: 'visit-kishanpur', villageId: villageIdBySectorCode.get('S-1')!, doctorId: docAId, date: d.daysAheadIso(5), status: 'scheduled' as const },
    { key: 'visit-chandanpur', villageId: villageIdBySectorCode.get('S-4')!, doctorId: docBId, date: d.daysAheadIso(4), status: 'scheduled' as const },
    { key: 'visit-suryapur', villageId: villageIdBySectorCode.get('S-3')!, doctorId: docBId, date: d.daysAheadIso(7), status: 'scheduled' as const },
    { key: 'visit-devipur', villageId: devipurVillageId, doctorId: docCId, date: d.daysAheadIso(3), status: 'scheduled' as const },
  ];
  const visitIdByKey = new Map<string, string>();
  for (const v of doctorVisitSchedule) {
    const id = deterministicDemoUuid(v.key);
    await admin.schema('clinical').from('doctor_visits').upsert(
      {
        id,
        village_id: v.villageId,
        doctor_id: v.doctorId,
        date: v.date,
        status: v.status,
        created_by: v.doctorId,
      },
      { onConflict: 'id' }
    );
    visitIdByKey.set(v.key, id);
  }

  // Helper to seed baseline clinical records + documents for each of the 5 demo patients
  const ensureDocumentAndExtraction = async (
    patientKey: string,
    patientId: string,
    uploaderUserId: string,
    reviewerUserId: string,
    summaryText: string,
    fileName: string
  ) => {
    const docId = deterministicDemoUuid(`doc-${patientKey}`);
    await admin.schema('clinical').from('documents').upsert(
      {
        id: docId,
        patient_id: patientId,
        storage_path: `demo/${patientKey}/${fileName}`,
        mime: 'application/pdf',
        sha256: crypto.createHash('sha256').update(`demo-doc:${patientKey}`).digest('hex'),
        size_bytes: 24576,
        file_name: fileName,
        status: 'extracted',
        created_by: uploaderUserId,
        deleted_at: null,
      },
      { onConflict: 'id' }
    );

    await admin.schema('clinical').from('extractions').upsert(
      {
        id: deterministicDemoUuid(`ext-${patientKey}`),
        document_id: docId,
        raw_text: summaryText,
        structured_json: { summary: summaryText, demo: true },
        confidence: 0.94,
        review_status: 'verified',
        reviewed_by: reviewerUserId,
        reviewed_at: d.daysAgoTimestamp(10),
        created_by: uploaderUserId,
        deleted_at: null,
      },
      { onConflict: 'id' }
    );
  };

  // --- Patient 1: Meena Devi (Hero Patient: Hypertension + T2D, Penicillin allergy, 188/122 urgent BP, active Rx, overdue Cardiology referral) ---
  const meenaId = patientIdByKey.get('patient-meena')!;
  const meenaUserId = userIdByAccountKey.get('patient-meena')!;
  await admin.schema('clinical').from('conditions').upsert([
    { id: deterministicDemoUuid('cond-meena-htn'), patient_id: meenaId, code: 'I10', name: 'Hypertension', status: 'active', source: 'clinician', verified_by: docAId, created_by: docAId, deleted_at: null },
    { id: deterministicDemoUuid('cond-meena-t2d'), patient_id: meenaId, code: 'E11', name: 'Type 2 Diabetes', status: 'active', source: 'clinician', verified_by: docAId, created_by: docAId, deleted_at: null },
  ], { onConflict: 'id' });
  await admin.schema('clinical').from('allergies').upsert({
    id: deterministicDemoUuid('allergy-meena-penicillin'),
    patient_id: meenaId,
    substance: 'Penicillin',
    severity: 'severe',
    verified_by: docAId,
    created_by: docAId,
    deleted_at: null,
  }, { onConflict: 'id' });
  const meenaUrgentBpId = deterministicDemoUuid('vital-meena-bp-urgent');
  await admin.schema('clinical').from('vitals').upsert([
    { id: deterministicDemoUuid('vital-meena-bp-1'), patient_id: meenaId, type: 'bp', systolic: 142, diastolic: 90, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(14), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
    { id: deterministicDemoUuid('vital-meena-bp-2'), patient_id: meenaId, type: 'bp', systolic: 154, diastolic: 96, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(9), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
    { id: deterministicDemoUuid('vital-meena-bp-3'), patient_id: meenaId, type: 'bp', systolic: 166, diastolic: 104, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(4), entered_by: meenaUserId, created_by: meenaUserId, deleted_at: null },
    { id: meenaUrgentBpId, patient_id: meenaId, type: 'bp', systolic: 188, diastolic: 122, value: null, unit: 'mmHg', measured_at: d.hoursAgoTimestamp(1), entered_by: meenaUserId, created_by: meenaUserId, deleted_at: null },
    { id: deterministicDemoUuid('vital-meena-glu-1'), patient_id: meenaId, type: 'blood_glucose', systolic: null, diastolic: null, value: 186, unit: 'mg/dL', measured_at: d.daysAgoTimestamp(2), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
  ], { onConflict: 'id' });
  await admin.schema('clinical').from('alerts').upsert({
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
  }, { onConflict: 'id' });
  const meenaEncounterId = deterministicDemoUuid('enc-meena-1');
  await admin.schema('clinical').from('encounters').upsert({
    id: meenaEncounterId,
    patient_id: meenaId,
    doctor_id: docAId,
    visit_id: visitIdByKey.get('visit-rampur')!,
    complaints: 'Morning headache and occasional dizziness over 2 weeks',
    diagnosis: 'Uncontrolled Hypertension + Type 2 Diabetes',
    notes: 'Verified severe Penicillin allergy. Referred to Cardiology; continue low-salt diet.',
    follow_up_on: d.daysAheadIso(15),
    created_by: docAId,
    created_at: d.daysAgoTimestamp(14),
    deleted_at: null,
  }, { onConflict: 'id' });
  const meenaRxId = deterministicDemoUuid('rx-meena-1');
  await admin.schema('clinical').from('prescriptions').upsert({
    id: meenaRxId,
    encounter_id: meenaEncounterId,
    patient_id: meenaId,
    status: 'active',
    created_by: docAId,
    deleted_at: null,
  }, { onConflict: 'id' });
  const meenaItem1 = deterministicDemoUuid('rxi-meena-aml');
  const meenaItem2 = deterministicDemoUuid('rxi-meena-met');
  await admin.schema('clinical').from('prescription_items').upsert([
    { id: meenaItem1, prescription_id: meenaRxId, medicine_id: medByName.get('Amlodipine')!, dose: '1 tablet', times_per_day: 1, units_per_dose: 1, start_date: d.daysAgoIso(12), end_date: d.daysAheadIso(18), instructions: 'Take every morning after breakfast', created_by: docAId, deleted_at: null },
    { id: meenaItem2, prescription_id: meenaRxId, medicine_id: medByName.get('Metformin')!, dose: '1 tablet', times_per_day: 2, units_per_dose: 1, start_date: d.daysAgoIso(12), end_date: d.daysAheadIso(18), instructions: 'Twice daily with meals', created_by: docAId, deleted_at: null },
  ], { onConflict: 'id' });
  await admin.schema('clinical').from('dose_logs').upsert([
    { id: deterministicDemoUuid('dose-meena-1'), item_id: meenaItem1, due_at: d.daysAgoTimestamp(2), status: 'taken', created_by: meenaUserId, deleted_at: null },
    { id: deterministicDemoUuid('dose-meena-2'), item_id: meenaItem2, due_at: d.daysAgoTimestamp(1), status: 'taken', created_by: meenaUserId, deleted_at: null },
  ], { onConflict: 'id' });
  await admin.schema('clinical').from('checkins').upsert({
    id: deterministicDemoUuid('checkin-meena-1'),
    patient_id: meenaId,
    due_on: d.daysAgoIso(1),
    answers_json: { symptoms: 'Mild dizziness this morning', adherence: 'Took morning tablets' },
    side_effects: ['Mild dizziness'],
    summary: 'Meena reported mild dizziness while tracking blood pressure; clinician review advised.',
    status: 'submitted',
    created_by: meenaUserId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await admin.schema('clinical').from('appointments').upsert({
    id: deterministicDemoUuid('appt-meena-1'),
    patient_id: meenaId,
    doctor_id: docAId,
    visit_id: visitIdByKey.get('visit-rampur')!,
    slot: d.daysAheadTimestamp(2),
    status: 'booked',
    created_by: hwSavitaId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await admin.schema('clinical').from('referrals').upsert({
    id: deterministicDemoUuid('referral-meena-cardiology'),
    patient_id: meenaId,
    from_doctor_id: docAId,
    facility: 'District Cardiology Clinic',
    speciality: 'Cardiology',
    urgency: 'urgent',
    due_by: d.daysAgoIso(2),
    status: 'missed',
    outcome_note: null,
    created_by: docAId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await ensureDocumentAndExtraction(
    'patient-meena',
    meenaId,
    meenaUserId,
    hwSavitaId,
    'Previous prescription note: Penicillin allergy (severe). BP follow-up recommended.',
    'meena-baseline-rx.pdf'
  );

  // --- Patient 2: Ramesh Kumar (Devipur: T2D + urgent blood glucose) ---
  const rameshId = patientIdByKey.get('patient-ramesh')!;
  const rameshUserId = userIdByAccountKey.get('patient-ramesh')!;
  await admin.schema('clinical').from('conditions').upsert({
    id: deterministicDemoUuid('cond-ramesh-t2d'),
    patient_id: rameshId,
    code: 'E11',
    name: 'Type 2 Diabetes',
    status: 'active',
    source: 'clinician',
    verified_by: docCId,
    created_by: docCId,
    deleted_at: null,
  }, { onConflict: 'id' });
  const rameshUrgentGluId = deterministicDemoUuid('vital-ramesh-glucose-urgent');
  await admin.schema('clinical').from('vitals').upsert([
    { id: deterministicDemoUuid('vital-ramesh-glu-1'), patient_id: rameshId, type: 'blood_glucose', systolic: null, diastolic: null, value: 185, unit: 'mg/dL', measured_at: d.daysAgoTimestamp(11), entered_by: hwMohanId, created_by: hwMohanId, deleted_at: null },
    { id: deterministicDemoUuid('vital-ramesh-glu-2'), patient_id: rameshId, type: 'blood_glucose', systolic: null, diastolic: null, value: 235, unit: 'mg/dL', measured_at: d.daysAgoTimestamp(5), entered_by: rameshUserId, created_by: rameshUserId, deleted_at: null },
    { id: rameshUrgentGluId, patient_id: rameshId, type: 'blood_glucose', systolic: null, diastolic: null, value: 342, unit: 'mg/dL', measured_at: d.hoursAgoTimestamp(2), entered_by: rameshUserId, created_by: rameshUserId, deleted_at: null },
  ], { onConflict: 'id' });
  await admin.schema('clinical').from('alerts').upsert({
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
  }, { onConflict: 'id' });
  const rameshEncId = deterministicDemoUuid('enc-ramesh-1');
  await admin.schema('clinical').from('encounters').upsert({
    id: rameshEncId,
    patient_id: rameshId,
    doctor_id: docCId,
    visit_id: visitIdByKey.get('visit-devipur')!,
    complaints: 'Increased thirst and fatigue',
    diagnosis: 'Type 2 Diabetes requiring titration check',
    notes: 'Diabetology review in Devipur sector.',
    follow_up_on: d.daysAheadIso(14),
    created_by: docCId,
    created_at: d.daysAgoTimestamp(13),
    deleted_at: null,
  }, { onConflict: 'id' });
  const rameshRxId = deterministicDemoUuid('rx-ramesh-1');
  await admin.schema('clinical').from('prescriptions').upsert({
    id: rameshRxId,
    encounter_id: rameshEncId,
    patient_id: rameshId,
    status: 'active',
    created_by: docCId,
    deleted_at: null,
  }, { onConflict: 'id' });
  const rameshItemId = deterministicDemoUuid('rxi-ramesh-glim');
  await admin.schema('clinical').from('prescription_items').upsert({
    id: rameshItemId,
    prescription_id: rameshRxId,
    medicine_id: medByName.get('Glimepiride')!,
    dose: '1 tablet',
    times_per_day: 1,
    units_per_dose: 1,
    start_date: d.daysAgoIso(10),
    end_date: d.daysAheadIso(20),
    instructions: 'Before breakfast',
    created_by: docCId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await admin.schema('clinical').from('dose_logs').upsert({
    id: deterministicDemoUuid('dose-ramesh-1'),
    item_id: rameshItemId,
    due_at: d.daysAgoTimestamp(1),
    status: 'taken',
    created_by: rameshUserId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await admin.schema('clinical').from('checkins').upsert({
    id: deterministicDemoUuid('checkin-ramesh-1'),
    patient_id: rameshId,
    due_on: d.daysAgoIso(2),
    answers_json: { symptoms: 'Increased thirst', adherence: 'Took morning dose' },
    side_effects: [],
    status: 'submitted',
    created_by: rameshUserId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await admin.schema('clinical').from('appointments').upsert({
    id: deterministicDemoUuid('appt-ramesh-1'),
    patient_id: rameshId,
    doctor_id: docCId,
    visit_id: visitIdByKey.get('visit-devipur')!,
    slot: d.daysAheadTimestamp(3),
    status: 'booked',
    created_by: hwMohanId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await ensureDocumentAndExtraction(
    'patient-ramesh',
    rameshId,
    rameshUserId,
    hwMohanId,
    'HbA1c lab report (demo): 9.1%. Continue diabetes monitoring.',
    'ramesh-lab-hba1c.pdf'
  );

  // --- Patient 3: Adreesha Das (Kishanpur: Low-BP override + mental-health support) ---
  const adreeshaId = patientIdByKey.get('patient-adreesha')!;
  const adreeshaUserId = userIdByAccountKey.get('patient-adreesha')!;
  const retiredTimestamp = new Date(nowMs).toISOString();

  // Soft-delete any legacy bacterial-infection rows from earlier demo runs without touching other patients
  await admin.schema('clinical').from('conditions').update({ deleted_at: retiredTimestamp }).in('id', [deterministicDemoUuid('cond-sunita-inf')]);
  await admin.schema('clinical').from('vitals').update({ deleted_at: retiredTimestamp }).in('id', [deterministicDemoUuid('vital-sunita-temp-1'), deterministicDemoUuid('vital-sunita-temp-2')]);
  await admin.schema('clinical').from('prescription_items').update({ deleted_at: retiredTimestamp }).in('id', [deterministicDemoUuid('rxi-sunita-azm')]);
  await admin.schema('clinical').from('prescriptions').update({ deleted_at: retiredTimestamp }).in('id', [deterministicDemoUuid('rx-sunita-1')]);
  await admin.schema('clinical').from('dose_logs').update({ deleted_at: retiredTimestamp }).in('id', [deterministicDemoUuid('dose-sunita-1')]);
  await admin.schema('clinical').from('checkins').update({ deleted_at: retiredTimestamp }).in('id', [deterministicDemoUuid('checkin-sunita-prev'), deterministicDemoUuid('checkin-sunita-recent')]);

  await admin.schema('clinical').from('conditions').upsert({
    id: deterministicDemoUuid('cond-adreesha-hypotension'),
    patient_id: adreeshaId,
    code: 'I95',
    name: 'Symptomatic Low Blood Pressure',
    status: 'active',
    source: 'clinician',
    verified_by: docAId,
    created_by: docAId,
    deleted_at: null,
  }, { onConflict: 'id' });

  // Per-patient low-BP threshold override set by Doctor A (demo values, pending clinician review)
  const { data: existingAdreeshaThresh } = await admin
    .schema('clinical')
    .from('thresholds')
    .select('id')
    .eq('patient_id', adreeshaId)
    .eq('type', 'bp_systolic')
    .is('deleted_at', null)
    .maybeSingle();

  const adreeshaThresholdPayload = {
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
    await admin
      .schema('clinical')
      .from('thresholds')
      .update(adreeshaThresholdPayload)
      .eq('id', existingAdreeshaThresh.id);
  } else {
    await admin
      .schema('clinical')
      .from('thresholds')
      .insert({
        id: deterministicDemoUuid('thresh-adreesha-bp-sys'),
        ...adreeshaThresholdPayload,
      });
  }

  // 15 days of vitals trending down (no high-BP readings): mostly 92/58..98/62, two watch (88/56, 86/54), latest urgent-low 80/52
  const adreeshaUrgentBpId = deterministicDemoUuid('vital-adreesha-bp-7-urgent');
  await admin.schema('clinical').from('vitals').upsert([
    { id: deterministicDemoUuid('vital-adreesha-bp-1'), patient_id: adreeshaId, type: 'bp', systolic: 98, diastolic: 62, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(14), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
    { id: deterministicDemoUuid('vital-adreesha-bp-2'), patient_id: adreeshaId, type: 'bp', systolic: 96, diastolic: 60, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(11), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
    { id: deterministicDemoUuid('vital-adreesha-bp-3'), patient_id: adreeshaId, type: 'bp', systolic: 94, diastolic: 60, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(8), entered_by: adreeshaUserId, created_by: adreeshaUserId, deleted_at: null },
    { id: deterministicDemoUuid('vital-adreesha-bp-4'), patient_id: adreeshaId, type: 'bp', systolic: 92, diastolic: 58, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(5), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
    { id: deterministicDemoUuid('vital-adreesha-bp-5-watch'), patient_id: adreeshaId, type: 'bp', systolic: 88, diastolic: 56, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(3), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
    { id: deterministicDemoUuid('vital-adreesha-bp-6-watch'), patient_id: adreeshaId, type: 'bp', systolic: 86, diastolic: 54, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(1), entered_by: adreeshaUserId, created_by: adreeshaUserId, deleted_at: null },
    { id: adreeshaUrgentBpId, patient_id: adreeshaId, type: 'bp', systolic: 80, diastolic: 52, value: null, unit: 'mmHg', measured_at: d.hoursAgoTimestamp(1), entered_by: adreeshaUserId, created_by: adreeshaUserId, deleted_at: null },
  ], { onConflict: 'id' });

  const adreeshaThresholds = buildEffectiveThresholdMap([], [
    { type: 'bp_systolic', urgent_low: 80, urgent_high: null, watch_low: 90, watch_high: null },
  ]);
  const adreeshaAlertEval = evaluateVitalAlert(
    { type: 'bp', systolic: 80, diastolic: 52 },
    adreeshaThresholds
  );
  await admin.schema('clinical').from('alerts').upsert({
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
  }, { onConflict: 'id' });

  // Doctor A encounter summarising dizziness, fatigue, low mood and psychiatry referral
  await admin.schema('clinical').from('encounters').upsert({
    id: deterministicDemoUuid('enc-adreesha-1'),
    patient_id: adreeshaId,
    doctor_id: docAId,
    visit_id: visitIdByKey.get('visit-kishanpur')!,
    complaints: 'Dizziness on standing, daytime fatigue, poor sleep, and low mood over 2 weeks',
    diagnosis: 'Low blood pressure trend with persistent low mood and poor sleep',
    notes: 'Per-patient BP override set (demo values, pending clinician review: watch <=90, urgent <=80 mmHg). Referred to Psychiatry at District Mental Health Clinic (demo) — Low mood, poor sleep, needs specialist assessment.',
    follow_up_on: d.daysAheadIso(5),
    created_by: docAId,
    created_at: d.daysAgoTimestamp(12),
    deleted_at: null,
  }, { onConflict: 'id' });

  // Psychiatry referral in 'booked' state with recorded consent and neutral reason
  const adreeshaReferralId = deterministicDemoUuid('referral-adreesha-psychiatry-booked');
  await admin.schema('clinical').from('referrals').upsert({
    id: adreeshaReferralId,
    patient_id: adreeshaId,
    from_doctor_id: docAId,
    facility: 'District Mental Health Clinic (demo)',
    speciality: 'Psychiatry',
    urgency: 'routine',
    due_by: d.daysAheadIso(5),
    status: 'booked',
    outcome_note: null,
    created_by: docAId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await admin.schema('clinical').from('referral_events').upsert({
    id: deterministicDemoUuid('refevt-adreesha-psychiatry-booked'),
    referral_id: adreeshaReferralId,
    from_status: 'created',
    to_status: 'booked',
    actor_id: docAId,
    note: 'Low mood, poor sleep, needs specialist assessment',
    created_by: docAId,
    deleted_at: null,
  }, { onConflict: 'id' });

  // 5 plain free-text check-ins across 15 days (no urgent-symptom keywords, no self-harm text)
  await admin.schema('clinical').from('checkins').upsert([
    { id: deterministicDemoUuid('checkin-adreesha-1'), patient_id: adreeshaId, due_on: d.daysAgoIso(14), answers_json: { symptoms: 'slept badly', energy: 'low' }, side_effects: [], status: 'reviewed', created_by: adreeshaUserId, deleted_at: null },
    { id: deterministicDemoUuid('checkin-adreesha-2'), patient_id: adreeshaId, due_on: d.daysAgoIso(10), answers_json: { symptoms: 'low mood', energy: 'low' }, side_effects: [], status: 'reviewed', created_by: adreeshaUserId, deleted_at: null },
    { id: deterministicDemoUuid('checkin-adreesha-3'), patient_id: adreeshaId, due_on: d.daysAgoIso(6), answers_json: { symptoms: 'tired and dizzy', energy: 'fatigued' }, side_effects: [], status: 'reviewed', created_by: adreeshaUserId, deleted_at: null },
    { id: deterministicDemoUuid('checkin-adreesha-4'), patient_id: adreeshaId, due_on: d.daysAgoIso(3), answers_json: { symptoms: 'felt a bit better after a walk', sleep: 'still light' }, side_effects: [], status: 'reviewed', created_by: adreeshaUserId, deleted_at: null },
    { id: deterministicDemoUuid('checkin-adreesha-5-today'), patient_id: adreeshaId, due_on: d.todayIso, answers_json: { symptoms: 'tired and dizzy, low mood', note: 'hydration helped slightly' }, side_effects: [], status: 'submitted', created_by: adreeshaUserId, deleted_at: null },
  ], { onConflict: 'id' });

  await admin.schema('clinical').from('appointments').upsert({
    id: deterministicDemoUuid('appt-adreesha-1'),
    patient_id: adreeshaId,
    doctor_id: docAId,
    visit_id: visitIdByKey.get('visit-kishanpur')!,
    slot: d.daysAheadTimestamp(5),
    status: 'booked',
    created_by: hwSavitaId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await ensureDocumentAndExtraction(
    'patient-adreesha',
    adreeshaId,
    adreeshaUserId,
    hwSavitaId,
    'OPD summary (demo): BP trending low (92/58 to 86/54 mmHg); fatigue, dizziness, poor sleep noted.',
    'adreesha-opd-note.pdf'
  );

  // --- Patient 4: Gopal Prasad (Chandanpur: Elderly hypertension, referral to Doctor B in booked state) ---
  const gopalId = patientIdByKey.get('patient-gopal')!;
  const gopalUserId = userIdByAccountKey.get('patient-gopal')!;
  await admin.schema('clinical').from('conditions').upsert({
    id: deterministicDemoUuid('cond-gopal-htn'),
    patient_id: gopalId,
    code: 'I10',
    name: 'Hypertension',
    status: 'active',
    source: 'clinician',
    verified_by: docBId,
    created_by: docBId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await admin.schema('clinical').from('vitals').upsert([
    { id: deterministicDemoUuid('vital-gopal-bp-1'), patient_id: gopalId, type: 'bp', systolic: 146, diastolic: 90, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(10), entered_by: hwSavitaId, created_by: hwSavitaId, deleted_at: null },
    { id: deterministicDemoUuid('vital-gopal-bp-2'), patient_id: gopalId, type: 'bp', systolic: 142, diastolic: 88, value: null, unit: 'mmHg', measured_at: d.daysAgoTimestamp(3), entered_by: gopalUserId, created_by: gopalUserId, deleted_at: null },
  ], { onConflict: 'id' });
  const gopalEncId = deterministicDemoUuid('enc-gopal-1');
  await admin.schema('clinical').from('encounters').upsert({
    id: gopalEncId,
    patient_id: gopalId,
    doctor_id: docBId,
    visit_id: visitIdByKey.get('visit-chandanpur')!,
    complaints: 'Occasional mild ankle swelling',
    diagnosis: 'Elderly Hypertension — stable on Telmisartan',
    notes: 'Booked Cardiology echo follow-up with Dr. Kavita Rao.',
    follow_up_on: d.daysAheadIso(12),
    created_by: docBId,
    created_at: d.daysAgoTimestamp(11),
    deleted_at: null,
  }, { onConflict: 'id' });
  const gopalRxId = deterministicDemoUuid('rx-gopal-1');
  await admin.schema('clinical').from('prescriptions').upsert({
    id: gopalRxId,
    encounter_id: gopalEncId,
    patient_id: gopalId,
    status: 'active',
    created_by: docBId,
    deleted_at: null,
  }, { onConflict: 'id' });
  const gopalItemId = deterministicDemoUuid('rxi-gopal-telm');
  await admin.schema('clinical').from('prescription_items').upsert({
    id: gopalItemId,
    prescription_id: gopalRxId,
    medicine_id: medByName.get('Telmisartan')!,
    dose: '1 tablet',
    times_per_day: 1,
    units_per_dose: 1,
    start_date: d.daysAgoIso(11),
    end_date: d.daysAheadIso(19),
    instructions: 'Once daily in the morning',
    created_by: docBId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await admin.schema('clinical').from('dose_logs').upsert({
    id: deterministicDemoUuid('dose-gopal-1'),
    item_id: gopalItemId,
    due_at: d.daysAgoTimestamp(1),
    status: 'taken',
    created_by: gopalUserId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await admin.schema('clinical').from('referrals').upsert({
    id: deterministicDemoUuid('referral-gopal-cardiology-booked'),
    patient_id: gopalId,
    from_doctor_id: docBId,
    facility: 'District Cardiology Unit (Dr. Kavita Rao)',
    speciality: 'Cardiology',
    urgency: 'routine',
    due_by: d.daysAheadIso(4),
    status: 'booked',
    outcome_note: null,
    created_by: docBId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await admin.schema('clinical').from('checkins').upsert({
    id: deterministicDemoUuid('checkin-gopal-1'),
    patient_id: gopalId,
    due_on: d.daysAgoIso(3),
    answers_json: { symptoms: 'Walking comfortably', adherence: 'Regular doses' },
    side_effects: [],
    status: 'submitted',
    created_by: gopalUserId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await admin.schema('clinical').from('appointments').upsert({
    id: deterministicDemoUuid('appt-gopal-1'),
    patient_id: gopalId,
    doctor_id: docBId,
    visit_id: visitIdByKey.get('visit-chandanpur')!,
    slot: d.daysAheadTimestamp(4),
    status: 'booked',
    created_by: hwSavitaId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await ensureDocumentAndExtraction(
    'patient-gopal',
    gopalId,
    gopalUserId,
    hwSavitaId,
    'ECG screening summary (demo): elderly hypertension follow-up.',
    'gopal-ecg-note.pdf'
  );

  // --- Patient 5: Fatima Khatun (Suryapur: Fever/diarrhoea + pharmacy delivery request in progress) ---
  const fatimaId = patientIdByKey.get('patient-fatima')!;
  const fatimaUserId = userIdByAccountKey.get('patient-fatima')!;
  await admin.schema('clinical').from('conditions').upsert({
    id: deterministicDemoUuid('cond-fatima-gi'),
    patient_id: fatimaId,
    code: 'A09',
    name: 'Diarrhoea / Dehydration',
    status: 'active',
    source: 'clinician',
    verified_by: docBId,
    created_by: docBId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await admin.schema('clinical').from('vitals').upsert([
    { id: deterministicDemoUuid('vital-fatima-temp-1'), patient_id: fatimaId, type: 'temperature', systolic: null, diastolic: null, value: 38.3, unit: 'C', measured_at: d.daysAgoTimestamp(2), entered_by: hwMohanId, created_by: hwMohanId, deleted_at: null },
    { id: deterministicDemoUuid('vital-fatima-spo2-1'), patient_id: fatimaId, type: 'spo2', systolic: null, diastolic: null, value: 97, unit: '%', measured_at: d.daysAgoTimestamp(1), entered_by: hwMohanId, created_by: hwMohanId, deleted_at: null },
  ], { onConflict: 'id' });
  const fatimaEncId = deterministicDemoUuid('enc-fatima-1');
  await admin.schema('clinical').from('encounters').upsert({
    id: fatimaEncId,
    patient_id: fatimaId,
    doctor_id: docBId,
    visit_id: visitIdByKey.get('visit-suryapur')!,
    complaints: 'Acute fever and loose stools for 2 days',
    diagnosis: 'Acute gastroenteritis with mild dehydration',
    notes: 'Requested pharmacy ORS + Paracetamol delivery to Suryapur.',
    follow_up_on: d.daysAheadIso(4),
    created_by: docBId,
    created_at: d.daysAgoTimestamp(2),
    deleted_at: null,
  }, { onConflict: 'id' });
  const fatimaRxId = deterministicDemoUuid('rx-fatima-1');
  await admin.schema('clinical').from('prescriptions').upsert({
    id: fatimaRxId,
    encounter_id: fatimaEncId,
    patient_id: fatimaId,
    status: 'active',
    created_by: docBId,
    deleted_at: null,
  }, { onConflict: 'id' });
  const fatimaItemOrs = deterministicDemoUuid('rxi-fatima-ors');
  const fatimaItemPcm = deterministicDemoUuid('rxi-fatima-pcm');
  await admin.schema('clinical').from('prescription_items').upsert([
    { id: fatimaItemOrs, prescription_id: fatimaRxId, medicine_id: medByName.get('Oral Rehydration Salts')!, dose: '1 sachet in 1L water', times_per_day: 2, units_per_dose: 1, start_date: d.daysAgoIso(2), end_date: d.daysAheadIso(3), instructions: 'Sip steadily throughout day', created_by: docBId, deleted_at: null },
    { id: fatimaItemPcm, prescription_id: fatimaRxId, medicine_id: medByName.get('Paracetamol')!, dose: '1 tablet', times_per_day: 2, units_per_dose: 1, start_date: d.daysAgoIso(2), end_date: d.daysAheadIso(2), instructions: 'Only if fever persists', created_by: docBId, deleted_at: null },
  ], { onConflict: 'id' });
  await admin.schema('clinical').from('dose_logs').upsert({
    id: deterministicDemoUuid('dose-fatima-1'),
    item_id: fatimaItemOrs,
    due_at: d.daysAgoTimestamp(1),
    status: 'taken',
    created_by: fatimaUserId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await admin.schema('pharmacy').from('delivery_requests').upsert({
    id: deterministicDemoUuid('delivery-fatima-inprogress'),
    patient_id: fatimaId,
    pharmacy_id: devipurPharmacyId,
    prescription_id: fatimaRxId,
    status: 'dispatched',
  }, { onConflict: 'id' });
  await admin.schema('clinical').from('checkins').upsert({
    id: deterministicDemoUuid('checkin-fatima-1'),
    patient_id: fatimaId,
    due_on: d.todayIso,
    answers_json: { symptoms: 'Hydrating better today', adherence: 'Taking ORS sips' },
    side_effects: [],
    status: 'submitted',
    created_by: fatimaUserId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await admin.schema('clinical').from('appointments').upsert({
    id: deterministicDemoUuid('appt-fatima-1'),
    patient_id: fatimaId,
    doctor_id: docBId,
    visit_id: visitIdByKey.get('visit-suryapur')!,
    slot: d.daysAheadTimestamp(7),
    status: 'booked',
    created_by: hwMohanId,
    deleted_at: null,
  }, { onConflict: 'id' });
  await ensureDocumentAndExtraction(
    'patient-fatima',
    fatimaId,
    fatimaUserId,
    hwMohanId,
    'Outreach note (demo): Acute diarrhoea & fever, ORS sachet requested.',
    'fatima-outreach-note.pdf'
  );

  console.info(
    `Sehat Safe demo seed complete on ${targetHost}: upserted ${DEMO_ACCOUNTS.length} @sehatsafe.example accounts and relative 15-day demo records (starting ${d.daysAgoIso(15)} -> ${d.todayIso}).`
  );
  if (generatedPassword) {
    console.info(`Generated SEED_DEFAULT_PASSWORD (paste into .env.local & Vercel): ${seedPassword}`);
  }
  if (anyTotpRotated) {
    console.info(
      `DEMO_TOTP_SECRETS (paste into server .env.local & Vercel; NEVER commit to git): ${JSON.stringify(finalTotpSecrets)}`
    );
  }
}

seedDemo().catch((err) => {
  console.error('Demo seed failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
