import type {
  AiHealthSummaryResponse,
  DrugInteractionResponse,
  QrEnvelope,
  ReportFinding,
} from '../types/medivault';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function sendMobileOtp(mobile: string, uid: string) {
  return postJson<{ ok: boolean; expiresInSeconds: number; sandboxOtpCode: string }>(
    '/api/auth/send-otp',
    { mobile, uid }
  );
}

export function verifyMobileOtp(mobile: string, uid: string, otp: string) {
  return postJson<{ ok: boolean; token: string; mobile: string; mobileVerified: boolean }>(
    '/api/auth/verify-otp',
    { mobile, uid, otp }
  );
}

export function generateEncryptedQr(params: {
  patientUuid: string;
  patientOwnerUid: string;
  ttlMinutes?: number;
  emergencyEnabled?: boolean;
}) {
  return postJson<QrEnvelope>('/api/qr/generate', params);
}

export function verifyQrEnvelope(qrPayload: string | QrEnvelope) {
  return postJson<{
    valid: boolean;
    patientUuid: string;
    patientOwnerUid: string;
    emergencyEnabled: boolean;
    expiresAt: number;
    verifiedAt: number;
  }>('/api/qr/verify', { qrPayload });
}

export function analyzeMedicalReportAi(params: {
  title?: string;
  category?: string;
  mimeType?: string;
  dataBase64?: string;
  assetPath?: string;
  reportText?: string;
}) {
  return postJson<{
    reportTitle: string;
    reportDate?: string;
    facilityName?: string;
    extractedText: string;
    clinicalSummary: string;
    recommendedFollowUp?: string;
    keyFindings: ReportFinding[];
  }>('/api/ai/analyze-report', params);
}

export function generateAiHealthSummary(params: {
  patientProfile: unknown;
  reports: unknown[];
  diagnoses: unknown[];
  prescriptions: unknown[];
}) {
  return postJson<AiHealthSummaryResponse>('/api/ai/health-summary', params);
}

export function checkDrugInteractionsAi(params: {
  proposedMedicines: unknown[];
  allergies: string[];
  currentMedications: string[];
  chronicConditions: string[];
}) {
  return postJson<DrugInteractionResponse>('/api/ai/drug-interactions', params);
}

export function generateTimelineInsightsAi(events: unknown[]) {
  return postJson<{
    narrativeSummary: string;
    milestones: Array<{
      date: string;
      category: string;
      headline: string;
      significance: string;
    }>;
  }>('/api/ai/timeline-insights', { events });
}

export function sendAiChatMessage(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  patientContext: unknown;
}) {
  return postJson<{ reply: string }>('/api/ai/chat', params);
}
