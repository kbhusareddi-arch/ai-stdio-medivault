import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Copy,
  Check,
  Download,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Share2,
  Clock,
} from 'lucide-react';
import type { PatientProfile, QrEnvelope } from '../types/medivault';
import { generateEncryptedQr } from '../services/api';
import { MediVaultLogo } from './MediVaultLogo';

interface DigitalHealthCardProps {
  patient: PatientProfile;
  onToggleEmergency: (next: boolean) => Promise<void>;
  onQrGenerated?: (envelope: QrEnvelope) => void;
}

export const DigitalHealthCard: React.FC<DigitalHealthCardProps> = ({
  patient,
  onToggleEmergency,
  onQrGenerated,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [qrEnvelope, setQrEnvelope] = useState<QrEnvelope | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareNote, setShareNote] = useState('');
  const [remainingText, setRemainingText] = useState('');
  const [ttlMinutes, setTtlMinutes] = useState(60);

  const issueQrToken = async (ttl = ttlMinutes) => {
    setLoading(true);
    try {
      const envelope = await generateEncryptedQr({
        patientUuid: patient.patientId,
        patientOwnerUid: patient.ownerUid,
        ttlMinutes: ttl,
        emergencyEnabled: patient.emergencyQrEnabled,
      });
      setQrEnvelope(envelope);
      onQrGenerated?.(envelope);
      if (canvasRef.current) {
        await QRCode.toCanvas(canvasRef.current, JSON.stringify(envelope), {
          width: 260,
          margin: 4,
          color: { dark: '#0F172A', light: '#FFFFFF' },
          errorCorrectionLevel: 'M',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    issueQrToken(ttlMinutes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patient.patientId, patient.emergencyQrEnabled]);

  useEffect(() => {
    if (!qrEnvelope) return;
    const updateTimer = () => {
      const diff = qrEnvelope.expiresAt - Date.now();
      if (diff <= 0) {
        setRemainingText('Expired');
        return;
      }
      const mins = Math.floor(diff / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      setRemainingText(`${mins}m ${String(secs).padStart(2, '0')}s`);
    };
    updateTimer();
    const id = setInterval(updateTimer, 1000);
    return () => clearInterval(id);
  }, [qrEnvelope]);

  const handleCopyPayload = async () => {
    if (!qrEnvelope) return;
    await navigator.clipboard.writeText(JSON.stringify(qrEnvelope));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadQr = async () => {
    if (!qrEnvelope) return;
    const dataUrl = await QRCode.toDataURL(JSON.stringify(qrEnvelope), {
      width: 520,
      margin: 4,
      color: { dark: '#0F172A', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    });
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${patient.patientId}-medivault-qr.png`;
    a.click();
  };

  const handleShare = async () => {
    if (!qrEnvelope) return;
    const payload = JSON.stringify(qrEnvelope);
    if (navigator.share) {
      try {
        await navigator.share({
          title: `MediVault Health QR · ${patient.patientId}`,
          text: payload,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    await navigator.clipboard.writeText(payload);
    setShareNote('Encrypted QR token copied to clipboard for authorized scan.');
    setTimeout(() => setShareNote(''), 3000);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Left: Physical-style Digital Health Card */}
      <div className="lg:col-span-7 health-card-gradient rounded-2xl p-6 sm:p-8 text-white shadow-sm flex flex-col justify-between min-h-[300px]">
        <div className="flex items-start justify-between gap-4">
          <MediVaultLogo size="md" inverted />
          <div className="text-right">
            <div className="text-xs text-sky-100/90 font-medium">Digital Health Card</div>
            <div className="font-mono text-sm font-semibold tracking-wide text-white tabular-nums">
              {patient.patientId}
            </div>
          </div>
        </div>

        <div className="my-6 grid grid-cols-2 sm:grid-cols-4 gap-4 border-y border-white/15 py-4">
          <div>
            <div className="text-xs text-sky-100/80">Patient Name</div>
            <div className="font-semibold text-sm sm:text-base truncate mt-0.5">{patient.fullName}</div>
          </div>
          <div>
            <div className="text-xs text-sky-100/80">Blood Group</div>
            <div className="font-mono font-bold text-base mt-0.5">{patient.bloodGroup}</div>
          </div>
          <div>
            <div className="text-xs text-sky-100/80">DOB / Gender</div>
            <div className="text-sm font-medium mt-0.5 tabular-nums">
              {patient.dob} · {patient.gender}
            </div>
          </div>
          <div>
            <div className="text-xs text-sky-100/80">Emergency Contact</div>
            <div className="text-sm font-medium truncate mt-0.5">
              {patient.emergencyContactName || 'Not set'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-sky-50/90 space-y-1">
            <div>
              Allergies:{' '}
              <span className="font-semibold text-white">
                {patient.allergies && patient.allergies.length > 0
                  ? patient.allergies.join(', ')
                  : 'None recorded'}
              </span>
            </div>
            <div className="flex items-center gap-2 text-sky-100/85">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
              <span>Zero medical records embedded in QR · Consent-gated</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onToggleEmergency(!patient.emergencyQrEnabled)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              patient.emergencyQrEnabled
                ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Emergency QR: {patient.emergencyQrEnabled ? 'Active' : 'Off'}
          </button>
        </div>
      </div>

      {/* Right: Encrypted QR Code Generator & Controls */}
      <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Encrypted Access QR
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              AES-256-GCM token · HMAC-SHA256 signed
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
            <Clock className="w-3.5 h-3.5" />
            <span>{remainingText || '...'}</span>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center py-3">
          <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-xs">
            <canvas
              ref={canvasRef}
              className={`w-[210px] h-[210px] ${loading ? 'opacity-50' : 'opacity-100'}`}
            />
          </div>
          {qrEnvelope && (
            <div className="mt-2.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 text-center max-w-full truncate px-2">
              SIG: {qrEnvelope.signature.slice(0, 22)}...
            </div>
          )}
        </div>

        <div className="space-y-3 mt-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="qr-ttl" className="text-xs text-slate-600 dark:text-slate-400">
              Token TTL
            </label>
            <select
              id="qr-ttl"
              value={ttlMinutes}
              onChange={(e) => {
                const next = Number(e.target.value);
                setTtlMinutes(next);
                issueQrToken(next);
              }}
              className="text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-slate-800 dark:text-slate-200"
            >
              <option value={15}>15 minutes</option>
              <option value={60}>1 hour</option>
              <option value={1440}>24 hours</option>
            </select>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => issueQrToken(ttlMinutes)}
              disabled={loading}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleCopyPayload}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Token'}
            </button>
            <button
              type="button"
              onClick={handleDownloadQr}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              PNG
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share
            </button>
          </div>
          {shareNote && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 text-center">{shareNote}</p>
          )}
        </div>
      </div>
    </div>
  );
};
