import React, { useState } from 'react';
import { CheckCircle2, PackageCheck, Pill, ShieldCheck } from 'lucide-react';
import type { PrescriptionOrder } from '../../types/medivault';
import {
  createNotification,
  logAuditEvent,
  updatePrescriptionStatus,
} from '../../services/medivaultDb';

interface PharmacyDashboardProps {
  prescriptions: PrescriptionOrder[];
  onRefresh: () => Promise<void>;
}

export const PharmacyDashboard: React.FC<PharmacyDashboardProps> = ({
  prescriptions,
  onRefresh,
}) => {
  const [busyId, setBusyId] = useState('');

  const handleStatusChange = async (rx: PrescriptionOrder, nextStatus: 'verified' | 'dispensed') => {
    setBusyId(rx.prescriptionId);
    try {
      await updatePrescriptionStatus(rx.prescriptionId, nextStatus);
      await createNotification({
        recipientUid: rx.patientOwnerUid,
        title: nextStatus === 'dispensed' ? 'Medicines Dispensed' : 'Prescription Verified by Pharmacy',
        message: `${rx.pharmacyName || 'Pharmacy'} marked your prescription (${rx.medicines.map((m) => m.name).join(', ')}) as ${nextStatus}.`,
        category: 'prescription',
      });
      await logAuditEvent({
        actorRole: 'pharmacy',
        action: `PRESCRIPTION_${nextStatus.toUpperCase()}`,
        targetType: 'prescription',
        targetId: rx.prescriptionId,
        details: `Updated dispensing state to ${nextStatus}.`,
      });
      await onRefresh();
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500">Received e-Prescriptions</div>
          <div className="font-display font-bold text-2xl tabular-nums mt-1">{prescriptions.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500">Ready / Verified</div>
          <div className="font-display font-bold text-2xl text-sky-600 tabular-nums mt-1">
            {prescriptions.filter((p) => p.status === 'verified').length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500">Dispensed</div>
          <div className="font-display font-bold text-2xl text-emerald-600 tabular-nums mt-1">
            {prescriptions.filter((p) => p.status === 'dispensed').length}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex items-center gap-2 mb-4">
          <Pill className="w-5 h-5 text-emerald-600" />
          <h3 className="font-display font-semibold text-lg text-slate-900 dark:text-white">
            Digital Prescriptions & Dispensing Queue
          </h3>
        </div>

        {prescriptions.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            No e-Prescriptions received yet. Prescriptions issued in the Doctor portal arrive here automatically.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {prescriptions.map((rx) => (
              <div key={rx.prescriptionId} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs text-slate-500">
                    <span className="font-mono">{rx.prescriptionId}</span> · Patient{' '}
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {rx.patientName || rx.patientId}
                    </span>{' '}
                    · Prescribed by {rx.doctorName}
                  </div>
                  <div className="text-sm font-medium text-slate-900 dark:text-white">
                    {rx.medicines.map((m) => `${m.name} (${m.dosage}, ${m.frequency} × ${m.duration})`).join(' · ')}
                  </div>
                  {rx.safetySummary && (
                    <div
                      className={`text-xs font-medium ${
                        rx.safetyStatus === 'high_risk'
                          ? 'text-rose-600 dark:text-rose-400'
                          : rx.safetyStatus === 'caution'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      AI Interaction Check ({rx.safetyStatus || 'safe'}): {rx.safetySummary}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {rx.status === 'issued' && (
                    <button
                      type="button"
                      disabled={busyId === rx.prescriptionId}
                      onClick={() => handleStatusChange(rx, 'verified')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Verify Medicines
                    </button>
                  )}
                  {rx.status !== 'dispensed' && (
                    <button
                      type="button"
                      disabled={busyId === rx.prescriptionId}
                      onClick={() => handleStatusChange(rx, 'dispensed')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      Mark Dispensed
                    </button>
                  )}
                  {rx.status === 'dispensed' && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4" />
                      Dispensed (Locked)
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
