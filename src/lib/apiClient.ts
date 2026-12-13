import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, tsToIso } from './firebase';
import { SAMPLE_BATTERIES, SAMPLE_CUSTOMERS } from './sampleData';
import {
  ALL_PERMISSIONS,
  type AdminAuditLog,
  type AppPermission,
  type AppUser,
  type BatteryCategory,
  type BatteryImageKey,
  type BatteryProduct,
  type ChallanStatus,
  type Customer,
  type DeliveryChallan,
  type PaymentMethod,
  type SaleInvoice,
  type SaleLineItem,
  type SaleStatus,
  type ShopSettings,
  type SmsLog,
  type SmsProviderPreset,
  type SmsSettings,
} from './types';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  clampNum,
  clampStr,
  LIMITS,
  PHONE_REGEX,
  renderSmsTemplate,
  SHOP_ID,
} from './validation';

const SESSION_KEY = 'voltgrid_pos_session_v3';

export interface CloudStaffRecord {
  uid: string;
  shopId: string;
  name: string;
  email: string;
  role: 'admin' | 'staff';
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CloudAccessRequestRecord {
  uid: string;
  shopId: string;
  name: string;
  email: string;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: string;
  updatedAt?: string;
}

export function getSessionUser(): AppUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AppUser;
  } catch {
    return null;
  }
}

export function setSessionUser(user: AppUser | null): void {
  try {
    if (!user) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    }
  } catch {
    // ignore storage quota errors
  }
}

export async function hashPassword(password: string): Promise<string> {
  const input = `voltgrid_salt_v1:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', buf);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `sha256:${hex}`;
  }
  // Deterministic fallback for non-secure contexts (HTTP)
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `h64:${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

const DEVICE_ACTOR_KEY = 'voltgrid_device_actor_id_v1';

export function getActorId(): string {
  if (auth.currentUser?.uid) {
    return auth.currentUser.uid;
  }
  try {
    let existing = localStorage.getItem(DEVICE_ACTOR_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,100}$/.test(existing)) {
      return existing;
    }
    const rand = Math.random().toString(36).slice(2, 10);
    existing = `posdev_${Date.now().toString(36)}_${rand}`;
    localStorage.setItem(DEVICE_ACTOR_KEY, existing);
    return existing;
  } catch {
    return `posdev_${Date.now().toString(36)}`;
  }
}

function requireAuthUid(): string {
  return getActorId();
}

export function mapProductDoc(id: string, d: Record<string, unknown>): BatteryProduct {
  return {
    id,
    shopId: String(d.shopId || SHOP_ID),
    name: String(d.name || ''),
    brand: String(d.brand || ''),
    category: (d.category as BatteryCategory) || 'automotive',
    sku: String(d.sku || ''),
    voltage: String(d.voltage || '12V'),
    capacityAh: Number(d.capacityAh || 0),
    purchasePrice: Number(d.purchasePrice || 0),
    sellingPrice: Number(d.sellingPrice || 0),
    stock: Number(d.stock || 0),
    minStockAlert: Number(d.minStockAlert || 0),
    warrantyMonths: Number(d.warrantyMonths || 0),
    imageKey: (d.imageKey as BatteryImageKey) || 'car',
    imageUrl: typeof d.imageUrl === 'string' ? d.imageUrl : '',
    createdBy: String(d.createdBy || ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

export function mapCustomerDoc(id: string, d: Record<string, unknown>): Customer {
  return {
    id,
    shopId: String(d.shopId || SHOP_ID),
    name: String(d.name || ''),
    phone: String(d.phone || ''),
    address: String(d.address || ''),
    vehicleOrUse: String(d.vehicleOrUse || ''),
    totalPurchases: Number(d.totalPurchases || 0),
    totalSpent: Number(d.totalSpent || 0),
    dueBalance: Number(d.dueBalance || 0),
    notes: String(d.notes || ''),
    createdBy: String(d.createdBy || ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

export function mapSaleDoc(id: string, d: Record<string, unknown>): SaleInvoice {
  return {
    id,
    shopId: String(d.shopId || SHOP_ID),
    invoiceNo: String(d.invoiceNo || ''),
    saleDate: String(d.saleDate || ''),
    customerId: String(d.customerId || ''),
    customerName: String(d.customerName || ''),
    customerPhone: String(d.customerPhone || ''),
    items: Array.isArray(d.items) ? (d.items as SaleLineItem[]) : [],
    subtotal: Number(d.subtotal || 0),
    tradeInDiscount: Number(d.tradeInDiscount || 0),
    discount: Number(d.discount || 0),
    total: Number(d.total || 0),
    paidAmount: Number(d.paidAmount || 0),
    dueAmount: Number(d.dueAmount || 0),
    profit: Number(d.profit || 0),
    paymentMethod: (d.paymentMethod as PaymentMethod) || 'cash',
    status: (d.status as SaleStatus) || 'paid',
    challanStatus: (d.challanStatus as ChallanStatus) || 'pending',
    sendLocked: Boolean(d.sendLocked),
    lastEditedAt: typeof d.lastEditedAt === 'string' ? d.lastEditedAt : undefined,
    notes: String(d.notes || ''),
    soldByUid: String(d.soldByUid || ''),
    soldByName: String(d.soldByName || ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

export function mapChallanDoc(id: string, d: Record<string, unknown>): DeliveryChallan {
  return {
    id,
    shopId: String(d.shopId || SHOP_ID),
    challanNo: String(d.challanNo || ''),
    saleId: String(d.saleId || ''),
    invoiceNo: String(d.invoiceNo || ''),
    customerId: String(d.customerId || ''),
    customerName: String(d.customerName || ''),
    customerPhone: String(d.customerPhone || ''),
    deliveryType: (d.deliveryType as DeliveryChallan['deliveryType']) || 'full',
    items: Array.isArray(d.items) ? (d.items as DeliveryChallan['items']) : [],
    note: String(d.note || ''),
    deliveredByUid: String(d.deliveredByUid || ''),
    deliveredByName: String(d.deliveredByName || ''),
    deliveredAt: String(d.deliveredAt || ''),
  };
}

export function mapPosUserDoc(id: string, d: Record<string, unknown>): AppUser & { passwordHash?: string } {
  return {
    id,
    username: String(d.username || ''),
    name: String(d.name || ''),
    role: d.role === 'admin' ? 'admin' : 'staff',
    permissions: Array.isArray(d.permissions)
      ? (d.permissions as AppPermission[])
      : ['pos'],
    active: Boolean(d.active),
    passwordHash: typeof d.passwordHash === 'string' ? d.passwordHash : '',
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

export function mapShopSettingsDoc(id: string, d: Record<string, unknown>): ShopSettings {
  return {
    id,
    shopId: String(d.shopId || SHOP_ID),
    shopName: String(d.shopName || 'VoltGrid Battery House'),
    phone: String(d.phone || ''),
    address: String(d.address || ''),
    receiptFooter: String(d.receiptFooter || ''),
    currencySymbol: String(d.currencySymbol || '৳'),
    logoUrl: typeof d.logoUrl === 'string' ? d.logoUrl : '',
    updatedBy: String(d.updatedBy || ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

export function mapSmsSettingsDoc(id: string, d: Record<string, unknown>): SmsSettings {
  return {
    id,
    shopId: String(d.shopId || SHOP_ID),
    enabled: Boolean(d.enabled),
    autoSendOnSale: Boolean(d.autoSendOnSale),
    providerPreset: (d.providerPreset as SmsProviderPreset) || 'bulksmsbd',
    apiUrl: String(d.apiUrl || ''),
    httpMethod: d.httpMethod === 'GET' ? 'GET' : 'POST',
    apiKey: String(d.apiKey || ''),
    senderId: String(d.senderId || ''),
    phoneParam: String(d.phoneParam || 'number'),
    messageParam: String(d.messageParam || 'message'),
    apiKeyParam: String(d.apiKeyParam || 'api_key'),
    senderParam: String(d.senderParam || 'senderid'),
    saleTemplate: String(d.saleTemplate || ''),
    dueTemplate: String(d.dueTemplate || ''),
    updatedBy: String(d.updatedBy || ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

export function mapSmsLogDoc(id: string, d: Record<string, unknown>): SmsLog {
  return {
    id,
    shopId: String(d.shopId || SHOP_ID),
    recipientPhone: String(d.recipientPhone || ''),
    customerName: String(d.customerName || ''),
    message: String(d.message || ''),
    provider: String(d.provider || 'bulksmsbd'),
    status: d.status === 'failed' ? 'failed' : 'sent',
    gatewayResponse: String(d.gatewayResponse || ''),
    sentByUid: String(d.sentByUid || ''),
    createdAt: tsToIso(d.createdAt),
  };
}

export function mapAuditLogDoc(id: string, d: Record<string, unknown>): AdminAuditLog {
  return {
    id,
    shopId: String(d.shopId || SHOP_ID),
    action: (d.action as AdminAuditLog['action']) || 'sample_seed',
    details: String(d.details || ''),
    actorUid: String(d.actorUid || ''),
    actorEmail: String(d.actorEmail || ''),
    createdAt: tsToIso(d.createdAt),
  };
}

async function writeAuditLog(
  action: AdminAuditLog['action'],
  details: string
): Promise<void> {
  const uid = getActorId();
  const email = auth.currentUser?.email || 'admin@voltgrid.local';
  const id = generateDocId('aud');
  try {
    await setDoc(doc(db, 'admin_audit_logs', id), {
      shopId: SHOP_ID,
      action,
      details: clampStr(details, 300) || action,
      actorUid: uid,
      actorEmail: clampStr(email, 200),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-admin or transient error should not crash primary operation
  }
}

interface PosAuthDoc {
  shopId: string;
  posUserId: string;
  username: string;
  role: 'admin' | 'staff';
  active: boolean;
  passwordHash: string;
  createdBy: string;
}

export async function ensureSilentFirebaseAuth(): Promise<string> {
  return getActorId();
}

export async function upsertPosSession(fbUid: string, authRec: PosAuthDoc): Promise<void> {
  const sessRef = doc(db, 'pos_sessions', fbUid);
  try {
    const sessSnap = await getDoc(sessRef);
    if (sessSnap.exists()) {
      await updateDoc(sessRef, {
        posUserId: authRec.posUserId,
        username: authRec.username,
        role: authRec.role,
        passwordHash: authRec.passwordHash,
        active: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(sessRef, {
        uid: fbUid,
        shopId: SHOP_ID,
        posUserId: authRec.posUserId,
        username: authRec.username,
        role: authRec.role,
        passwordHash: authRec.passwordHash,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, `pos_sessions/${fbUid}`);
  }
}

export async function clearPosSession(): Promise<void> {
  const fbUid = getActorId();
  try {
    await deleteDoc(doc(db, 'pos_sessions', fbUid));
  } catch {
    // ignore if session does not exist
  }
}

export async function restoreSavedPosSession(savedUser: AppUser): Promise<AppUser | null> {
  const fbUid = getActorId();
  if (!savedUser?.username) return null;

  try {
    const uname = savedUser.username.trim().toLowerCase();
    const authSnap = await getDoc(doc(db, 'pos_auth', uname));
    if (!authSnap.exists()) {
      setSessionUser(null);
      return null;
    }
    const authData = authSnap.data() as PosAuthDoc;
    if (!authData.active) {
      setSessionUser(null);
      return null;
    }
    await upsertPosSession(fbUid, authData);

    const userSnap = await getDoc(doc(db, 'pos_users', authData.posUserId));
    if (!userSnap.exists()) {
      setSessionUser(null);
      return null;
    }
    const mapped = mapPosUserDoc(userSnap.id, userSnap.data() as Record<string, unknown>);
    if (!mapped.active) {
      setSessionUser(null);
      await clearPosSession();
      return null;
    }
    const cleanUser: AppUser = {
      id: mapped.id,
      username: mapped.username,
      name: mapped.name,
      role: mapped.role,
      permissions: mapped.permissions,
      active: mapped.active,
      createdAt: mapped.createdAt,
      updatedAt: mapped.updatedAt,
    };
    setSessionUser(cleanUser);
    return cleanUser;
  } catch (e) {
    const code = (e as { code?: string })?.code || '';
    if (code === 'unavailable') {
      return savedUser;
    }
    return null;
  }
}

export async function ensureAdminCloudBootstrap(): Promise<boolean> {
  const actorId = getActorId();

  try {
    const adminUserRef = doc(db, 'pos_users', 'admin-1');
    const adminAuthRef = doc(db, 'pos_auth', 'admin');
    const [adminUserSnap, adminAuthSnap] = await Promise.all([
      getDoc(adminUserRef),
      getDoc(adminAuthRef),
    ]);

    if (!adminUserSnap.exists()) {
      const defaultHash = await hashPassword('admin');
      await setDoc(adminUserRef, {
        shopId: SHOP_ID,
        username: 'admin',
        name: 'Shop Admin',
        role: 'admin',
        permissions: ALL_PERMISSIONS.map((p) => p.id),
        active: true,
        passwordHash: defaultHash,
        createdBy: actorId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (!adminAuthSnap.exists()) {
        await setDoc(adminAuthRef, {
          shopId: SHOP_ID,
          posUserId: 'admin-1',
          username: 'admin',
          role: 'admin',
          active: true,
          passwordHash: defaultHash,
          createdBy: actorId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } else if (!adminAuthSnap.exists()) {
      const d = adminUserSnap.data();
      if (String(d.username || '').toLowerCase() === 'admin') {
        await setDoc(adminAuthRef, {
          shopId: SHOP_ID,
          posUserId: 'admin-1',
          username: 'admin',
          role: d.role === 'staff' ? 'staff' : 'admin',
          active: d.active !== false,
          passwordHash: String(d.passwordHash || ''),
          createdBy: actorId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    const shopRef = doc(db, 'shop_settings', 'default');
    const shopSnap = await getDoc(shopRef);
    if (!shopSnap.exists()) {
      await setDoc(shopRef, {
        shopId: SHOP_ID,
        shopName: 'VoltGrid Battery House',
        phone: '01700-000000',
        address: 'ঢাকা, বাংলাদেশ',
        receiptFooter: 'ওয়ারেন্টি ক্লেইমের জন্য মূল ইনভয়েস ও ওয়ারেন্টি কার্ড সংরক্ষণ করুন।',
        currencySymbol: '৳',
        updatedBy: actorId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'pos_users/admin-1');
  }

  return true;
}

export async function checkCloudAuthorization(): Promise<{
  authorized: boolean;
  isAdmin: boolean;
  requestStatus: 'none' | 'pending' | 'approved' | 'rejected';
}> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) {
    return { authorized: false, isAdmin: false, requestStatus: 'none' };
  }

  if (fbUser.email === BOOTSTRAPPED_ADMIN_EMAIL) {
    return { authorized: true, isAdmin: true, requestStatus: 'approved' };
  }

  try {
    const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
    if (adminSnap.exists()) {
      return { authorized: true, isAdmin: true, requestStatus: 'approved' };
    }
  } catch {
    // ignore
  }

  try {
    const staffSnap = await getDoc(doc(db, 'staff_users', fbUser.uid));
    if (staffSnap.exists() && staffSnap.data().active === true) {
      const role = staffSnap.data().role === 'admin';
      return { authorized: true, isAdmin: role, requestStatus: 'approved' };
    }
  } catch {
    // ignore
  }

  try {
    const reqSnap = await getDoc(doc(db, 'access_requests', fbUser.uid));
    if (reqSnap.exists()) {
      const st = reqSnap.data().status as 'pending' | 'approved' | 'rejected';
      return { authorized: false, isAdmin: false, requestStatus: st || 'pending' };
    }
  } catch {
    // ignore
  }

  return { authorized: false, isAdmin: false, requestStatus: 'none' };
}

export async function submitCloudAccessRequest(note: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.email) {
    throw new Error('আগে Google অ্যাকাউন্ট দিয়ে লগইন করুন।');
  }
  const path = `access_requests/${fbUser.uid}`;
  try {
    await setDoc(doc(db, 'access_requests', fbUser.uid), {
      uid: fbUser.uid,
      shopId: SHOP_ID,
      name: clampStr(fbUser.displayName || fbUser.email.split('@')[0] || 'Staff', 100),
      email: clampStr(fbUser.email, 200),
      note: clampStr(note, 300),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function approveCloudAccessRequest(req: CloudAccessRequestRecord): Promise<void> {
  const uid = requireAuthUid();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'access_requests', req.uid), {
      status: 'approved',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'staff_users', req.uid), {
      uid: req.uid,
      shopId: SHOP_ID,
      name: clampStr(req.name, 100) || 'Staff',
      email: clampStr(req.email, 200),
      role: 'staff',
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await writeAuditLog('staff_update', `Approved cloud device access for ${req.email}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `staff_users/${req.uid}`);
  }
  void uid;
}

export async function rejectCloudAccessRequest(req: CloudAccessRequestRecord): Promise<void> {
  requireAuthUid();
  try {
    await updateDoc(doc(db, 'access_requests', req.uid), {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `access_requests/${req.uid}`);
  }
}

export async function toggleCloudStaffStatus(staff: CloudStaffRecord): Promise<void> {
  requireAuthUid();
  try {
    await updateDoc(doc(db, 'staff_users', staff.uid), {
      active: !staff.active,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(
      'staff_update',
      `Toggled cloud staff ${staff.email} active=${!staff.active}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staff_users/${staff.uid}`);
  }
}

async function dispatchExternalSmsIfConfigured(
  sms: SmsSettings,
  phone: string,
  message: string
): Promise<{ ok: boolean; responseText: string }> {
  if (!sms.enabled || !sms.apiUrl || !sms.apiKey) {
    return { ok: false, responseText: 'SMS API নিষ্ক্রিয় বা সেটআপ করা নেই।' };
  }
  try {
    const params = new URLSearchParams();
    params.set(sms.apiKeyParam || 'api_key', sms.apiKey);
    if (sms.senderId && sms.senderParam) {
      params.set(sms.senderParam, sms.senderId);
    }
    params.set(sms.phoneParam || 'number', phone);
    params.set(sms.messageParam || 'message', message);

    const url =
      sms.httpMethod === 'GET'
        ? `${sms.apiUrl}${sms.apiUrl.includes('?') ? '&' : '?'}${params.toString()}`
        : sms.apiUrl;

    const res = await fetch(url, {
      method: sms.httpMethod || 'POST',
      headers:
        sms.httpMethod === 'POST'
          ? { 'Content-Type': 'application/x-www-form-urlencoded' }
          : undefined,
      body: sms.httpMethod === 'POST' ? params.toString() : undefined,
    });
    const text = await res.text();
    return {
      ok: res.ok,
      responseText: clampStr(text || `HTTP ${res.status}`, 400),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'CORS / Network blocked';
    return {
      ok: false,
      responseText: clampStr(`Gateway unreachable from browser: ${msg}`, 400),
    };
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    token?: string | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const method = options.method || 'GET';
  const body = (options.body || {}) as Record<string, unknown>;
  const sessionUser = getSessionUser();

  const json = (data: unknown) => data as T;
  const err = (msg: string): never => {
    throw new Error(msg);
  };

  if (path === '/api/health' && method === 'GET') {
    return json({ ok: true, status: 'healthy (Firebase Cloud Sync)', timestamp: new Date().toISOString() });
  }

  if (path === '/api/auth/status' && method === 'GET') {
    return json({ ok: true, needsInitialSetup: false, defaultUsername: '' });
  }

  if (path === '/api/sms/env-status' && method === 'GET') {
    return json({ ok: true, hasServerSmsKey: false });
  }

  // POS Operator Login against Firestore pos_auth + pos_users
  if (path === '/api/auth/login' && method === 'POST') {
    const fbUid = await ensureSilentFirebaseAuth();
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!username || !password) {
      return err('ইউজারনেম এবং পাসওয়ার্ড দিন।');
    }

    await ensureAdminCloudBootstrap();

    let authSnap;
    try {
      authSnap = await getDoc(doc(db, 'pos_auth', username));
    } catch (e) {
      handleFirestoreError(e, OperationType.GET, `pos_auth/${username}`);
    }

    let authData: PosAuthDoc | null = authSnap.exists()
      ? (authSnap.data() as PosAuthDoc)
      : null;

    const hashed = await hashPassword(password);

    // Fallback backfill if a legacy pos_users doc exists without a pos_auth entry
    if (!authData) {
      try {
        const legacySnap = await getDocs(
          query(collection(db, 'pos_users'), where('shopId', '==', SHOP_ID), limit(100))
        );
        const match = legacySnap.docs.find(
          (d) => String(d.data().username || '').toLowerCase() === username
        );
        if (match) {
          const md = match.data();
          const storedHash = String(md.passwordHash || '');
          if (storedHash === hashed || storedHash === password) {
            authData = {
              shopId: SHOP_ID,
              posUserId: match.id,
              username,
              role: md.role === 'admin' ? 'admin' : 'staff',
              active: Boolean(md.active),
              passwordHash: storedHash,
              createdBy: fbUid,
            };
            await setDoc(doc(db, 'pos_auth', username), {
              ...authData,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch {
        // ignore fallback failure
      }
    }

    if (!authData) {
      return err('ইউজারনেম বা পাসওয়ার্ড সঠিক নয়।');
    }

    const passwordMatches =
      authData.passwordHash === hashed || authData.passwordHash === password;
    if (!passwordMatches) {
      return err('ইউজারনেম বা পাসওয়ার্ড সঠিক নয়।');
    }
    if (!authData.active) {
      return err('আপনার অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে।');
    }

    // Create/refresh Firestore pos_sessions/{fbUid} so security rules grant live DB access
    await upsertPosSession(fbUid, authData);

    let userSnap;
    try {
      userSnap = await getDoc(doc(db, 'pos_users', authData.posUserId));
    } catch (e) {
      handleFirestoreError(e, OperationType.GET, `pos_users/${authData.posUserId}`);
    }
    if (!userSnap.exists()) {
      return err('ইউজার প্রোফাইল পাওয়া যায়নি।');
    }

    const found = mapPosUserDoc(userSnap.id, userSnap.data() as Record<string, unknown>);
    if (!found.active) {
      await clearPosSession();
      return err('আপনার অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে।');
    }

    // Admin login automatically backfills pos_auth for any legacy pos_users missing an entry
    if (found.role === 'admin') {
      try {
        const allUsersSnap = await getDocs(
          query(collection(db, 'pos_users'), where('shopId', '==', SHOP_ID), limit(100))
        );
        for (const uDoc of allUsersSnap.docs) {
          const ud = uDoc.data();
          const uname = String(ud.username || '').trim().toLowerCase();
          if (!uname) continue;
          const paSnap = await getDoc(doc(db, 'pos_auth', uname));
          if (!paSnap.exists()) {
            await setDoc(doc(db, 'pos_auth', uname), {
              shopId: SHOP_ID,
              posUserId: uDoc.id,
              username: uname,
              role: ud.role === 'admin' ? 'admin' : 'staff',
              active: Boolean(ud.active),
              passwordHash: String(ud.passwordHash || ''),
              createdBy: fbUid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch {
        // non-fatal backfill
      }
    }

    const userObj: AppUser = {
      id: found.id,
      username: found.username,
      name: found.name,
      role: found.role,
      permissions: found.permissions,
      active: found.active,
      createdAt: found.createdAt,
      updatedAt: found.updatedAt,
    };
    setSessionUser(userObj);
    return json({ ok: true, token: `fb-${fbUid}:${found.id}`, user: userObj });
  }

  if (path === '/api/auth/me' && method === 'GET') {
    return json({ ok: true, user: sessionUser });
  }

  // Update own admin/staff POS profile
  if (path === '/api/auth/profile' && method === 'PATCH') {
    const fbUid = requireAuthUid();
    if (!sessionUser) return err('সেশন পাওয়া যায়নি।');

    const newName = clampStr(String(body.name || sessionUser.name), 100);
    const oldUsername = sessionUser.username.toLowerCase();
    const newUsername =
      sessionUser.role === 'admin' && typeof body.username === 'string' && body.username.trim()
        ? clampStr(body.username, 40)
            .toLowerCase()
            .replace(/[^a-z0-9_.-]/g, '')
        : oldUsername;

    if (!newName || !newUsername) {
      return err('সঠিক নাম ও ইউজারনেম দিন।');
    }

    try {
      const ref = doc(db, 'pos_users', sessionUser.id);
      if (newUsername !== oldUsername) {
        const dupSnap = await getDoc(doc(db, 'pos_auth', newUsername));
        if (dupSnap.exists()) {
          return err('এই ইউজারনেমটি আগে থেকেই আছে।');
        }
        const oldAuthSnap = await getDoc(doc(db, 'pos_auth', oldUsername));
        const userSnap = await getDoc(ref);
        const passHash = oldAuthSnap.exists()
          ? String(oldAuthSnap.data().passwordHash || '')
          : String(userSnap.data()?.passwordHash || '');

        await updateDoc(ref, {
          name: newName,
          username: newUsername,
          updatedBy: fbUid,
          updatedAt: serverTimestamp(),
        });

        const nextAuth: PosAuthDoc = {
          shopId: SHOP_ID,
          posUserId: sessionUser.id,
          username: newUsername,
          role: sessionUser.role,
          active: true,
          passwordHash: passHash,
          createdBy: fbUid,
        };
        await setDoc(doc(db, 'pos_auth', newUsername), {
          ...nextAuth,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await upsertPosSession(fbUid, nextAuth);
        if (oldAuthSnap.exists()) {
          await deleteDoc(doc(db, 'pos_auth', oldUsername));
        }
      } else {
        await updateDoc(ref, {
          name: newName,
          updatedBy: fbUid,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `pos_users/${sessionUser.id}`);
    }

    const updatedUser: AppUser = {
      ...sessionUser,
      name: newName,
      username: newUsername,
      updatedAt: new Date().toISOString(),
    };
    setSessionUser(updatedUser);
    return json({ ok: true, user: updatedUser });
  }

  // Fallback state snapshot (primary live updates come from onSnapshot in App.tsx)
  if (path === '/api/pos/state' && method === 'GET') {
    return json({ ok: true, user: sessionUser });
  }

  // POS Users CRUD
  if (path === '/api/users' && method === 'POST') {
    const fbUid = requireAuthUid();
    const username = clampStr(String(body.username || ''), 40).toLowerCase();
    const name = clampStr(String(body.name || ''), 100);
    const password = String(body.password || '');
    const role: 'admin' | 'staff' = body.role === 'admin' ? 'admin' : 'staff';
    const permissions: AppPermission[] =
      role === 'admin'
        ? ALL_PERMISSIONS.map((p) => p.id)
        : Array.isArray(body.permissions) && body.permissions.length > 0
          ? (body.permissions as AppPermission[])
          : ['pos'];

    if (!/^[a-zA-Z0-9_.-]{2,40}$/.test(username)) {
      return err('ইউজারনেম ২-৪০ অক্ষরের ইংরেজি বর্ণ/সংখ্যা হতে হবে।');
    }
    if (!name || password.length < 4) {
      return err('সঠিক নাম এবং কমপক্ষে ৪ অক্ষরের পাসওয়ার্ড দিন।');
    }

    const [existingAuthSnap, existingSnap] = await Promise.all([
      getDoc(doc(db, 'pos_auth', username)),
      getDocs(query(collection(db, 'pos_users'), where('shopId', '==', SHOP_ID), limit(100))),
    ]);
    if (
      existingAuthSnap.exists() ||
      existingSnap.docs.some((d) => String(d.data().username).toLowerCase() === username)
    ) {
      return err('এই ইউজারনেমটি আগে থেকেই আছে।');
    }

    const id = generateDocId('user');
    const passwordHash = await hashPassword(password);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'pos_users', id), {
        shopId: SHOP_ID,
        username,
        name,
        role,
        permissions,
        active: true,
        passwordHash,
        createdBy: fbUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'pos_auth', username), {
        shopId: SHOP_ID,
        posUserId: id,
        username,
        role,
        active: true,
        passwordHash,
        createdBy: fbUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await writeAuditLog('staff_update', `Created POS user @${username} (${role})`);
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, `pos_users/${id}`);
    }

    return json({
      ok: true,
      user: {
        id,
        username,
        name,
        role,
        permissions,
        active: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
  }

  if (path.startsWith('/api/users/') && method === 'PATCH') {
    const fbUid = requireAuthUid();
    const id = path.split('/')[3];
    const ref = doc(db, 'pos_users', id);
    const oldUserSnap = await getDoc(ref);
    if (!oldUserSnap.exists()) {
      return err('ইউজার পাওয়া যায়নি।');
    }
    const oldData = oldUserSnap.data();
    const oldUsername = String(oldData.username || '').toLowerCase();

    const patch: Record<string, unknown> = { updatedBy: fbUid, updatedAt: serverTimestamp() };
    let nextUsername = oldUsername;
    if (typeof body.name === 'string') patch.name = clampStr(body.name, 100);
    if (typeof body.username === 'string') {
      const cleanU = clampStr(body.username, 40).toLowerCase();
      if (!/^[a-zA-Z0-9_.-]{2,40}$/.test(cleanU)) {
        return err('সঠিক ইউজারনেম দিন।');
      }
      if (cleanU !== oldUsername) {
        const dup = await getDoc(doc(db, 'pos_auth', cleanU));
        if (dup.exists()) {
          return err('এই ইউজারনেমটি আগে থেকেই আছে।');
        }
      }
      nextUsername = cleanU;
      patch.username = cleanU;
    }
    const nextRole: 'admin' | 'staff' =
      body.role === 'admin' || body.role === 'staff'
        ? body.role
        : oldData.role === 'admin'
          ? 'admin'
          : 'staff';
    if (body.role === 'admin' || body.role === 'staff') patch.role = body.role;
    if (Array.isArray(body.permissions) && body.permissions.length > 0) {
      patch.permissions = body.permissions;
    }
    const nextActive = typeof body.active === 'boolean' ? body.active : Boolean(oldData.active);
    if (typeof body.active === 'boolean') patch.active = body.active;

    let nextPasswordHash = String(oldData.passwordHash || '');
    if (typeof body.password === 'string' && body.password.length >= 4) {
      nextPasswordHash = await hashPassword(body.password);
      patch.passwordHash = nextPasswordHash;
    }

    try {
      await updateDoc(ref, patch);

      const authData: PosAuthDoc = {
        shopId: SHOP_ID,
        posUserId: id,
        username: nextUsername,
        role: nextRole,
        active: nextActive,
        passwordHash: nextPasswordHash,
        createdBy: fbUid,
      };

      const newAuthRef = doc(db, 'pos_auth', nextUsername);
      if (nextUsername !== oldUsername) {
        await setDoc(newAuthRef, {
          ...authData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (sessionUser?.id === id && nextActive) {
          await upsertPosSession(fbUid, authData);
        }
        const oldAuthRef = doc(db, 'pos_auth', oldUsername);
        const oldAuthSnap = await getDoc(oldAuthRef);
        if (oldAuthSnap.exists()) {
          await deleteDoc(oldAuthRef);
        }
      } else {
        const existingAuthSnap = await getDoc(newAuthRef);
        if (existingAuthSnap.exists()) {
          await updateDoc(newAuthRef, {
            role: nextRole,
            active: nextActive,
            passwordHash: nextPasswordHash,
            updatedBy: fbUid,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(newAuthRef, {
            ...authData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        if (sessionUser?.id === id && nextActive) {
          await upsertPosSession(fbUid, authData);
        }
      }

      await writeAuditLog('staff_update', `Updated POS user ${id}`);
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `pos_users/${id}`);
    }
    return json({ ok: true });
  }

  if (path.startsWith('/api/users/') && method === 'DELETE') {
    requireAuthUid();
    const id = path.split('/')[3];
    try {
      const userRef = doc(db, 'pos_users', id);
      const userSnap = await getDoc(userRef);
      const uname = userSnap.exists() ? String(userSnap.data().username || '').toLowerCase() : '';
      const batch = writeBatch(db);
      batch.delete(userRef);
      if (uname) {
        batch.delete(doc(db, 'pos_auth', uname));
      }
      await batch.commit();
      await writeAuditLog('staff_update', `Deleted POS user ${id}`);
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `pos_users/${id}`);
    }
    return json({ ok: true });
  }

  // Products CRUD
  if (path === '/api/pos/products' && method === 'POST') {
    const fbUid = requireAuthUid();
    const id = generateDocId('prod');
    const cleanImageUrl =
      typeof body.imageUrl === 'string' ? body.imageUrl.trim().slice(0, 195000) : '';
    const payload = {
      shopId: SHOP_ID,
      name: clampStr(String(body.name || 'Battery'), LIMITS.PRODUCT_NAME_MAX) || 'Battery',
      brand: clampStr(String(body.brand || 'Generic'), LIMITS.BRAND_MAX) || 'Generic',
      category: (body.category || 'automotive') as BatteryCategory,
      sku: clampStr(String(body.sku || `SKU-${Date.now()}`), LIMITS.SKU_MAX) || `SKU-${Date.now()}`,
      voltage: clampStr(String(body.voltage || '12V'), LIMITS.VOLTAGE_MAX) || '12V',
      capacityAh: clampNum(Number(body.capacityAh || 0), 0, 5000),
      purchasePrice: clampNum(Number(body.purchasePrice || 0), 0, 10_000_000),
      sellingPrice: clampNum(Number(body.sellingPrice || 0), 0, 10_000_000),
      stock: clampNum(Number(body.stock || 0), 0, 100_000),
      minStockAlert: clampNum(Number(body.minStockAlert || 2), 0, 10_000),
      warrantyMonths: clampNum(Number(body.warrantyMonths || 12), 0, 240),
      imageKey: (body.imageKey || 'car') as BatteryImageKey,
      ...(cleanImageUrl ? { imageUrl: cleanImageUrl } : {}),
      createdBy: fbUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'products', id), payload);
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, `products/${id}`);
    }

    return json({
      ok: true,
      product: mapProductDoc(id, {
        ...payload,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }),
    });
  }

  if (path.startsWith('/api/pos/products/') && method === 'PATCH') {
    const fbUid = requireAuthUid();
    const id = path.split('/')[4];
    const patch: Record<string, unknown> = { updatedBy: fbUid, updatedAt: serverTimestamp() };
    if (body.name !== undefined) patch.name = clampStr(String(body.name), LIMITS.PRODUCT_NAME_MAX);
    if (body.brand !== undefined) patch.brand = clampStr(String(body.brand), LIMITS.BRAND_MAX);
    if (body.category !== undefined) patch.category = body.category;
    if (body.sku !== undefined) patch.sku = clampStr(String(body.sku), LIMITS.SKU_MAX);
    if (body.voltage !== undefined) patch.voltage = clampStr(String(body.voltage), LIMITS.VOLTAGE_MAX);
    if (body.capacityAh !== undefined) patch.capacityAh = clampNum(Number(body.capacityAh), 0, 5000);
    if (body.purchasePrice !== undefined) patch.purchasePrice = clampNum(Number(body.purchasePrice), 0, 10_000_000);
    if (body.sellingPrice !== undefined) patch.sellingPrice = clampNum(Number(body.sellingPrice), 0, 10_000_000);
    if (body.stock !== undefined) patch.stock = clampNum(Number(body.stock), 0, 100_000);
    if (body.minStockAlert !== undefined) patch.minStockAlert = clampNum(Number(body.minStockAlert), 0, 10_000);
    if (body.warrantyMonths !== undefined) patch.warrantyMonths = clampNum(Number(body.warrantyMonths), 0, 240);
    if (body.imageKey !== undefined) patch.imageKey = body.imageKey;
    if (body.imageUrl !== undefined) {
      patch.imageUrl = String(body.imageUrl || '').trim().slice(0, 195000);
    }

    try {
      await updateDoc(doc(db, 'products', id), patch);
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `products/${id}`);
    }
    return json({ ok: true });
  }

  if (path.startsWith('/api/pos/products/') && method === 'DELETE') {
    requireAuthUid();
    const id = path.split('/')[4];
    try {
      await deleteDoc(doc(db, 'products', id));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `products/${id}`);
    }
    return json({ ok: true });
  }

  // Customers CRUD
  if (path === '/api/pos/customers' && method === 'POST') {
    const fbUid = requireAuthUid();
    const phone = clampStr(String(body.phone || ''), LIMITS.PHONE_MAX);
    if (!PHONE_REGEX.test(phone)) {
      return err('সঠিক মোবাইল নম্বর দিন (৬-২৪ অক্ষর)।');
    }
    const id = generateDocId('cust');
    const payload = {
      shopId: SHOP_ID,
      name: clampStr(String(body.name || ''), LIMITS.NAME_MAX) || 'ক্রেতা',
      phone,
      address: clampStr(String(body.address || ''), LIMITS.ADDRESS_MAX),
      vehicleOrUse: clampStr(String(body.vehicleOrUse || ''), LIMITS.VEHICLE_MAX),
      totalPurchases: 0,
      totalSpent: 0,
      dueBalance: 0,
      notes: clampStr(String(body.notes || ''), LIMITS.NOTES_MAX),
      createdBy: fbUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'customers', id), payload);
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, `customers/${id}`);
    }
    return json({
      ok: true,
      customer: mapCustomerDoc(id, {
        ...payload,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }),
    });
  }

  if (path.startsWith('/api/pos/customers/') && method === 'PATCH') {
    const fbUid = requireAuthUid();
    const id = path.split('/')[4];
    const patch: Record<string, unknown> = { updatedBy: fbUid, updatedAt: serverTimestamp() };
    if (body.name !== undefined) patch.name = clampStr(String(body.name), LIMITS.NAME_MAX);
    if (body.phone !== undefined) {
      const phone = clampStr(String(body.phone), LIMITS.PHONE_MAX);
      if (!PHONE_REGEX.test(phone)) return err('সঠিক মোবাইল নম্বর দিন।');
      patch.phone = phone;
    }
    if (body.address !== undefined) patch.address = clampStr(String(body.address), LIMITS.ADDRESS_MAX);
    if (body.vehicleOrUse !== undefined) patch.vehicleOrUse = clampStr(String(body.vehicleOrUse), LIMITS.VEHICLE_MAX);
    if (body.notes !== undefined) patch.notes = clampStr(String(body.notes), LIMITS.NOTES_MAX);

    try {
      await updateDoc(doc(db, 'customers', id), patch);
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `customers/${id}`);
    }
    return json({ ok: true });
  }

  if (path.startsWith('/api/pos/customers/') && method === 'DELETE') {
    requireAuthUid();
    const id = path.split('/')[4];
    try {
      await deleteDoc(doc(db, 'customers', id));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `customers/${id}`);
    }
    return json({ ok: true });
  }

  // Atomic POS Checkout Transaction
  if (path === '/api/pos/checkout' && method === 'POST') {
    const fbUid = requireAuthUid();
    const rawItems = Array.isArray(body.items)
      ? (body.items as Array<{ productId: string; qty: number; serialNo?: string }>)
      : [];

    if (rawItems.length === 0 || rawItems.length > LIMITS.SALE_ITEMS_MAX) {
      return err('সঠিক পরিমাণে পণ্য সিলেক্ট করুন।');
    }

    const saleId = generateDocId('sale');
    const now = new Date();
    const invoiceNo = `INV-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const saleDate = now.toISOString().slice(0, 16).replace('T', ' ');
    const customerId = clampStr(String(body.customerId || ''), 128);

    let createdSale: SaleInvoice | null = null;

    try {
      await runTransaction(db, async (tx) => {
        // 1. All reads first
        const prodSnaps = await Promise.all(
          rawItems.map((it) => tx.get(doc(db, 'products', it.productId)))
        );
        const custRef = customerId ? doc(db, 'customers', customerId) : null;
        const custSnap = custRef ? await tx.get(custRef) : null;

        // 2. Validate stock & compute items
        const stockDeltas = new Map<string, number>();
        const resolvedItems: SaleLineItem[] = [];

        for (let i = 0; i < rawItems.length; i++) {
          const it = rawItems[i];
          const pSnap = prodSnaps[i];
          if (!pSnap.exists()) {
            throw new Error('নির্বাচিত ব্যাটারিটি ডাটাবেজে পাওয়া যায়নি।');
          }
          const pd = pSnap.data();
          const qty = Math.max(1, Math.round(Number(it.qty || 1)));
          const prevUsed = stockDeltas.get(it.productId) || 0;
          const currentStock = Number(pd.stock || 0);
          if (currentStock - prevUsed < qty) {
            throw new Error(`"${String(pd.name)}" স্টকে পর্যাপ্ত নেই (মজুদ: ${currentStock})।`);
          }
          stockDeltas.set(it.productId, prevUsed + qty);

          const unitPrice = Number(pd.sellingPrice || 0);
          const purchasePrice = Number(pd.purchasePrice || 0);
          resolvedItems.push({
            productId: it.productId,
            name: String(pd.name || 'Battery'),
            sku: String(pd.sku || ''),
            qty,
            deliveredQty: 0,
            unitPrice,
            purchasePrice,
            serialNo: clampStr(String(it.serialNo || ''), 80),
            warrantyMonths: Number(pd.warrantyMonths || 0),
            lineTotal: unitPrice * qty,
          });
        }

        const subtotal = resolvedItems.reduce((s, it) => s + it.lineTotal, 0);
        const tradeInDiscount = clampNum(Number(body.tradeInDiscount || 0), 0, subtotal);
        const discount = clampNum(Number(body.discount || 0), 0, subtotal - tradeInDiscount);
        const total = Math.max(0, subtotal - tradeInDiscount - discount);
        const paymentMethod = (body.paymentMethod || 'cash') as PaymentMethod;
        const paidAmount =
          paymentMethod === 'due'
            ? 0
            : clampNum(Number(body.paidAmount ?? total), 0, total);
        const dueAmount = Math.max(0, total - paidAmount);
        const status: SaleStatus =
          dueAmount === 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'due';
        const profit =
          resolvedItems.reduce(
            (s, it) => s + (it.unitPrice - it.purchasePrice) * it.qty,
            0
          ) - discount;

        const custData = custSnap && custSnap.exists() ? custSnap.data() : null;
        const finalCustomerId = custData ? customerId : '';
        const finalCustomerName = custData
          ? String(custData.name)
          : clampStr(String(body.customerName || 'সাধারণ ক্রেতা'), LIMITS.NAME_MAX) || 'সাধারণ ক্রেতা';
        const finalCustomerPhone = custData
          ? String(custData.phone)
          : clampStr(String(body.customerPhone || ''), LIMITS.PHONE_MAX);

        if (dueAmount > 0 && !finalCustomerId) {
          throw new Error('বাকিতে বিক্রির জন্য কাস্টমার নির্বাচন করুন।');
        }

        // 3. All writes
        const uniqueProdIds = Array.from(stockDeltas.keys());
        for (const pid of uniqueProdIds) {
          const pSnap = prodSnaps.find((s) => s.id === pid)!;
          const newStock = Math.max(0, Number(pSnap.data()!.stock || 0) - (stockDeltas.get(pid) || 0));
          tx.update(doc(db, 'products', pid), {
            stock: newStock,
            updatedBy: fbUid,
            updatedAt: serverTimestamp(),
          });
        }

        if (custRef && custData) {
          tx.update(custRef, {
            totalPurchases: Number(custData.totalPurchases || 0) + 1,
            totalSpent: Number(custData.totalSpent || 0) + total,
            dueBalance: Number(custData.dueBalance || 0) + dueAmount,
            updatedBy: fbUid,
            updatedAt: serverTimestamp(),
          });
        }

        const soldByName = clampStr(
          sessionUser?.name || auth.currentUser?.displayName || 'Shop Admin',
          100
        );
        const saleDocData = {
          shopId: SHOP_ID,
          invoiceNo,
          saleDate,
          customerId: finalCustomerId,
          customerName: finalCustomerName,
          customerPhone: finalCustomerPhone,
          items: resolvedItems,
          subtotal,
          tradeInDiscount,
          discount,
          total,
          paidAmount,
          dueAmount,
          profit,
          paymentMethod,
          status,
          challanStatus: 'pending' as ChallanStatus,
          sendLocked: false,
          notes: clampStr(String(body.notes || ''), LIMITS.NOTES_MAX),
          soldByUid: fbUid,
          soldByName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        tx.set(doc(db, 'sales', saleId), saleDocData);

        createdSale = mapSaleDoc(saleId, {
          ...saleDocData,
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        });
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
        handleFirestoreError(e, OperationType.WRITE, `sales/${saleId}`);
      }
      throw e;
    }

    // Optional SMS dispatch after successful sale
    if (body.sendSms && createdSale && (createdSale as SaleInvoice).customerPhone) {
      try {
        const smsSnap = await getDoc(doc(db, 'sms_settings', 'default'));
        const shopSnap = await getDoc(doc(db, 'shop_settings', 'default'));
        if (smsSnap.exists()) {
          const smsCfg = mapSmsSettingsDoc('default', smsSnap.data() as Record<string, unknown>);
          const shopName = shopSnap.exists()
            ? String(shopSnap.data().shopName || 'VoltGrid Battery House')
            : 'VoltGrid Battery House';
          if (smsCfg.enabled) {
            const s = createdSale as SaleInvoice;
            const text = renderSmsTemplate(smsCfg.saleTemplate, {
              shopName,
              customerName: s.customerName,
              invoiceNo: s.invoiceNo,
              total: s.total,
              paid: s.paidAmount,
              due: s.dueAmount,
            });
            const dispatch = await dispatchExternalSmsIfConfigured(
              smsCfg,
              s.customerPhone,
              text
            );
            const logId = generateDocId('sms');
            await setDoc(doc(db, 'sms_logs', logId), {
              shopId: SHOP_ID,
              recipientPhone: s.customerPhone,
              customerName: s.customerName,
              message: text,
              provider: smsCfg.providerPreset,
              status: dispatch.ok ? 'sent' : 'failed',
              gatewayResponse: dispatch.responseText,
              sentByUid: fbUid,
              createdAt: serverTimestamp(),
            });
          }
        }
      } catch {
        // SMS errors should not fail the checkout
      }
    }

    return json({ ok: true, sale: createdSale });
  }

  // Deliver Sale / Create Challan
  if (path.match(/^\/api\/pos\/sales\/[^/]+\/deliver$/) && method === 'POST') {
    const fbUid = requireAuthUid();
    const saleId = path.split('/')[4];
    const mode = body.mode === 'partial' ? 'partial' : 'full';
    const note = clampStr(String(body.note || ''), LIMITS.NOTES_MAX);
    const challanId = generateDocId('ch');
    const challanNo = `CH-${Date.now().toString().slice(-8)}`;
    const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const deliveredByName = clampStr(
      sessionUser?.name || auth.currentUser?.displayName || 'Shop Admin',
      100
    );

    let updatedSale: SaleInvoice | null = null;
    let createdChallan: DeliveryChallan | null = null;

    try {
      await runTransaction(db, async (tx) => {
        const saleRef = doc(db, 'sales', saleId);
        const saleSnap = await tx.get(saleRef);
        if (!saleSnap.exists()) {
          throw new Error('ইনভয়েস পাওয়া যায়নি।');
        }
        const sale = mapSaleDoc(saleId, saleSnap.data() as Record<string, unknown>);
        if (sale.sendLocked) {
          throw new Error('এই চালানের সেন্ড বাটন ইতিমধ্যে লক করা আছে।');
        }

        const partialReqMap = new Map<string, number>();
        if (mode === 'partial' && Array.isArray(body.items)) {
          for (const reqIt of body.items as Array<{ productId: string; deliverQty: number }>) {
            partialReqMap.set(reqIt.productId, Math.max(0, Number(reqIt.deliverQty || 0)));
          }
        }

        const challanItems: DeliveryChallan['items'] = [];
        const nextItems = sale.items.map((it) => {
          const prevDelivered = Number(it.deliveredQty || 0);
          const remaining = Math.max(0, it.qty - prevDelivered);
          const deliverNow =
            mode === 'full'
              ? remaining
              : Math.min(remaining, partialReqMap.get(it.productId) || 0);
          if (deliverNow > 0) {
            challanItems.push({
              productId: it.productId,
              name: it.name,
              sku: it.sku,
              qty: deliverNow,
              serialNo: it.serialNo,
            });
          }
          return {
            ...it,
            deliveredQty: prevDelivered + deliverNow,
          };
        });

        if (challanItems.length === 0) {
          throw new Error('ডেলিভারি করার জন্য অন্তত ১টি পণ্য দিন।');
        }

        const allDelivered = nextItems.every((it) => (it.deliveredQty || 0) >= it.qty);
        const nextStatus: ChallanStatus = allDelivered ? 'delivered' : 'partial';
        const nextLocked = allDelivered;

        tx.update(saleRef, {
          items: nextItems,
          challanStatus: nextStatus,
          sendLocked: nextLocked,
          updatedBy: fbUid,
          updatedAt: serverTimestamp(),
        });

        const challanDocData = {
          shopId: SHOP_ID,
          challanNo,
          saleId,
          invoiceNo: sale.invoiceNo,
          customerId: sale.customerId,
          customerName: sale.customerName,
          customerPhone: sale.customerPhone,
          deliveryType: mode as 'full' | 'partial',
          items: challanItems,
          note,
          deliveredByUid: fbUid,
          deliveredByName,
          deliveredAt: nowStr,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        tx.set(doc(db, 'challans', challanId), challanDocData);

        updatedSale = {
          ...sale,
          items: nextItems,
          challanStatus: nextStatus,
          sendLocked: nextLocked,
        };
        createdChallan = {
          id: challanId,
          ...challanDocData,
        };
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
        handleFirestoreError(e, OperationType.WRITE, `challans/${challanId}`);
      }
      throw e;
    }

    return json({ ok: true, sale: updatedSale, challan: createdChallan });
  }

  // Collect Due
  if (path.match(/^\/api\/pos\/sales\/[^/]+\/collect-due$/) && method === 'POST') {
    const fbUid = requireAuthUid();
    const saleId = path.split('/')[4];
    const amount = Number(body.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      return err('সঠিক পরিমাণ টাকা দিন।');
    }

    let updatedSale: SaleInvoice | null = null;
    try {
      await runTransaction(db, async (tx) => {
        const saleRef = doc(db, 'sales', saleId);
        const saleSnap = await tx.get(saleRef);
        if (!saleSnap.exists()) throw new Error('ইনভয়েস পাওয়া যায়নি।');
        const sale = mapSaleDoc(saleId, saleSnap.data() as Record<string, unknown>);

        const custRef = sale.customerId ? doc(db, 'customers', sale.customerId) : null;
        const custSnap = custRef ? await tx.get(custRef) : null;

        const pay = Math.min(amount, sale.dueAmount);
        const nextPaid = sale.paidAmount + pay;
        const nextDue = Math.max(0, sale.dueAmount - pay);
        const nextStatus: SaleStatus = nextDue === 0 ? 'paid' : 'partial';

        tx.update(saleRef, {
          paidAmount: nextPaid,
          dueAmount: nextDue,
          status: nextStatus,
          updatedBy: fbUid,
          updatedAt: serverTimestamp(),
        });

        if (custRef && custSnap && custSnap.exists()) {
          tx.update(custRef, {
            dueBalance: Math.max(0, Number(custSnap.data().dueBalance || 0) - pay),
            updatedBy: fbUid,
            updatedAt: serverTimestamp(),
          });
        }

        updatedSale = {
          ...sale,
          paidAmount: nextPaid,
          dueAmount: nextDue,
          status: nextStatus,
        };
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
        handleFirestoreError(e, OperationType.UPDATE, `sales/${saleId}`);
      }
      throw e;
    }

    return json({ ok: true, sale: updatedSale });
  }

  // Edit Sale Invoice (Admin)
  if (path.match(/^\/api\/pos\/sales\/[^/]+$/) && method === 'PATCH') {
    const fbUid = requireAuthUid();
    const saleId = path.split('/')[4];
    let updatedSale: SaleInvoice | null = null;

    try {
      await runTransaction(db, async (tx) => {
        const saleRef = doc(db, 'sales', saleId);
        const saleSnap = await tx.get(saleRef);
        if (!saleSnap.exists()) throw new Error('ইনভয়েস পাওয়া যায়নি।');
        const oldSale = mapSaleDoc(saleId, saleSnap.data() as Record<string, unknown>);

        const reqItems = Array.isArray(body.items)
          ? (body.items as Array<{ productId: string; qty: number; serialNo?: string }>)
          : oldSale.items.map((it) => ({
              productId: it.productId,
              qty: it.qty,
              serialNo: it.serialNo,
            }));

        // Collect all product IDs involved in old or new sale
        const allProdIds = Array.from(
          new Set([
            ...oldSale.items.map((it) => it.productId),
            ...reqItems.map((it) => it.productId),
          ])
        );
        const prodSnaps = await Promise.all(
          allProdIds.map((pid) => tx.get(doc(db, 'products', pid)))
        );
        const prodMap = new Map(prodSnaps.map((s) => [s.id, s]));

        const custRef = oldSale.customerId ? doc(db, 'customers', oldSale.customerId) : null;
        const custSnap = custRef ? await tx.get(custRef) : null;

        // Calculate stock delta per product: oldQty - newQty
        const oldQtyMap = new Map<string, number>();
        for (const it of oldSale.items) {
          oldQtyMap.set(it.productId, (oldQtyMap.get(it.productId) || 0) + it.qty);
        }
        const newQtyMap = new Map<string, number>();
        for (const it of reqItems) {
          newQtyMap.set(it.productId, (newQtyMap.get(it.productId) || 0) + Math.max(1, Number(it.qty || 1)));
        }

        const nextItems: SaleLineItem[] = reqItems.map((it) => {
          const oldMatch = oldSale.items.find((o) => o.productId === it.productId);
          const pSnap = prodMap.get(it.productId);
          const pData = pSnap && pSnap.exists() ? pSnap.data() : null;
          const qty = Math.max(1, Math.round(Number(it.qty || 1)));
          const unitPrice = oldMatch
            ? oldMatch.unitPrice
            : Number(pData?.sellingPrice || 0);
          const purchasePrice = oldMatch
            ? oldMatch.purchasePrice
            : Number(pData?.purchasePrice || 0);
          return {
            productId: it.productId,
            name: oldMatch ? oldMatch.name : String(pData?.name || 'Battery'),
            sku: oldMatch ? oldMatch.sku : String(pData?.sku || ''),
            qty,
            deliveredQty: oldMatch ? Math.min(qty, oldMatch.deliveredQty || 0) : 0,
            unitPrice,
            purchasePrice,
            serialNo: clampStr(String(it.serialNo || ''), 80),
            warrantyMonths: oldMatch ? oldMatch.warrantyMonths : Number(pData?.warrantyMonths || 0),
            lineTotal: unitPrice * qty,
          };
        });

        for (const pid of allProdIds) {
          const pSnap = prodMap.get(pid);
          if (!pSnap || !pSnap.exists()) continue;
          const delta = (oldQtyMap.get(pid) || 0) - (newQtyMap.get(pid) || 0);
          if (delta !== 0) {
            const nextStock = Math.max(0, Number(pSnap.data()!.stock || 0) + delta);
            tx.update(doc(db, 'products', pid), {
              stock: nextStock,
              updatedBy: fbUid,
              updatedAt: serverTimestamp(),
            });
          }
        }

        const subtotal = nextItems.reduce((s, it) => s + it.lineTotal, 0);
        const tradeInDiscount = clampNum(
          Number(body.tradeInDiscount ?? oldSale.tradeInDiscount),
          0,
          subtotal
        );
        const discount = clampNum(
          Number(body.discount ?? oldSale.discount),
          0,
          subtotal - tradeInDiscount
        );
        const total = Math.max(0, subtotal - tradeInDiscount - discount);
        const paymentMethod = (body.paymentMethod || oldSale.paymentMethod) as PaymentMethod;
        const paidAmount =
          paymentMethod === 'due'
            ? 0
            : clampNum(Number(body.paidAmount ?? oldSale.paidAmount), 0, total);
        const dueAmount = Math.max(0, total - paidAmount);
        const status: SaleStatus =
          dueAmount === 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'due';
        const profit =
          nextItems.reduce(
            (s, it) => s + (it.unitPrice - it.purchasePrice) * it.qty,
            0
          ) - discount;

        if (custRef && custSnap && custSnap.exists()) {
          const cData = custSnap.data()!;
          const spentDelta = total - oldSale.total;
          const dueDelta = dueAmount - oldSale.dueAmount;
          tx.update(custRef, {
            totalSpent: Math.max(0, Number(cData.totalSpent || 0) + spentDelta),
            dueBalance: Math.max(0, Number(cData.dueBalance || 0) + dueDelta),
            updatedBy: fbUid,
            updatedAt: serverTimestamp(),
          });
        }

        const lastEditedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
        const notes = clampStr(String(body.notes ?? oldSale.notes), LIMITS.NOTES_MAX);

        tx.update(saleRef, {
          items: nextItems,
          subtotal,
          tradeInDiscount,
          discount,
          total,
          paidAmount,
          dueAmount,
          profit,
          paymentMethod,
          status,
          sendLocked: false,
          lastEditedAt,
          notes,
          updatedBy: fbUid,
          updatedAt: serverTimestamp(),
        });

        updatedSale = {
          ...oldSale,
          items: nextItems,
          subtotal,
          tradeInDiscount,
          discount,
          total,
          paidAmount,
          dueAmount,
          profit,
          paymentMethod,
          status,
          sendLocked: false,
          lastEditedAt,
          notes,
        };
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
        handleFirestoreError(e, OperationType.UPDATE, `sales/${saleId}`);
      }
      throw e;
    }

    return json({ ok: true, sale: updatedSale });
  }

  // Shop Settings
  if (path === '/api/pos/shop-settings' && method === 'PUT') {
    const fbUid = requireAuthUid();
    const ref = doc(db, 'shop_settings', 'default');
    const cleanLogoUrl =
      typeof body.logoUrl === 'string' ? body.logoUrl.trim().slice(0, 195000) : undefined;
    const payload: Record<string, unknown> = {
      shopId: SHOP_ID,
      shopName: clampStr(String(body.shopName || 'VoltGrid Battery House'), 120) || 'VoltGrid Battery House',
      phone: clampStr(String(body.phone || ''), 30),
      address: clampStr(String(body.address || ''), 250),
      receiptFooter: clampStr(String(body.receiptFooter || ''), 250),
      currencySymbol: clampStr(String(body.currencySymbol || '৳'), 10) || '৳',
      ...(cleanLogoUrl !== undefined ? { logoUrl: cleanLogoUrl } : {}),
      updatedBy: fbUid,
      updatedAt: serverTimestamp(),
    };
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, payload);
      } else {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'shop_settings/default');
    }
    return json({ ok: true, shopSettings: mapShopSettingsDoc('default', payload) });
  }

  // SMS Config & Send
  if (path === '/api/sms/config' && method === 'PUT') {
    const fbUid = requireAuthUid();
    const ref = doc(db, 'sms_settings', 'default');
    const payload = {
      shopId: SHOP_ID,
      enabled: Boolean(body.enabled),
      autoSendOnSale: Boolean(body.autoSendOnSale),
      providerPreset: (body.providerPreset || 'bulksmsbd') as SmsProviderPreset,
      apiUrl: clampStr(String(body.apiUrl || ''), LIMITS.URL_MAX),
      httpMethod: (body.httpMethod === 'GET' ? 'GET' : 'POST') as 'GET' | 'POST',
      apiKey: clampStr(String(body.apiKey || ''), LIMITS.API_KEY_MAX),
      senderId: clampStr(String(body.senderId || ''), 40),
      phoneParam: clampStr(String(body.phoneParam || 'number'), 40),
      messageParam: clampStr(String(body.messageParam || 'message'), 40),
      apiKeyParam: clampStr(String(body.apiKeyParam || 'api_key'), 40),
      senderParam: clampStr(String(body.senderParam || 'senderid'), 40),
      saleTemplate: clampStr(String(body.saleTemplate || ''), LIMITS.TEMPLATE_MAX),
      dueTemplate: clampStr(String(body.dueTemplate || ''), LIMITS.TEMPLATE_MAX),
      updatedBy: fbUid,
      updatedAt: serverTimestamp(),
    };
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, payload);
      } else {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      }
      await writeAuditLog('sms_config_update', `Updated SMS config (${payload.providerPreset})`);
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'sms_settings/default');
    }
    return json({ ok: true, smsSettings: mapSmsSettingsDoc('default', payload) });
  }

  if (path === '/api/sms/send' && method === 'POST') {
    const fbUid = requireAuthUid();
    const recipientPhone = clampStr(String(body.recipientPhone || ''), LIMITS.PHONE_MAX);
    const customerName = clampStr(String(body.customerName || ''), LIMITS.NAME_MAX);
    const message = clampStr(String(body.message || ''), LIMITS.SMS_MESSAGE_MAX);
    if (!PHONE_REGEX.test(recipientPhone) || !message) {
      return err('সঠিক মোবাইল নম্বর এবং মেসেজ দিন।');
    }

    let smsCfg: SmsSettings | null = null;
    try {
      const smsSnap = await getDoc(doc(db, 'sms_settings', 'default'));
      if (smsSnap.exists()) {
        smsCfg = mapSmsSettingsDoc('default', smsSnap.data() as Record<string, unknown>);
      }
    } catch {
      // Staff without admin access can still log intent or check status
    }

    const dispatch = smsCfg
      ? await dispatchExternalSmsIfConfigured(smsCfg, recipientPhone, message)
      : { ok: false, responseText: 'SMS Gateway সেটআপ করা নেই।' };

    const logId = generateDocId('sms');
    try {
      await setDoc(doc(db, 'sms_logs', logId), {
        shopId: SHOP_ID,
        recipientPhone,
        customerName,
        message,
        provider: smsCfg?.providerPreset || 'bulksmsbd',
        status: dispatch.ok ? 'sent' : 'failed',
        gatewayResponse: dispatch.responseText,
        sentByUid: fbUid,
        createdAt: serverTimestamp(),
      });
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, `sms_logs/${logId}`);
    }

    return json({ ok: true, gatewayResponse: dispatch.responseText });
  }

  if (path === '/api/sms/send-bulk' && method === 'POST') {
    const fbUid = requireAuthUid();
    const ids = Array.isArray(body.customerIds) ? (body.customerIds as string[]) : [];
    const customTemplate = typeof body.template === 'string' ? body.template : '';
    let smsCfg: SmsSettings | null = null;
    let shopName = 'VoltGrid Battery House';
    try {
      const [smsSnap, shopSnap] = await Promise.all([
        getDoc(doc(db, 'sms_settings', 'default')),
        getDoc(doc(db, 'shop_settings', 'default')),
      ]);
      if (smsSnap.exists()) smsCfg = mapSmsSettingsDoc('default', smsSnap.data() as Record<string, unknown>);
      if (shopSnap.exists()) shopName = String(shopSnap.data().shopName || shopName);
    } catch {
      // ignore
    }

    let sentCount = 0;
    let failedCount = 0;
    for (const cid of ids) {
      const custSnap = await getDoc(doc(db, 'customers', cid));
      if (!custSnap.exists()) continue;
      const c = mapCustomerDoc(cid, custSnap.data() as Record<string, unknown>);
      const msg = renderSmsTemplate(
        customTemplate || smsCfg?.dueTemplate || 'প্রিয় {customerName}, আপনার বকেয়া {due} টাকা পরিশোধ করুন। - {shopName}',
        {
          shopName,
          customerName: c.name,
          due: c.dueBalance,
          phone: c.phone,
        }
      );
      const dispatch = smsCfg
        ? await dispatchExternalSmsIfConfigured(smsCfg, c.phone, msg)
        : { ok: false, responseText: 'SMS Gateway নিষ্ক্রিয়' };
      if (dispatch.ok) sentCount++;
      else failedCount++;

      const logId = generateDocId('sms');
      await setDoc(doc(db, 'sms_logs', logId), {
        shopId: SHOP_ID,
        recipientPhone: c.phone,
        customerName: c.name,
        message: msg,
        provider: smsCfg?.providerPreset || 'bulksmsbd',
        status: dispatch.ok ? 'sent' : 'failed',
        gatewayResponse: dispatch.responseText,
        sentByUid: fbUid,
        createdAt: serverTimestamp(),
      });
    }
    return json({ ok: true, total: ids.length, sentCount, failedCount });
  }

  // Backup Export
  if (path === '/api/pos/backup' && method === 'GET') {
    requireAuthUid();
    try {
      const [pSnap, cSnap, sSnap, chSnap, shopSnap] = await Promise.all([
        getDocs(query(collection(db, 'products'), where('shopId', '==', SHOP_ID), limit(1000))),
        getDocs(query(collection(db, 'customers'), where('shopId', '==', SHOP_ID), limit(1000))),
        getDocs(query(collection(db, 'sales'), where('shopId', '==', SHOP_ID), limit(1000))),
        getDocs(query(collection(db, 'challans'), where('shopId', '==', SHOP_ID), limit(1000))),
        getDoc(doc(db, 'shop_settings', 'default')),
      ]);

      const backup = {
        exportedAt: new Date().toISOString(),
        products: pSnap.docs.map((d) => mapProductDoc(d.id, d.data() as Record<string, unknown>)),
        customers: cSnap.docs.map((d) => mapCustomerDoc(d.id, d.data() as Record<string, unknown>)),
        sales: sSnap.docs.map((d) => mapSaleDoc(d.id, d.data() as Record<string, unknown>)),
        challans: chSnap.docs.map((d) => mapChallanDoc(d.id, d.data() as Record<string, unknown>)),
        shopSettings: shopSnap.exists()
          ? mapShopSettingsDoc('default', shopSnap.data() as Record<string, unknown>)
          : null,
      };
      await writeAuditLog('backup_export', `Exported backup (${backup.products.length} products, ${backup.sales.length} sales)`);
      return json({ ok: true, backup });
    } catch (e) {
      handleFirestoreError(e, OperationType.LIST, 'backup');
    }
  }

  // Backup Restore
  if (path === '/api/pos/restore' && method === 'POST') {
    const fbUid = requireAuthUid();
    const products = Array.isArray(body.products) ? (body.products as BatteryProduct[]) : [];
    const customers = Array.isArray(body.customers) ? (body.customers as Customer[]) : [];
    const sales = Array.isArray(body.sales) ? (body.sales as SaleInvoice[]) : [];
    let count = 0;

    try {
      const [existingProds, existingCusts, existingSales] = await Promise.all([
        getDocs(query(collection(db, 'products'), where('shopId', '==', SHOP_ID), limit(1000))),
        getDocs(query(collection(db, 'customers'), where('shopId', '==', SHOP_ID), limit(1000))),
        getDocs(query(collection(db, 'sales'), where('shopId', '==', SHOP_ID), limit(1000))),
      ]);
      const existingProdIds = new Set(existingProds.docs.map((d) => d.id));
      const existingCustIds = new Set(existingCusts.docs.map((d) => d.id));
      const existingSaleIds = new Set(existingSales.docs.map((d) => d.id));

      const ops: Array<{ kind: 'set' | 'update'; ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];

      for (const p of products) {
        const id = (p.id || generateDocId('prod')).replace(/[^a-zA-Z0-9_-]/g, '');
        const baseFields = {
          shopId: SHOP_ID,
          name: clampStr(p.name || 'Battery', LIMITS.PRODUCT_NAME_MAX),
          brand: clampStr(p.brand || 'Generic', LIMITS.BRAND_MAX),
          category: p.category || 'automotive',
          sku: clampStr(p.sku || id, LIMITS.SKU_MAX),
          voltage: clampStr(p.voltage || '12V', LIMITS.VOLTAGE_MAX),
          capacityAh: clampNum(Number(p.capacityAh || 0), 0, 5000),
          purchasePrice: clampNum(Number(p.purchasePrice || 0), 0, 10_000_000),
          sellingPrice: clampNum(Number(p.sellingPrice || 0), 0, 10_000_000),
          stock: clampNum(Number(p.stock || 0), 0, 100_000),
          minStockAlert: clampNum(Number(p.minStockAlert || 2), 0, 10_000),
          warrantyMonths: clampNum(Number(p.warrantyMonths || 12), 0, 240),
          imageKey: p.imageKey || 'car',
          ...(p.imageUrl ? { imageUrl: String(p.imageUrl).slice(0, 195000) } : {}),
        };
        if (existingProdIds.has(id)) {
          ops.push({
            kind: 'update',
            ref: doc(db, 'products', id),
            data: { ...baseFields, updatedBy: fbUid, updatedAt: serverTimestamp() },
          });
        } else {
          ops.push({
            kind: 'set',
            ref: doc(db, 'products', id),
            data: { ...baseFields, createdBy: fbUid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
          });
        }
      }

      for (const c of customers) {
        const id = (c.id || generateDocId('cust')).replace(/[^a-zA-Z0-9_-]/g, '');
        const phone = clampStr(c.phone || '01700000000', LIMITS.PHONE_MAX);
        if (!PHONE_REGEX.test(phone)) continue;
        const baseFields = {
          shopId: SHOP_ID,
          name: clampStr(c.name || 'Customer', LIMITS.NAME_MAX),
          phone,
          address: clampStr(c.address || '', LIMITS.ADDRESS_MAX),
          vehicleOrUse: clampStr(c.vehicleOrUse || '', LIMITS.VEHICLE_MAX),
          totalPurchases: clampNum(Number(c.totalPurchases || 0), 0, 100_000),
          totalSpent: clampNum(Number(c.totalSpent || 0), 0, 100_000_000),
          dueBalance: clampNum(Number(c.dueBalance || 0), 0, 100_000_000),
          notes: clampStr(c.notes || '', LIMITS.NOTES_MAX),
        };
        if (existingCustIds.has(id)) {
          ops.push({
            kind: 'update',
            ref: doc(db, 'customers', id),
            data: { ...baseFields, updatedBy: fbUid, updatedAt: serverTimestamp() },
          });
        } else {
          ops.push({
            kind: 'set',
            ref: doc(db, 'customers', id),
            data: { ...baseFields, createdBy: fbUid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
          });
        }
      }

      for (const s of sales) {
        if (!Array.isArray(s.items) || s.items.length === 0) continue;
        const id = (s.id || generateDocId('sale')).replace(/[^a-zA-Z0-9_-]/g, '');
        const baseFields = {
          shopId: SHOP_ID,
          invoiceNo: clampStr(s.invoiceNo || id, LIMITS.INVOICE_MAX),
          saleDate: clampStr(s.saleDate || new Date().toISOString().slice(0, 16), 40),
          customerId: clampStr(s.customerId || '', 128),
          customerName: clampStr(s.customerName || 'Walk-in', LIMITS.NAME_MAX),
          customerPhone: clampStr(s.customerPhone || '', LIMITS.PHONE_MAX),
          items: s.items.slice(0, LIMITS.SALE_ITEMS_MAX),
          subtotal: clampNum(Number(s.subtotal || 0), 0, 100_000_000),
          tradeInDiscount: clampNum(Number(s.tradeInDiscount || 0), 0, 100_000_000),
          discount: clampNum(Number(s.discount || 0), 0, 100_000_000),
          total: clampNum(Number(s.total || 0), 0, 100_000_000),
          paidAmount: clampNum(Number(s.paidAmount || 0), 0, 100_000_000),
          dueAmount: clampNum(Number(s.dueAmount || 0), 0, 100_000_000),
          profit: Number(s.profit || 0),
          paymentMethod: s.paymentMethod || 'cash',
          status: s.status || 'paid',
          challanStatus: s.challanStatus || 'pending',
          sendLocked: Boolean(s.sendLocked),
          notes: clampStr(s.notes || '', LIMITS.NOTES_MAX),
          soldByName: clampStr(s.soldByName || 'Shop Admin', 100),
        };
        if (existingSaleIds.has(id)) {
          ops.push({
            kind: 'update',
            ref: doc(db, 'sales', id),
            data: { ...baseFields, updatedBy: fbUid, updatedAt: serverTimestamp() },
          });
        } else {
          ops.push({
            kind: 'set',
            ref: doc(db, 'sales', id),
            data: { ...baseFields, soldByUid: fbUid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
          });
        }
      }

      for (let i = 0; i < ops.length; i += 400) {
        const chunk = ops.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const op of chunk) {
          if (op.kind === 'update') {
            batch.update(op.ref, op.data);
          } else {
            batch.set(op.ref, op.data);
          }
          count++;
        }
        await batch.commit();
      }
      await writeAuditLog('backup_restore', `Restored ${count} records from JSON backup`);
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'restore');
    }

    return json({ ok: true, count });
  }

  // Database Reset
  if (path === '/api/pos/reset' && method === 'POST') {
    requireAuthUid();
    const mode = String(body.mode || '');
    const collectionsToClear: string[] = [];

    if (mode === 'reset_sales') {
      collectionsToClear.push('sales', 'challans');
    } else if (mode === 'reset_customers') {
      collectionsToClear.push('customers');
    } else if (mode === 'reset_products') {
      collectionsToClear.push('products');
    } else if (mode === 'factory_reset') {
      collectionsToClear.push('sales', 'challans', 'customers', 'products', 'sms_logs');
    } else {
      return err('সঠিক রিসেট মোড নির্বাচন করুন।');
    }

    let deleted = 0;
    try {
      for (const colName of collectionsToClear) {
        const snap = await getDocs(
          query(collection(db, colName), where('shopId', '==', SHOP_ID), limit(1000))
        );
        for (let i = 0; i < snap.docs.length; i += 400) {
          const chunk = snap.docs.slice(i, i + 400);
          const batch = writeBatch(db);
          for (const d of chunk) {
            batch.delete(d.ref);
            deleted++;
          }
          await batch.commit();
        }
      }
      await writeAuditLog(mode as AdminAuditLog['action'], `Reset ${mode} (${deleted} docs deleted)`);
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, collectionsToClear.join(','));
    }

    return json({ ok: true, deleted });
  }

  // Seed Sample Batteries & Customers
  if (path === '/api/pos/seed-sample' && method === 'POST') {
    const fbUid = requireAuthUid();
    let count = 0;
    try {
      const [existingProds, existingCusts] = await Promise.all([
        getDocs(query(collection(db, 'products'), where('shopId', '==', SHOP_ID), limit(200))),
        getDocs(query(collection(db, 'customers'), where('shopId', '==', SHOP_ID), limit(200))),
      ]);
      const skus = new Set(existingProds.docs.map((d) => String(d.data().sku)));
      const phones = new Set(existingCusts.docs.map((d) => String(d.data().phone)));

      const batch = writeBatch(db);
      for (const b of SAMPLE_BATTERIES) {
        if (skus.has(b.sku)) continue;
        const id = generateDocId('prod');
        batch.set(doc(db, 'products', id), {
          shopId: SHOP_ID,
          ...b,
          createdBy: fbUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        count++;
      }
      for (const c of SAMPLE_CUSTOMERS) {
        if (phones.has(c.phone)) continue;
        const id = generateDocId('cust');
        batch.set(doc(db, 'customers', id), {
          shopId: SHOP_ID,
          ...c,
          totalPurchases: 0,
          totalSpent: 0,
          dueBalance: 0,
          createdBy: fbUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        count++;
      }
      if (count > 0) {
        await batch.commit();
        await writeAuditLog('sample_seed', `Seeded ${count} sample records`);
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'seed-sample');
    }
    return json({ ok: true, count });
  }

  return err(`অজানা এপিআই রুট: ${path}`);
}
