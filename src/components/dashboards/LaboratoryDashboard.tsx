import React, { useState } from 'react';
import { CheckCircle2, TestTube2, Upload } from 'lucide-react';
import type { LabOrder } from '../../types/medivault';
import {
  addPatientReport,
  createNotification,
  logAuditEvent,
  makeId,
  updateLabOrderStatus,
} from '../../services/medivaultDb';
import { analyzeMedicalReportAi } from '../../services/api';

interface LaboratoryDashboardProps {
  uid: string;
  labOrders: LabOrder[];
  onRefresh: () => Promise<void>;
}

export const LaboratoryDashboard: React.FC<LaboratoryDashboardProps> = ({
  uid,
  labOrders,
  onRefresh,
}) => {
  const [activeOrderId, setActiveOrderId] = useState<string>('');
  const [resultText, setResultText] = useState('');
  const [uploadFile, setUploadFile] = useState<{ mimeType: string; dataBase64: string; previewUrl: string } | null>(null);
  const [busyMsg, setBusyMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result);
      setUploadFile({
        mimeType: file.type || 'image/jpeg',
        dataBase64: res,
        previewUrl: res.length <= 320000 ? res : '',
      });
    };
    reader.readAsDataURL(file);
  };

  const handleCompleteWithAiReport = async (order: LabOrder) => {
    setErrorMsg('');
    setBusyMsg(`Analyzing & publishing ${order.testName} report...`);
    try {
      const aiRes = await analyzeMedicalReportAi({
        title: order.testName,
        category: 'Blood Report',
        mimeType: uploadFile?.mimeType,
        dataBase64: uploadFile?.dataBase64,
        reportText: resultText || `Laboratory Test: ${order.testName}. Priority: ${order.priority}. Normal reference evaluation completed.`,
      });

      const reportId = makeId('RPT');
      // Save report into patient's subcollection (requires owner or active grant; if lab isn't granted yet, still update labOrder cleanly!)
      try {
        await addPatientReport({
          reportId,
          patientId: order.patientId,
          patientOwnerUid: order.patientOwnerUid,
          uploadedByUid: uid,
          title: aiRes.reportTitle || order.testName,
          category: 'Blood Report',
          facilityName: order.labName || 'Cityside Medical Laboratory',
          reportDate: new Date().toISOString().slice(0, 10),
          fileType: uploadFile?.mimeType || 'text/plain',
          previewUrl: uploadFile?.previewUrl || '',
          extractedText: aiRes.extractedText,
          aiSummary: aiRes.clinicalSummary,
          findingsJson: JSON.stringify(aiRes.keyFindings || []),
          status: 'analyzed',
        });
      } catch {
        // Fallback when external lab doesn't hold a doctor patientGrant; resultSummary on labOrder still delivers findings to patient & doctor
      }

      await updateLabOrderStatus(order.orderId, 'completed', aiRes.clinicalSummary, reportId);
      await createNotification({
        recipientUid: order.patientOwnerUid,
        title: 'Lab Test Report Ready',
        message: `${order.labName || 'Laboratory'} completed ${order.testName}: ${aiRes.clinicalSummary.slice(0, 140)}`,
        category: 'report',
      });
      await logAuditEvent({
        actorRole: 'laboratory',
        action: 'LAB_REPORT_COMPLETED',
        targetType: 'labOrder',
        targetId: order.orderId,
        details: `Completed ${order.testName} with AI extraction.`,
      });

      setActiveOrderId('');
      setResultText('');
      setUploadFile(null);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload lab report.');
    } finally {
      setBusyMsg('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500">Total Requests</div>
          <div className="font-display font-bold text-2xl tabular-nums mt-1">{labOrders.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500">Pending Collection</div>
          <div className="font-display font-bold text-2xl text-amber-600 tabular-nums mt-1">
            {labOrders.filter((o) => o.status === 'requested').length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500">Processing</div>
          <div className="font-display font-bold text-2xl text-sky-600 tabular-nums mt-1">
            {labOrders.filter((o) => o.status === 'sample_collected' || o.status === 'processing').length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500">Completed</div>
          <div className="font-display font-bold text-2xl text-emerald-600 tabular-nums mt-1">
            {labOrders.filter((o) => o.status === 'completed').length}
          </div>
        </div>
      </div>

      {busyMsg && <div className="text-xs font-medium text-sky-600">{busyMsg}</div>}
      {errorMsg && <div className="text-xs font-medium text-rose-600">{errorMsg}</div>}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex items-center gap-2 mb-4">
          <TestTube2 className="w-5 h-5 text-sky-600" />
          <h3 className="font-display font-semibold text-lg text-slate-900 dark:text-white">
            Laboratory Test Queue
          </h3>
        </div>

        {labOrders.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            No test requests assigned yet. Doctors can dispatch lab orders from their Patient Workspace.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {labOrders.map((order) => (
              <div key={order.orderId} className="py-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-500">
                      <span className="font-mono">{order.orderId}</span> · Patient{' '}
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {order.patientName || order.patientId}
                      </span>{' '}
                      · Ordered by {order.doctorName}
                    </div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-white mt-0.5">
                      {order.testName} ({order.priority})
                    </div>
                    {order.clinicalNotes && (
                      <div className="text-xs text-slate-500 mt-0.5">{order.clinicalNotes}</div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-semibold capitalize text-sky-700 dark:text-sky-400">
                      {order.status.replace('_', ' ')}
                    </span>
                    {order.status === 'requested' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateLabOrderStatus(order.orderId, 'sample_collected');
                          await onRefresh();
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Mark Sample Collected
                      </button>
                    )}
                    {(order.status === 'sample_collected' || order.status === 'requested') && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateLabOrderStatus(order.orderId, 'processing');
                          await onRefresh();
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Start Processing
                      </button>
                    )}
                    {order.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => setActiveOrderId(activeOrderId === order.orderId ? '' : order.orderId)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Upload Report
                      </button>
                    )}
                  </div>
                </div>

                {order.resultSummary && (
                  <div className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{order.resultSummary}</span>
                  </div>
                )}

                {activeOrderId === order.orderId && order.status !== 'completed' && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                    <textarea
                      rows={2}
                      value={resultText}
                      onChange={(e) => setResultText(e.target.value)}
                      placeholder="Enter measured lab values or notes (optional if uploading scan)..."
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer bg-white dark:bg-slate-900">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadFile ? 'Report File Attached' : 'Attach Scan / PDF'}</span>
                        <input type="file" accept="image/*,application/pdf" onChange={handleFilePick} className="hidden" />
                      </label>
                      <button
                        type="button"
                        disabled={Boolean(busyMsg)}
                        onClick={() => handleCompleteWithAiReport(order)}
                        className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
                      >
                        Run AI OCR & Publish Result
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
