import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/database';

function requireEnv(name: string): string {
  const val = process.env[name];
  if (!val) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return val;
}

async function ensureAuthUser(
  admin: ReturnType<typeof createClient<Database>>,
  email: string,
  password: string
): Promise<string> {
  const { data: listData, error: listErr } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });
  if (listErr) throw listErr;

  const existing = listData.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (existing) {
    return existing.id;
  }

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (createErr || !created.user) {
    throw createErr ?? new Error(`Failed to create auth user for ${email}`);
  }
  return created.user.id;
}

async function seed() {
  if (process.env.NODE_ENV === 'production' && !process.argv.includes('--allow-production-seed')) {
    throw new Error(
      'Refusing to run demo seed script in NODE_ENV=production. Pass --allow-production-seed only if explicitly intended.'
    );
  }
  const url = requireEnv('NEXT_PUBLIC_SUPABASE_URL');
  const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  const seedPassword = process.env.SEED_DEFAULT_PASSWORD || crypto.randomBytes(16).toString('hex');

  const admin = createClient<Database>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Six fictional demo village sectors (neutral region, no real state/satellite dependency)
  const villageSeeds = [
    { name: 'Sector 1 — Kishanpur', district: 'Cluster North', state: 'Demo Region' },
    { name: 'Sector 2 — Nandgaon', district: 'Cluster North', state: 'Demo Region' },
    { name: 'Sector 3 — Suryapur', district: 'Cluster Central', state: 'Demo Region' },
    { name: 'Sector 4 — Chandanpur', district: 'Cluster East', state: 'Demo Region' },
    { name: 'Sector 5 — Devgram', district: 'Cluster South', state: 'Demo Region' },
    { name: 'Sector 6 — Rampur', district: 'Cluster West', state: 'Demo Region' },
  ];

  const villageIds: string[] = [];
  for (const v of villageSeeds) {
    const { data: existing } = await admin
      .schema('core')
      .from('villages')
      .select('id')
      .eq('name', v.name)
      .eq('district', v.district)
      .eq('state', v.state)
      .maybeSingle();

    if (existing) {
      villageIds.push(existing.id);
    } else {
      const { data: inserted, error } = await admin
        .schema('core')
        .from('villages')
        .insert(v)
        .select('id')
        .single();
      if (error) throw error;
      villageIds.push(inserted.id);
    }
  }

  const [rampurId, devipurId] = villageIds as [string, string];

  // Ensure seeded pharmacies cover both Sector 1 & Sector 2
  const primaryVillageId = rampurId;
  const secondaryVillageId = devipurId;
  void primaryVillageId;
  void secondaryVillageId;

  // 2. Medicines catalog: 5 common rural India conditions, 2-3 generic options each + Jan Aushadhi vs market INR prices
  const medicines = [
    // Type 2 Diabetes
    { generic_name: 'Metformin', strength: '500 mg', form: 'tablet', condition_tag: 'Type 2 Diabetes', unit_price_inr: 0.75, market_price_inr: 3.20, is_jan_aushadhi: true },
    { generic_name: 'Glimepiride', strength: '1 mg', form: 'tablet', condition_tag: 'Type 2 Diabetes', unit_price_inr: 0.90, market_price_inr: 4.80, is_jan_aushadhi: true },
    { generic_name: 'Metformin SR', strength: '1000 mg', form: 'tablet', condition_tag: 'Type 2 Diabetes', unit_price_inr: 1.40, market_price_inr: 6.00, is_jan_aushadhi: true },
    // Hypertension
    { generic_name: 'Amlodipine', strength: '5 mg', form: 'tablet', condition_tag: 'Hypertension', unit_price_inr: 0.55, market_price_inr: 3.50, is_jan_aushadhi: true },
    { generic_name: 'Telmisartan', strength: '40 mg', form: 'tablet', condition_tag: 'Hypertension', unit_price_inr: 1.30, market_price_inr: 8.50, is_jan_aushadhi: true },
    { generic_name: 'Losartan', strength: '50 mg', form: 'tablet', condition_tag: 'Hypertension', unit_price_inr: 1.10, market_price_inr: 6.80, is_jan_aushadhi: true },
    // Acute Fever / Pain
    { generic_name: 'Paracetamol', strength: '500 mg', form: 'tablet', condition_tag: 'Fever / Pain', unit_price_inr: 0.45, market_price_inr: 2.00, is_jan_aushadhi: true },
    { generic_name: 'Ibuprofen', strength: '400 mg', form: 'tablet', condition_tag: 'Fever / Pain', unit_price_inr: 0.70, market_price_inr: 3.10, is_jan_aushadhi: true },
    // Diarrhoea / Dehydration
    { generic_name: 'Oral Rehydration Salts', strength: '20.5 g', form: 'sachet', condition_tag: 'Diarrhoea / Dehydration', unit_price_inr: 4.50, market_price_inr: 22.00, is_jan_aushadhi: true },
    { generic_name: 'Zinc Sulfate', strength: '20 mg', form: 'tablet', condition_tag: 'Diarrhoea / Dehydration', unit_price_inr: 0.85, market_price_inr: 4.00, is_jan_aushadhi: true },
    // Bacterial Infection
    { generic_name: 'Amoxicillin', strength: '500 mg', form: 'capsule', condition_tag: 'Bacterial Infection', unit_price_inr: 2.10, market_price_inr: 9.50, is_jan_aushadhi: true },
    { generic_name: 'Azithromycin', strength: '500 mg', form: 'tablet', condition_tag: 'Bacterial Infection', unit_price_inr: 6.50, market_price_inr: 24.00, is_jan_aushadhi: true },
    { generic_name: 'Co-trimoxazole', strength: '160/800 mg', form: 'tablet', condition_tag: 'Bacterial Infection', unit_price_inr: 1.25, market_price_inr: 4.50, is_jan_aushadhi: true },
  ];

  for (const med of medicines) {
    await admin
      .schema('pharmacy')
      .from('medicines')
      .upsert(med, { onConflict: 'generic_name,strength,form' });
  }

  // 3. Village pharmacies + sample batches (including 1 near-expiry batch)
  const pharmacies = [
    { village_id: rampurId, name: 'Rampur Gram Pharmacy' },
    { village_id: devipurId, name: 'Devipur Gram Pharmacy' },
  ];
  let rampurPharmacyId: string | null = null;
  for (const ph of pharmacies) {
    const { data: existing } = await admin
      .schema('pharmacy')
      .from('pharmacies')
      .select('id')
      .eq('village_id', ph.village_id)
      .eq('name', ph.name)
      .maybeSingle();
    if (existing) {
      if (ph.village_id === rampurId) rampurPharmacyId = existing.id;
    } else {
      const { data: createdPh } = await admin
        .schema('pharmacy')
        .from('pharmacies')
        .insert(ph)
        .select('id')
        .single();
      if (ph.village_id === rampurId && createdPh) rampurPharmacyId = createdPh.id;
    }
  }

  if (rampurPharmacyId) {
    const { data: catalog } = await admin
      .schema('pharmacy')
      .from('medicines')
      .select('id, generic_name');
    const medIdByName = new Map((catalog ?? []).map((m) => [m.generic_name, m.id]));

    const in15Days = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const in180Days = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const seedBatches = [
      { generic: 'Metformin', batch_no: 'RM-MET-01', expiry_date: in180Days, quantity: 120 },
      { generic: 'Amlodipine', batch_no: 'RM-AML-01', expiry_date: in15Days, quantity: 40 },
      { generic: 'Paracetamol', batch_no: 'RM-PCM-01', expiry_date: in180Days, quantity: 200 },
      { generic: 'Oral Rehydration Salts', batch_no: 'RM-ORS-01', expiry_date: in180Days, quantity: 60 },
    ];

    for (const b of seedBatches) {
      const medId = medIdByName.get(b.generic);
      if (!medId) continue;
      const { data: existingBatch } = await admin
        .schema('pharmacy')
        .from('batches')
        .select('id')
        .eq('pharmacy_id', rampurPharmacyId)
        .eq('medicine_id', medId)
        .eq('batch_no', b.batch_no)
        .maybeSingle();
      if (!existingBatch) {
        await admin.schema('pharmacy').from('batches').insert({
          pharmacy_id: rampurPharmacyId,
          medicine_id: medId,
          batch_no: b.batch_no,
          expiry_date: b.expiry_date,
          quantity: b.quantity,
        });
      }
    }
  }

  // 4. Fictional users (all roles, completely fictional)
  const adminAuthId = await ensureAuthUser(admin, 'admin.seed@sehatsetu.example', seedPassword);
  const { data: existingAdmin } = await admin
    .schema('core')
    .from('users')
    .select('id')
    .eq('auth_id', adminAuthId)
    .maybeSingle();

  let adminUserId = existingAdmin?.id;
  if (!adminUserId) {
    const { data: createdAdmin, error } = await admin
      .schema('core')
      .from('users')
      .insert({
        auth_id: adminAuthId,
        role: 'admin',
        full_name: 'Kavita Verma',
        phone: '+919000000001',
        status: 'active',
        language: 'en',
      })
      .select('id')
      .single();
    if (error) throw error;
    adminUserId = createdAdmin.id;
  }

  const staffAccounts = [
    {
      email: 'doctor.seed@sehatsetu.example',
      role: 'doctor' as const,
      fullName: 'Dr. Arvind Mishra',
      phone: '+919000000002',
      regNo: 'UPMC-44102',
      villages: [rampurId, devipurId],
      approved: true,
    },
    {
      email: 'hw.rampur.seed@sehatsetu.example',
      role: 'health_worker' as const,
      fullName: 'Sunita Devi',
      phone: '+919000000003',
      regNo: 'ASHA-BRK-104',
      villages: [rampurId],
      approved: true,
    },
    {
      email: 'hw.pending.seed@sehatsetu.example',
      role: 'health_worker' as const,
      fullName: 'Ramesh Yadav',
      phone: '+919000000004',
      regNo: 'ASHA-BRK-209',
      villages: [devipurId],
      approved: false,
    },
    {
      email: 'pharmacist.seed@sehatsetu.example',
      role: 'pharmacist' as const,
      fullName: 'Deepak Tiwari',
      phone: '+919000000005',
      regNo: 'UPPC-78211',
      villages: [rampurId],
      approved: true,
    },
  ];

  for (const s of staffAccounts) {
    const authId = await ensureAuthUser(admin, s.email, seedPassword);
    const { data: userRow } = await admin
      .schema('core')
      .from('users')
      .select('id')
      .eq('auth_id', authId)
      .maybeSingle();

    let userId = userRow?.id;
    if (!userId) {
      const { data: insertedUser, error } = await admin
        .schema('core')
        .from('users')
        .insert({
          auth_id: authId,
          role: s.role,
          full_name: s.fullName,
          phone: s.phone,
          status: s.approved ? 'active' : 'pending',
          language: 'en',
        })
        .select('id')
        .single();
      if (error) throw error;
      userId = insertedUser.id;
    }

    const { data: staffRow } = await admin
      .schema('core')
      .from('staff')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();

    if (!staffRow) {
      await admin.schema('core').from('staff').insert({
        user_id: userId,
        village_ids: s.villages,
        registration_no: s.regNo,
        verified_at: s.approved ? new Date().toISOString() : null,
        verified_by: s.approved ? adminUserId : null,
      });
    }
  }

  // Fictional patients in separate villages for cross-village isolation checks
  const patients = [
    {
      email: 'patient.rampur.seed@sehatsetu.example',
      fullName: 'Meera Kumari',
      phone: '+919000000011',
      villageId: rampurId,
      dob: '1978-04-12',
      sex: 'female' as const,
    },
    {
      email: 'patient.devipur.seed@sehatsetu.example',
      fullName: 'Harish Chandra',
      phone: '+919000000012',
      villageId: devipurId,
      dob: '1969-11-03',
      sex: 'male' as const,
    },
  ];

  for (const p of patients) {
    const authId = await ensureAuthUser(admin, p.email, seedPassword);
    const { data: userRow } = await admin
      .schema('core')
      .from('users')
      .select('id')
      .eq('auth_id', authId)
      .maybeSingle();

    let userId = userRow?.id;
    if (!userId) {
      const { data: insertedUser, error } = await admin
        .schema('core')
        .from('users')
        .insert({
          auth_id: authId,
          role: 'patient',
          full_name: p.fullName,
          phone: p.phone,
          status: 'active',
          language: 'hi',
        })
        .select('id')
        .single();
      if (error) throw error;
      userId = insertedUser.id;
    }

    const { data: patientRow } = await admin
      .schema('core')
      .from('patients')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();

    if (!patientRow) {
      await admin.schema('core').from('patients').insert({
        user_id: userId,
        village_id: p.villageId,
        full_name: p.fullName,
        phone: p.phone,
        dob: p.dob,
        sex: p.sex,
      });
    }
  }

  // 5. Global deterministic thresholds (demo default, pending clinician review)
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

  console.info('SehatSetu fictional seed complete.');
  if (!process.env.SEED_DEFAULT_PASSWORD) {
    console.info(`Generated seed password (change after first login): ${seedPassword}`);
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
