import { z } from 'zod';

export const userRoleSchema = z.enum(['patient', 'health_worker', 'doctor', 'pharmacist', 'admin']);
export const selfRegisterRoleSchema = z.enum(['patient', 'health_worker', 'doctor', 'pharmacist']);
export const userStatusSchema = z.enum(['pending', 'active', 'suspended']);
export const languageSchema = z.enum(['en', 'hi']);
export const sexSchema = z.enum(['female', 'male', 'other']);
export const bloodGroupSchema = z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown']);
export const consentPurposeSchema = z.enum([
  'record_upload',
  'ai_ocr',
  'ai_checkin_summary',
  'care_sharing',
]);

export const apiErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  requestId: z.string().min(1),
});

export type ApiError = z.infer<typeof apiErrorSchema>;

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export function paginatedResponseSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    items: z.array(itemSchema),
    page: z.number().int().min(1),
    limit: z.number().int().min(1),
    total: z.number().int().min(0),
  });
}

export const registerSchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128)
      .regex(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/,
        'Password must include uppercase, lowercase, and a number'
      ),
    role: selfRegisterRoleSchema,
    fullName: z.string().trim().min(2).max(120),
    phone: z.string().trim().regex(/^[0-9+\-\s]{8,16}$/, 'Enter a valid phone number'),
    language: languageSchema.default('en'),
    villageId: z.string().uuid().optional(),
    dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    sex: sexSchema.optional(),
    bloodGroup: bloodGroupSchema.optional(),
    emergencyContact: z.string().trim().max(120).optional(),
    registrationNo: z.string().trim().max(80).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.role === 'patient' && !data.villageId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['villageId'],
        message: 'Village is required for patient registration',
      });
    }
    if (data.role !== 'patient' && (!data.registrationNo || data.registrationNo.length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['registrationNo'],
        message: 'Registration or license number is required for staff',
      });
    }
  });

export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

export const staffVerifySchema = z.object({
  status: userStatusSchema,
  villageIds: z.array(z.string().uuid()).max(50),
});

export type StaffVerifyInput = z.infer<typeof staffVerifySchema>;

export const staffListItemSchema = z.object({
  userId: z.string().uuid(),
  fullName: z.string(),
  phone: z.string(),
  role: z.enum(['health_worker', 'doctor', 'pharmacist']),
  status: userStatusSchema,
  registrationNo: z.string(),
  villageIds: z.array(z.string().uuid()),
  verifiedAt: z.string().nullable(),
  createdAt: z.string(),
});

export const auditLogItemSchema = z.object({
  id: z.string().uuid(),
  actorId: z.string().uuid().nullable(),
  action: z.string(),
  entity: z.string(),
  entityId: z.string().uuid().nullable(),
  ip: z.string().nullable(),
  at: z.string(),
});

export const failedJobItemSchema = z.object({
  id: z.string().uuid(),
  eventType: z.string(),
  attempts: z.number().int(),
  status: z.enum(['pending', 'processing', 'done', 'dead_letter']),
  lastError: z.string().nullable(),
  runAfter: z.string(),
  createdAt: z.string(),
});

export const villageSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  district: z.string(),
  state: z.string(),
});

// ---------------------------------------------------------------------------
// Phase 2 Contracts: Patients, QR, Consents, Documents, OCR, Review, Timeline
// ---------------------------------------------------------------------------

export const createPatientSchema = z.object({
  villageId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(/^[0-9+\-\s]{8,16}$/, 'Enter a valid phone number').optional(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  sex: sexSchema.optional(),
  bloodGroup: bloodGroupSchema.optional(),
  emergencyContact: z.string().trim().max(120).optional(),
});

export const updatePatientSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().regex(/^[0-9+\-\s]{8,16}$/).optional(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  sex: sexSchema.nullable().optional(),
  bloodGroup: bloodGroupSchema.nullable().optional(),
  emergencyContact: z.string().trim().max(120).nullable().optional(),
});

export const resolveQrSchema = z.object({
  token: z.string().trim().min(16).max(256),
});

export const grantConsentSchema = z.object({
  patientId: z.string().uuid().optional(),
  purpose: consentPurposeSchema,
});

export const revokeConsentSchema = z.object({
  patientId: z.string().uuid().optional(),
  purpose: consentPurposeSchema,
});

export const ALLOWED_DOCUMENT_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_EXTENSION_BY_MIME: Record<(typeof ALLOWED_DOCUMENT_MIMES)[number], readonly string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'application/pdf': ['.pdf'],
};

export const createUploadUrlSchema = z
  .object({
    patientId: z.string().uuid(),
    fileName: z.string().trim().min(1).max(180),
    declaredMime: z.enum(ALLOWED_DOCUMENT_MIMES),
    sizeBytes: z.number().int().min(1).max(MAX_DOCUMENT_BYTES),
  })
  .superRefine((data, ctx) => {
    const lower = data.fileName.toLowerCase();
    const allowedExts = ALLOWED_EXTENSION_BY_MIME[data.declaredMime];
    if (!allowedExts.some((ext) => lower.endsWith(ext))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fileName'],
        message: 'File extension must match declared image or PDF format',
      });
    }
  });

const confidenceField = z.number().min(0).max(1);

export const ocrMedicineItemSchema = z.object({
  name: z.string().trim().min(1).max(160),
  dose: z.string().trim().max(120).nullable(),
  frequency: z.string().trim().max(120).nullable(),
  duration: z.string().trim().max(120).nullable(),
  confidence: confidenceField,
});

export const ocrDiagnosisItemSchema = z.object({
  name: z.string().trim().min(1).max(160),
  code: z.string().trim().max(40).nullable(),
  confidence: confidenceField,
});

export const ocrReadingItemSchema = z.object({
  label: z.string().trim().min(1).max(120),
  value: z.string().trim().min(1).max(80),
  unit: z.string().trim().max(40).nullable(),
  confidence: confidenceField,
});

export const ocrAllergyItemSchema = z.object({
  substance: z.string().trim().min(1).max(120),
  severity: z.enum(['mild', 'moderate', 'severe']).default('moderate'),
  confidence: confidenceField,
});

export const ocrDateItemSchema = z.object({
  label: z.string().trim().min(1).max(80),
  date: z.string().trim().min(1).max(40),
  confidence: confidenceField,
});

export const ocrStructuredOutputSchema = z.object({
  rawText: z.string().max(20000),
  overallConfidence: confidenceField,
  unreadableSections: z.array(z.string().max(200)).default([]),
  medicines: z.array(ocrMedicineItemSchema).default([]),
  doses: z.array(z.string().max(160)).default([]),
  diagnoses: z.array(ocrDiagnosisItemSchema).default([]),
  allergies: z.array(ocrAllergyItemSchema).default([]),
  readings: z.array(ocrReadingItemSchema).default([]),
  dates: z.array(ocrDateItemSchema).default([]),
});

export type OcrStructuredOutput = z.infer<typeof ocrStructuredOutputSchema>;

export const reviewExtractionSchema = z.object({
  decision: z.enum(['verified', 'rejected']),
  conditions: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(160),
        code: z.string().trim().max(40).optional(),
        status: z.enum(['active', 'resolved', 'inactive']).default('active'),
      })
    )
    .default([]),
  allergies: z
    .array(
      z.object({
        substance: z.string().trim().min(1).max(120),
        severity: z.enum(['mild', 'moderate', 'severe']).default('moderate'),
      })
    )
    .default([]),
});

export const timelineEntrySchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(['condition', 'allergy', 'document', 'encounter', 'vital', 'prescription']),
  title: z.string(),
  subtitle: z.string(),
  status: z.string(),
  verified: z.boolean(),
  occurredAt: z.string(),
  documentId: z.string().uuid().optional(),
  extractionId: z.string().uuid().optional(),
});

// ---------------------------------------------------------------------------
// Phase 3 Contracts: Doctor Visits, Queue, Encounters, Prescriptions, Thresholds
// ---------------------------------------------------------------------------

export const createDoctorVisitSchema = z.object({
  villageId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  status: z.enum(['scheduled', 'in_progress', 'completed', 'cancelled']).default('scheduled'),
});

export const createEncounterSchema = z.object({
  patientId: z.string().uuid(),
  visitId: z.string().uuid().optional(),
  appointmentId: z.string().uuid().optional(),
  complaints: z.string().trim().min(2).max(2000),
  diagnosis: z.string().trim().min(2).max(500),
  notes: z.string().trim().max(4000).default(''),
  followUpOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const prescriptionItemInputSchema = z
  .object({
    medicineId: z.string().uuid(),
    dose: z.string().trim().min(1).max(120),
    timesPerDay: z.number().int().min(1).max(6),
    unitsPerDose: z.number().positive().max(20),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    instructions: z.string().trim().max(300).default(''),
  })
  .superRefine((item, ctx) => {
    if (item.endDate < item.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'End date must be on or after start date',
      });
    }
  });

export const createPrescriptionSchema = z.object({
  encounterId: z.string().uuid(),
  patientId: z.string().uuid(),
  items: z.array(prescriptionItemInputSchema).min(1).max(20),
  acknowledgeAllergyWarning: z.boolean().default(false),
});

export const thresholdInputSchema = z.object({
  type: z.enum(['bp_systolic', 'bp_diastolic', 'blood_glucose']),
  urgentLow: z.number().finite().nullable(),
  urgentHigh: z.number().finite().nullable(),
  watchLow: z.number().finite().nullable(),
  watchHigh: z.number().finite().nullable(),
});

export const updateThresholdsSchema = z.object({
  thresholds: z.array(thresholdInputSchema).min(1).max(3),
});

// ---------------------------------------------------------------------------
// Phase 4 Contracts: Vitals, Reminders, Dose Logs, Check-ins, Alerts
// ---------------------------------------------------------------------------

export const recordVitalSchema = z
  .object({
    patientId: z.string().uuid(),
    type: z.enum(['bp', 'blood_glucose', 'temperature', 'spo2', 'heart_rate', 'weight']),
    systolic: z.number().int().min(40).max(320).optional(),
    diastolic: z.number().int().min(20).max(220).optional(),
    value: z.number().min(0).max(1500).optional(),
    unit: z.string().trim().min(1).max(24),
    measuredAt: z.string().datetime().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'bp' && (data.systolic === undefined || data.diastolic === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['systolic'],
        message: 'Both systolic and diastolic values are required for blood pressure',
      });
    }
    if (data.type !== 'bp' && data.value === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['value'],
        message: 'A numeric reading value is required',
      });
    }
  });

export const doseLogUpdateSchema = z.object({
  doseLogId: z.string().uuid(),
  status: z.enum(['taken', 'missed', 'skipped']),
});

export const submitCheckinSchema = z.object({
  patientId: z.string().uuid().optional(),
  medicinesTaken: z.enum(['all', 'most', 'missed_some', 'none']),
  sideEffects: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
  symptoms: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
  newProblems: z.string().trim().max(1000).default(''),
  alertFollowup: z.string().trim().max(1000).default(''),
});

export const checkinSummaryOutputSchema = z.object({
  summary: z.string().trim().min(1).max(800),
});

export const updateAlertSchema = z
  .object({
    status: z.enum(['acknowledged', 'resolved']),
    resolutionNote: z.string().trim().max(1000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status === 'resolved' && (!data.resolutionNote || data.resolutionNote.length < 2)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['resolutionNote'],
        message: 'Resolution note is required when resolving an alert',
      });
    }
  });

// ---------------------------------------------------------------------------
// Phase 5 Contracts: Appointments & Referrals
// ---------------------------------------------------------------------------

export const bookAppointmentSchema = z.object({
  patientId: z.string().uuid().optional(),
  visitId: z.string().uuid(),
  slot: z.string().datetime(),
});

export const updateAppointmentSchema = z.object({
  status: z.enum(['booked', 'checked_in', 'completed', 'cancelled', 'no_show']),
});

export const referralStatusSchema = z.enum([
  'created',
  'booked',
  'visited',
  'report_received',
  'closed',
  'missed',
  'cancelled',
]);

export const createReferralSchema = z.object({
  patientId: z.string().uuid(),
  facility: z.string().trim().min(2).max(160),
  speciality: z.string().trim().min(2).max(120),
  urgency: z.enum(['routine', 'urgent', 'emergency']),
  dueBy: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().trim().max(500).default(''),
});

export const updateReferralStatusSchema = z
  .object({
    status: referralStatusSchema,
    note: z.string().trim().max(500).optional(),
    outcomeNote: z.string().trim().max(1000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status === 'closed' && (!data.outcomeNote || data.outcomeNote.trim().length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['outcomeNote'],
        message: 'A referral cannot close without an outcome note',
      });
    }
  });

// ---------------------------------------------------------------------------
// Phase 6 Contracts: Pharmacy Batches, Dispensing, Forecasts, Deliveries
// ---------------------------------------------------------------------------

export const receiveBatchSchema = z.object({
  pharmacyId: z.string().uuid(),
  medicineId: z.string().uuid(),
  batchNo: z.string().trim().min(1).max(60),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  quantity: z.number().int().min(1).max(100000),
});

export const dispenseStockSchema = z.object({
  batchId: z.string().uuid(),
  quantity: z.number().int().min(1).max(10000),
  deliveryRequestId: z.string().uuid().optional(),
});

export const createDeliveryRequestSchema = z.object({
  prescriptionId: z.string().uuid(),
  pharmacyId: z.string().uuid().optional(),
});

export const updateDeliveryStatusSchema = z.object({
  status: z.enum(['requested', 'packed', 'dispatched', 'delivered', 'cancelled']),
});

export const forecastExplanationSchema = z.object({
  explanation: z.string().trim().min(1).max(600),
});


