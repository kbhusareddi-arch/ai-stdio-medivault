import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  FilePlus2,
  FileText,
  Pill,
  ShieldCheck,
  Sparkles,
  TestTube2,
  Upload,
  XCircle,
} from 'lucide-react';
import type {
  Appointment,
  ConsentRequest,
  DiagnosisRecord,
  LabOrder,
  MedicalReport,
  PatientProfile,
  PrescriptionOrder,
  ProviderEntity,
  QrEnvelope,
} from '../../types/medivault';
import {
  addPatientReport,
  createAppointment,
  createNotification,
  logAuditEvent,
  makeId,
  respondToConsentRequest,
  savePatientProfile,
  updatePatientAiSummary,
} from '../../services/medivaultDb';
import {
  analyzeMedicalReportAi,
  generateAiHealthSummary,
  generateTimelineInsightsAi,
} from '../../services/api';
import { DigitalHealthCard } from '../DigitalHealthCard';
import { ReportViewerModal } from '../ReportViewerModal';
import { AiChatPanel } from '../AiChatPanel';
import { VitalsSparkChart } from '../HealthCharts';

interface PatientDashboardProps {
  uid: string;
  userEmail: string;
  patient: PatientProfile | null;
  reports: MedicalReport[];
  diagnoses: DiagnosisRecord[];
  prescriptions: PrescriptionOrder[];
  labOrders: LabOrder[];
  appointments: Appointment[];
  consents: ConsentRequest[];
  providers: ProviderEntity[];
  mobileVerified: boolean;
  onRequireOtp: () => void;
  onRefresh: () => Promise<void>;
  onSeedDemo: () => Promise<void>;
  seeding: boolean;
  onQrGenerated: (env: QrEnvelope) => void;
}

type PatientTab =
  | 'card'
  | 'timeline'
  | 'reports'
  | 'prescriptions'
  | 'appointments'
  | 'consents'
  | 'assistant'
  | 'profile';

export const PatientDashboard: React.FC<PatientDashboardProps> = ({
  uid,
  patient,
  reports,
  diagnoses,
  prescriptions,
  labOrders,
  appointments,
  consents,
  providers,
  mobileVerified,
  onRequireOtp,
  onRefresh,
  onSeedDemo,
  seeding,
  onQrGenerated,
}) => {
  const [tab, setTab] = useState<PatientTab>('card');
  const [selectedReport, setSelectedReport] = useState<MedicalReport | null>(null);
  const [busyMsg, setBusyMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Profile form state
  const [fullName, setFullName] = useState(patient?.fullName || '');
  const [dob, setDob] = useState(patient?.dob || '1990-01-15');
  const [gender, setGender] = useState<PatientProfile['gender']>(patient?.gender || 'Male');
  const [bloodGroup, setBloodGroup] = useState<PatientProfile['bloodGroup']>(patient?.bloodGroup || 'O+');
  const [phone, setPhone] = useState(patient?.phone || '');
  const [emergencyContactName, setEmergencyContactName] = useState(patient?.emergencyContactName || '');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(patient?.emergencyContactPhone || '');
  const [allergiesText, setAllergiesText] = useState((patient?.allergies || []).join(', '));
  const [conditionsText, setConditionsText] = useState((patient?.chronicConditions || []).join(', '));
  const [medsText, setMedsText] = useState((patient?.currentMedications || []).join(', '));

  // Report upload form state
  const [rptTitle, setRptTitle] = useState('');
  const [rptCategory, setRptCategory] = useState<MedicalReport['category']>('Blood Report');
  const [rptFacility, setRptFacility] = useState('');
  const [rptDate, setRptDate] = useState(new Date().toISOString().slice(0, 10));
  const [rptFile, setRptFile] = useState<{ mimeType: string; dataBase64: string; previewUrl: string } | null>(null);
  const [rptNotes, setRptNotes] = useState('');

  // Appointment form state
  const [apptDoctor, setApptDoctor] = useState('Dr. Sarah Chen, MD');
  const [apptDept, setApptDept] = useState('Cardiology');
  const [apptDate, setApptDate] = useState('2026-12-28 11:00 AM');
  const [apptReason, setApptReason] = useState('');

  // AI Timeline Insights
  const [timelineInsights, setTimelineInsights] = useState<{
    narrativeSummary: string;
    milestones: Array<{ date: string; category: string; headline: string; significance: string }>;
  } | null>(null);

  // Merge chronological timeline events
  const timelineEvents = useMemo(() => {
    const items: Array<{ id: string; date: string; type: string; title: string; detail: string }> = [];
    reports.forEach((r) =>
      items.push({
        id: r.reportId,
        date: r.reportDate || 'Recent',
        type: r.category,
        title: r.title,
        detail: r.aiSummary || r.facilityName || 'Uploaded medical report',
      })
    );
    diagnoses.forEach((d) =>
      items.push({
        id: d.diagnosisId,
        date: d.followUpDate || 'Consultation',
        type: 'Diagnosis',
        title: `${d.condition} · ${d.doctorName}`,
        detail: d.clinicalNotes || d.advice || 'Clinical consultation recorded',
      })
    );
    prescriptions.forEach((p) =>
      items.push({
        id: p.prescriptionId,
        date: 'Prescription',
        type: 'Rx',
        title: `${p.medicines.map((m) => m.name).join(', ')}`,
        detail: `Prescribed by ${p.doctorName} · Status: ${p.status}`,
      })
    );
    labOrders.forEach((l) =>
      items.push({
        id: l.orderId,
        date: 'Lab Order',
        type: 'Laboratory',
        title: l.testName,
        detail: `Priority: ${l.priority} · Status: ${l.status}`,
      })
    );
    appointments.forEach((a) =>
      items.push({
        id: a.appointmentId,
        date: a.scheduledFor,
        type: 'Appointment',
        title: `${a.doctorName} (${a.department || 'General'})`,
        detail: `${a.hospitalName || 'Hospital'} · ${a.status}`,
      })
    );
    return items;
  }, [reports, diagnoses, prescriptions, labOrders, appointments]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setBusyMsg('Saving Digital Health Profile...');
    try {
      const targetId = patient?.patientId || `MV-${uid.slice(0, 6).toUpperCase()}-2026`;
      await savePatientProfile({
        isNew: !patient,
        patientId: targetId,
        ownerUid: uid,
        fullName: fullName.trim() || 'Patient User',
        dob,
        gender,
        bloodGroup,
        phone,
        emergencyContactName,
        emergencyContactPhone,
        allergies: allergiesText.split(',').map((s) => s.trim()).filter(Boolean),
        chronicConditions: conditionsText.split(',').map((s) => s.trim()).filter(Boolean),
        currentMedications: medsText.split(',').map((s) => s.trim()).filter(Boolean),
        emergencyQrEnabled: patient?.emergencyQrEnabled ?? true,
        aiSummary: patient?.aiSummary || '',
      });
      await logAuditEvent({
        actorRole: 'patient',
        action: patient ? 'PATIENT_PROFILE_UPDATED' : 'PATIENT_PROFILE_CREATED',
        targetType: 'patient',
        targetId,
        details: 'Updated personal and clinical metadata.',
      });
      await onRefresh();
      setTab('card');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setBusyMsg('');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      // Compress large raster images to keep Firestore document well below limits
      if (file.type.startsWith('image/') && result.length > 260000) {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL('image/jpeg', 0.72);
          setRptFile({
            mimeType: 'image/jpeg',
            dataBase64: compressed,
            previewUrl: compressed,
          });
        };
        img.src = result;
      } else {
        setRptFile({
          mimeType: file.type || 'image/jpeg',
          dataBase64: result,
          previewUrl: result.length <= 320000 ? result : '',
        });
      }
      if (!rptTitle) setRptTitle(file.name.replace(/\.[^.]+$/, ''));
    };
    reader.readAsDataURL(file);
  };

  const handleUploadAndAnalyzeReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patient) return;
    setErrorMsg('');
    setBusyMsg('Running Gemini AI OCR & clinical report analysis...');
    try {
      const aiResult = await analyzeMedicalReportAi({
        title: rptTitle || `${rptCategory} Report`,
        category: rptCategory,
        mimeType: rptFile?.mimeType,
        dataBase64: rptFile?.dataBase64,
        reportText: rptNotes,
      });

      const reportId = makeId('RPT');
      await addPatientReport({
        reportId,
        patientId: patient.patientId,
        patientOwnerUid: uid,
        uploadedByUid: uid,
        title: aiResult.reportTitle || rptTitle || rptCategory,
        category: rptCategory,
        facilityName: aiResult.facilityName || rptFacility || 'Patient Uploaded',
        reportDate: aiResult.reportDate || rptDate,
        fileType: rptFile?.mimeType || 'text/plain',
        previewUrl: rptFile?.previewUrl || '',
        extractedText: aiResult.extractedText,
        aiSummary: aiResult.clinicalSummary,
        findingsJson: JSON.stringify(aiResult.keyFindings || []),
        status: 'analyzed',
      });

      await logAuditEvent({
        actorRole: 'patient',
        action: 'REPORT_UPLOADED_AI_ANALYZED',
        targetType: 'report',
        targetId: reportId,
        details: `Uploaded and extracted ${rptCategory} (${aiResult.keyFindings?.length || 0} findings).`,
      });

      setRptTitle('');
      setRptNotes('');
      setRptFile(null);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setBusyMsg('');
    }
  };

  const handleGenerateAiSummary = async () => {
    if (!patient) return;
    setErrorMsg('');
    setBusyMsg('Synthesizing comprehensive AI Health Summary...');
    try {
      const summary = await generateAiHealthSummary({
        patientProfile: patient,
        reports: reports.map((r) => ({ title: r.title, category: r.category, date: r.reportDate, aiSummary: r.aiSummary })),
        diagnoses,
        prescriptions,
      });
      const formatted = `${summary.executiveSummary}\n\nActive Conditions: ${summary.activeConditions.join(', ') || 'None'}\nMedications: ${summary.medicationOverview}\nRecommended Next Steps: ${summary.recommendedActions.join(' · ')}`;
      await updatePatientAiSummary(patient.patientId, formatted);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate AI summary.');
    } finally {
      setBusyMsg('');
    }
  };

  const handleGenerateTimelineInsights = async () => {
    setErrorMsg('');
    setBusyMsg('Generating AI longitudinal medical timeline...');
    try {
      const res = await generateTimelineInsightsAi(timelineEvents);
      setTimelineInsights(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to analyze timeline.');
    } finally {
      setBusyMsg('');
    }
  };

  const handleConsentDecision = async (consent: ConsentRequest, decision: 'approved' | 'rejected' | 'revoked') => {
    setErrorMsg('');
    setBusyMsg(`Updating consent status to ${decision}...`);
    try {
      await respondToConsentRequest(consent, decision);
      await createNotification({
        recipientUid: consent.requesterUid,
        title: `Consent ${decision}`,
        message: `Patient ${patient?.fullName || consent.patientId} ${decision} your access request.`,
        category: 'consent',
      });
      await logAuditEvent({
        actorRole: 'patient',
        action: `CONSENT_${decision.toUpperCase()}`,
        targetType: 'consent',
        targetId: consent.consentId,
        details: `${decision} access for ${consent.requesterName}.`,
      });
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Consent update failed.');
    } finally {
      setBusyMsg('');
    }
  };

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patient) return;
    setErrorMsg('');
    setBusyMsg('Scheduling hospital appointment...');
    try {
      const hospitals = providers.filter((p) => p.providerType === 'hospital');
      const targetHospital = hospitals[0];
      const appointmentId = makeId('APT');
      await createAppointment({
        appointmentId,
        patientId: patient.patientId,
        patientOwnerUid: uid,
        patientName: patient.fullName,
        hospitalOwnerUid: targetHospital?.ownerUid || uid,
        hospitalName: targetHospital?.name || 'Metro Heart & Vascular Institute',
        doctorName: apptDoctor,
        department: apptDept,
        scheduledFor: apptDate,
        reason: apptReason || 'Follow-up consultation',
        status: 'scheduled',
      });
      setApptReason('');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create appointment.');
    } finally {
      setBusyMsg('');
    }
  };

  // Onboarding state if patient hasn't created a Digital Health Profile yet
  if (!patient) {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="font-display font-bold text-2xl text-slate-900 dark:text-white">
                Create Your Digital Health Profile
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Generate your unique Patient UUID and encrypted Smart Health QR Card, or load a full sample clinical workspace for instant evaluation.
              </p>
            </div>
            <button
              type="button"
              onClick={onSeedDemo}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {seeding ? 'Loading Sample Workspace...' : 'Load Sample Clinical Data'}
            </button>
          </div>

          <form onSubmit={handleSaveProfile} className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Aarav Sharma"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Date of Birth</label>
              <input
                type="date"
                required
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Gender</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as PatientProfile['gender'])}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Blood Group</label>
                <select
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value as PatientProfile['bloodGroup'])}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => (
                    <option key={bg} value={bg}>{bg}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Allergies (comma separated)</label>
              <input
                type="text"
                value={allergiesText}
                onChange={(e) => setAllergiesText(e.target.value)}
                placeholder="Penicillin, Sulfa Drugs"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Chronic Conditions</label>
              <input
                type="text"
                value={conditionsText}
                onChange={(e) => setConditionsText(e.target.value)}
                placeholder="Mild Hypertension"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Emergency Contact Name</label>
              <input
                type="text"
                value={emergencyContactName}
                onChange={(e) => setEmergencyContactName(e.target.value)}
                placeholder="Priya Sharma"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div className="md:col-span-2 lg:col-span-3 flex items-center justify-end pt-2">
              <button
                type="submit"
                disabled={Boolean(busyMsg)}
                className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold transition-colors"
              >
                {busyMsg || 'Create Smart Health Card'}
              </button>
            </div>
          </form>
          {errorMsg && <p className="mt-3 text-xs text-rose-600">{errorMsg}</p>}
        </div>
      </div>
    );
  }

  const pendingConsents = consents.filter((c) => c.status === 'pending');

  return (
    <div className="space-y-6">
      {/* Mobile OTP Verification Banner if not verified yet */}
      {!mobileVerified && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
            Verify your mobile number via OTP to bind a signed JWT session to your Smart Health Card.
          </div>
          <button
            type="button"
            onClick={onRequireOtp}
            className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            Verify Mobile OTP
          </button>
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        {[
          { id: 'card', label: 'Health Card & QR' },
          { id: 'timeline', label: `Timeline (${timelineEvents.length})` },
          { id: 'reports', label: `Reports (${reports.length})` },
          { id: 'prescriptions', label: `Rx & Labs (${prescriptions.length + labOrders.length})` },
          { id: 'appointments', label: `Appointments (${appointments.length})` },
          { id: 'consents', label: `Consent (${pendingConsents.length} pending)` },
          { id: 'assistant', label: 'AI Chat Assistant' },
          { id: 'profile', label: 'Edit Profile' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as PatientTab)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {busyMsg && (
        <div className="text-xs font-medium text-sky-700 dark:text-sky-400">{busyMsg}</div>
      )}
      {errorMsg && (
        <div className="text-xs font-medium text-rose-600 dark:text-rose-400">{errorMsg}</div>
      )}

      {/* TAB 1: Digital Health Card & AI Summary */}
      {tab === 'card' && (
        <div className="space-y-6">
          <DigitalHealthCard
            patient={patient}
            onQrGenerated={onQrGenerated}
            onToggleEmergency={async (next) => {
              await savePatientProfile({ ...patient, emergencyQrEnabled: next });
              await logAuditEvent({
                actorRole: 'patient',
                action: next ? 'EMERGENCY_QR_ENABLED' : 'EMERGENCY_QR_DISABLED',
                targetType: 'patient',
                targetId: patient.patientId,
              });
              await onRefresh();
            }}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                    AI Clinical Health Summary
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Doctor-friendly synthesis of history, medications, allergies, and reports
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateAiSummary}
                  disabled={Boolean(busyMsg)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Refresh AI Summary
                </button>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                {patient.aiSummary || 'Click "Refresh AI Summary" to synthesize your medical records with Gemini AI.'}
              </p>
              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Recorded Allergies</div>
                  <div className="font-semibold text-rose-600 dark:text-rose-400 mt-0.5">
                    {patient.allergies?.join(', ') || 'None'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Chronic Conditions</div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {patient.chronicConditions?.join(', ') || 'None'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Current Medications</div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {patient.currentMedications?.join(', ') || 'None'}
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <VitalsSparkChart
                title="Longitudinal Vitals Trend"
                subtitle="Tracked across recent clinical visits"
                points={[
                  { label: 'Aug', systolic: 132, heartRate: 76 },
                  { label: 'Sep', systolic: 128, heartRate: 74 },
                  { label: 'Oct', systolic: 124, heartRate: 73 },
                  { label: 'Nov', systolic: 122, heartRate: 71 },
                  { label: 'Dec', systolic: 118, heartRate: 72 },
                ]}
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Interactive Medical Timeline */}
      {tab === 'timeline' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-display font-semibold text-lg text-slate-900 dark:text-white">
                Automated Medical Timeline
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Chronological history of consultations, lab reports, prescriptions, and appointments
              </p>
            </div>
            <button
              type="button"
              onClick={handleGenerateTimelineInsights}
              disabled={Boolean(busyMsg)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              AI Timeline Insights
            </button>
          </div>

          {timelineInsights && (
            <div className="rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/30 p-4 space-y-2">
              <div className="text-xs font-semibold text-sky-700 dark:text-sky-400">
                AI Longitudinal Care Narrative
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                {timelineInsights.narrativeSummary}
              </p>
            </div>
          )}

          {timelineEvents.length === 0 ? (
            <div className="text-sm text-slate-500 py-8 text-center">
              No medical events recorded yet. Upload a report or schedule an appointment to populate your timeline.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {timelineEvents.map((ev) => (
                <div key={ev.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-sky-600 dark:text-sky-400">
                      {ev.type} · <span className="font-mono tabular-nums text-slate-500">{ev.date}</span>
                    </div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-white mt-0.5">{ev.title}</div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{ev.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Uploaded Reports & AI OCR */}
      {tab === 'reports' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleUploadAndAnalyzeReport}
            className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <FilePlus2 className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                Upload & AI-Analyze Report
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Supports Blood Reports, ECG, X-Ray, MRI, CT Scan images, or PDFs. Gemini AI extracts structured measurements automatically.
            </p>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Report Title</label>
              <input
                type="text"
                value={rptTitle}
                onChange={(e) => setRptTitle(e.target.value)}
                placeholder="e.g. Fasting Lipid & HbA1c Panel"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Category</label>
                <select
                  value={rptCategory}
                  onChange={(e) => setRptCategory(e.target.value as MedicalReport['category'])}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  {['Blood Report', 'ECG', 'X-Ray', 'MRI', 'CT Scan', 'Prescription', 'Discharge Summary', 'Other'].map(
                    (c) => (
                      <option key={c} value={c}>{c}</option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Report Date</label>
                <input
                  type="date"
                  value={rptDate}
                  onChange={(e) => setRptDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Diagnostic Facility</label>
              <input
                type="text"
                value={rptFacility}
                onChange={(e) => setRptFacility(e.target.value)}
                placeholder="Cityside Medical Laboratory"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Upload File (Image / PDF)</label>
              <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs text-slate-600 dark:text-slate-300 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <Upload className="w-4 h-4 text-sky-600" />
                <span>{rptFile ? `File ready (${rptFile.mimeType})` : 'Choose Blood Report, ECG, X-Ray, or PDF'}</span>
                <input type="file" accept="image/*,application/pdf" onChange={handleFileChange} className="hidden" />
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Optional Report Text / Lab Values
              </label>
              <textarea
                rows={3}
                value={rptNotes}
                onChange={(e) => setRptNotes(e.target.value)}
                placeholder="Paste lab measurements if uploading without a scan..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={Boolean(busyMsg) || (!rptFile && !rptNotes.trim())}
              className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              Upload & Extract with AI
            </button>
          </form>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white mb-4">
              Medical Report Vault ({reports.length})
            </h3>
            {reports.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No medical reports uploaded yet.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {reports.map((r) => (
                  <div key={r.reportId} className="py-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {r.category} · {r.facilityName || 'Facility'} ·{' '}
                        <span className="font-mono tabular-nums">{r.reportDate || 'Recent'}</span>
                      </div>
                      <div className="font-semibold text-sm text-slate-900 dark:text-white truncate mt-0.5">
                        {r.title}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 mt-1">
                        {r.aiSummary}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedReport(r)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      View Report
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Prescriptions & Lab Orders */}
      {tab === 'prescriptions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex items-center gap-2 mb-4">
              <Pill className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                Digital Prescriptions ({prescriptions.length})
              </h3>
            </div>
            {prescriptions.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">No digital prescriptions issued yet.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {prescriptions.map((rx) => (
                  <div key={rx.prescriptionId} className="py-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">{rx.doctorName}</span>
                      <span className="font-mono uppercase text-emerald-700 dark:text-emerald-400 font-semibold">
                        {rx.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                      {rx.medicines.map((m, i) => (
                        <div key={i}>
                          <span className="font-medium text-slate-900 dark:text-white">{m.name}</span> — {m.dosage} ·{' '}
                          {m.frequency} · {m.duration}
                        </div>
                      ))}
                    </div>
                    {rx.safetySummary && (
                      <div className="text-xs text-sky-700 dark:text-sky-400">
                        AI Safety Check ({rx.safetyStatus || 'safe'}): {rx.safetySummary}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex items-center gap-2 mb-4">
              <TestTube2 className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                Laboratory Test Requests ({labOrders.length})
              </h3>
            </div>
            {labOrders.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">No laboratory requests found.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {labOrders.map((order) => (
                  <div key={order.orderId} className="py-4 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">{order.testName}</span>
                      <span className="font-mono text-sky-600 dark:text-sky-400 font-semibold">
                        {order.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Ordered by {order.doctorName} · {order.labName || 'Cityside Lab'} · Priority: {order.priority}
                    </div>
                    {order.resultSummary && (
                      <div className="text-xs text-slate-700 dark:text-slate-300 mt-1">{order.resultSummary}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Appointments */}
      {tab === 'appointments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleBookAppointment}
            className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                Book Consultation
              </h3>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Doctor</label>
              <input
                type="text"
                required
                value={apptDoctor}
                onChange={(e) => setApptDoctor(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Department</label>
              <input
                type="text"
                value={apptDept}
                onChange={(e) => setApptDept(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Date & Time</label>
              <input
                type="text"
                required
                value={apptDate}
                onChange={(e) => setApptDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Reason</label>
              <input
                type="text"
                value={apptReason}
                onChange={(e) => setApptReason(e.target.value)}
                placeholder="Annual cardiac checkup"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={Boolean(busyMsg)}
              className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold transition-colors"
            >
              Schedule Appointment
            </button>
          </form>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white mb-4">
              Upcoming & Past Appointments
            </h3>
            {appointments.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No appointments scheduled.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {appointments.map((a) => (
                  <div key={a.appointmentId} className="py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold text-sm text-slate-900 dark:text-white">
                        {a.doctorName} · {a.department || 'General'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {a.hospitalName || 'Hospital'} · <span className="font-mono">{a.scheduledFor}</span>
                      </div>
                      {a.reason && <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">{a.reason}</div>}
                    </div>
                    <span className="text-xs font-semibold capitalize text-sky-600 dark:text-sky-400">
                      {a.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: Consent Management */}
      {tab === 'consents' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center gap-2 mb-4">
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <div>
              <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                Doctor Access & Consent Control
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Approve incoming QR scan requests or revoke active provider permissions instantaneously.
              </p>
            </div>
          </div>

          {consents.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              No provider consent requests yet. When a doctor scans your QR code, their request appears here immediately.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {consents.map((c) => (
                <div key={c.consentId} className="py-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {c.requesterRole.toUpperCase()} · {c.facilityName || 'Healthcare Facility'} · Status:{' '}
                      <span className="font-semibold text-slate-900 dark:text-white capitalize">{c.status}</span>
                    </div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-white mt-0.5">
                      {c.requesterName}
                    </div>
                    {c.purpose && <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{c.purpose}</div>}
                  </div>
                  <div className="flex items-center gap-2">
                    {c.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleConsentDecision(c, 'approved')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve Access
                        </button>
                        <button
                          type="button"
                          onClick={() => handleConsentDecision(c, 'rejected')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Deny
                        </button>
                      </>
                    )}
                    {c.status === 'approved' && (
                      <button
                        type="button"
                        onClick={() => handleConsentDecision(c, 'revoked')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-200 dark:border-rose-900 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Revoke Access
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 7: AI Chat Assistant */}
      {tab === 'assistant' && (
        <AiChatPanel
          patientContext={{
            profile: patient,
            reports: reports.map((r) => ({
              title: r.title,
              category: r.category,
              date: r.reportDate,
              aiSummary: r.aiSummary,
              extractedText: r.extractedText,
            })),
            diagnoses,
            prescriptions,
            appointments,
          }}
        />
      )}

      {/* TAB 8: Edit Health Profile */}
      {tab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Date of Birth</label>
            <input
              type="date"
              required
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Gender</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as PatientProfile['gender'])}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Blood Group</label>
              <select
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value as PatientProfile['bloodGroup'])}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              >
                {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => (
                  <option key={bg} value={bg}>{bg}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Phone</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Emergency Contact Name</label>
            <input
              type="text"
              value={emergencyContactName}
              onChange={(e) => setEmergencyContactName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Emergency Contact Phone</label>
            <input
              type="text"
              value={emergencyContactPhone}
              onChange={(e) => setEmergencyContactPhone(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Allergies (comma separated)</label>
            <input
              type="text"
              value={allergiesText}
              onChange={(e) => setAllergiesText(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Chronic Conditions</label>
            <input
              type="text"
              value={conditionsText}
              onChange={(e) => setConditionsText(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Current Medications</label>
            <input
              type="text"
              value={medsText}
              onChange={(e) => setMedsText(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
          </div>
          <div className="md:col-span-2 lg:col-span-3 flex justify-end pt-2">
            <button
              type="submit"
              disabled={Boolean(busyMsg)}
              className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold transition-colors"
            >
              Save Changes
            </button>
          </div>
        </form>
      )}

      <ReportViewerModal report={selectedReport} onClose={() => setSelectedReport(null)} />
    </div>
  );
};
