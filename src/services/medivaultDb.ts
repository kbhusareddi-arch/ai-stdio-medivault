import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ADMIN_OWNER_EMAIL, auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  Appointment,
  AuditLog,
  ConsentRequest,
  DiagnosisRecord,
  EmergencyCard,
  LabOrder,
  MedicalReport,
  NotificationItem,
  PatientProfile,
  PrescriptionOrder,
  ProviderEntity,
  UserAccount,
} from '../types/medivault';

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}-${ts}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function cleanStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

export function cleanStringList(items: string[] | undefined, maxItems = 20, maxItemLen = 150): string[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((s) => s.trim().slice(0, maxItemLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

export function isCurrentUserAdmin(): boolean {
  return (
    Boolean(auth.currentUser?.emailVerified) &&
    auth.currentUser?.email?.toLowerCase() === ADMIN_OWNER_EMAIL.toLowerCase()
  );
}

export async function logAuditEvent(params: {
  actorRole: string;
  action: string;
  targetType?: string;
  targetId?: string;
  details?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const logId = makeId('LOG');
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      logId,
      actorUid: user.uid,
      actorEmail: cleanStr(user.email || '', 180),
      actorRole: cleanStr(params.actorRole, 40),
      action: cleanStr(params.action, 120),
      targetType: cleanStr(params.targetType, 64),
      targetId: cleanStr(params.targetId, 128),
      details: cleanStr(params.details, 600),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `auditLogs/${logId}`);
  }
}

export async function createNotification(params: {
  recipientUid: string;
  title: string;
  message: string;
  category: NotificationItem['category'];
}): Promise<void> {
  const notificationId = makeId('NTF');
  try {
    await setDoc(doc(db, 'notifications', notificationId), {
      notificationId,
      recipientUid: params.recipientUid,
      title: cleanStr(params.title, 160),
      message: cleanStr(params.message, 600),
      category: params.category,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${notificationId}`);
  }
}

export async function ensureUserAccount(user: {
  uid: string;
  displayName: string | null;
  email: string | null;
}): Promise<UserAccount> {
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserAccount;
    }
    const payload = {
      uid: user.uid,
      displayName: cleanStr(user.displayName || user.email?.split('@')[0] || 'MediVault User', 120),
      email: cleanStr(user.email || '', 180),
      mobile: '',
      mobileVerified: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function updateUserMobileVerified(uid: string, mobile: string): Promise<void> {
  const ref = doc(db, 'users', uid);
  try {
    await updateDoc(ref, {
      mobile: cleanStr(mobile, 24),
      mobileVerified: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function fetchOwnedPatients(uid: string): Promise<PatientProfile[]> {
  try {
    const q = query(collection(db, 'patients'), where('ownerUid', '==', uid), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PatientProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'patients');
  }
}

export async function fetchPatientById(patientId: string): Promise<PatientProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'patients', patientId));
    return snap.exists() ? (snap.data() as PatientProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `patients/${patientId}`);
  }
}

export async function fetchEmergencyCard(patientId: string): Promise<EmergencyCard | null> {
  try {
    const snap = await getDoc(doc(db, 'emergencyCards', patientId));
    return snap.exists() ? (snap.data() as EmergencyCard) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `emergencyCards/${patientId}`);
  }
}

export async function savePatientProfile(
  profile: Omit<PatientProfile, 'createdAt' | 'updatedAt'> & { isNew?: boolean }
): Promise<void> {
  const { isNew, ...rest } = profile;
  const patientRef = doc(db, 'patients', rest.patientId);
  const emergencyRef = doc(db, 'emergencyCards', rest.patientId);

  const sanitizedPatient = {
    patientId: rest.patientId,
    ownerUid: rest.ownerUid,
    fullName: cleanStr(rest.fullName, 120),
    dob: cleanStr(rest.dob, 32),
    gender: rest.gender,
    bloodGroup: rest.bloodGroup,
    phone: cleanStr(rest.phone, 24),
    emergencyContactName: cleanStr(rest.emergencyContactName, 120),
    emergencyContactPhone: cleanStr(rest.emergencyContactPhone, 24),
    allergies: cleanStringList(rest.allergies, 20),
    chronicConditions: cleanStringList(rest.chronicConditions, 20),
    currentMedications: cleanStringList(rest.currentMedications, 20),
    emergencyQrEnabled: Boolean(rest.emergencyQrEnabled),
    aiSummary: cleanStr(rest.aiSummary, 8000),
  };

  try {
    const batch = writeBatch(db);
    if (isNew) {
      batch.set(patientRef, {
        ...sanitizedPatient,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(emergencyRef, {
        patientId: rest.patientId,
        ownerUid: rest.ownerUid,
        fullName: sanitizedPatient.fullName,
        bloodGroup: sanitizedPatient.bloodGroup,
        allergies: sanitizedPatient.allergies,
        emergencyContactName: sanitizedPatient.emergencyContactName,
        emergencyContactPhone: sanitizedPatient.emergencyContactPhone,
        enabled: sanitizedPatient.emergencyQrEnabled,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(patientRef, {
        fullName: sanitizedPatient.fullName,
        dob: sanitizedPatient.dob,
        gender: sanitizedPatient.gender,
        bloodGroup: sanitizedPatient.bloodGroup,
        phone: sanitizedPatient.phone,
        emergencyContactName: sanitizedPatient.emergencyContactName,
        emergencyContactPhone: sanitizedPatient.emergencyContactPhone,
        allergies: sanitizedPatient.allergies,
        chronicConditions: sanitizedPatient.chronicConditions,
        currentMedications: sanitizedPatient.currentMedications,
        emergencyQrEnabled: sanitizedPatient.emergencyQrEnabled,
        aiSummary: sanitizedPatient.aiSummary,
        updatedAt: serverTimestamp(),
      });
      const existingEmergency = await getDoc(emergencyRef);
      const emergencyPayload = {
        fullName: sanitizedPatient.fullName,
        bloodGroup: sanitizedPatient.bloodGroup,
        allergies: sanitizedPatient.allergies,
        emergencyContactName: sanitizedPatient.emergencyContactName,
        emergencyContactPhone: sanitizedPatient.emergencyContactPhone,
        enabled: sanitizedPatient.emergencyQrEnabled,
        updatedAt: serverTimestamp(),
      };
      if (existingEmergency.exists()) {
        batch.update(emergencyRef, emergencyPayload);
      } else {
        batch.set(emergencyRef, {
          patientId: rest.patientId,
          ownerUid: rest.ownerUid,
          ...emergencyPayload,
        });
      }
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `patients/${rest.patientId}`);
  }
}

export async function updatePatientAiSummary(patientId: string, aiSummary: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'patients', patientId), {
      aiSummary: cleanStr(aiSummary, 8000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `patients/${patientId}`);
  }
}

export async function fetchPatientReports(patientId: string): Promise<MedicalReport[]> {
  try {
    const q = query(
      collection(db, 'patients', patientId, 'reports'),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MedicalReport);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `patients/${patientId}/reports`);
  }
}

export async function addPatientReport(
  report: Omit<MedicalReport, 'createdAt'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'patients', report.patientId, 'reports', report.reportId), {
      reportId: report.reportId,
      patientId: report.patientId,
      patientOwnerUid: report.patientOwnerUid,
      uploadedByUid: report.uploadedByUid,
      title: cleanStr(report.title, 160),
      category: report.category,
      facilityName: cleanStr(report.facilityName, 160),
      reportDate: cleanStr(report.reportDate, 32),
      fileType: cleanStr(report.fileType, 64),
      previewUrl: cleanStr(report.previewUrl, 340000),
      extractedText: cleanStr(report.extractedText, 12000),
      aiSummary: cleanStr(report.aiSummary, 4000),
      findingsJson: cleanStr(report.findingsJson, 8000),
      status: report.status,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `patients/${report.patientId}/reports/${report.reportId}`);
  }
}

export async function fetchPatientDiagnoses(patientId: string): Promise<DiagnosisRecord[]> {
  try {
    const q = query(
      collection(db, 'patients', patientId, 'diagnoses'),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DiagnosisRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `patients/${patientId}/diagnoses`);
  }
}

export async function addPatientDiagnosis(
  diagnosis: Omit<DiagnosisRecord, 'createdAt'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'patients', diagnosis.patientId, 'diagnoses', diagnosis.diagnosisId), {
      diagnosisId: diagnosis.diagnosisId,
      patientId: diagnosis.patientId,
      doctorUid: diagnosis.doctorUid,
      doctorName: cleanStr(diagnosis.doctorName, 120),
      hospitalName: cleanStr(diagnosis.hospitalName, 160),
      condition: cleanStr(diagnosis.condition, 200),
      clinicalNotes: cleanStr(diagnosis.clinicalNotes, 4000),
      advice: cleanStr(diagnosis.advice, 2000),
      followUpDate: cleanStr(diagnosis.followUpDate, 32),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `patients/${diagnosis.patientId}/diagnoses/${diagnosis.diagnosisId}`);
  }
}

export async function fetchPrescriptionsForRole(
  uid: string,
  role: 'patient' | 'doctor' | 'pharmacy' | 'admin'
): Promise<PrescriptionOrder[]> {
  try {
    const colRef = collection(db, 'prescriptions');
    const q =
      role === 'admin'
        ? query(colRef, orderBy('createdAt', 'desc'), limit(60))
        : role === 'patient'
          ? query(colRef, where('patientOwnerUid', '==', uid), limit(50))
          : role === 'doctor'
            ? query(colRef, where('doctorUid', '==', uid), limit(50))
            : query(colRef, where('pharmacyOwnerUid', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PrescriptionOrder);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'prescriptions');
  }
}

export async function createPrescriptionOrder(
  order: Omit<PrescriptionOrder, 'createdAt' | 'updatedAt' | 'status'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'prescriptions', order.prescriptionId), {
      ...order,
      patientName: cleanStr(order.patientName, 120),
      doctorName: cleanStr(order.doctorName, 120),
      pharmacyName: cleanStr(order.pharmacyName, 160),
      notes: cleanStr(order.notes, 2000),
      safetySummary: cleanStr(order.safetySummary, 2000),
      medicines: order.medicines.slice(0, 15),
      status: 'issued',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `prescriptions/${order.prescriptionId}`);
  }
}

export async function updatePrescriptionStatus(
  prescriptionId: string,
  status: 'verified' | 'dispensed'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'prescriptions', prescriptionId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `prescriptions/${prescriptionId}`);
  }
}

export async function fetchLabOrdersForRole(
  uid: string,
  role: 'patient' | 'doctor' | 'laboratory' | 'admin'
): Promise<LabOrder[]> {
  try {
    const colRef = collection(db, 'labOrders');
    const q =
      role === 'admin'
        ? query(colRef, orderBy('createdAt', 'desc'), limit(60))
        : role === 'patient'
          ? query(colRef, where('patientOwnerUid', '==', uid), limit(50))
          : role === 'doctor'
            ? query(colRef, where('doctorUid', '==', uid), limit(50))
            : query(colRef, where('labOwnerUid', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as LabOrder);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'labOrders');
  }
}

export async function createLabOrder(
  order: Omit<LabOrder, 'createdAt' | 'updatedAt' | 'status'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'labOrders', order.orderId), {
      ...order,
      patientName: cleanStr(order.patientName, 120),
      doctorName: cleanStr(order.doctorName, 120),
      labName: cleanStr(order.labName, 160),
      testName: cleanStr(order.testName, 160),
      clinicalNotes: cleanStr(order.clinicalNotes, 1500),
      status: 'requested',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `labOrders/${order.orderId}`);
  }
}

export async function updateLabOrderStatus(
  orderId: string,
  status: LabOrder['status'],
  resultSummary?: string,
  reportId?: string
): Promise<void> {
  try {
    const updateData: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (resultSummary !== undefined) updateData.resultSummary = cleanStr(resultSummary, 4000);
    if (reportId !== undefined) updateData.reportId = cleanStr(reportId, 128);
    await updateDoc(doc(db, 'labOrders', orderId), updateData);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `labOrders/${orderId}`);
  }
}

export async function fetchAppointmentsForRole(
  uid: string,
  role: 'patient' | 'hospital' | 'admin'
): Promise<Appointment[]> {
  try {
    const colRef = collection(db, 'appointments');
    const q =
      role === 'admin'
        ? query(colRef, orderBy('createdAt', 'desc'), limit(60))
        : role === 'patient'
          ? query(colRef, where('patientOwnerUid', '==', uid), limit(50))
          : query(colRef, where('hospitalOwnerUid', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Appointment);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'appointments');
  }
}

export async function createAppointment(
  appt: Omit<Appointment, 'createdAt' | 'updatedAt'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'appointments', appt.appointmentId), {
      ...appt,
      patientName: cleanStr(appt.patientName, 120),
      hospitalName: cleanStr(appt.hospitalName, 160),
      doctorName: cleanStr(appt.doctorName, 120),
      department: cleanStr(appt.department, 120),
      scheduledFor: cleanStr(appt.scheduledFor, 64),
      reason: cleanStr(appt.reason, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `appointments/${appt.appointmentId}`);
  }
}

export async function updateAppointmentStatus(
  appointmentId: string,
  status: Appointment['status']
): Promise<void> {
  try {
    await updateDoc(doc(db, 'appointments', appointmentId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appointments/${appointmentId}`);
  }
}

export async function createConsentRequest(
  reqData: Omit<ConsentRequest, 'createdAt' | 'updatedAt' | 'status'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'consents', reqData.consentId), {
      ...reqData,
      requesterName: cleanStr(reqData.requesterName, 120),
      facilityName: cleanStr(reqData.facilityName, 160),
      purpose: cleanStr(reqData.purpose, 400),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `consents/${reqData.consentId}`);
  }
}

export async function respondToConsentRequest(
  consent: ConsentRequest,
  decision: 'approved' | 'rejected' | 'revoked'
): Promise<void> {
  const consentRef = doc(db, 'consents', consent.consentId);
  const grantId = `${consent.patientId}_${consent.requesterUid}`;
  const grantRef = doc(db, 'patientGrants', grantId);

  try {
    const batch = writeBatch(db);
    if (decision === 'approved') {
      batch.set(grantRef, {
        grantId,
        patientId: consent.patientId,
        patientOwnerUid: consent.patientOwnerUid,
        granteeUid: consent.requesterUid,
        consentId: consent.consentId,
        createdAt: serverTimestamp(),
      });
    } else if (decision === 'revoked' && consent.status === 'approved') {
      batch.delete(grantRef);
    }
    batch.update(consentRef, {
      status: decision,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `consents/${consent.consentId}`);
  }
}

export async function fetchConsentsForUser(uid: string, mode: 'patient' | 'requester' | 'admin'): Promise<ConsentRequest[]> {
  try {
    const colRef = collection(db, 'consents');
    const q =
      mode === 'admin'
        ? query(colRef, orderBy('createdAt', 'desc'), limit(60))
        : mode === 'patient'
          ? query(colRef, where('patientOwnerUid', '==', uid), limit(50))
          : query(colRef, where('requesterUid', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ConsentRequest);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'consents');
  }
}

export async function fetchProviders(uid: string): Promise<ProviderEntity[]> {
  try {
    const ownedQ = query(collection(db, 'providers'), where('ownerUid', '==', uid), limit(40));
    const verifiedQ = query(collection(db, 'providers'), where('verified', '==', true), limit(40));
    const [ownedSnap, verifiedSnap] = await Promise.all([getDocs(ownedQ), getDocs(verifiedQ)]);
    const map = new Map<string, ProviderEntity>();
    ownedSnap.docs.forEach((d) => map.set(d.id, d.data() as ProviderEntity));
    verifiedSnap.docs.forEach((d) => map.set(d.id, d.data() as ProviderEntity));
    return Array.from(map.values());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'providers');
  }
}

export async function registerProviderEntity(
  provider: Omit<ProviderEntity, 'createdAt' | 'updatedAt' | 'verified'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'providers', provider.providerId), {
      ...provider,
      name: cleanStr(provider.name, 160),
      licenseNumber: cleanStr(provider.licenseNumber, 64),
      specialty: cleanStr(provider.specialty, 120),
      hospitalName: cleanStr(provider.hospitalName, 160),
      city: cleanStr(provider.city, 120),
      phone: cleanStr(provider.phone, 24),
      verified: isCurrentUserAdmin(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `providers/${provider.providerId}`);
  }
}

export async function fetchNotifications(uid: string): Promise<NotificationItem[]> {
  try {
    const q = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as NotificationItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

// Admin-only queries (strictly guarded by Firestore Rules isAdmin())
export async function fetchAdminDashboardData(): Promise<{
  users: UserAccount[];
  patients: PatientProfile[];
  providers: ProviderEntity[];
  auditLogs: AuditLog[];
  consents: ConsentRequest[];
}> {
  try {
    const [usersSnap, patientsSnap, providersSnap, logsSnap, consentsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(100))),
      getDocs(query(collection(db, 'patients'), limit(100))),
      getDocs(query(collection(db, 'providers'), limit(100))),
      getDocs(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'consents'), limit(100))),
    ]);
    return {
      users: usersSnap.docs.map((d) => d.data() as UserAccount),
      patients: patientsSnap.docs.map((d) => d.data() as PatientProfile),
      providers: providersSnap.docs.map((d) => d.data() as ProviderEntity),
      auditLogs: logsSnap.docs.map((d) => d.data() as AuditLog),
      consents: consentsSnap.docs.map((d) => d.data() as ConsentRequest),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admin_dashboard');
  }
}

export async function adminToggleProviderVerification(providerId: string, verified: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'providers', providerId), {
      verified,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `providers/${providerId}`);
  }
}

// Bounded one-click Demo Workspace Seeder (runs strictly on explicit user click)
export async function seedDemoClinicalWorkspace(user: {
  uid: string;
  displayName: string | null;
  email: string | null;
}): Promise<string> {
  const existingOwned = await fetchOwnedPatients(user.uid);
  if (existingOwned.length > 0) return existingOwned[0].patientId;
  const patientId = `MV-${user.uid.slice(0, 6).toUpperCase()}-2026`;

  const fullName = user.displayName || 'Aarav Sharma';
  await savePatientProfile({
    isNew: true,
    patientId,
    ownerUid: user.uid,
    fullName,
    dob: '1988-05-14',
    gender: 'Male',
    bloodGroup: 'O+',
    phone: '+1 (555) 234-8910',
    emergencyContactName: 'Priya Sharma',
    emergencyContactPhone: '+1 (555) 982-4411',
    allergies: ['Penicillin', 'Sulfa Drugs'],
    chronicConditions: ['Mild Essential Hypertension', 'Borderline Hyperlipidemia'],
    currentMedications: ['Lisinopril 10mg (Morning)', 'Atorvastatin 10mg (Bedtime)'],
    emergencyQrEnabled: true,
    aiSummary:
      '42-year-old patient with well-controlled essential hypertension on Lisinopril 10mg and borderline lipid panel on Atorvastatin 10mg. Documented allergies to Penicillin and Sulfa Drugs. Recent CBC and 12-lead ECG within normal sinus parameters.',
  });

  await Promise.all([
    addPatientReport({
      reportId: makeId('RPT'),
      patientId,
      patientOwnerUid: user.uid,
      uploadedByUid: user.uid,
      title: 'Complete Blood Count & Lipid Panel',
      category: 'Blood Report',
      facilityName: 'Cityside Medical Laboratory',
      reportDate: '2026-11-18',
      fileType: 'image/jpeg',
      previewUrl: '/src/assets/images/sample_blood_report_1797523683744.jpg',
      extractedText:
        'WBC: 6.4 K/uL (4.0-11.0), RBC: 4.82 M/uL, Hemoglobin: 13.8 g/dL, Glucose: 96 mg/dL, Total Cholesterol: 188 mg/dL, Triglycerides: 145 mg/dL, HDL: 48 mg/dL, LDL: 111 mg/dL.',
      aiSummary:
        'All hematology and fasting metabolic parameters fall within reference intervals. LDL cholesterol is 111 mg/dL (desirable <130 mg/dL).',
      findingsJson: JSON.stringify([
        { parameter: 'Hemoglobin', value: '13.8', unit: 'g/dL', referenceRange: '13.5-17.5', status: 'normal' },
        { parameter: 'WBC Count', value: '6.4', unit: 'K/uL', referenceRange: '4.0-11.0', status: 'normal' },
        { parameter: 'Fasting Glucose', value: '96', unit: 'mg/dL', referenceRange: '65-99', status: 'normal' },
        { parameter: 'Total Cholesterol', value: '188', unit: 'mg/dL', referenceRange: '<200', status: 'normal' },
        { parameter: 'LDL Cholesterol', value: '111', unit: 'mg/dL', referenceRange: '<130', status: 'normal' },
      ]),
      status: 'analyzed',
    }),
    addPatientReport({
      reportId: makeId('RPT'),
      patientId,
      patientOwnerUid: user.uid,
      uploadedByUid: user.uid,
      title: '12-Lead Resting Electrocardiogram (ECG)',
      category: 'ECG',
      facilityName: 'Metro Heart & Vascular Institute',
      reportDate: '2026-12-02',
      fileType: 'image/jpeg',
      previewUrl: '/src/assets/images/sample_ecg_trace_1797523683556.jpg',
      extractedText:
        'Normal Sinus Rhythm. HR: 72 bpm. PR Interval: 160ms. QRS Duration: 92ms. QT/QTc: 390/415ms. Axis: 50 deg. Normal Tracing.',
      aiSummary: 'Normal sinus rhythm at 72 bpm with no ST-T wave abnormalities or conduction delay.',
      findingsJson: JSON.stringify([
        { parameter: 'Heart Rate', value: '72', unit: 'bpm', referenceRange: '60-100', status: 'normal' },
        { parameter: 'PR Interval', value: '160', unit: 'ms', referenceRange: '120-200', status: 'normal' },
        { parameter: 'QTc Interval', value: '415', unit: 'ms', referenceRange: '<440', status: 'normal' },
      ]),
      status: 'analyzed',
    }),
    registerProviderEntity({
      providerId: makeId('PRV'),
      ownerUid: user.uid,
      providerType: 'doctor',
      name: 'Dr. Sarah Chen, MD',
      licenseNumber: 'MED-CA-88412',
      specialty: 'Cardiology & Internal Medicine',
      hospitalName: 'Metro Heart & Vascular Institute',
      city: 'San Francisco',
      phone: '+1 (555) 400-1122',
    }),
    registerProviderEntity({
      providerId: makeId('PRV'),
      ownerUid: user.uid,
      providerType: 'hospital',
      name: 'Metro Heart & Vascular Institute',
      licenseNumber: 'HSP-99201',
      specialty: 'Multi-Specialty Tertiary Care',
      city: 'San Francisco',
      phone: '+1 (555) 400-1000',
    }),
    registerProviderEntity({
      providerId: makeId('PRV'),
      ownerUid: user.uid,
      providerType: 'laboratory',
      name: 'Cityside Medical Laboratory',
      licenseNumber: 'CLIA-492038',
      specialty: 'Clinical Pathology & Molecular Diagnostics',
      city: 'San Francisco',
      phone: '+1 (555) 400-2200',
    }),
    registerProviderEntity({
      providerId: makeId('PRV'),
      ownerUid: user.uid,
      providerType: 'pharmacy',
      name: 'CarePlus Digital Pharmacy',
      licenseNumber: 'RX-774109',
      specialty: '24/7 Clinical Dispensing Pharmacy',
      city: 'San Francisco',
      phone: '+1 (555) 400-3300',
    }),
    createAppointment({
      appointmentId: makeId('APT'),
      patientId,
      patientOwnerUid: user.uid,
      patientName: fullName,
      hospitalOwnerUid: user.uid,
      hospitalName: 'Metro Heart & Vascular Institute',
      doctorName: 'Dr. Sarah Chen, MD',
      department: 'Cardiology',
      scheduledFor: '2026-12-24 10:30 AM',
      reason: 'Quarterly blood pressure and lipid panel review',
      status: 'scheduled',
    }),
  ]);

  await logAuditEvent({
    actorRole: 'patient',
    action: 'DEMO_WORKSPACE_SEEDED',
    targetType: 'patient',
    targetId: patientId,
    details: 'Initialized Smart Health Profile, sample Blood & ECG reports, and provider directory.',
  });

  return patientId;
}
