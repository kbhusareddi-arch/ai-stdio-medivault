import React, { useState } from 'react';
import { Building2, CalendarCheck, Plus, UserCheck } from 'lucide-react';
import type { Appointment, EmergencyCard, PatientProfile, ProviderEntity } from '../../types/medivault';
import {
  createConsentRequest,
  createNotification,
  makeId,
  registerProviderEntity,
  updateAppointmentStatus,
} from '../../services/medivaultDb';
import { QrScannerPanel } from '../QrScannerPanel';
import { MetricBarChart } from '../HealthCharts';

interface HospitalDashboardProps {
  uid: string;
  providers: ProviderEntity[];
  appointments: Appointment[];
  patients: PatientProfile[];
  sampleQrString?: string;
  onRefresh: () => Promise<void>;
}

export const HospitalDashboard: React.FC<HospitalDashboardProps> = ({
  uid,
  providers,
  appointments,
  patients,
  sampleQrString,
  onRefresh,
}) => {
  const [docName, setDocName] = useState('');
  const [docSpecialty, setDocSpecialty] = useState('Internal Medicine');
  const [docLicense, setDocLicense] = useState('');
  const [qrStatus, setQrStatus] = useState('');
  const [emergencyPreview, setEmergencyPreview] = useState<EmergencyCard | null>(null);

  const doctors = providers.filter((p) => p.providerType === 'doctor');
  const hospitals = providers.filter((p) => p.providerType === 'hospital');

  const handleAddDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docName.trim()) return;
    await registerProviderEntity({
      providerId: makeId('PRV'),
      ownerUid: uid,
      providerType: 'doctor',
      name: docName,
      specialty: docSpecialty,
      licenseNumber: docLicense || `MED-${Math.floor(10000 + Math.random() * 90000)}`,
      hospitalName: hospitals[0]?.name || 'Metro Heart & Vascular Institute',
      city: 'San Francisco',
    });
    setDocName('');
    setDocLicense('');
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Hospital Doctors</div>
          <div className="font-display font-bold text-2xl text-slate-900 dark:text-white tabular-nums mt-1">
            {doctors.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Active Patients</div>
          <div className="font-display font-bold text-2xl text-slate-900 dark:text-white tabular-nums mt-1">
            {patients.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Scheduled Visits</div>
          <div className="font-display font-bold text-2xl text-sky-600 dark:text-sky-400 tabular-nums mt-1">
            {appointments.filter((a) => a.status === 'scheduled').length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Completed Visits</div>
          <div className="font-display font-bold text-2xl text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
            {appointments.filter((a) => a.status === 'completed').length}
          </div>
        </div>
      </div>

      {/* Front-Desk QR Verification */}
      <QrScannerPanel
        sampleQrString={sampleQrString}
        onVerifiedScan={async (scan) => {
          setEmergencyPreview(scan.emergencyCard);
          await createConsentRequest({
            consentId: makeId('CNS'),
            patientId: scan.patientUuid,
            patientOwnerUid: scan.patientOwnerUid,
            requesterUid: uid,
            requesterName: hospitals[0]?.name || 'Metro Heart & Vascular Institute',
            requesterRole: 'hospital',
            facilityName: hospitals[0]?.name || 'Metro Heart & Vascular Institute',
            purpose: 'Hospital admission & appointment check-in verification',
            emergencyMode: scan.emergencyEnabled,
          });
          await createNotification({
            recipientUid: scan.patientOwnerUid,
            title: 'Hospital Check-In QR Verified',
            message: `${hospitals[0]?.name || 'Hospital'} verified your QR card for admission check-in.`,
            category: 'appointment',
          });
          setQrStatus(`Verified check-in QR for ${scan.patientUuid}. Consent request dispatched.`);
          await onRefresh();
        }}
      />

      {qrStatus && (
        <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{qrStatus}</div>
      )}
      {emergencyPreview && emergencyPreview.enabled && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/70 dark:bg-amber-950/30 p-4 text-xs">
          Emergency Triage Info: <strong>{emergencyPreview.fullName}</strong> · Blood{' '}
          <strong className="font-mono">{emergencyPreview.bloodGroup}</strong> · Allergies:{' '}
          <strong>{emergencyPreview.allergies.join(', ') || 'None'}</strong>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Doctor Roster & Registration */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-sky-600" />
            <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
              Hospital Doctor Directory
            </h3>
          </div>

          <form onSubmit={handleAddDoctor} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              required
              value={docName}
              onChange={(e) => setDocName(e.target.value)}
              placeholder="Dr. Name"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={docSpecialty}
              onChange={(e) => setDocSpecialty(e.target.value)}
              placeholder="Specialty"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold px-3 py-2"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Doctor
            </button>
          </form>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {doctors.map((d) => (
              <div key={d.providerId} className="py-3 flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">{d.name}</div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {d.specialty} · License {d.licenseNumber || 'Pending'}
                  </div>
                </div>
                <span className={d.verified ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                  {d.verified ? 'Verified' : 'Sandbox'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Appointment Queue + Analytics */}
        <div className="lg:col-span-6 space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex items-center gap-2 mb-4">
              <CalendarCheck className="w-5 h-5 text-emerald-600" />
              <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                Appointment Management
              </h3>
            </div>
            {appointments.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">No appointments queued.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {appointments.map((a) => (
                  <div key={a.appointmentId} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {a.patientName || a.patientId} → {a.doctorName}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 font-mono">{a.scheduledFor}</div>
                    </div>
                    {a.status === 'scheduled' ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await updateAppointmentStatus(a.appointmentId, 'completed');
                            await onRefresh();
                          }}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold"
                        >
                          Complete
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateAppointmentStatus(a.appointmentId, 'cancelled');
                            await onRefresh();
                          }}
                          className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <span className="capitalize font-semibold text-slate-600 dark:text-slate-300">
                        {a.status}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <MetricBarChart
            title="Hospital Department Throughput"
            subtitle="Active workload distribution"
            items={[
              { label: 'Cardiology Consultations', value: Math.max(appointments.length, 4), tone: 'blue' },
              { label: 'QR Triage Verifications', value: Math.max(patients.length * 2, 3), tone: 'green' },
              { label: 'On-Duty Specialists', value: Math.max(doctors.length, 2), tone: 'blue' },
            ]}
          />
        </div>
      </div>

      {/* Patient Directory */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex items-center gap-2 mb-3">
          <Building2 className="w-5 h-5 text-sky-600" />
          <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
            Registered Patient Cards ({patients.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2 font-medium">Patient ID</th>
                <th className="py-2 font-medium">Name</th>
                <th className="py-2 font-medium">Blood</th>
                <th className="py-2 font-medium">Emergency QR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {patients.map((p) => (
                <tr key={p.patientId}>
                  <td className="py-2.5 font-mono text-slate-900 dark:text-white">{p.patientId}</td>
                  <td className="py-2.5 font-medium text-slate-800 dark:text-slate-200">{p.fullName}</td>
                  <td className="py-2.5 font-mono">{p.bloodGroup}</td>
                  <td className="py-2.5">{p.emergencyQrEnabled ? 'Enabled' : 'Disabled'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
