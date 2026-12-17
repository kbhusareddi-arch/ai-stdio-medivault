import React, { useState } from 'react';
import { KeyRound, ShieldCheck, Smartphone, X } from 'lucide-react';
import { sendMobileOtp, verifyMobileOtp } from '../services/api';
import { logAuditEvent, updateUserMobileVerified } from '../services/medivaultDb';

interface MobileOtpModalProps {
  open: boolean;
  uid: string;
  initialMobile?: string;
  onClose: () => void;
  onVerified: (mobile: string, jwtToken: string) => Promise<void>;
}

export const MobileOtpModal: React.FC<MobileOtpModalProps> = ({
  open,
  uid,
  initialMobile = '',
  onClose,
  onVerified,
}) => {
  const [mobile, setMobile] = useState(initialMobile || '+15552348910');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [sandboxHint, setSandboxHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await sendMobileOtp(mobile, uid);
      setOtpSent(true);
      setSandboxHint(res.sandboxOtpCode);
      setOtp(res.sandboxOtpCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await verifyMobileOtp(mobile, uid, otp);
      await updateUserMobileVerified(uid, res.mobile);
      await logAuditEvent({
        actorRole: 'patient',
        action: 'MOBILE_OTP_VERIFIED_JWT_ISSUED',
        targetType: 'user',
        targetId: uid,
        details: `Verified mobile ${res.mobile} and issued JWT session.`,
      });
      await onVerified(res.mobile, res.token);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid OTP.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-sky-600" />
            <h3 className="font-display font-semibold text-lg text-slate-900 dark:text-white">
              Mobile OTP & JWT Verification
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close OTP dialog"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={otpSent ? handleVerify : handleSend} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Mobile Number
            </label>
            <input
              type="tel"
              required
              disabled={otpSent}
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="+1 555 234 8910"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm font-mono"
            />
          </div>

          {otpSent && (
            <div className="space-y-2">
              <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                Sandbox Verification Code: <strong className="font-mono text-sm">{sandboxHint}</strong>
              </div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Enter 6-Digit OTP
              </label>
              <input
                type="text"
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                maxLength={6}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-base font-mono tracking-widest text-center"
              />
            </div>
          )}

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold transition-colors"
          >
            {otpSent ? <ShieldCheck className="w-4 h-4" /> : <KeyRound className="w-4 h-4" />}
            <span>{busy ? 'Processing...' : otpSent ? 'Verify OTP & Issue JWT' : 'Send Verification OTP'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
