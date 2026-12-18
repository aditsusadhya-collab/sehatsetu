import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { detectMimeFromBytes, sha256Hex } from '@/lib/files';
import { generateRevocableQrToken, hashQrToken } from '@/lib/qr';
import {
  extractDocumentWithVision,
  getProviderCapabilities,
  MalformedModelOutputError,
  UnsupportedProviderFileError,
} from '@/lib/ai';

// Stateful in-memory store for end-to-end Phase 2 gate verification
const state = {
  actor: {
    authId: 'auth-pat-1',
    userId: 'user-pat-1',
    role: 'patient' as 'patient' | 'health_worker' | 'doctor',
    status: 'active' as const,
    fullName: 'Meera Kumari',
    language: 'hi' as const,
    villageIds: ['11111111-1111-4111-8111-111111111111'],
    staffVerifiedAt: null as string | null,
    aal: 'aal2' as const,
  },
  patient: {
    id: '22222222-2222-4222-8222-222222222222',
    user_id: 'user-pat-1',
    village_id: '11111111-1111-4111-8111-111111111111',
    full_name: 'Meera Kumari',
    phone: '+919000000011',
    dob: '1978-04-12',
    sex: 'female' as const,
    blood_group: 'B+' as const,
    emergency_contact: null,
    qr_token_hash: null as string | null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  },
  consents: new Set<string>(['record_upload', 'ai_ocr']),
  documents: [] as Array<Record<string, unknown>>,
  extractions: [] as Array<Record<string, unknown>>,
  conditions: [] as Array<Record<string, unknown>>,
  allergies: [] as Array<Record<string, unknown>>,
  outbox: [] as Array<Record<string, unknown>>,
  storageObjects: new Map<string, Uint8Array>(),
  auditLog: [] as Array<Record<string, unknown>>,
};

vi.mock('@/lib/auth', () => ({
  authenticateRequest: vi.fn(async () => ({ ok: true, actor: state.actor })),
  hasAllowedRole: vi.fn((actor: { role: string }, roles: string[]) => roles.includes(actor.role)),
  checkIdempotency: vi.fn(async () => null),
  storeIdempotency: vi.fn(async () => undefined),
}));

vi.mock('@/lib/audit', () => ({
  writeAuditLog: vi.fn(async (entry: Record<string, unknown>) => {
    state.auditLog.push(entry);
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: vi.fn(() => ({
    storage: {
      from: () => ({
        createSignedUploadUrl: async (path: string) => ({
          data: { signedUrl: `https://storage.local/upload/${path}`, token: 'tok' },
          error: null,
        }),
        createSignedUrl: async (path: string) => ({
          data: { signedUrl: `https://storage.local/view/${path}` },
          error: null,
        }),
        download: async (path: string) => {
          const bytes = state.storageObjects.get(path);
          if (!bytes) return { data: null, error: { message: 'Not found' } };
          return {
            data: { arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) },
            error: null,
          };
        },
        remove: async (paths: string[]) => {
          for (const p of paths) state.storageObjects.delete(p);
          return { data: [], error: null };
        },
      }),
    },
    schema: (schemaName: string) => ({
      rpc: async (fnName: string, args: Record<string, unknown>) => {
        if (fnName === 'confirm_document_upload') {
          const doc = state.documents.find((d) => d.id === args.p_document_id);
          if (!doc) return { data: null, error: { code: 'P0002' } };
          doc.status = 'uploaded';
          doc.sha256 = args.p_sha256;
          doc.mime = args.p_mime;
          doc.size_bytes = args.p_size_bytes;
          let outboxId: string | null = null;
          if (args.p_enqueue_ocr) {
            outboxId = '44444444-4444-4444-8444-444444444444';
            state.outbox.push({
              id: outboxId,
              event_type: 'ocr.extract',
              payload: { document_id: doc.id, patient_id: doc.patient_id },
              idempotency_key: `ocr.extract:${doc.id}`,
              attempts: 0,
              status: 'pending',
              run_after: new Date(Date.now() - 1000).toISOString(),
            });
          }
          return {
            data: [
              {
                document_id: doc.id,
                patient_id: doc.patient_id,
                status: 'uploaded',
                outbox_id: outboxId,
              },
            ],
            error: null,
          };
        }
        if (fnName === 'review_extraction') {
          const ext = state.extractions.find((e) => e.id === args.p_extraction_id);
          if (!ext) return { data: null, error: { code: 'P0002' } };
          const doc = state.documents.find((d) => d.id === ext.document_id)!;
          ext.review_status = args.p_decision;
          ext.reviewed_by = args.p_reviewer_id;
          let condCount = 0;
          let allergyCount = 0;
          if (args.p_decision === 'verified') {
            for (const c of (args.p_conditions as Array<{ name: string; code?: string; status?: string }>) ?? []) {
              state.conditions.push({
                id: '55555555-5555-4555-8555-555555555555',
                patient_id: doc.patient_id,
                name: c.name,
                code: c.code ?? null,
                status: c.status ?? 'active',
                source: 'ocr_verified',
                verified_by: args.p_reviewer_id,
                created_at: '2026-12-09T10:05:00Z',
              });
              condCount += 1;
            }
            for (const a of (args.p_allergies as Array<{ substance: string; severity?: string }>) ?? []) {
              state.allergies.push({
                id: '66666666-6666-4666-8666-666666666666',
                patient_id: doc.patient_id,
                substance: a.substance,
                severity: a.severity ?? 'moderate',
                verified_by: args.p_reviewer_id,
                created_at: '2026-12-09T10:05:00Z',
              });
              allergyCount += 1;
            }
          }
          return {
            data: [
              {
                extraction_id: ext.id,
                document_id: ext.document_id,
                patient_id: doc.patient_id,
                review_status: args.p_decision,
                conditions_added: condCount,
                allergies_added: allergyCount,
              },
            ],
            error: null,
          };
        }
        if (fnName === 'mark_orphan_pending_documents') {
          return { data: [], error: null };
        }
        return { data: null, error: null };
      },
      from: (table: string) => {
        const filters: Array<(row: Record<string, unknown>) => boolean> = [];
        const applyFilters = (rows: Array<Record<string, unknown>>) =>
          rows.filter((r) => filters.every((fn) => fn(r)));

        const builder = {
          select: () => builder,
          eq: (col: string, val: unknown) => {
            filters.push((r) => r[col] === val);
            return builder;
          },
          neq: (col: string, val: unknown) => {
            filters.push((r) => r[col] !== val);
            return builder;
          },
          in: (col: string, vals: unknown[]) => {
            filters.push((r) => vals.includes(r[col]));
            return builder;
          },
          is: (col: string, val: unknown) => {
            filters.push((r) => (r[col] ?? null) === val);
            return builder;
          },
          lte: () => builder,
          order: () => builder,
          limit: () => builder,
          range: () => builder,
          then: (resolve: (res: { data: unknown; count: number; error: null }) => void) => {
            const filtered = applyFilters(getTableRows(schemaName, table));
            resolve({ data: filtered, count: filtered.length, error: null });
          },
          maybeSingle: async () => {
            const rows = applyFilters(getTableRows(schemaName, table));
            return { data: rows[0] ?? null, error: null };
          },
          insert: (row: Record<string, unknown>) => {
            const target = getTableRows(schemaName, table);
            const created = {
              id: row.id ?? '33333333-3333-4333-8333-333333333333',
              created_at: '2026-12-09T10:00:00Z',
              deleted_at: null,
              ...row,
            };
            target.push(created);
            return { error: null };
          },
          update: (patch: Record<string, unknown>) => {
            const innerFilters: Array<(row: Record<string, unknown>) => boolean> = [];
            const upd = {
              eq: (col: string, val: unknown) => {
                innerFilters.push((r) => r[col] === val);
                return upd;
              },
              then: (resolve: (res: { error: null }) => void) => {
                const target = getTableRows(schemaName, table);
                for (const r of target) {
                  if (innerFilters.every((fn) => fn(r))) Object.assign(r, patch);
                }
                resolve({ error: null });
              },
            };
            return upd;
          },
        };
        return builder;
      },
    }),
  })),
}));

function getTableRows(schema: string, table: string): Array<Record<string, unknown>> {
  if (schema === 'core' && table === 'patients') return [state.patient];
  if (schema === 'core' && table === 'consents') {
    return [...state.consents].map((purpose) => ({
      id: `consent-${purpose}`,
      patient_id: state.patient.id,
      purpose,
      revoked_at: null,
    }));
  }
  if (schema === 'clinical' && table === 'documents') return state.documents;
  if (schema === 'clinical' && table === 'extractions') return state.extractions;
  if (schema === 'clinical' && table === 'conditions') return state.conditions;
  if (schema === 'clinical' && table === 'allergies') return state.allergies;
  if (schema === 'ops' && table === 'outbox') return state.outbox;
  return [];
}

import { POST as createUploadUrl } from '@/app/api/v1/documents/upload-url/route';
import { POST as confirmUpload } from '@/app/api/v1/documents/[id]/confirm/route';
import { GET as getPendingExtractions } from '@/app/api/v1/extractions/pending/route';
import { PATCH as reviewExtraction } from '@/app/api/v1/extractions/[id]/review/route';
import { GET as getTimeline } from '@/app/api/v1/patients/[id]/timeline/route';
import { POST as issuePatientQr } from '@/app/api/v1/patients/[id]/qr/route';
import { POST as resolveQr } from '@/app/api/v1/qr/resolve/route';
import { processOutboxBatch } from '@/lib/outbox';

describe('QR token & file signature security', () => {
  it('generates opaque revocable QR tokens without PII and hashes deterministically', () => {
    const t1 = generateRevocableQrToken();
    const t2 = generateRevocableQrToken();
    expect(t1).not.toBe(t2);
    expect(t1.startsWith('ssqr_')).toBe(true);
    expect(hashQrToken(t1)).toHaveLength(64);
    expect(hashQrToken(t1)).not.toBe(hashQrToken(t2));
  });

  it('verifies magic bytes and rejects spoofed files', () => {
    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
    expect(detectMimeFromBytes(validPng)).toBe('image/png');

    const validJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(detectMimeFromBytes(validJpeg)).toBe('image/jpeg');

    const validPdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 0, 0, 0]);
    expect(detectMimeFromBytes(validPdf)).toBe('application/pdf');

    const fakeJpg = new TextEncoder().encode('<script>alert("xss")</script>');
    expect(detectMimeFromBytes(fakeJpg)).toBeNull();
    expect(sha256Hex(validPng)).toHaveLength(64);
  });
});

describe('AI OCR adapter validation', () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
    process.env.LLM_PROVIDER = 'openai';
    process.env.LLM_MODEL = 'gpt-4o-mini';
    process.env.LLM_API_KEY = 'test-key';
  });

  it('parses valid structured OCR output and rejects invalid/out-of-schema LLM output', async () => {
    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
    const validFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  rawText: 'Rx Tab Metformin 500mg BD. Dx: Type 2 Diabetes',
                  overallConfidence: 0.92,
                  unreadableSections: [],
                  medicines: [
                    { name: 'Metformin', dose: '500mg', frequency: 'BD', duration: '30d', confidence: 0.95 },
                  ],
                  doses: ['500mg BD'],
                  diagnoses: [{ name: 'Type 2 Diabetes', code: 'E11', confidence: 0.9 }],
                  allergies: [],
                  readings: [],
                  dates: [],
                }),
              },
            },
          ],
        }),
        { status: 200 }
      )
    ) as unknown as typeof fetch;

    const parsed = await extractDocumentWithVision({
      bytes: validPng,
      mime: 'image/png',
      fetchImpl: validFetch,
    });
    expect(parsed.diagnoses[0]?.name).toBe('Type 2 Diabetes');

    const invalidFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ rawText: 'ok', overallConfidence: 5 }) } }],
        }),
        { status: 200 }
      )
    ) as unknown as typeof fetch;

    await expect(
      extractDocumentWithVision({ bytes: validPng, mime: 'image/png', fetchImpl: invalidFetch })
    ).rejects.toThrow();
  });

  it('exposes supportsPdf capabilities and refuses OpenAI + PDF explicitly without calling fetch', async () => {
    expect(getProviderCapabilities('gemini')).toEqual({ provider: 'gemini', supportsPdf: true });
    expect(getProviderCapabilities('openai')).toEqual({ provider: 'openai', supportsPdf: false });

    const pdfFixture = new Uint8Array(
      fs.readFileSync(path.resolve(process.cwd(), 'tests/fixtures/fictional-rx.pdf'))
    );
    expect(detectMimeFromBytes(pdfFixture)).toBe('application/pdf');

    const spyFetch = vi.fn() as unknown as typeof fetch;
    process.env.LLM_PROVIDER = 'openai';
    process.env.LLM_MODEL = 'gpt-4o-mini';

    await expect(
      extractDocumentWithVision({ bytes: pdfFixture, mime: 'application/pdf', fetchImpl: spyFetch })
    ).rejects.toThrow(UnsupportedProviderFileError);
    await expect(
      extractDocumentWithVision({ bytes: pdfFixture, mime: 'application/pdf', fetchImpl: spyFetch })
    ).rejects.toThrow(/Unsupported file for this provider/i);
    expect(spyFetch).not.toHaveBeenCalled();
  });

  it('sends inlineData PDF part for Gemini + PDF using the fictional PDF fixture', async () => {
    const pdfFixture = new Uint8Array(
      fs.readFileSync(path.resolve(process.cwd(), 'tests/fixtures/fictional-rx.pdf'))
    );
    process.env.LLM_PROVIDER = 'gemini';
    process.env.LLM_MODEL = 'gemini-2.0-flash';
    process.env.LLM_API_KEY = 'test-gemini-key';

    let capturedBody: Record<string, unknown> | null = null;
    const geminiFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      rawText: 'Dx: Hypertension, Type 2 Diabetes. Tab Amlodipine 5mg OD, Metformin 500mg BD. Allergy: Penicillin',
                      overallConfidence: 0.9,
                      unreadableSections: [],
                      medicines: [
                        { name: 'Amlodipine', dose: '5mg', frequency: 'OD', duration: null, confidence: 0.9 },
                      ],
                      doses: ['5mg OD'],
                      diagnoses: [{ name: 'Hypertension', code: 'I10', confidence: 0.9 }],
                      allergies: [{ substance: 'Penicillin', severity: 'severe', confidence: 0.9 }],
                      readings: [],
                      dates: [],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const extracted = await extractDocumentWithVision({
      bytes: pdfFixture,
      mime: 'application/pdf',
      fetchImpl: geminiFetch,
    });

    expect(extracted.medicines[0]?.name).toBe('Amlodipine');
    expect(extracted.allergies[0]?.substance).toBe('Penicillin');
    const contents = (capturedBody as { contents?: Array<{ parts?: Array<Record<string, unknown>> }> } | null)
      ?.contents;
    const inlinePart = contents?.[0]?.parts?.find((p) => 'inlineData' in p) as
      | { inlineData?: { mimeType?: string; data?: string } }
      | undefined;
    expect(inlinePart?.inlineData?.mimeType).toBe('application/pdf');
    expect(inlinePart?.inlineData?.data).toBe(Buffer.from(pdfFixture).toString('base64'));
  });

  it('rejects non-JSON / array / malformed model output cleanly', async () => {
    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
    process.env.LLM_PROVIDER = 'openai';
    process.env.LLM_MODEL = 'gpt-4o-mini';

    const proseFetch = vi.fn(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: 'not valid json' } }] }), {
        status: 200,
      })
    ) as unknown as typeof fetch;

    await expect(
      extractDocumentWithVision({ bytes: validPng, mime: 'image/png', fetchImpl: proseFetch })
    ).rejects.toThrow(MalformedModelOutputError);

    const arrayFetch = vi.fn(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: '[]' } }] }), { status: 200 })
    ) as unknown as typeof fetch;

    await expect(
      extractDocumentWithVision({ bytes: validPng, mime: 'image/png', fetchImpl: arrayFetch })
    ).rejects.toThrow(MalformedModelOutputError);
  });
});

describe('Phase 2 Gate: photo upload -> OCR -> review -> verified timeline entry', () => {
  beforeEach(() => {
    state.documents.length = 0;
    state.extractions.length = 0;
    state.conditions.length = 0;
    state.allergies.length = 0;
    state.outbox.length = 0;
    state.storageObjects.clear();
    state.auditLog.length = 0;
    state.consents = new Set(['record_upload', 'ai_ocr']);
    state.actor = {
      authId: 'auth-pat-1',
      userId: 'user-pat-1',
      role: 'patient',
      status: 'active',
      fullName: 'Meera Kumari',
      language: 'hi',
      villageIds: ['11111111-1111-4111-8111-111111111111'],
      staffVerifiedAt: null,
      aal: 'aal2',
    };
    delete process.env.LLM_API_KEY;
  });

  it('blocks upload when record_upload consent is missing', async () => {
    state.consents.clear();
    const res = await createUploadUrl(
      new Request('http://localhost:3000/api/v1/documents/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: state.patient.id,
          fileName: 'rx.png',
          declaredMime: 'image/png',
          sizeBytes: 128,
        }),
      })
    );
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.code).toBe('CONSENT_REQUIRED');
  });

  it('completes photo upload -> unverified OCR -> clinician verification -> verified timeline entry', async () => {
    // 1. Patient requests signed upload URL
    const initRes = await createUploadUrl(
      new Request('http://localhost:3000/api/v1/documents/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: state.patient.id,
          fileName: 'old-rx.png',
          declaredMime: 'image/png',
          sizeBytes: 16,
        }),
      })
    );
    expect(initRes.status).toBe(201);
    const initJson = await initRes.json();

    // 2. Simulate upload to private bucket with valid PNG magic bytes
    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    state.storageObjects.set(initJson.storagePath, validPng);

    // 3. Confirm upload (server verifies magic bytes + enqueues ocr.extract in outbox)
    const confirmRes = await confirmUpload(
      new Request(`http://localhost:3000/api/v1/documents/${initJson.documentId}/confirm`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: initJson.documentId }) }
    );
    expect(confirmRes.status).toBe(200);
    const confirmJson = await confirmRes.json();
    expect(confirmJson.ocrEnqueued).toBe(true);
    expect(state.outbox).toHaveLength(1);

    // 4. Process outbox with mocked vision AI response
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
    process.env.LLM_PROVIDER = 'openai';
    process.env.LLM_MODEL = 'gpt-4o-mini';
    process.env.LLM_API_KEY = 'test-key';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    rawText: 'Hypertension. Amlodipine 5mg OD. Allergy: Penicillin',
                    overallConfidence: 0.91,
                    unreadableSections: [],
                    medicines: [
                      { name: 'Amlodipine', dose: '5mg', frequency: 'OD', duration: null, confidence: 0.9 },
                    ],
                    doses: ['5mg OD'],
                    diagnoses: [{ name: 'Hypertension', code: 'I10', confidence: 0.91 }],
                    allergies: [{ substance: 'Penicillin', severity: 'severe', confidence: 0.88 }],
                    readings: [],
                    dates: [],
                  }),
                },
              },
            ],
          }),
          { status: 200 }
        )
      )
    );

    const outboxResult = await processOutboxBatch(5);
    vi.unstubAllGlobals();
    expect(outboxResult.succeeded).toBe(1);
    expect(state.extractions).toHaveLength(1);
    expect(state.extractions[0]!.review_status).toBe('unverified');

    // Before clinician review: timeline shows document as unverified, NO verified conditions yet
    const preTimelineRes = await getTimeline(
      new Request(`http://localhost:3000/api/v1/patients/${state.patient.id}/timeline`),
      { params: Promise.resolve({ id: state.patient.id }) }
    );
    const preTimeline = await preTimelineRes.json();
    expect(preTimeline.items.some((i: { kind: string; verified: boolean }) => i.kind === 'document' && !i.verified)).toBe(true);
    expect(state.conditions).toHaveLength(0);

    // 5. Health worker from assigned village reviews and confirms extraction
    state.actor = {
      authId: 'auth-hw-1',
      userId: 'user-hw-1',
      role: 'health_worker',
      status: 'active',
      fullName: 'Sunita Devi',
      language: 'hi',
      villageIds: ['11111111-1111-4111-8111-111111111111'],
      staffVerifiedAt: '2026-12-01T00:00:00Z',
      aal: 'aal2',
    };

    const extractionId = state.extractions[0]!.id as string;
    const reviewRes = await reviewExtraction(
      new Request(`http://localhost:3000/api/v1/extractions/${extractionId}/review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision: 'verified',
          conditions: [{ name: 'Hypertension', code: 'I10', status: 'active' }],
          allergies: [{ substance: 'Penicillin', severity: 'severe' }],
        }),
      }),
      { params: Promise.resolve({ id: extractionId }) }
    );
    expect(reviewRes.status).toBe(200);
    const reviewJson = await reviewRes.json();
    expect(reviewJson.reviewStatus).toBe('verified');
    expect(reviewJson.conditionsAdded).toBe(1);
    expect(reviewJson.allergiesAdded).toBe(1);

    // 6. Patient timeline now contains verified condition & allergy entries!
    const postTimelineRes = await getTimeline(
      new Request(`http://localhost:3000/api/v1/patients/${state.patient.id}/timeline`),
      { params: Promise.resolve({ id: state.patient.id }) }
    );
    expect(postTimelineRes.status).toBe(200);
    const postTimeline = await postTimelineRes.json();
    expect(
      postTimeline.items.some(
        (i: { kind: string; title: string; verified: boolean }) =>
          i.kind === 'condition' && i.title === 'Hypertension' && i.verified === true
      )
    ).toBe(true);
    expect(
      postTimeline.items.some(
        (i: { kind: string; title: string; verified: boolean }) =>
          i.kind === 'allergy' && i.title.includes('Penicillin') && i.verified === true
      )
    ).toBe(true);

    // 7. Health worker from a different village is blocked (403 FORBIDDEN_VILLAGE)
    state.actor.villageIds = ['99999999-9999-4999-8999-999999999999'];
    const crossVillageRes = await getTimeline(
      new Request(`http://localhost:3000/api/v1/patients/${state.patient.id}/timeline`),
      { params: Promise.resolve({ id: state.patient.id }) }
    );
    expect(crossVillageRes.status).toBe(403);
  });

  it('marks OpenAI + PDF upload as failed without creating any unverified extraction fields', async () => {
    const pdfFixture = new Uint8Array(
      fs.readFileSync(path.resolve(process.cwd(), 'tests/fixtures/fictional-rx.pdf'))
    );
    const initRes = await createUploadUrl(
      new Request('http://localhost:3000/api/v1/documents/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: state.patient.id,
          fileName: 'rx.pdf',
          declaredMime: 'application/pdf',
          sizeBytes: pdfFixture.byteLength,
        }),
      })
    );
    expect(initRes.status).toBe(201);
    const initJson = await initRes.json();
    state.storageObjects.set(initJson.storagePath, pdfFixture);

    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
    process.env.LLM_PROVIDER = 'openai';
    process.env.LLM_MODEL = 'gpt-4o-mini';
    process.env.LLM_API_KEY = 'test-key';

    const spyFetch = vi.fn() as unknown as typeof fetch;
    vi.stubGlobal('fetch', spyFetch);
    const confirmRes = await confirmUpload(
      new Request(`http://localhost:3000/api/v1/documents/${initJson.documentId}/confirm`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: initJson.documentId }) }
    );
    vi.unstubAllGlobals();

    expect(confirmRes.status).toBe(200);
    const confirmJson = await confirmRes.json();
    expect(confirmJson.ocrFailed).toBe(true);
    expect(state.documents[0]?.status).toBe('failed');
    expect(state.extractions).toHaveLength(0);
    expect(state.outbox[0]?.status).toBe('dead_letter');
    expect(String(state.outbox[0]?.last_error ?? '')).toMatch(/Unsupported file for this provider/i);
    expect(spyFetch).not.toHaveBeenCalled();

    // Health worker review queue exposes failed document guidance
    state.actor = {
      authId: 'auth-hw-1',
      userId: 'user-hw-1',
      role: 'health_worker',
      status: 'active',
      fullName: 'Sunita Devi',
      language: 'hi',
      villageIds: ['11111111-1111-4111-8111-111111111111'],
      staffVerifiedAt: '2026-12-01T00:00:00Z',
      aal: 'aal2',
    };
    const pendingRes = await getPendingExtractions(
      new Request('http://localhost:3000/api/v1/extractions/pending?limit=25')
    );
    expect(pendingRes.status).toBe(200);
    const pendingJson = await pendingRes.json();
    expect(pendingJson.items).toHaveLength(0);
    expect(pendingJson.failedDocuments).toHaveLength(1);
    expect(pendingJson.failedDocuments[0]?.failureReason).toMatch(/Unsupported file for this provider/i);
  });

  it('saves zero extraction fields when model returns malformed JSON during outbox OCR', async () => {
    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const initRes = await createUploadUrl(
      new Request('http://localhost:3000/api/v1/documents/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: state.patient.id,
          fileName: 'bad-ocr.png',
          declaredMime: 'image/png',
          sizeBytes: validPng.byteLength,
        }),
      })
    );
    const initJson = await initRes.json();
    state.storageObjects.set(initJson.storagePath, validPng);

    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
    process.env.LLM_PROVIDER = 'openai';
    process.env.LLM_MODEL = 'gpt-4o-mini';
    process.env.LLM_API_KEY = 'test-key';

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: 'garbled {not json' } }] }), {
          status: 200,
        })
      )
    );
    const confirmRes = await confirmUpload(
      new Request(`http://localhost:3000/api/v1/documents/${initJson.documentId}/confirm`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: initJson.documentId }) }
    );
    vi.unstubAllGlobals();

    expect(confirmRes.status).toBe(200);
    const confirmJson = await confirmRes.json();
    expect(confirmJson.ocrFailed).toBe(true);
    expect(state.documents[0]?.status).toBe('failed');
    expect(state.extractions).toHaveLength(0);
  });

  it('revoking/rotating QR invalidates the old token and writes audit rows on every resolve (T13)', async () => {
    state.patient.qr_token_hash = null;
    state.auditLog = [];
    state.actor.role = 'patient';
    state.actor.userId = 'user-pat-1';

    const issueRes1 = await issuePatientQr(
      new Request(`http://localhost:3000/api/v1/patients/${state.patient.id}/qr`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: state.patient.id }) }
    );
    expect(issueRes1.status).toBe(200);
    const { token: firstToken } = (await issueRes1.json()) as { token: string };

    // Doctor resolves first token
    state.actor.role = 'doctor';
    state.actor.userId = 'user-doc-1';
    const resolveOk = await resolveQr(
      new Request('http://localhost:3000/api/v1/qr/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: firstToken }),
      })
    );
    expect(resolveOk.status).toBe(200);
    expect(state.auditLog.some((a) => a.action === 'patient.qr_resolved')).toBe(true);

    // Patient revokes / makes a new QR
    state.actor.role = 'patient';
    state.actor.userId = 'user-pat-1';
    const issueRes2 = await issuePatientQr(
      new Request(`http://localhost:3000/api/v1/patients/${state.patient.id}/qr`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: state.patient.id }) }
    );
    expect(issueRes2.status).toBe(200);
    const { token: secondToken } = (await issueRes2.json()) as { token: string };
    expect(secondToken).not.toBe(firstToken);

    // Old token fails and still records an audit log entry
    state.actor.role = 'doctor';
    state.actor.userId = 'user-doc-1';
    const resolveRevoked = await resolveQr(
      new Request('http://localhost:3000/api/v1/qr/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: firstToken }),
      })
    );
    expect(resolveRevoked.status).toBe(404);
    expect(state.auditLog.some((a) => a.action === 'patient.qr_resolve_rejected')).toBe(true);

    // New token resolves cleanly
    const resolveNew = await resolveQr(
      new Request('http://localhost:3000/api/v1/qr/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: secondToken }),
      })
    );
    expect(resolveNew.status).toBe(200);
  });
});
