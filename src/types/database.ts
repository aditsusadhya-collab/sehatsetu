export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = 'patient' | 'health_worker' | 'doctor' | 'pharmacist' | 'admin';
export type UserStatus = 'pending' | 'active' | 'suspended';
export type Language = 'en' | 'hi';
export type ConsentPurpose = 'record_upload' | 'ai_ocr' | 'ai_checkin_summary' | 'care_sharing';

export interface Database {
  core: {
    Tables: {
      villages: {
        Row: {
          id: string;
          name: string;
          district: string;
          state: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          district: string;
          state: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          district?: string;
          state?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      users: {
        Row: {
          id: string;
          auth_id: string;
          role: UserRole;
          full_name: string;
          phone: string;
          status: UserStatus;
          language: Language;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          auth_id: string;
          role: UserRole;
          full_name: string;
          phone: string;
          status?: UserStatus;
          language?: Language;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          auth_id?: string;
          role?: UserRole;
          full_name?: string;
          phone?: string;
          status?: UserStatus;
          language?: Language;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      patients: {
        Row: {
          id: string;
          user_id: string | null;
          village_id: string;
          full_name: string | null;
          phone: string | null;
          dob: string | null;
          sex: 'female' | 'male' | 'other' | null;
          blood_group: 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'unknown' | null;
          emergency_contact: string | null;
          qr_token_hash: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          village_id: string;
          full_name?: string | null;
          phone?: string | null;
          dob?: string | null;
          sex?: 'female' | 'male' | 'other' | null;
          blood_group?: 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'unknown' | null;
          emergency_contact?: string | null;
          qr_token_hash?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          village_id?: string;
          full_name?: string | null;
          phone?: string | null;
          dob?: string | null;
          sex?: 'female' | 'male' | 'other' | null;
          blood_group?: 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'unknown' | null;
          emergency_contact?: string | null;
          qr_token_hash?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      staff: {
        Row: {
          id: string;
          user_id: string;
          village_ids: string[];
          registration_no: string;
          verified_at: string | null;
          verified_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          village_ids?: string[];
          registration_no: string;
          verified_at?: string | null;
          verified_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          village_ids?: string[];
          registration_no?: string;
          verified_at?: string | null;
          verified_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      consents: {
        Row: {
          id: string;
          patient_id: string;
          purpose: ConsentPurpose;
          granted_at: string;
          revoked_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          patient_id: string;
          purpose: ConsentPurpose;
          granted_at?: string;
          revoked_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          patient_id?: string;
          purpose?: ConsentPurpose;
          granted_at?: string;
          revoked_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      register_account_profile: {
        Args: {
          p_auth_id: string;
          p_role: string;
          p_full_name: string;
          p_phone: string;
          p_language: string;
          p_village_id?: string | null;
          p_dob?: string | null;
          p_sex?: string | null;
          p_blood_group?: string | null;
          p_emergency_contact?: string | null;
          p_registration_no?: string | null;
          p_ip?: string | null;
        };
        Returns: {
          user_id: string;
          role: string;
          status: string;
          patient_id: string | null;
          staff_id: string | null;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
  clinical: {
    Tables: {
      documents: {
        Row: {
          id: string;
          patient_id: string;
          storage_path: string;
          mime: string;
          sha256: string | null;
          size_bytes: number | null;
          file_name: string | null;
          status: 'pending' | 'uploaded' | 'processing' | 'extracted' | 'failed' | 'orphaned';
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          patient_id: string;
          storage_path: string;
          mime: string;
          sha256?: string | null;
          size_bytes?: number | null;
          file_name?: string | null;
          status?: 'pending' | 'uploaded' | 'processing' | 'extracted' | 'failed' | 'orphaned';
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          patient_id?: string;
          storage_path?: string;
          mime?: string;
          sha256?: string | null;
          size_bytes?: number | null;
          file_name?: string | null;
          status?: 'pending' | 'uploaded' | 'processing' | 'extracted' | 'failed' | 'orphaned';
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      extractions: {
        Row: {
          id: string;
          document_id: string;
          raw_text: string;
          structured_json: Json;
          confidence: number | null;
          review_status: 'unverified' | 'verified' | 'rejected';
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          document_id: string;
          raw_text?: string;
          structured_json?: Json;
          confidence?: number | null;
          review_status?: 'unverified' | 'verified' | 'rejected';
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          document_id?: string;
          raw_text?: string;
          structured_json?: Json;
          confidence?: number | null;
          review_status?: 'unverified' | 'verified' | 'rejected';
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      conditions: {
        Row: {
          id: string;
          patient_id: string;
          code: string | null;
          name: string;
          status: 'active' | 'resolved' | 'inactive';
          source: 'ocr_verified' | 'clinician' | 'self_reported';
          verified_by: string | null;
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          patient_id: string;
          code?: string | null;
          name: string;
          status?: 'active' | 'resolved' | 'inactive';
          source?: 'ocr_verified' | 'clinician' | 'self_reported';
          verified_by?: string | null;
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          patient_id?: string;
          code?: string | null;
          name?: string;
          status?: 'active' | 'resolved' | 'inactive';
          source?: 'ocr_verified' | 'clinician' | 'self_reported';
          verified_by?: string | null;
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      allergies: {
        Row: {
          id: string;
          patient_id: string;
          substance: string;
          severity: 'mild' | 'moderate' | 'severe';
          verified_by: string | null;
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          patient_id: string;
          substance: string;
          severity?: 'mild' | 'moderate' | 'severe';
          verified_by?: string | null;
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          patient_id?: string;
          substance?: string;
          severity?: 'mild' | 'moderate' | 'severe';
          verified_by?: string | null;
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      encounters: {
        Row: {
          id: string;
          patient_id: string;
          doctor_id: string;
          visit_id: string | null;
          complaints: string;
          diagnosis: string;
          notes: string;
          follow_up_on: string | null;
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          patient_id: string;
          doctor_id: string;
          visit_id?: string | null;
          complaints: string;
          diagnosis: string;
          notes?: string;
          follow_up_on?: string | null;
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          patient_id?: string;
          doctor_id?: string;
          visit_id?: string | null;
          complaints?: string;
          diagnosis?: string;
          notes?: string;
          follow_up_on?: string | null;
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      vitals: {
        Row: {
          id: string;
          patient_id: string;
          type: 'bp' | 'blood_glucose' | 'temperature' | 'spo2' | 'heart_rate' | 'weight';
          systolic: number | null;
          diastolic: number | null;
          value: number | null;
          unit: string;
          measured_at: string;
          entered_by: string;
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          patient_id: string;
          type: 'bp' | 'blood_glucose' | 'temperature' | 'spo2' | 'heart_rate' | 'weight';
          systolic?: number | null;
          diastolic?: number | null;
          value?: number | null;
          unit: string;
          measured_at?: string;
          entered_by: string;
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          patient_id?: string;
          type?: 'bp' | 'blood_glucose' | 'temperature' | 'spo2' | 'heart_rate' | 'weight';
          systolic?: number | null;
          diastolic?: number | null;
          value?: number | null;
          unit?: string;
          measured_at?: string;
          entered_by?: string;
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      thresholds: {
        Row: {
          id: string;
          patient_id: string | null;
          type: 'bp_systolic' | 'bp_diastolic' | 'blood_glucose';
          urgent_low: number | null;
          urgent_high: number | null;
          watch_low: number | null;
          watch_high: number | null;
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          patient_id?: string | null;
          type: 'bp_systolic' | 'bp_diastolic' | 'blood_glucose';
          urgent_low?: number | null;
          urgent_high?: number | null;
          watch_low?: number | null;
          watch_high?: number | null;
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          patient_id?: string | null;
          type?: 'bp_systolic' | 'bp_diastolic' | 'blood_glucose';
          urgent_low?: number | null;
          urgent_high?: number | null;
          watch_low?: number | null;
          watch_high?: number | null;
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      doctor_visits: {
        Row: {
          id: string;
          village_id: string;
          doctor_id: string;
          date: string;
          status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          village_id: string;
          doctor_id: string;
          date: string;
          status?: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          village_id?: string;
          doctor_id?: string;
          date?: string;
          status?: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      prescriptions: {
        Row: {
          id: string;
          encounter_id: string;
          patient_id: string;
          status: 'active' | 'completed' | 'cancelled';
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          encounter_id: string;
          patient_id: string;
          status?: 'active' | 'completed' | 'cancelled';
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          encounter_id?: string;
          patient_id?: string;
          status?: 'active' | 'completed' | 'cancelled';
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      prescription_items: {
        Row: {
          id: string;
          prescription_id: string;
          medicine_id: string;
          dose: string;
          times_per_day: number;
          units_per_dose: number;
          start_date: string;
          end_date: string;
          instructions: string;
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          prescription_id: string;
          medicine_id: string;
          dose: string;
          times_per_day: number;
          units_per_dose: number;
          start_date: string;
          end_date: string;
          instructions?: string;
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          prescription_id?: string;
          medicine_id?: string;
          dose?: string;
          times_per_day?: number;
          units_per_dose?: number;
          start_date?: string;
          end_date?: string;
          instructions?: string;
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      dose_logs: {
        Row: {
          id: string;
          item_id: string;
          due_at: string;
          status: 'pending' | 'taken' | 'missed' | 'skipped';
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          item_id: string;
          due_at: string;
          status?: 'pending' | 'taken' | 'missed' | 'skipped';
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          item_id?: string;
          due_at?: string;
          status?: 'pending' | 'taken' | 'missed' | 'skipped';
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      checkins: {
        Row: {
          id: string;
          patient_id: string;
          due_on: string;
          answers_json: Json;
          side_effects: string[];
          summary: string | null;
          status: 'due' | 'submitted' | 'reviewed';
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          patient_id: string;
          due_on: string;
          answers_json?: Json;
          side_effects?: string[];
          summary?: string | null;
          status?: 'due' | 'submitted' | 'reviewed';
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          patient_id?: string;
          due_on?: string;
          answers_json?: Json;
          side_effects?: string[];
          summary?: string | null;
          status?: 'due' | 'submitted' | 'reviewed';
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      alerts: {
        Row: {
          id: string;
          patient_id: string;
          severity: 'watch' | 'urgent';
          reason: string;
          source_id: string | null;
          status: 'open' | 'acknowledged' | 'escalated' | 'resolved';
          acknowledged_by: string | null;
          acknowledged_at: string | null;
          resolution_note: string | null;
          resolved_at: string | null;
          escalated_at: string | null;
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          patient_id: string;
          severity: 'watch' | 'urgent';
          reason: string;
          source_id?: string | null;
          status?: 'open' | 'acknowledged' | 'escalated' | 'resolved';
          acknowledged_by?: string | null;
          acknowledged_at?: string | null;
          resolution_note?: string | null;
          resolved_at?: string | null;
          escalated_at?: string | null;
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          patient_id?: string;
          severity?: 'watch' | 'urgent';
          reason?: string;
          source_id?: string | null;
          status?: 'open' | 'acknowledged' | 'escalated' | 'resolved';
          acknowledged_by?: string | null;
          acknowledged_at?: string | null;
          resolution_note?: string | null;
          resolved_at?: string | null;
          escalated_at?: string | null;
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      appointments: {
        Row: {
          id: string;
          patient_id: string;
          doctor_id: string;
          visit_id: string;
          slot: string;
          status: 'booked' | 'checked_in' | 'completed' | 'cancelled' | 'no_show';
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          patient_id: string;
          doctor_id: string;
          visit_id: string;
          slot: string;
          status?: 'booked' | 'checked_in' | 'completed' | 'cancelled' | 'no_show';
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          patient_id?: string;
          doctor_id?: string;
          visit_id?: string;
          slot?: string;
          status?: 'booked' | 'checked_in' | 'completed' | 'cancelled' | 'no_show';
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      referrals: {
        Row: {
          id: string;
          patient_id: string;
          from_doctor_id: string;
          facility: string;
          speciality: string;
          urgency: 'routine' | 'urgent' | 'emergency';
          due_by: string;
          status: 'created' | 'booked' | 'visited' | 'report_received' | 'closed' | 'missed' | 'cancelled';
          outcome_note: string | null;
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          patient_id: string;
          from_doctor_id: string;
          facility: string;
          speciality: string;
          urgency: 'routine' | 'urgent' | 'emergency';
          due_by: string;
          status?: 'created' | 'booked' | 'visited' | 'report_received' | 'closed' | 'missed' | 'cancelled';
          outcome_note?: string | null;
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          patient_id?: string;
          from_doctor_id?: string;
          facility?: string;
          speciality?: string;
          urgency?: 'routine' | 'urgent' | 'emergency';
          due_by?: string;
          status?: 'created' | 'booked' | 'visited' | 'report_received' | 'closed' | 'missed' | 'cancelled';
          outcome_note?: string | null;
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      referral_events: {
        Row: {
          id: string;
          referral_id: string;
          from_status: string | null;
          to_status: string;
          actor_id: string;
          note: string | null;
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          referral_id: string;
          from_status?: string | null;
          to_status: string;
          actor_id: string;
          note?: string | null;
          created_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          referral_id?: string;
          from_status?: string | null;
          to_status?: string;
          actor_id?: string;
          note?: string | null;
          created_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      record_encounter: {
        Args: {
          p_patient_id: string;
          p_doctor_id: string;
          p_visit_id?: string | null;
          p_appointment_id?: string | null;
          p_complaints: string;
          p_diagnosis: string;
          p_notes?: string;
          p_follow_up_on?: string | null;
          p_ip?: string | null;
        };
        Returns: {
          encounter_id: string;
          patient_id: string;
          doctor_id: string;
          visit_id: string | null;
          diagnosis: string;
          follow_up_on: string | null;
          created_at: string;
        }[];
      };
      issue_prescription: {
        Args: {
          p_encounter_id: string;
          p_patient_id: string;
          p_doctor_id: string;
          p_items: Json;
          p_ip?: string | null;
        };
        Returns: {
          prescription_id: string;
          encounter_id: string;
          patient_id: string;
          item_count: number;
          dose_log_count: number;
        }[];
      };
      upsert_patient_threshold: {
        Args: {
          p_patient_id: string;
          p_doctor_id: string;
          p_type: string;
          p_urgent_low: number | null;
          p_urgent_high: number | null;
          p_watch_low: number | null;
          p_watch_high: number | null;
          p_ip?: string | null;
        };
        Returns: {
          id: string;
          patient_id: string;
          type: string;
          urgent_low: number | null;
          urgent_high: number | null;
          watch_low: number | null;
          watch_high: number | null;
        }[];
      };
      record_vital_and_evaluate: {
        Args: {
          p_patient_id: string;
          p_actor_id: string;
          p_type: string;
          p_systolic: number | null;
          p_diastolic: number | null;
          p_value: number | null;
          p_unit: string;
          p_measured_at: string;
          p_alert_severity?: string | null;
          p_alert_reason?: string | null;
          p_ip?: string | null;
        };
        Returns: {
          vital_id: string;
          alert_id: string | null;
          alert_severity: string | null;
          alert_reason: string | null;
        }[];
      };
      submit_checkin_and_evaluate: {
        Args: {
          p_checkin_id: string | null;
          p_patient_id: string;
          p_actor_id: string;
          p_answers_json: Json;
          p_side_effects: string[];
          p_urgent_reason?: string | null;
          p_enqueue_summary?: boolean;
          p_ip?: string | null;
        };
        Returns: {
          checkin_id: string;
          alert_id: string | null;
          status: string;
        }[];
      };
      update_alert_status: {
        Args: {
          p_alert_id: string;
          p_actor_id: string;
          p_status: string;
          p_resolution_note?: string | null;
          p_ip?: string | null;
        };
        Returns: {
          alert_id: string;
          patient_id: string;
          status: string;
          acknowledged_by: string | null;
          acknowledged_at: string | null;
          resolution_note: string | null;
          resolved_at: string | null;
        }[];
      };
      escalate_alert_if_open: {
        Args: {
          p_alert_id: string;
        };
        Returns: boolean;
      };
      book_appointment: {
        Args: {
          p_patient_id: string;
          p_visit_id: string;
          p_slot: string;
          p_actor_id: string;
          p_ip?: string | null;
        };
        Returns: {
          appointment_id: string;
          patient_id: string;
          doctor_id: string;
          visit_id: string;
          slot: string;
          status: string;
        }[];
      };
      create_referral: {
        Args: {
          p_patient_id: string;
          p_from_doctor_id: string;
          p_facility: string;
          p_speciality: string;
          p_urgency: string;
          p_due_by: string;
          p_note?: string;
          p_ip?: string | null;
        };
        Returns: {
          referral_id: string;
          patient_id: string;
          status: string;
          due_by: string;
        }[];
      };
      transition_referral_status: {
        Args: {
          p_referral_id: string;
          p_actor_id: string;
          p_to_status: string;
          p_note?: string | null;
          p_outcome_note?: string | null;
          p_ip?: string | null;
        };
        Returns: {
          referral_id: string;
          patient_id: string;
          from_status: string;
          to_status: string;
          outcome_note: string | null;
        }[];
      };
      flag_overdue_referrals: {
        Args: Record<string, never>;
        Returns: number;
      };
      confirm_document_upload: {
        Args: {
          p_document_id: string;
          p_actor_id: string;
          p_sha256: string;
          p_mime: string;
          p_size_bytes: number;
          p_enqueue_ocr: boolean;
          p_ip?: string | null;
        };
        Returns: {
          document_id: string;
          patient_id: string;
          status: string;
          outbox_id: string | null;
        }[];
      };
      review_extraction: {
        Args: {
          p_extraction_id: string;
          p_reviewer_id: string;
          p_decision: string;
          p_conditions?: Json;
          p_allergies?: Json;
          p_ip?: string | null;
        };
        Returns: {
          extraction_id: string;
          document_id: string;
          patient_id: string;
          review_status: string;
          conditions_added: number;
          allergies_added: number;
        }[];
      };
      mark_orphan_pending_documents: {
        Args: Record<string, never>;
        Returns: {
          document_id: string;
          storage_path: string;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
  pharmacy: {
    Tables: {
      medicines: {
        Row: {
          id: string;
          generic_name: string;
          strength: string;
          form: string;
          condition_tag: string | null;
          unit_price_inr: number;
          market_price_inr: number;
          is_jan_aushadhi: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          generic_name: string;
          strength: string;
          form: string;
          condition_tag?: string | null;
          unit_price_inr?: number;
          market_price_inr?: number;
          is_jan_aushadhi?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          generic_name?: string;
          strength?: string;
          form?: string;
          condition_tag?: string | null;
          unit_price_inr?: number;
          market_price_inr?: number;
          is_jan_aushadhi?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      pharmacies: {
        Row: {
          id: string;
          village_id: string;
          name: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          village_id: string;
          name: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          village_id?: string;
          name?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      batches: {
        Row: {
          id: string;
          pharmacy_id: string;
          medicine_id: string;
          batch_no: string;
          expiry_date: string;
          quantity: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          pharmacy_id: string;
          medicine_id: string;
          batch_no: string;
          expiry_date: string;
          quantity: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          pharmacy_id?: string;
          medicine_id?: string;
          batch_no?: string;
          expiry_date?: string;
          quantity?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      stock_movements: {
        Row: {
          id: string;
          batch_id: string;
          type: 'receive' | 'dispense' | 'adjust' | 'expire';
          quantity: number;
          ref_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          batch_id: string;
          type: 'receive' | 'dispense' | 'adjust' | 'expire';
          quantity: number;
          ref_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          batch_id?: string;
          type?: 'receive' | 'dispense' | 'adjust' | 'expire';
          quantity?: number;
          ref_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      delivery_requests: {
        Row: {
          id: string;
          patient_id: string;
          pharmacy_id: string;
          prescription_id: string;
          status: 'requested' | 'packed' | 'dispatched' | 'delivered' | 'cancelled';
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          patient_id: string;
          pharmacy_id: string;
          prescription_id: string;
          status?: 'requested' | 'packed' | 'dispatched' | 'delivered' | 'cancelled';
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          patient_id?: string;
          pharmacy_id?: string;
          prescription_id?: string;
          status?: 'requested' | 'packed' | 'dispatched' | 'delivered' | 'cancelled';
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      forecasts: {
        Row: {
          id: string;
          pharmacy_id: string;
          medicine_id: string;
          horizon_days: number;
          predicted_need: number;
          usable_stock: number;
          reorder_qty: number;
          explanation: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          pharmacy_id: string;
          medicine_id: string;
          horizon_days?: number;
          predicted_need: number;
          usable_stock: number;
          reorder_qty: number;
          explanation?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          pharmacy_id?: string;
          medicine_id?: string;
          horizon_days?: number;
          predicted_need?: number;
          usable_stock?: number;
          reorder_qty?: number;
          explanation?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      receive_batch: {
        Args: {
          p_pharmacy_id: string;
          p_medicine_id: string;
          p_batch_no: string;
          p_expiry_date: string;
          p_quantity: number;
          p_actor_id: string;
          p_ip?: string | null;
        };
        Returns: {
          batch_id: string;
          pharmacy_id: string;
          medicine_id: string;
          batch_no: string;
          expiry_date: string;
          quantity: number;
        }[];
      };
      dispense_stock: {
        Args: {
          p_batch_id: string;
          p_quantity: number;
          p_ref_id?: string | null;
          p_actor_id?: string | null;
          p_ip?: string | null;
        };
        Returns: {
          batch_id: string;
          pharmacy_id: string;
          medicine_id: string;
          remaining_quantity: number;
        }[];
      };
      get_aggregated_demand_inputs: {
        Args: {
          p_pharmacy_id: string;
          p_horizon_days?: number;
        };
        Returns: {
          medicine_id: string;
          active_rx_units: number;
          avg_non_rx_units: number;
        }[];
      };
      get_village_disease_shares: {
        Args: {
          p_village_id: string;
        };
        Returns: {
          condition_name: string;
          patient_count: number;
          share_pct: number;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
  ops: {
    Tables: {
      outbox: {
        Row: {
          id: string;
          event_type: string;
          payload: Json;
          idempotency_key: string;
          attempts: number;
          status: 'pending' | 'processing' | 'done' | 'dead_letter';
          run_after: string;
          last_error: string | null;
          processed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          event_type: string;
          payload?: Json;
          idempotency_key: string;
          attempts?: number;
          status?: 'pending' | 'processing' | 'done' | 'dead_letter';
          run_after?: string;
          last_error?: string | null;
          processed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          event_type?: string;
          payload?: Json;
          idempotency_key?: string;
          attempts?: number;
          status?: 'pending' | 'processing' | 'done' | 'dead_letter';
          run_after?: string;
          last_error?: string | null;
          processed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      audit_log: {
        Row: {
          id: string;
          actor_id: string | null;
          action: string;
          entity: string;
          entity_id: string | null;
          ip: string | null;
          at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          actor_id?: string | null;
          action: string;
          entity: string;
          entity_id?: string | null;
          ip?: string | null;
          at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: never;
        Relationships: [];
      };
      idempotency_keys: {
        Row: {
          id: string;
          key: string;
          route: string;
          actor_id: string | null;
          status_code: number;
          response_json: Json;
          expires_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          key: string;
          route: string;
          actor_id?: string | null;
          status_code: number;
          response_json: Json;
          expires_at: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          key?: string;
          route?: string;
          actor_id?: string | null;
          status_code?: number;
          response_json?: Json;
          expires_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      admin_verify_staff: {
        Args: {
          p_target_user_id: string;
          p_village_ids: string[];
          p_status: string;
          p_actor_id: string;
          p_ip?: string | null;
        };
        Returns: {
          user_id: string;
          role: string;
          status: string;
          village_ids: string[];
          verified_at: string | null;
          verified_by: string | null;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
