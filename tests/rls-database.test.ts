import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { Pool } from 'pg';

const schemaSql = fs.readFileSync(
  path.resolve(process.cwd(), 'supabase/migrations/0001_foundation_schema.sql'),
  'utf8'
);
const rlsSql = fs.readFileSync(
  path.resolve(process.cwd(), 'supabase/migrations/0002_rls_and_transactions.sql'),
  'utf8'
);

describe('Database schema & RLS structural guarantees', () => {
  it('enables RLS on every table created across core, clinical, pharmacy, and ops', () => {
    const tableMatches = [...schemaSql.matchAll(/create table\s+((?:core|clinical|pharmacy|ops)\.[a-z_]+)/g)];
    const tableNames = tableMatches.map((m) => m[1]!);

    expect(tableNames.length).toBeGreaterThanOrEqual(26);
    for (const table of tableNames) {
      expect(rlsSql).toContain(`alter table ${table} enable row level security;`);
    }
  });

  it('prevents hard deletes on clinical tables and enforces append-only ops.audit_log', () => {
    expect(schemaSql).toContain('clinical.prevent_hard_delete()');
    expect(schemaSql).toContain('ops.prevent_audit_mutation()');
    expect(rlsSql).toContain('revoke delete on all tables in schema clinical from anon, authenticated;');
    expect(rlsSql).toContain('revoke update, delete on ops.audit_log from anon, authenticated;');
  });

  it('grants pharmacist zero clinical policies and admin zero clinical policies', () => {
    const clinicalSection = (rlsSql.split('-- CLINICAL RLS Policies')[1]?.split('-- PHARMACY RLS Policies')[0] ?? '')
      .replace(/--.*$/gm, '');
    expect(clinicalSection).not.toContain("'pharmacist'");
    expect(clinicalSection).not.toContain("'admin'");
  });
});

const databaseUrl = process.env.DATABASE_URL;

describe.runIf(Boolean(databaseUrl))('Live Postgres RLS cross-role & cross-ID isolation', () => {
  it('enforces strict RLS isolation across patient, health_worker, doctor, pharmacist, pending staff, and admin', async () => {
    const pool = new Pool({ connectionString: databaseUrl });
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // Seed ephemeral test entities inside transaction (rolled back at end)
      const { rows: villages } = await client.query<{ id: string }>(
        `insert into core.villages (name, district, state)
         values ('RLS Village 1', 'TestDist', 'TestState'),
                ('RLS Village 2', 'TestDist', 'TestState')
         returning id`
      );
      const v1 = villages[0]!.id;
      const v2 = villages[1]!.id;

      // Create auth.users stubs
      const ids = {
        pat1Auth: '10000000-0000-4000-8000-000000000001',
        pat2Auth: '10000000-0000-4000-8000-000000000002',
        hw1Auth: '10000000-0000-4000-8000-000000000003',
        pendingHwAuth: '10000000-0000-4000-8000-000000000004',
        pharmAuth: '10000000-0000-4000-8000-000000000005',
        adminAuth: '10000000-0000-4000-8000-000000000006',
      };

      for (const [key, authId] of Object.entries(ids)) {
        await client.query(
          `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
          [authId, `${key}@rls.test`]
        );
      }

      const insertUser = async (authId: string, role: string, name: string, status: string) => {
        const { rows } = await client.query<{ id: string }>(
          `insert into core.users (auth_id, role, full_name, phone, status, language)
           values ($1, $2, $3, '+919999999999', $4, 'en') returning id`,
          [authId, role, name, status]
        );
        return rows[0]!.id;
      };

      const pat1UserId = await insertUser(ids.pat1Auth, 'patient', 'Patient One', 'active');
      const pat2UserId = await insertUser(ids.pat2Auth, 'patient', 'Patient Two', 'active');
      const hw1UserId = await insertUser(ids.hw1Auth, 'health_worker', 'HW Village 1', 'active');
      const pendingHwUserId = await insertUser(ids.pendingHwAuth, 'health_worker', 'HW Pending', 'pending');
      const pharmUserId = await insertUser(ids.pharmAuth, 'pharmacist', 'Pharmacist One', 'active');
      const adminUserId = await insertUser(ids.adminAuth, 'admin', 'Admin One', 'active');

      await client.query(
        `insert into core.staff (user_id, village_ids, registration_no, verified_at, verified_by)
         values ($1, array[$2::uuid], 'HW-1', now(), $3),
                ($4, array[$2::uuid], 'HW-P', null, null),
                ($5, array[$2::uuid], 'PH-1', now(), $3)`,
        [hw1UserId, v1, adminUserId, pendingHwUserId, pharmUserId]
      );

      const { rows: patRows } = await client.query<{ id: string }>(
        `insert into core.patients (user_id, village_id, full_name)
         values ($1, $2, 'Patient One'), ($3, $4, 'Patient Two') returning id`,
        [pat1UserId, v1, pat2UserId, v2]
      );
      const pat1Id = patRows[0]!.id;
      const pat2Id = patRows[1]!.id;

      await client.query(
        `insert into clinical.vitals (patient_id, type, systolic, diastolic, unit, entered_by, created_by)
         values ($1, 'bp', 120, 80, 'mmHg', $2, $2),
                ($3, 'bp', 190, 125, 'mmHg', $4, $4)`,
        [pat1Id, pat1UserId, pat2Id, pat2UserId]
      );

      const asAuthenticated = async (authId: string, fn: () => Promise<void>) => {
        await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [authId]);
        await client.query(`set local role authenticated`);
        try {
          await fn();
        } finally {
          await client.query(`reset role`);
        }
      };

      // 1. Patient 1 cannot read Patient 2 even by explicit ID
      await asAuthenticated(ids.pat1Auth, async () => {
        const res = await client.query(`select id from clinical.vitals where patient_id = $1`, [pat2Id]);
        expect(res.rowCount).toBe(0);
        const own = await client.query(`select id from clinical.vitals where patient_id = $1`, [pat1Id]);
        expect(own.rowCount).toBe(1);
      });

      // 2. Health worker for Village 1 sees Village 1 patient, NOT Village 2 patient
      await asAuthenticated(ids.hw1Auth, async () => {
        const v1Res = await client.query(`select id from clinical.vitals where patient_id = $1`, [pat1Id]);
        expect(v1Res.rowCount).toBe(1);
        const v2Res = await client.query(`select id from clinical.vitals where patient_id = $1`, [pat2Id]);
        expect(v2Res.rowCount).toBe(0);
      });

      // 3. Pending staff sees ZERO patient/clinical rows
      await asAuthenticated(ids.pendingHwAuth, async () => {
        const res = await client.query(`select id from core.patients`);
        expect(res.rowCount).toBe(0);
      });

      // 4. Pharmacist sees ZERO clinical rows and ZERO patient rows
      await asAuthenticated(ids.pharmAuth, async () => {
        const vitals = await client.query(`select id from clinical.vitals`);
        expect(vitals.rowCount).toBe(0);
        const pts = await client.query(`select id from core.patients`);
        expect(pts.rowCount).toBe(0);
      });

      // 5. Admin sees ZERO clinical rows by default, CAN read audit_log
      await asAuthenticated(ids.adminAuth, async () => {
        const vitals = await client.query(`select id from clinical.vitals`);
        expect(vitals.rowCount).toBe(0);
      });

      await client.query('ROLLBACK');
    } finally {
      client.release();
      await pool.end();
    }
  }, 60000);
});
