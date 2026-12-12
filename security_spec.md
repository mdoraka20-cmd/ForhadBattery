# Security Specification — VoltGrid Battery POS

## 1. Data Invariants

1. **Verified Identity Gate**: Every read and write operation requires an authenticated Firebase Auth session with `request.auth.token.email_verified == true`.
2. **Role Hierarchy (RBAC)**:
   - **Admin**: Bootstrapped shop owner email (`md.oraka20@gmail.com`) with `email_verified == true` OR explicit UID document in `/admins/{uid}`. Only Admins can manage `admins`, `staff_users`, `sms_settings`, `shop_settings` (writes), `admin_audit_logs`, delete records, or perform database backups/resets.
   - **Active Staff**: UID with an active profile in `/staff_users/{uid}` (`active == true`). Can read/create products, customers, and sales, decrement stock during POS checkout, and collect due payments on non-paid invoices.
3. **Strict Schema & No Shadow Fields**: Every collection enforces `keys().hasAll(...) && keys().hasOnly(...)` inside a standalone `isValid[Entity]()` validator on both `create` and `update`.
4. **Immutable Ownership & Timestamps**: `createdAt`, `createdBy`, and `soldByUid` cannot be altered after creation. All `createdAt` (on create) and `updatedAt` (on create/update) must equal `request.time`.
5. **Terminal Invoice State Lock**: Once a sale reaches `status == 'paid'`, non-admin staff cannot modify `paidAmount`, `dueAmount`, or `status`.
6. **PII & Secret Isolation**: `sms_settings` (containing SMS API keys) is readable and writable **only** by `isAdmin()`. `staff_users` and `access_requests` restrict `get` to owner or admin and `list` to admin.
7. **Scoped Queries**: Every `allow list` rule evaluates `resource.data.shopId == 'main_shop'` and verifies `isActiveStaff()` or `isAdmin()`—never delegating query filtering solely to the client.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Shadow Field Injection on Product Create**: `{ ..., "isFree": true }` -> Rejected by `hasOnly(...)`.
2. **Email Spoofing Without Verification**: `{ email: "md.oraka20@gmail.com", email_verified: false }` -> Rejected by `isVerifiedUser()`.
3. **Self-Privilege Escalation on Access Request**: Staff creates `/access_requests/{uid}` with `status: "approved"` -> Rejected (must equal `"pending"`).
4. **Staff Reading SMS API Key**: Active staff calls `get(/sms_settings/default)` -> Rejected (Admin only).
5. **Negative Stock Manipulation**: Staff updates `/products/{id}` with `stock: -5` -> Rejected by `stock >= 0`.
6. **Modifying Paid Invoice**: Staff updates `/sales/{id}` where `existing().status == 'paid'` -> Rejected by Terminal State Lock.
7. **ID Poisoning**: Document ID of 200 chars or containing `../$` -> Rejected by `isValidId()`.
8. **Timestamp Forgery**: Create `/sales/{id}` with backdated `createdAt` != `request.time` -> Rejected by Temporal Integrity check.
9. **Unbounded Sale Items Array**: `/sales/{id}` with `items.size() > 30` -> Rejected by Total Array Guard.
10. **Owner Impersonation**: Staff creates `/sales/{id}` with `soldByUid: "another_uid"` -> Rejected by Identity Integrity check.
11. **Unscoped Collection Scraping**: Non-staff authenticated user runs `list` on `/customers` -> Rejected by `isActiveStaff() && resource.data.shopId == 'main_shop'`.
12. **Client-Side Audit Tampering**: Staff creates or deletes `/admin_audit_logs/{id}` -> Rejected (Admin only, immutable).
