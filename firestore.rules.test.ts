/**
 * Security Rules Specification & Dirty Dozen Verification Matrix
 * Documents the 12 adversarial payloads verified against firestore.rules.
 */

export interface SecurityRuleTestCase {
  id: string;
  title: string;
  collection: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  actor: 'unauthenticated' | 'unverified_email' | 'non_staff' | 'staff' | 'admin';
  payloadSummary: string;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcingGuard: string;
}

export const DIRTY_DOZEN_CASES: SecurityRuleTestCase[] = [
  {
    id: 'DD-01',
    title: 'Shadow Field Injection on Product',
    collection: 'products',
    operation: 'create',
    actor: 'admin',
    payloadSummary: 'Includes extra undocumented key "isFeatured: true"',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGuard: 'isValidProduct(incoming()) -> keys().hasOnly(...)',
  },
  {
    id: 'DD-02',
    title: 'Unverified Admin Email Spoof',
    collection: 'sms_settings',
    operation: 'get',
    actor: 'unverified_email',
    payloadSummary: 'Token has admin email but email_verified == false',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGuard: 'isVerifiedUser() requires request.auth.token.email_verified == true',
  },
  {
    id: 'DD-03',
    title: 'Self-Approved Access Request',
    collection: 'access_requests',
    operation: 'create',
    actor: 'non_staff',
    payloadSummary: 'Creates access_requests/{uid} with status: "approved"',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGuard: 'incoming().status == "pending"',
  },
  {
    id: 'DD-04',
    title: 'Staff Reading SMS API Secret',
    collection: 'sms_settings',
    operation: 'get',
    actor: 'staff',
    payloadSummary: 'Staff attempts to read /sms_settings/default containing apiKey',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGuard: 'allow read: if isAdmin()',
  },
  {
    id: 'DD-05',
    title: 'Negative Stock Write',
    collection: 'products',
    operation: 'update',
    actor: 'staff',
    payloadSummary: 'Sets stock: -5 on battery product',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGuard: 'isValidProduct(incoming()) enforces data.stock >= 0',
  },
  {
    id: 'DD-06',
    title: 'Modifying Terminal Paid Invoice',
    collection: 'sales',
    operation: 'update',
    actor: 'staff',
    payloadSummary: 'Attempts to reduce paidAmount on an already paid invoice',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGuard: 'existing().status != "paid" terminal state lock',
  },
  {
    id: 'DD-07',
    title: 'Path Variable ID Poisoning',
    collection: 'customers',
    operation: 'create',
    actor: 'staff',
    payloadSummary: 'Uses 150-char invalid ID containing spaces and symbols',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGuard: 'isValidId(customerId) enforces <=128 chars ^[a-zA-Z0-9_\\-]+$',
  },
  {
    id: 'DD-08',
    title: 'Backdated Timestamp Forgery',
    collection: 'sales',
    operation: 'create',
    actor: 'staff',
    payloadSummary: 'Submits createdAt in the past instead of serverTimestamp()',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGuard: 'incoming().createdAt == request.time',
  },
  {
    id: 'DD-09',
    title: 'Unbounded Sale Items Array',
    collection: 'sales',
    operation: 'create',
    actor: 'staff',
    payloadSummary: 'Submits items array with 35 line items',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGuard: 'data.items.size() >= 1 && data.items.size() <= 30',
  },
  {
    id: 'DD-10',
    title: 'SoldBy UID Impersonation',
    collection: 'sales',
    operation: 'create',
    actor: 'staff',
    payloadSummary: 'Submits soldByUid != request.auth.uid',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGuard: 'incoming().soldByUid == request.auth.uid',
  },
  {
    id: 'DD-11',
    title: 'Unauthorized Customer List Scraping',
    collection: 'customers',
    operation: 'list',
    actor: 'non_staff',
    payloadSummary: 'Authenticated non-staff user queries /customers',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGuard: 'isActiveStaff() && resource.data.shopId == "main_shop"',
  },
  {
    id: 'DD-12',
    title: 'Audit Log Deletion or Tampering',
    collection: 'admin_audit_logs',
    operation: 'delete',
    actor: 'staff',
    payloadSummary: 'Staff attempts to delete admin audit log',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGuard: 'admin_audit_logs allows read/create by Admin only; update/delete false',
  },
];
