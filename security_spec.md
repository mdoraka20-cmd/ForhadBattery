# Security Specification — VoltGrid Battery POS

## 1. Data Invariants

1. **Device-Bound POS Session Verification**: Every write operation (create and update) requires a valid active `pos_sessions/{actorId}` record (or authenticated Firebase Auth UID if signed in) verified against `pos_auth/{username}` credentials. No Firebase Auth provider setup (such as Anonymous or Google Sign-In) is required on the client login screen.
2. **POS Session & Role Hierarchy (RBAC)**:
   - **PosAuth (`/pos_auth/{username}`)**: Single-document lookup only (`allow list: if false`) so operator credentials cannot be scraped.
   - **PosSession (`/pos_sessions/{uid}`)**: `create`/`update` strictly verifies that `incoming().passwordHash`, `incoming().role`, `incoming().posUserId`, and `active == true` match `/pos_auth/{username}` so no client can self-escalate to `admin`.
   - **Admin (`isAdmin()` / `isSessionAdmin(actorId)`)**: Operator with active `pos_sessions/{uid}` where `role == 'admin'` (or bootstrapped verified Google admin `md.oraka20@gmail.com` / `/admins/{uid}`). Only Admins can manage `pos_users`, `pos_auth`, `sms_settings`, `shop_settings`, `admin_audit_logs`, or edit full product/invoice records.
   - **Active Staff (`isActiveStaff()` / `hasValidSession(actorId)`)**: Operator with active `pos_sessions/{uid}` (or active `/staff_users/{uid}`). Can read/create products, customers, and sales, decrement stock during POS checkout, deliver challans, and collect due payments on non-paid invoices.
3. **Strict Schema & No Shadow Fields**: Every collection enforces `keys().hasAll(...) && keys().hasOnly(...)` inside a standalone `isValid[Entity]()` validator on both `create` and `update`.
4. **Immutable Ownership & Timestamps**: `createdAt`, `createdBy`, `soldByUid`, and `deliveredByUid` cannot be altered after creation. All `createdAt` (on create) and `updatedAt` (on create/update) must equal `request.time`.
5. **Terminal Invoice & Delivery State Locks**: Once a sale reaches `status == 'paid'`, non-admin staff cannot modify `paidAmount`, `dueAmount`, or `status`. Once `sendLocked == true`, non-admin staff cannot re-send or alter challan delivery fields. Delivery challans (`/challans/{challanId}`) require an existing `/sales/{saleId}` and are immutable after creation.
6. **Scoped Queries**: Every `allow list` rule evaluates `resource.data.shopId == 'main_shop'` — never blanket `if true`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Shadow Field Injection on Product Create**: `{ ..., "isFree": true }` -> Rejected by `hasOnly(...)`.
2. **Self-Privilege Escalation on PosSession**: Client writes `/pos_sessions/{uid}` with `role: "admin"` without matching `pos_auth` hash -> Rejected by `pos_auth` hash/role match.
3. **Staff Writing SMS API Settings**: Non-admin staff updates `/sms_settings/default` -> Rejected (`isSessionAdmin(incoming().updatedBy)` required).
4. **Negative Stock Manipulation**: Update `/products/{id}` with `stock: -5` -> Rejected by `stock >= 0`.
5. **Modifying Paid Invoice by Staff**: Staff updates `/sales/{id}` where `existing().status == 'paid'` -> Rejected by Terminal State Lock.
6. **ID Poisoning**: Document ID of 200 chars or containing `../$` -> Rejected by `isValidId()`.
7. **Timestamp Forgery**: Create `/sales/{id}` with backdated `createdAt` != `request.time` -> Rejected by Temporal Integrity check.
8. **Unbounded Sale Items Array**: `/sales/{id}` with `items.size() > 30` -> Rejected by Total Array Guard.
9. **Spoofed Actor Write**: Write `/sales/{id}` with `soldByUid` lacking an active `pos_sessions` doc -> Rejected by `hasValidSession(incoming().soldByUid)`.
10. **Unscoped Collection Scraping**: `list` query without `shopId == 'main_shop'` -> Rejected by `resource.data.shopId == 'main_shop'`.
11. **Client-Side Audit Tampering**: Non-admin creates or anyone updates/deletes `/admin_audit_logs/{id}` -> Rejected.
12. **Deleting Primary Admin Account**: Delete `/pos_users/admin-1` -> Rejected (`userId != 'admin-1'`).
