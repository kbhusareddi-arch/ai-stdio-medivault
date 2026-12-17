import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck, Users } from 'lucide-react';
import { ADMIN_OWNER_EMAIL } from '../../lib/firebase';
import {
  adminToggleProviderVerification,
  fetchAdminDashboardData,
  isCurrentUserAdmin,
} from '../../services/medivaultDb';
import type {
  AuditLog,
  ConsentRequest,
  PatientProfile,
  ProviderEntity,
  UserAccount,
} from '../../types/medivault';
import { MetricBarChart } from '../HealthCharts';

export const AdminDashboard: React.FC<{ userEmail: string | null }> = ({ userEmail }) => {
  const isOwner = isCurrentUserAdmin();
  const [loading, setLoading] = useState(false);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [patients, setPatients] = useState<PatientProfile[]>([]);
  const [providers, setProviders] = useState<ProviderEntity[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [consents, setConsents] = useState<ConsentRequest[]>([]);
  const [errorMsg, setErrorMsg] = useState('');

  const loadAll = async () => {
    if (!isOwner) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await fetchAdminDashboardData();
      setUsers(data.users);
      setPatients(data.patients);
      setProviders(data.providers);
      setAuditLogs(data.auditLogs);
      setConsents(data.consents);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load administrator data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOwner) {
      loadAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOwner]);

  if (!isOwner) {
    return (
      <div className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
        <Lock className="w-8 h-8 text-rose-600 mx-auto" />
        <h3 className="font-display font-bold text-xl text-slate-900 dark:text-white">
          Owner-Restricted Administrator Console
        </h3>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          Access to system-wide user counts, provider directories, and security audit logs is strictly locked to the verified website owner ({ADMIN_OWNER_EMAIL}). Signed in as: {userEmail || 'Guest'}.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-xl text-slate-900 dark:text-white">
            Platform Governance & Audit Console
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Verified Website Owner Session · Full visibility across users, facilities, and immutable audit trails
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          {loading ? 'Refreshing...' : 'Refresh Metrics'}
        </button>
      </div>

      {errorMsg && <div className="text-xs text-rose-600">{errorMsg}</div>}

      {/* Exact KPI Counts */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500">Registered Users</div>
          <div className="font-display font-bold text-2xl tabular-nums text-sky-600 mt-1">{users.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500">Patient Health Cards</div>
          <div className="font-display font-bold text-2xl tabular-nums mt-1">{patients.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500">Hospitals & Doctors</div>
          <div className="font-display font-bold text-2xl tabular-nums mt-1">
            {providers.filter((p) => p.providerType === 'hospital' || p.providerType === 'doctor').length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500">Labs & Pharmacies</div>
          <div className="font-display font-bold text-2xl tabular-nums mt-1">
            {providers.filter((p) => p.providerType === 'laboratory' || p.providerType === 'pharmacy').length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500">Audit Events</div>
          <div className="font-display font-bold text-2xl tabular-nums text-emerald-600 mt-1">
            {auditLogs.length}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* User Accounts Directory */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Users className="w-5 h-5 text-sky-600" />
            <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
              All Registered Users ({users.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 font-medium">Name</th>
                  <th className="py-2 font-medium">Email</th>
                  <th className="py-2 font-medium">Mobile</th>
                  <th className="py-2 font-medium">OTP Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-2.5 font-medium text-slate-900 dark:text-white">{u.displayName}</td>
                    <td className="py-2.5 text-slate-600 dark:text-slate-300">{u.email}</td>
                    <td className="py-2.5 font-mono">{u.mobile || '—'}</td>
                    <td className="py-2.5 font-semibold">
                      {u.mobileVerified ? (
                        <span className="text-emerald-600">Verified</span>
                      ) : (
                        <span className="text-slate-400">Pending</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5">
          <MetricBarChart
            title="Platform Adoption Breakdown"
            subtitle="Live entity distribution in Firestore"
            items={[
              { label: 'Verified Users', value: users.length, tone: 'blue' },
              { label: 'Patient Cards', value: patients.length, tone: 'green' },
              { label: 'Healthcare Providers', value: providers.length, tone: 'blue' },
              { label: 'Consent Handshakes', value: consents.length, tone: 'amber' },
            ]}
          />
        </div>
      </div>

      {/* Manage Hospitals, Doctors, Labs, Pharmacies */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex items-center gap-2 mb-4">
          <ShieldCheck className="w-5 h-5 text-emerald-600" />
          <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
            Manage Hospitals, Doctors, Laboratories & Pharmacies ({providers.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2 font-medium">Type</th>
                <th className="py-2 font-medium">Facility / Practitioner</th>
                <th className="py-2 font-medium">License</th>
                <th className="py-2 font-medium">City</th>
                <th className="py-2 font-medium">Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {providers.map((p) => (
                <tr key={p.providerId}>
                  <td className="py-2.5 capitalize font-semibold text-sky-600">{p.providerType}</td>
                  <td className="py-2.5 font-medium text-slate-900 dark:text-white">{p.name}</td>
                  <td className="py-2.5 font-mono">{p.licenseNumber || '—'}</td>
                  <td className="py-2.5">{p.city || '—'}</td>
                  <td className="py-2.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await adminToggleProviderVerification(p.providerId, !p.verified);
                        await loadAll();
                      }}
                      className={`px-2.5 py-1 rounded text-xs font-semibold ${
                        p.verified
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {p.verified ? 'Verified (Click to Revoke)' : 'Approve Facility'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Immutable Audit Logs */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white mb-4">
          Security & Access Audit Logs ({auditLogs.length})
        </h3>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2 font-medium">Action</th>
                <th className="py-2 font-medium">Role</th>
                <th className="py-2 font-medium">Actor</th>
                <th className="py-2 font-medium">Target</th>
                <th className="py-2 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {auditLogs.map((log) => (
                <tr key={log.logId}>
                  <td className="py-2.5 font-mono font-semibold text-slate-900 dark:text-white">{log.action}</td>
                  <td className="py-2.5 capitalize">{log.actorRole}</td>
                  <td className="py-2.5">{log.actorEmail || log.actorUid}</td>
                  <td className="py-2.5 font-mono">{log.targetId || '—'}</td>
                  <td className="py-2.5 text-slate-600 dark:text-slate-400">{log.details || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
