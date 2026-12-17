import React from 'react';
import { FileText, X } from 'lucide-react';
import type { MedicalReport, ReportFinding } from '../types/medivault';

interface ReportViewerModalProps {
  report: MedicalReport | null;
  onClose: () => void;
}

export const ReportViewerModal: React.FC<ReportViewerModalProps> = ({ report, onClose }) => {
  if (!report) return null;

  let findings: ReportFinding[] = [];
  if (report.findingsJson) {
    try {
      findings = JSON.parse(report.findingsJson) as ReportFinding[];
    } catch {
      findings = [];
    }
  }

  const isPdf = report.fileType === 'application/pdf' || report.previewUrl?.startsWith('data:application/pdf');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="max-w-5xl w-full max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div>
            <h3 className="font-display font-semibold text-lg text-slate-900 dark:text-white">
              {report.title}
            </h3>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {report.category} · {report.facilityName || 'Uploaded Facility'} · {report.reportDate || 'Recent'}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report viewer"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Document / Image Preview */}
          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden flex items-center justify-center min-h-[340px]">
            {report.previewUrl ? (
              isPdf ? (
                <iframe
                  src={report.previewUrl}
                  title={report.title}
                  className="w-full h-[460px] border-0"
                />
              ) : (
                <img
                  src={report.previewUrl}
                  alt={report.title}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-[460px] object-contain"
                />
              )
            ) : (
              <div className="text-center p-8 text-slate-500 dark:text-slate-400">
                <FileText className="w-10 h-10 mx-auto mb-2 opacity-60" />
                <div className="text-sm font-medium">No binary preview attached</div>
                <div className="text-xs mt-1">Structured OCR extraction is displayed on the right.</div>
              </div>
            )}
          </div>

          {/* AI Clinical Extraction */}
          <div className="lg:col-span-6 space-y-5">
            <div>
              <h4 className="text-xs font-semibold text-sky-700 dark:text-sky-400 mb-1.5">
                AI Clinical Summary
              </h4>
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                {report.aiSummary || 'No AI summary generated yet.'}
              </p>
            </div>

            {findings.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Extracted Measurements
                </h4>
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2 font-medium">Parameter</th>
                        <th className="px-3 py-2 font-medium text-right">Value</th>
                        <th className="px-3 py-2 font-medium">Reference</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {findings.map((f, idx) => (
                        <tr key={`${f.parameter}-${idx}`}>
                          <td className="px-3 py-2 font-medium text-slate-900 dark:text-white">{f.parameter}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                            {f.value} {f.unit || ''}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {f.referenceRange || '—'}
                          </td>
                          <td
                            className={`px-3 py-2 font-semibold capitalize ${
                              f.status === 'normal'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : f.status === 'critical'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {f.status}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {report.extractedText && (
              <div>
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  OCR Raw Clinical Text
                </h4>
                <pre className="whitespace-pre-wrap text-xs font-mono text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 max-h-48 overflow-y-auto">
                  {report.extractedText}
                </pre>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
