export type WorkspaceRole =
  | 'patient'
  | 'doctor'
  | 'hospital'
  | 'laboratory'
  | 'pharmacy'
  | 'admin';

export interface UserAccount {
  uid: string;
  displayName: string;
  email: string;
  mobile?: string;
  mobileVerified: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PatientProfile {
  patientId: string;
  ownerUid: string;
  fullName: string;
  dob: string;
  gender: 'Male' | 'Female' | 'Other';
  bloodGroup: 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';
  phone?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  allergies?: string[];
  chronicConditions?: string[];
  currentMedications?: string[];
  emergencyQrEnabled: boolean;
  aiSummary?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmergencyCard {
  patientId: string;
  ownerUid: string;
  fullName: string;
  bloodGroup: PatientProfile['bloodGroup'];
  allergies: string[];
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  enabled: boolean;
  updatedAt?: unknown;
}

export interface ReportFinding {
  parameter: string;
  value: string;
  unit?: string;
  referenceRange?: string;
  status: 'normal' | 'high' | 'low' | 'critical';
}

export interface MedicalReport {
  reportId: string;
  patientId: string;
  patientOwnerUid: string;
  uploadedByUid: string;
  title: string;
  category:
    | 'Blood Report'
    | 'ECG'
    | 'X-Ray'
    | 'MRI'
    | 'CT Scan'
    | 'Prescription'
    | 'Discharge Summary'
    | 'Other';
  facilityName?: string;
  reportDate?: string;
  fileType?: string;
  previewUrl?: string;
  extractedText?: string;
  aiSummary?: string;
  findingsJson?: string;
  status: 'uploaded' | 'analyzed';
  createdAt?: unknown;
}

export interface DiagnosisRecord {
  diagnosisId: string;
  patientId: string;
  doctorUid: string;
  doctorName: string;
  hospitalName?: string;
  condition: string;
  clinicalNotes?: string;
  advice?: string;
  followUpDate?: string;
  createdAt?: unknown;
}

export interface PrescribedMedicine {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions?: string;
}

export interface PrescriptionOrder {
  prescriptionId: string;
  patientId: string;
  patientOwnerUid: string;
  patientName?: string;
  doctorUid: string;
  doctorName: string;
  pharmacyOwnerUid: string;
  pharmacyName?: string;
  medicines: PrescribedMedicine[];
  notes?: string;
  safetyStatus?: 'safe' | 'caution' | 'high_risk';
  safetySummary?: string;
  status: 'issued' | 'verified' | 'dispensed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LabOrder {
  orderId: string;
  patientId: string;
  patientOwnerUid: string;
  patientName?: string;
  doctorUid: string;
  doctorName: string;
  labOwnerUid: string;
  labName?: string;
  testName: string;
  priority: 'Routine' | 'Urgent' | 'STAT';
  clinicalNotes?: string;
  status: 'requested' | 'sample_collected' | 'processing' | 'completed';
  resultSummary?: string;
  reportId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Appointment {
  appointmentId: string;
  patientId: string;
  patientOwnerUid: string;
  patientName?: string;
  hospitalOwnerUid: string;
  hospitalName?: string;
  doctorName: string;
  department?: string;
  scheduledFor: string;
  reason?: string;
  status: 'scheduled' | 'completed' | 'cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ConsentRequest {
  consentId: string;
  patientId: string;
  patientOwnerUid: string;
  requesterUid: string;
  requesterName: string;
  requesterRole: 'doctor' | 'hospital';
  facilityName?: string;
  purpose?: string;
  emergencyMode: boolean;
  status: 'pending' | 'approved' | 'rejected' | 'revoked';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProviderEntity {
  providerId: string;
  ownerUid: string;
  providerType: 'doctor' | 'hospital' | 'laboratory' | 'pharmacy';
  name: string;
  licenseNumber?: string;
  specialty?: string;
  hospitalName?: string;
  city?: string;
  phone?: string;
  verified: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationItem {
  notificationId: string;
  recipientUid: string;
  title: string;
  message: string;
  category: 'consent' | 'report' | 'prescription' | 'appointment' | 'security';
  read: boolean;
  createdAt?: unknown;
}

export interface AuditLog {
  logId: string;
  actorUid: string;
  actorEmail?: string;
  actorRole: string;
  action: string;
  targetType?: string;
  targetId?: string;
  details?: string;
  createdAt?: unknown;
}

export interface QrEnvelope {
  v: number;
  encryptedToken: string;
  patientUuid: string;
  expiresAt: number;
  signature: string;
}

export interface AiHealthSummaryResponse {
  executiveSummary: string;
  criticalAlerts: string[];
  activeConditions: string[];
  medicationOverview: string;
  abnormalLabTrends?: string[];
  recommendedActions: string[];
}

export interface DrugInteractionResponse {
  overallRisk: 'safe' | 'caution' | 'high_risk';
  summary: string;
  allergyConflicts: Array<{
    medicine: string;
    allergen: string;
    severity: 'moderate' | 'severe' | 'contraindicated';
    explanation: string;
  }>;
  drugInteractions: Array<{
    drugA: string;
    drugB: string;
    severity: 'minor' | 'moderate' | 'major';
    mechanism: string;
    recommendation: string;
  }>;
  dosageGuidance: string;
}
