import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  Bell,
  Building2,
  FlaskConical,
  HeartPulse,
  Lock,
  LogOut,
  Menu,
  Moon,
  Pill,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Sun,
  X,
} from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  ensureUserAccount,
  fetchAppointmentsForRole,
  fetchConsentsForUser,
  fetchLabOrdersForRole,
  fetchNotifications,
  fetchOwnedPatients,
  fetchPatientDiagnoses,
  fetchPatientReports,
  fetchPrescriptionsForRole,
  fetchProviders,
  isCurrentUserAdmin,
  logAuditEvent,
  markNotificationRead,
  seedDemoClinicalWorkspace,
} from './services/medivaultDb';
import type {
  Appointment,
  ConsentRequest,
  DiagnosisRecord,
  LabOrder,
  MedicalReport,
  NotificationItem,
  PatientProfile,
  PrescriptionOrder,
  ProviderEntity,
  QrEnvelope,
  UserAccount,
  WorkspaceRole,
} from './types/medivault';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingView } from './components/LandingView';
import { MediVaultLogo } from './components/MediVaultLogo';
import { MobileOtpModal } from './components/MobileOtpModal';
import { PatientDashboard } from './components/dashboards/PatientDashboard';
import { DoctorDashboard } from './components/dashboards/DoctorDashboard';
import { HospitalDashboard } from './components/dashboards/HospitalDashboard';
import { LaboratoryDashboard } from './components/dashboards/LaboratoryDashboard';
import { PharmacyDashboard } from './components/dashboards/PharmacyDashboard';
import { AdminDashboard } from './components/dashboards/AdminDashboard';

function MediVaultShell() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('medivault_theme');
    return saved === 'dark';
  });

  const [role, setRole] = useState<WorkspaceRole>('patient');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [jwtSession, setJwtSession] = useState<string>(() => localStorage.getItem('medivault_jwt') || '');
  const [seeding, setSeeding] = useState(false);

  // Domain State
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [patients, setPatients] = useState<PatientProfile[]>([]);
  const [reports, setReports] = useState<MedicalReport[]>([]);
  const [diagnoses, setDiagnoses] = useState<DiagnosisRecord[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionOrder[]>([]);
  const [labOrders, setLabOrders] = useState<LabOrder[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [patientConsents, setPatientConsents] = useState<ConsentRequest[]>([]);
  const [requesterConsents, setRequesterConsents] = useState<ConsentRequest[]>([]);
  const [providers, setProviders] = useState<ProviderEntity[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activeQrEnvelope, setActiveQrEnvelope] = useState<QrEnvelope | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('medivault_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadWorkspaceData = useCallback(async (user: User) => {
    const [acc, ownedPatients, provs, notifs, patConsents, reqConsents] = await Promise.all([
      ensureUserAccount({ uid: user.uid, displayName: user.displayName, email: user.email }),
      fetchOwnedPatients(user.uid),
      fetchProviders(user.uid),
      fetchNotifications(user.uid),
      fetchConsentsForUser(user.uid, 'patient'),
      fetchConsentsForUser(user.uid, 'requester'),
    ]);

    setAccount(acc);
    setPatients(ownedPatients);
    setProviders(provs);
    setNotifications(notifs);
    setPatientConsents(patConsents);
    setRequesterConsents(reqConsents);

    const primaryPatient = ownedPatients[0];
    if (primaryPatient) {
      const [rpts, dxs] = await Promise.all([
        fetchPatientReports(primaryPatient.patientId),
        fetchPatientDiagnoses(primaryPatient.patientId),
      ]);
      setReports(rpts);
      setDiagnoses(dxs);
    } else {
      setReports([]);
      setDiagnoses([]);
    }

    const [patRx, docRx, pharmRx, patLabs, docLabs, labQueue, patAppts, hospAppts] = await Promise.all([
      fetchPrescriptionsForRole(user.uid, 'patient'),
      fetchPrescriptionsForRole(user.uid, 'doctor'),
      fetchPrescriptionsForRole(user.uid, 'pharmacy'),
      fetchLabOrdersForRole(user.uid, 'patient'),
      fetchLabOrdersForRole(user.uid, 'doctor'),
      fetchLabOrdersForRole(user.uid, 'laboratory'),
      fetchAppointmentsForRole(user.uid, 'patient'),
      fetchAppointmentsForRole(user.uid, 'hospital'),
    ]);

    const rxMap = new Map<string, PrescriptionOrder>();
    [...patRx, ...docRx, ...pharmRx].forEach((r) => rxMap.set(r.prescriptionId, r));
    setPrescriptions(Array.from(rxMap.values()));

    const labMap = new Map<string, LabOrder>();
    [...patLabs, ...docLabs, ...labQueue].forEach((l) => labMap.set(l.orderId, l));
    setLabOrders(Array.from(labMap.values()));

    const apptMap = new Map<string, Appointment>();
    [...patAppts, ...hospAppts].forEach((a) => apptMap.set(a.appointmentId, a));
    setAppointments(Array.from(apptMap.values()));
  }, []);

  useEffect(() => {
    if (authReady && firebaseUser) {
      loadWorkspaceData(firebaseUser);
    }
  }, [authReady, firebaseUser, loadWorkspaceData]);

  const handleSignIn = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user) {
        await ensureUserAccount({
          uid: cred.user.uid,
          displayName: cred.user.displayName,
          email: cred.user.email,
        });
        await logAuditEvent({
          actorRole: isCurrentUserAdmin() ? 'admin' : 'patient',
          action: 'USER_SIGNED_IN',
          targetType: 'user',
          targetId: cred.user.uid,
          details: 'Authenticated via Google Sign-In.',
        });
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setRole('patient');
    setPatients([]);
    setAccount(null);
  };

  const handleSeedDemo = async () => {
    if (!firebaseUser) return;
    setSeeding(true);
    try {
      await seedDemoClinicalWorkspace({
        uid: firebaseUser.uid,
        displayName: firebaseUser.displayName,
        email: firebaseUser.email,
      });
      await loadWorkspaceData(firebaseUser);
    } finally {
      setSeeding(false);
    }
  };

  const isAdmin = isCurrentUserAdmin();

  const navItems = useMemo(() => {
    const base: Array<{ id: WorkspaceRole; label: string; icon: React.ComponentType<{ className?: string }> }> = [
      { id: 'patient', label: 'Patient Portal', icon: HeartPulse },
      { id: 'doctor', label: 'Doctor Portal', icon: Stethoscope },
      { id: 'hospital', label: 'Hospital Desk', icon: Building2 },
      { id: 'laboratory', label: 'Laboratory', icon: FlaskConical },
      { id: 'pharmacy', label: 'Pharmacy', icon: Pill },
    ];
    if (isAdmin) {
      base.push({ id: 'admin', label: 'Owner Admin', icon: Lock });
    }
    return base;
  }, [isAdmin]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-500">
        Initializing MediVault...
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <LandingView
        onSignIn={handleSignIn}
        signingIn={signingIn}
        authError={authError}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
      />
    );
  }

  const primaryPatient = patients[0] || null;
  const unreadCount = notifications.filter((n) => !n.read).length;
  const activeQrString = activeQrEnvelope ? JSON.stringify(activeQrEnvelope) : undefined;

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800">
          <MediVaultLogo size="md" />
        </div>

        <nav className="flex-1 p-4 space-y-1">
          <div className="px-3 pb-2 text-xs font-semibold text-slate-400 dark:text-slate-500">
            Care Workspaces
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = role === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRole(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          {!primaryPatient && (
            <button
              type="button"
              onClick={handleSeedDemo}
              disabled={seeding}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {seeding ? 'Seeding...' : 'Load Demo Workspace'}
            </button>
          )}
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {firebaseUser.displayName || firebaseUser.email}
          </div>
          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => setOtpModalOpen(true)}
              className={`inline-flex items-center gap-1 font-medium ${
                account?.mobileVerified
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {account?.mobileVerified || jwtSession ? 'OTP Verified' : 'Verify OTP'}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <MediVaultLogo size="sm" />
                <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Close navigation">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="mt-4 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setRole(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium ${
                        role === item.id
                          ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex items-center gap-2 text-xs text-rose-600 px-3 py-2"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
          <div className="flex-1 bg-slate-950/40" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 border-b border-slate-200 dark:border-slate-800 glass-surface px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="truncate">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                MediVault / <span className="capitalize">{role} Workspace</span>
              </div>
              <h1 className="font-display font-bold text-lg text-slate-900 dark:text-white truncate">
                {navItems.find((n) => n.id === role)?.label || 'Workspace'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Open notifications"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Bell className="w-4 h-4" />
                <span className="font-mono tabular-nums">{unreadCount}</span>
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-4 z-40">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                    <span className="font-display font-semibold text-sm">Notification Center</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 mt-1">
                    {notifications.length === 0 ? (
                      <p className="text-xs text-slate-500 py-6 text-center">No notifications yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.notificationId} className="py-3 flex items-start justify-between gap-2 text-xs">
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white">{n.title}</div>
                            <div className="text-slate-600 dark:text-slate-400 mt-0.5">{n.message}</div>
                          </div>
                          {!n.read && (
                            <button
                              type="button"
                              onClick={async () => {
                                await markNotificationRead(n.notificationId);
                                await loadWorkspaceData(firebaseUser);
                              }}
                              className="text-sky-600 dark:text-sky-400 font-semibold shrink-0"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {role === 'patient' && (
            <PatientDashboard
              uid={firebaseUser.uid}
              userEmail={firebaseUser.email || ''}
              patient={primaryPatient}
              reports={reports}
              diagnoses={diagnoses}
              prescriptions={prescriptions}
              labOrders={labOrders}
              appointments={appointments}
              consents={patientConsents}
              providers={providers}
              mobileVerified={Boolean(account?.mobileVerified || jwtSession)}
              onRequireOtp={() => setOtpModalOpen(true)}
              onRefresh={() => loadWorkspaceData(firebaseUser)}
              onSeedDemo={handleSeedDemo}
              seeding={seeding}
              onQrGenerated={setActiveQrEnvelope}
            />
          )}

          {role === 'doctor' && (
            <DoctorDashboard
              uid={firebaseUser.uid}
              doctorName={firebaseUser.displayName || 'Dr. Sarah Chen, MD'}
              providers={providers}
              requesterConsents={requesterConsents}
              sampleQrString={activeQrString}
              onRefresh={() => loadWorkspaceData(firebaseUser)}
            />
          )}

          {role === 'hospital' && (
            <HospitalDashboard
              uid={firebaseUser.uid}
              providers={providers}
              appointments={appointments}
              patients={patients}
              sampleQrString={activeQrString}
              onRefresh={() => loadWorkspaceData(firebaseUser)}
            />
          )}

          {role === 'laboratory' && (
            <LaboratoryDashboard
              uid={firebaseUser.uid}
              labOrders={labOrders}
              onRefresh={() => loadWorkspaceData(firebaseUser)}
            />
          )}

          {role === 'pharmacy' && (
            <PharmacyDashboard
              prescriptions={prescriptions}
              onRefresh={() => loadWorkspaceData(firebaseUser)}
            />
          )}

          {role === 'admin' && <AdminDashboard userEmail={firebaseUser.email} />}
        </main>
      </div>

      <MobileOtpModal
        open={otpModalOpen}
        uid={firebaseUser.uid}
        initialMobile={account?.mobile}
        onClose={() => setOtpModalOpen(false)}
        onVerified={async (_mobile, token) => {
          localStorage.setItem('medivault_jwt', token);
          setJwtSession(token);
          await loadWorkspaceData(firebaseUser);
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MediVaultShell />
    </ErrorBoundary>
  );
}
