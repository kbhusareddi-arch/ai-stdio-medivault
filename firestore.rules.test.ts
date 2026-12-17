/**
 * Dirty Dozen Security Rule Verification Matrix for MediVault
 * Targets rules_version = '2' in firestore.rules
 */

export interface AdversarialCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  rationale: string;
}

export const dirtyDozenCases: AdversarialCase[] = [
  {
    id: 1,
    name: 'Unauthenticated patient read',
    collection: '/patients/MV-1001',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    rationale: 'request.auth is null; global default-deny + isVerifiedUser() blocks access.'
  },
  {
    id: 2,
    name: 'Unverified email user write',
    collection: '/users/user_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'request.auth.token.email_verified == false fails isVerifiedUser().'
  },
  {
    id: 3,
    name: 'Shadow admin escalation on user profile',
    collection: '/users/user_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidUserAccount enforces keys().hasOnly() and blocks ghost fields like isAdmin/role.'
  },
  {
    id: 4,
    name: '1.5KB ID poisoning on patient document',
    collection: '/patients/' + 'x'.repeat(1500),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidId(patientId) caps ID length at 128 chars and restricts characters.'
  },
  {
    id: 5,
    name: 'Doctor reads patient record without consent grant',
    collection: '/patients/MV-1001',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    rationale: 'hasPatientGrant(patientId) requires /patientGrants/{patientId}_{doctorUid}.'
  },
  {
    id: 6,
    name: 'Doctor self-approves consent request',
    collection: '/consents/c_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'Only patientOwnerUid or isAdmin() may update consent status.'
  },
  {
    id: 7,
    name: 'Pharmacy modifies medicines on dispensed prescription',
    collection: '/prescriptions/rx_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'Terminal state lock blocks updates once status == dispensed and restricts affectedKeys.'
  },
  {
    id: 8,
    name: 'Backdated timestamp on audit log',
    collection: '/auditLogs/log_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'incoming().createdAt == request.time prevents forged timestamps.'
  },
  {
    id: 9,
    name: 'Audit log tampering',
    collection: '/auditLogs/log_1',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
    rationale: 'allow update: if false; allow delete: if false; guarantees immutability.'
  },
  {
    id: 10,
    name: 'Non-admin blanket list scraping on patients',
    collection: '/patients',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    rationale: 'allow list evaluates existing().ownerUid == request.auth.uid || isAdmin().'
  },
  {
    id: 11,
    name: 'Self-verifying provider entity',
    collection: '/providers/prov_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'incoming().verified == false || isAdmin() blocks self-verification.'
  },
  {
    id: 12,
    name: 'Unauthorized diagnosis write without consent grant',
    collection: '/patients/MV-1001/diagnoses/diag_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Requires hasPatientGrant(patientId) or isAdmin().'
  }
];
