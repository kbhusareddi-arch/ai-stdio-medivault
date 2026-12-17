import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Pill,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  TestTube2,
} from 'lucide-react';
import type {
  AiHealthSummaryResponse,
  ConsentRequest,
  DiagnosisRecord,
  DrugInteractionResponse,
  EmergencyCard,
  MedicalReport,
  PatientProfile,
  PrescribedMedicine,
  ProviderEntity,
} from '../../types/medivault';
import {
  addPatientDiagnosis,
  createConsentRequest,
  createLabOrder,
  createNotification,
  createPrescriptionOrder,
  fetchPatientById,
  fetchPatientDiagnoses,
  fetchPatientReports,
  logAuditEvent,
  makeId,
} from '../../services/medivaultDb';
import { checkDrugInteractionsAi, generateAiHealthSummary } from '../../services/api';
import { QrScannerPanel } from '../QrScannerPanel';
import { ReportViewerModal } from '../ReportViewerModal';

interface DoctorDashboardProps {
  uid: string;
  doctorName: string;
  providers: ProviderEntity[];
  requesterConsents: ConsentRequest[];
  sampleQrString?: string;
  onRefresh: () => Promise<void>;
}

export const DoctorDashboard: React.FC<DoctorDashboardProps> = ({
  uid,
  doctorName,
  providers,
  requesterConsents,
  sampleQrString,
  onRefresh,
}) => {
  const [scannedPatientId, setScannedPatientId] = useState('');
  const [emergencyCard, setEmergencyCard] = useState<EmergencyCard | null>(null);
  const [patientRecord, setPatientRecord] = useState<PatientProfile | null>(null);
  const [patientReports, setPatientReports] = useState<MedicalReport[]>([]);
  const [patientDiagnoses, setPatientDiagnoses] = useState<DiagnosisRecord[]>([]);
  const [consentPending, setConsentPending] = useState(false);
  const [aiBrief, setAiBrief] = useState<AiHealthSummaryResponse | null>(null);
  const [selectedReport, setSelectedReport] = useState<MedicalReport | null>(null);
  const [busyMsg, setBusyMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Diagnosis form
  const [condition, setCondition] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [advice, setAdvice] = useState('');
  const [followUpDate, setFollowUpDate] = useState('2027-01-15');

  // Prescription & AI Drug Interaction form
  const [medName, setMedName] = useState('Amoxicillin');
  const [medDosage, setMedDosage] = useState('500mg');
  const [medFreq, setMedFreq] = useState('Twice daily');
  const [medDuration, setMedDuration] = useState('7 days');
  const [rxNotes, setRxNotes] = useState('Take after meals.');
  const [drugSafety, setDrugSafety] = useState<DrugInteractionResponse | null>(null);

  // Lab Order form
  const [labTestName, setLabTestName] = useState('Comprehensive Metabolic Panel (CMP)');
  const [labPriority, setLabPriority] = useState<'Routine' | 'Urgent' | 'STAT'>('Routine');
  const [labNotes, setLabNotes] = useState('');

  const doctorProfile = providers.find((p) => p.providerType === 'doctor');
  const activeDoctorName = doctorProfile?.name || doctorName || 'Dr. Sarah Chen, MD';

  const loadAuthorizedPatient = async (patientId: string) => {
    setErrorMsg('');
    setBusyMsg(`Loading consented medical records for ${patientId}...`);
    try {
      const profile = await fetchPatientById(patientId);
      if (!profile) {
        setConsentPending(true);
        return;
      }
      const [reports, diagnoses] = await Promise.all([
        fetchPatientReports(patientId),
        fetchPatientDiagnoses(patientId),
      ]);
      setPatientRecord(profile);
      setPatientReports(reports);
      setPatientDiagnoses(diagnoses);
      setConsentPending(false);
    } catch {
      // Firestore denied read because patient hasn't approved consent yet!
      setPatientRecord(null);
      setConsentPending(true);
    } finally {
      setBusyMsg('');
    }
  };

  const handleVerifiedScan = async (scan: {
    patientUuid: string;
    patientOwnerUid: string;
    emergencyEnabled: boolean;
    emergencyCard: EmergencyCard | null;
  }) => {
    setScannedPatientId(scan.patientUuid);
    setEmergencyCard(scan.emergencyCard);
    setAiBrief(null);
    setDrugSafety(null);

    // Check if an explicit approved consent grant exists for this doctor
    const hasApprovedGrant = requesterConsents.some(
      (c) => c.patientId === scan.patientUuid && c.status === 'approved'
    );
    if (hasApprovedGrant) {
      await loadAuthorizedPatient(scan.patientUuid);
      await logAuditEvent({
        actorRole: 'doctor',
        action: 'DOCTOR_ACCESSED_CONSENTED_RECORD',
        targetType: 'patient',
        targetId: scan.patientUuid,
      });
      return;
    }

    // Create consent request & notify patient
    const consentId = makeId('CNS');
    await createConsentRequest({
      consentId,
      patientId: scan.patientUuid,
      patientOwnerUid: scan.patientOwnerUid,
      requesterUid: uid,
      requesterName: activeDoctorName,
      requesterRole: 'doctor',
      facilityName: doctorProfile?.hospitalName || 'Metro Heart & Vascular Institute',
      purpose: 'Clinical consultation, report review, and digital prescription.',
      emergencyMode: scan.emergencyEnabled,
    });
    await createNotification({
      recipientUid: scan.patientOwnerUid,
      title: 'Consent Request from Doctor',
      message: `${activeDoctorName} scanned your Health QR Card (${scan.patientUuid}) and requested access to your medical history.`,
      category: 'consent',
    });
    await logAuditEvent({
      actorRole: 'doctor',
      action: 'QR_SCANNED_CONSENT_REQUESTED',
      targetType: 'patient',
      targetId: scan.patientUuid,
      details: `Consent request ${consentId} sent to patient.`,
    });
    setPatientRecord(null);
    setConsentPending(true);
    await onRefresh();
  };

  const handleGenerateBrief = async () => {
    if (!patientRecord) return;
    setErrorMsg('');
    setBusyMsg('Generating AI Clinical Brief...');
    try {
      const brief = await generateAiHealthSummary({
        patientProfile: patientRecord,
        reports: patientReports.map((r) => ({
          title: r.title,
          category: r.category,
          reportDate: r.reportDate,
          aiSummary: r.aiSummary,
          extractedText: r.extractedText,
        })),
        diagnoses: patientDiagnoses,
        prescriptions: [],
      });
      setAiBrief(brief);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate AI brief.');
    } finally {
      setBusyMsg('');
    }
  };

  const handleCheckDrugSafety = async () => {
    if (!patientRecord || !medName.trim()) return;
    setErrorMsg('');
    setBusyMsg('Checking drug interactions & patient allergies with Gemini AI...');
    try {
      const res = await checkDrugInteractionsAi({
        proposedMedicines: [{ name: medName, dosage: medDosage, frequency: medFreq, duration: medDuration }],
        allergies: patientRecord.allergies || [],
        currentMedications: patientRecord.currentMedications || [],
        chronicConditions: patientRecord.chronicConditions || [],
      });
      setDrugSafety(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Drug safety check failed.');
    } finally {
      setBusyMsg('');
    }
  };

  const handleAddDiagnosis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientRecord || !condition.trim()) return;
    setBusyMsg('Saving diagnosis & updating patient timeline...');
    try {
      const diagnosisId = makeId('DX');
      await addPatientDiagnosis({
        diagnosisId,
        patientId: patientRecord.patientId,
        doctorUid: uid,
        doctorName: activeDoctorName,
        hospitalName: doctorProfile?.hospitalName || 'Metro Heart & Vascular Institute',
        condition,
        clinicalNotes,
        advice,
        followUpDate,
      });
      await createNotification({
        recipientUid: patientRecord.ownerUid,
        title: 'New Diagnosis Added',
        message: `${activeDoctorName} added diagnosis "${condition}" with follow-up on ${followUpDate}.`,
        category: 'report',
      });
      setCondition('');
      setClinicalNotes('');
      setAdvice('');
      await loadAuthorizedPatient(patientRecord.patientId);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add diagnosis.');
    } finally {
      setBusyMsg('');
    }
  };

  const handleIssuePrescription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientRecord || !medName.trim()) return;
    setBusyMsg('Issuing digital prescription to Pharmacy...');
    try {
      const pharmacy = providers.find((p) => p.providerType === 'pharmacy');
      const prescriptionId = makeId('RX');
      const medicines: PrescribedMedicine[] = [
        { name: medName, dosage: medDosage, frequency: medFreq, duration: medDuration, instructions: rxNotes },
      ];
      await createPrescriptionOrder({
        prescriptionId,
        patientId: patientRecord.patientId,
        patientOwnerUid: patientRecord.ownerUid,
        patientName: patientRecord.fullName,
        doctorUid: uid,
        doctorName: activeDoctorName,
        pharmacyOwnerUid: pharmacy?.ownerUid || uid,
        pharmacyName: pharmacy?.name || 'CarePlus Digital Pharmacy',
        medicines,
        notes: rxNotes,
        safetyStatus: drugSafety?.overallRisk || 'safe',
        safetySummary: drugSafety?.summary || 'Verified by prescribing physician.',
      });
      await createNotification({
        recipientUid: patientRecord.ownerUid,
        title: 'Digital Prescription Issued',
        message: `${activeDoctorName} prescribed ${medName} ${medDosage} and routed it to ${pharmacy?.name || 'CarePlus Digital Pharmacy'}.`,
        category: 'prescription',
      });
      await logAuditEvent({
        actorRole: 'doctor',
        action: 'DIGITAL_PRESCRIPTION_ISSUED',
        targetType: 'prescription',
        targetId: prescriptionId,
        details: `Prescribed ${medName} (${drugSafety?.overallRisk || 'unchecked'}).`,
      });
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to issue prescription.');
    } finally {
      setBusyMsg('');
    }
  };

  const handleCreateLabOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientRecord || !labTestName.trim()) return;
    setBusyMsg('Sending laboratory test request...');
    try {
      const lab = providers.find((p) => p.providerType === 'laboratory');
      const orderId = makeId('LAB');
      await createLabOrder({
        orderId,
        patientId: patientRecord.patientId,
        patientOwnerUid: patientRecord.ownerUid,
        patientName: patientRecord.fullName,
        doctorUid: uid,
        doctorName: activeDoctorName,
        labOwnerUid: lab?.ownerUid || uid,
        labName: lab?.name || 'Cityside Medical Laboratory',
        testName: labTestName,
        priority: labPriority,
        clinicalNotes: labNotes,
      });
      await createNotification({
        recipientUid: patientRecord.ownerUid,
        title: 'Laboratory Test Ordered',
        message: `${activeDoctorName} requested ${labTestName} (${labPriority}).`,
        category: 'report',
      });
      setLabNotes('');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create lab request.');
    } finally {
      setBusyMsg('');
    }
  };

  const approvedConsents = requesterConsents.filter((c) => c.status === 'approved');

  return (
    <div className="space-y-6">
      <QrScannerPanel onVerifiedScan={handleVerifiedScan} sampleQrString={sampleQrString} />

      {/* Approved Active Patients Quick Open */}
      {approvedConsents.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-3">
            Consented Patient Records ({approvedConsents.length})
          </div>
          <div className="flex flex-wrap gap-2">
            {approvedConsents.map((c) => (
              <button
                key={c.consentId}
                type="button"
                onClick={() => {
                  setScannedPatientId(c.patientId);
                  loadAuthorizedPatient(c.patientId);
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors ${
                  patientRecord?.patientId === c.patientId
                    ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span className="font-mono">{c.patientId}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {busyMsg && <div className="text-xs font-medium text-sky-700 dark:text-sky-400">{busyMsg}</div>}
      {errorMsg && <div className="text-xs font-medium text-rose-600 dark:text-rose-400">{errorMsg}</div>}

      {/* Emergency QR Data Banner (when enabled on patient's card) */}
      {emergencyCard && emergencyCard.enabled && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-5">
          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-semibold text-sm mb-2">
            <ShieldAlert className="w-4 h-4" />
            <span>Emergency QR Mode Summary ({emergencyCard.patientId})</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs text-slate-800 dark:text-slate-200">
            <div>Name: <strong>{emergencyCard.fullName}</strong></div>
            <div>Blood Group: <strong className="font-mono">{emergencyCard.bloodGroup}</strong></div>
            <div>Allergies: <strong className="text-rose-700 dark:text-rose-400">{emergencyCard.allergies.join(', ') || 'None'}</strong></div>
            <div>ICE Contact: <strong>{emergencyCard.emergencyContactName} ({emergencyCard.emergencyContactPhone})</strong></div>
          </div>
        </div>
      )}

      {/* Pending Consent Wait Gate */}
      {consentPending && !patientRecord && scannedPatientId && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-amber-500 mx-auto" />
          <h3 className="font-display font-semibold text-lg text-slate-900 dark:text-white">
            Awaiting Patient Consent Approval
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
            Consent request sent for Patient <span className="font-mono font-semibold">{scannedPatientId}</span>. Switch to the Patient portal to approve the request, then click Check Approval below.
          </p>
          <button
            type="button"
            onClick={() => loadAuthorizedPatient(scannedPatientId)}
            className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors"
          >
            Check Consent & Open Records
          </button>
        </div>
      )}

      {/* Unlocked Patient Clinical Workspace */}
      {patientRecord && (
        <div className="space-y-6">
          {/* Patient Clinical Header */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                  Consent Active · {patientRecord.patientId}
                </div>
                <h3 className="font-display font-bold text-xl text-slate-900 dark:text-white mt-0.5">
                  {patientRecord.fullName}
                </h3>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  DOB: {patientRecord.dob} · {patientRecord.gender} · Blood Group:{' '}
                  <strong className="font-mono text-slate-900 dark:text-white">{patientRecord.bloodGroup}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={handleGenerateBrief}
                disabled={Boolean(busyMsg)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Generate AI Clinical Brief
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">Documented Allergies</div>
                <div className="font-semibold text-rose-600 dark:text-rose-400 mt-0.5">
                  {patientRecord.allergies?.join(', ') || 'None'}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Chronic Conditions</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {patientRecord.chronicConditions?.join(', ') || 'None'}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Active Medications</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {patientRecord.currentMedications?.join(', ') || 'None'}
                </div>
              </div>
            </div>

            {aiBrief && (
              <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="text-xs font-semibold text-sky-700 dark:text-sky-400">
                  AI Doctor Summary
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  {aiBrief.executiveSummary}
                </p>
                {aiBrief.criticalAlerts.length > 0 && (
                  <div className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                    Alerts: {aiBrief.criticalAlerts.join(' · ')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Patient Reports */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h4 className="font-display font-semibold text-base text-slate-900 dark:text-white mb-3">
              Patient Medical Reports ({patientReports.length})
            </h4>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {patientReports.map((r) => (
                <div key={r.reportId} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-white">{r.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {r.category} · {r.reportDate} · {r.aiSummary}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedReport(r)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Inspect
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Action Forms: Diagnosis, e-Prescription + Drug Checker, Lab Request */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Add Diagnosis */}
            <form
              onSubmit={handleAddDiagnosis}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-sky-600" />
                <h4 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                  Add Diagnosis & Follow-Up
                </h4>
              </div>
              <input
                type="text"
                required
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                placeholder="Diagnosis / Condition"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
              <textarea
                rows={2}
                value={clinicalNotes}
                onChange={(e) => setClinicalNotes(e.target.value)}
                placeholder="Clinical findings & assessment"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={advice}
                onChange={(e) => setAdvice(e.target.value)}
                placeholder="Patient care advice"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
              <div>
                <label className="block text-xs text-slate-500 mb-1">Next Follow-Up Date</label>
                <input
                  type="date"
                  value={followUpDate}
                  onChange={(e) => setFollowUpDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={Boolean(busyMsg)}
                className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors"
              >
                Save Diagnosis
              </button>
            </form>

            {/* Digital Prescription + AI Drug Interaction & Allergy Checker */}
            <form
              onSubmit={handleIssuePrescription}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Pill className="w-4 h-4 text-emerald-600" />
                <h4 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                  Digital Prescription & Allergy Check
                </h4>
              </div>
              <input
                type="text"
                required
                value={medName}
                onChange={(e) => setMedName(e.target.value)}
                placeholder="Medicine name (try Penicillin or Amoxicillin to test allergy check)"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={medDosage}
                  onChange={(e) => setMedDosage(e.target.value)}
                  placeholder="Dosage"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-xs"
                />
                <input
                  type="text"
                  value={medFreq}
                  onChange={(e) => setMedFreq(e.target.value)}
                  placeholder="Frequency"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-xs"
                />
                <input
                  type="text"
                  value={medDuration}
                  onChange={(e) => setMedDuration(e.target.value)}
                  placeholder="Duration"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-xs"
                />
              </div>
              <input
                type="text"
                value={rxNotes}
                onChange={(e) => setRxNotes(e.target.value)}
                placeholder="Dispensing instructions"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
              />

              <button
                type="button"
                onClick={handleCheckDrugSafety}
                disabled={Boolean(busyMsg)}
                className="w-full py-2 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 text-xs font-semibold hover:bg-sky-100 transition-colors"
              >
                Run AI Drug & Allergy Safety Check
              </button>

              {drugSafety && (
                <div
                  className={`rounded-xl p-3 text-xs space-y-1 border ${
                    drugSafety.overallRisk === 'high_risk'
                      ? 'border-rose-300 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                      : drugSafety.overallRisk === 'caution'
                        ? 'border-amber-300 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                        : 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold uppercase">
                    {drugSafety.overallRisk === 'safe' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    )}
                    Risk: {drugSafety.overallRisk.replace('_', ' ')}
                  </div>
                  <p>{drugSafety.summary}</p>
                  {drugSafety.allergyConflicts.map((c, idx) => (
                    <div key={idx} className="font-semibold">
                      Allergy Conflict: {c.medicine} vs {c.allergen} ({c.severity}) — {c.explanation}
                    </div>
                  ))}
                </div>
              )}

              <button
                type="submit"
                disabled={Boolean(busyMsg)}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
              >
                Send Digital Prescription to Pharmacy
              </button>
            </form>

            {/* Generate Lab Request */}
            <form
              onSubmit={handleCreateLabOrder}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3"
            >
              <div className="flex items-center gap-2">
                <TestTube2 className="w-4 h-4 text-sky-600" />
                <h4 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                  Order Laboratory Test
                </h4>
              </div>
              <input
                type="text"
                required
                value={labTestName}
                onChange={(e) => setLabTestName(e.target.value)}
                placeholder="Test name (e.g. HbA1c, Troponin-I)"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              />
              <select
                value={labPriority}
                onChange={(e) => setLabPriority(e.target.value as 'Routine' | 'Urgent' | 'STAT')}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
              >
                <option value="Routine">Routine</option>
                <option value="Urgent">Urgent</option>
                <option value="STAT">STAT</option>
              </select>
              <textarea
                rows={3}
                value={labNotes}
                onChange={(e) => setLabNotes(e.target.value)}
                placeholder="Clinical notes for laboratory technician"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={Boolean(busyMsg)}
                className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors"
              >
                Dispatch Lab Request
              </button>
            </form>
          </div>
        </div>
      )}

      <ReportViewerModal report={selectedReport} onClose={() => setSelectedReport(null)} />
    </div>
  );
};
