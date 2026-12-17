import React from 'react';
import {
  Activity,
  ArrowRight,
  Bot,
  FileSearch,
  Lock,
  Moon,
  QrCode,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Sun,
} from 'lucide-react';
import { MediVaultLogo } from './MediVaultLogo';

interface LandingViewProps {
  onSignIn: () => void;
  signingIn: boolean;
  authError: string;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export const LandingView: React.FC<LandingViewProps> = ({
  onSignIn,
  signingIn,
  authError,
  darkMode,
  onToggleDarkMode,
}) => {
  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 glass-surface">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a href="#top" className="whitespace-nowrap shrink-0">
            <MediVaultLogo size="md" />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#workflow" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors whitespace-nowrap shrink-0">
              QR Workflow
            </a>
            <a href="#ai-features" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors whitespace-nowrap shrink-0">
              AI Insights
            </a>
            <a href="#portals" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors whitespace-nowrap shrink-0">
              Care Portals
            </a>
            <a href="#security" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors whitespace-nowrap shrink-0">
              Zero-Trust Security
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {signingIn ? 'Signing In...' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="max-w-7xl mx-auto px-6">
        {/* Hero Split */}
        <section className="py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <div className="text-xs font-medium text-sky-700 dark:text-sky-400 mb-3">
              Smart Health QR Card · Consent-First Clinical Exchange
            </div>
            <h1
              className="font-display font-bold tracking-tight text-slate-900 dark:text-white leading-[1.08] mb-5"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.65rem)', textWrap: 'balance' }}
            >
              Your complete medical vault, unlocked only by your consent.
            </h1>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl mb-8">
              MediVault replaces scattered paper folders with an encrypted Smart Health QR Card. Doctors scan, you approve in real time, and AI extracts clinical summaries, lab trends, and drug-allergy alerts instantaneously.
            </p>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2.5 px-6 py-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm transition-colors whitespace-nowrap"
              >
                <span>{signingIn ? 'Connecting Google Account...' : 'Continue with Google'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onToggleDarkMode}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors whitespace-nowrap"
              >
                {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
                <span>{darkMode ? 'Light Theme' : 'Dark Theme'}</span>
              </button>
            </div>

            {authError && (
              <p className="mt-4 text-sm text-rose-600 dark:text-rose-400 font-medium">{authError}</p>
            )}
          </div>

          <div className="lg:col-span-5 flex flex-col justify-center">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 p-6 space-y-5">
              <div className="health-card-gradient rounded-xl p-5 text-white">
                <div className="flex items-center justify-between mb-4">
                  <MediVaultLogo size="sm" inverted />
                  <span className="font-mono text-xs text-sky-100 tabular-nums">MV-8492-1042</span>
                </div>
                <div className="grid grid-cols-3 gap-3 text-xs border-t border-white/15 pt-3">
                  <div>
                    <div className="text-sky-100/80">Blood Group</div>
                    <div className="font-mono font-bold text-sm mt-0.5">O+</div>
                  </div>
                  <div>
                    <div className="text-sky-100/80">Allergies</div>
                    <div className="font-semibold text-sm mt-0.5">Penicillin</div>
                  </div>
                  <div>
                    <div className="text-sky-100/80">QR Payload</div>
                    <div className="font-semibold text-sm text-emerald-300 mt-0.5">Token Only</div>
                  </div>
                </div>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex items-start gap-3">
                  <QrCode className="w-4 h-4 text-sky-600 dark:text-sky-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Zero Records Inside QR</div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      Embeds only an AES-256-GCM encrypted token, UUID, expiry timestamp, and HMAC signature.
                    </div>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Instant Patient Consent Gate</div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      Doctors request access on scan; records unlock only after explicit patient approval.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4-column workflow strip below hero */}
        <section id="workflow" className="py-10 border-y border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div>
            <div className="text-xs font-medium text-sky-600 dark:text-sky-400 mb-1">01. Identity & OTP</div>
            <div className="font-display font-semibold text-base text-slate-900 dark:text-white">Mobile OTP + JWT</div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              Verified authentication generates a unique Patient UUID and Smart Digital Health Card.
            </p>
          </div>
          <div>
            <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400 mb-1">02. AI Report OCR</div>
            <div className="font-display font-semibold text-base text-slate-900 dark:text-white">Structured Extraction</div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              Upload Blood, ECG, X-Ray, MRI, or PDF reports; AI extracts findings and timelines automatically.
            </p>
          </div>
          <div>
            <div className="text-xs font-medium text-sky-600 dark:text-sky-400 mb-1">03. Consent Handshake</div>
            <div className="font-display font-semibold text-base text-slate-900 dark:text-white">Doctor QR Scan</div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              Backend verifies signature & expiry, notifies patient, and unlocks records on approval.
            </p>
          </div>
          <div>
            <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400 mb-1">04. Connected Care</div>
            <div className="font-display font-semibold text-base text-slate-900 dark:text-white">Labs & Pharmacies</div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              Digital prescriptions with allergy checks route to pharmacies; lab results sync back automatically.
            </p>
          </div>
        </section>

        {/* AI Capabilities */}
        <section id="ai-features" className="py-16">
          <div className="max-w-2xl mb-10">
            <h2 className="font-display font-bold text-2xl sm:text-3xl text-slate-900 dark:text-white mb-2">
              Five clinical AI engines built for real care
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Every insight is grounded directly in the patient&apos;s verified records and displayed clearly for physicians and patients.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                icon: FileSearch,
                title: 'AI Medical Report Analysis',
                desc: 'Multimodal OCR extracts lab values, reference ranges, and abnormal flags from PDFs and diagnostic scans.',
              },
              {
                icon: Activity,
                title: 'AI Health Summary',
                desc: 'Synthesizes allergies, chronic conditions, medications, and recent reports into a concise doctor brief.',
              },
              {
                icon: Sparkles,
                title: 'Drug Interaction & Allergy Checker',
                desc: 'Cross-checks prescribed medicines against active drugs and recorded allergies before dispensing.',
              },
              {
                icon: Stethoscope,
                title: 'Medical Timeline Generator',
                desc: 'Builds a chronological care history across consultations, lab reports, prescriptions, and procedures.',
              },
              {
                icon: Bot,
                title: 'AI Care Chat Assistant',
                desc: 'Answers plain-language questions about blood reports, prescriptions, and upcoming follow-up dates.',
              },
              {
                icon: Lock,
                title: 'Owner-Only Governance & Audit',
                desc: 'Every QR verification, consent approval, and record access is recorded in an immutable audit trail.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6"
              >
                <item.icon className="w-5 h-5 text-sky-600 dark:text-sky-400 mb-3" />
                <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white mb-1.5">
                  {item.title}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Portals & Security Summary */}
        <section id="portals" className="py-12 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-2 gap-10">
          <div id="security">
            <h3 className="font-display font-bold text-xl text-slate-900 dark:text-white mb-3">
              Six dedicated healthcare portals
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-4">
              Unified role workspaces for Patients, Doctors, Hospitals, Laboratories, Pharmacies, and Website Owner Administration—secured by Firebase Authentication, Mobile OTP JWT sessions, and zero-trust Firestore rules.
            </p>
            <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
              <div>Patient · Smart QR Card · Consent Manager · AI Report Vault</div>
              <div>Doctor · Live QR Scanner · AI Clinical Brief · e-Prescriptions</div>
              <div>Hospital · Laboratory · Pharmacy · Owner-Restricted Admin Console</div>
            </div>
          </div>
          <div className="flex flex-col justify-center items-start lg:items-end">
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
            >
              <span>Launch MediVault Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-8 mt-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>MediVault · AI-Powered Smart Health QR Card Platform</span>
          <span>End-to-End Encrypted Tokens · Consent-Gated Records</span>
        </div>
      </footer>
    </div>
  );
};
