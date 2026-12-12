import 'dotenv/config';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';

const isCompiledCjs = typeof __dirname !== 'undefined';
const ROOT_DIR = isCompiledCjs
  ? __dirname
  : path.dirname(fileURLToPath(import.meta.url));

type AppPermission = 'pos' | 'challan' | 'stock' | 'sales' | 'customers' | 'admin';
const VALID_PERMISSIONS: AppPermission[] = ['pos', 'challan', 'stock', 'sales', 'customers', 'admin'];

interface StoredUser {
  id: string;
  username: string;
  name: string;
  role: 'admin' | 'staff';
  permissions: AppPermission[];
  active: boolean;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredProduct {
  id: string;
  shopId: string;
  name: string;
  brand: string;
  category: 'automotive' | 'ips' | 'motorcycle' | 'solar' | 'ups';
  sku: string;
  voltage: string;
  capacityAh: number;
  purchasePrice: number;
  sellingPrice: number;
  stock: number;
  minStockAlert: number;
  warrantyMonths: number;
  imageKey: 'car' | 'ips' | 'bike' | 'solar';
  imageUrl?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredCustomer {
  id: string;
  shopId: string;
  name: string;
  phone: string;
  address: string;
  vehicleOrUse: string;
  totalPurchases: number;
  totalSpent: number;
  dueBalance: number;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredSaleItem {
  productId: string;
  name: string;
  sku: string;
  qty: number;
  deliveredQty?: number;
  unitPrice: number;
  purchasePrice: number;
  serialNo: string;
  warrantyMonths: number;
  lineTotal: number;
}

interface StoredSale {
  id: string;
  shopId: string;
  invoiceNo: string;
  saleDate: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  items: StoredSaleItem[];
  subtotal: number;
  tradeInDiscount: number;
  discount: number;
  total: number;
  paidAmount: number;
  dueAmount: number;
  profit: number;
  paymentMethod: 'cash' | 'bkash' | 'nagad' | 'bank' | 'due';
  status: 'paid' | 'partial' | 'due';
  challanStatus?: 'pending' | 'partial' | 'delivered';
  sendLocked?: boolean;
  lastEditedAt?: string;
  notes: string;
  soldByUid: string;
  soldByName: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredDeliveryChallanItem {
  productId: string;
  name: string;
  sku: string;
  qty: number;
  serialNo: string;
}

interface StoredDeliveryChallan {
  id: string;
  shopId: string;
  challanNo: string;
  saleId: string;
  invoiceNo: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  deliveryType: 'full' | 'partial' | 'reconfirm';
  items: StoredDeliveryChallanItem[];
  note: string;
  deliveredByUid: string;
  deliveredByName: string;
  deliveredAt: string;
}

interface StoredShopSettings {
  id: string;
  shopId: string;
  shopName: string;
  phone: string;
  address: string;
  receiptFooter: string;
  currencySymbol: string;
  adminDisplayName?: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredSmsSettings {
  id: string;
  shopId: string;
  enabled: boolean;
  autoSendOnSale: boolean;
  providerPreset: 'bulksmsbd' | 'greenweb' | 'mimsms' | 'custom';
  apiUrl: string;
  httpMethod: 'GET' | 'POST';
  apiKey: string;
  senderId: string;
  phoneParam: string;
  messageParam: string;
  apiKeyParam: string;
  senderParam: string;
  saleTemplate: string;
  dueTemplate: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredSmsLog {
  id: string;
  shopId: string;
  recipientPhone: string;
  customerName: string;
  message: string;
  provider: string;
  status: 'sent' | 'failed';
  gatewayResponse: string;
  sentByUid: string;
  createdAt: string;
}

interface StoredAuditLog {
  id: string;
  shopId: string;
  action:
    | 'backup_export'
    | 'backup_restore'
    | 'reset_sales'
    | 'reset_customers'
    | 'reset_products'
    | 'factory_reset'
    | 'sample_seed'
    | 'sms_config_update'
    | 'staff_update';
  details: string;
  actorUid: string;
  actorEmail: string;
  createdAt: string;
}

interface PosStore {
  users: StoredUser[];
  products: StoredProduct[];
  customers: StoredCustomer[];
  sales: StoredSale[];
  challans: StoredDeliveryChallan[];
  shopSettings: StoredShopSettings;
  smsSettings: StoredSmsSettings | null;
  smsLogs: StoredSmsLog[];
  auditLogs: StoredAuditLog[];
}

const SHOP_ID = 'main_shop';
const DATA_DIR =
  process.env.DATA_DIR && process.env.DATA_DIR.trim()
    ? path.resolve(process.env.DATA_DIR.trim())
    : path.resolve(ROOT_DIR, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'pos-store.json');
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

function getEnvAdminConfig() {
  const username = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase() || 'admin';
  const password = process.env.ADMIN_PASSWORD || '';
  return { username, password };
}

function createDefaultStore(): PosStore {
  const now = new Date().toISOString();
  return {
    users: [],
    products: [],
    customers: [],
    sales: [],
    challans: [],
    shopSettings: {
      id: 'default',
      shopId: SHOP_ID,
      shopName: 'VoltGrid Battery House',
      phone: '01700-000000',
      address: 'ঢাকা, বাংলাদেশ',
      receiptFooter: 'ওয়ারেন্টি ক্লেইমের জন্য মূল ইনভয়েস ও ওয়ারেন্টি কার্ড সংরক্ষণ করুন।',
      currencySymbol: '৳',
      updatedBy: 'system',
      createdAt: now,
      updatedAt: now,
    },
    smsSettings: null,
    smsLogs: [],
    auditLogs: [],
  };
}

function loadStore(): PosStore {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      const fresh = createDefaultStore();
      saveStore(fresh);
      return fresh;
    }
    const raw = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8')) as Partial<PosStore>;
    const def = createDefaultStore();
    return {
      users: Array.isArray(raw.users) ? raw.users : [],
      products: Array.isArray(raw.products) ? raw.products : [],
      customers: Array.isArray(raw.customers) ? raw.customers : [],
      sales: Array.isArray(raw.sales) ? raw.sales : [],
      challans: Array.isArray(raw.challans) ? raw.challans : [],
      shopSettings: raw.shopSettings ? { ...def.shopSettings, ...raw.shopSettings } : def.shopSettings,
      smsSettings: raw.smsSettings || null,
      smsLogs: Array.isArray(raw.smsLogs) ? raw.smsLogs : [],
      auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
    };
  } catch (err) {
    console.error('Failed to load store, resetting default:', err);
    return createDefaultStore();
  }
}

function saveStore(store: PosStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
}

let store: PosStore = loadStore();

// SSE clients for real-time multi-tab / multi-device sync
const sseClients = new Set<Response>();
function broadcastSync(scope: string) {
  const payload = `data: ${JSON.stringify({ type: 'sync', scope, ts: Date.now() })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPasswordHash(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

function verifyPlainSecret(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

interface TokenPayload {
  uid: string;
  username: string;
  exp: number;
}

function signSessionToken(uid: string, username: string): string {
  const payload: TokenPayload = {
    uid,
    username,
    exp: Date.now() + 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8')
    ) as TokenPayload;
    if (!payload.uid || !payload.username || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function sanitizeUser(u: StoredUser) {
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    role: u.role,
    permissions: u.permissions,
    active: u.active,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

function getActiveUserForPayload(payload: TokenPayload): ReturnType<typeof sanitizeUser> | null {
  const { username: envAdminUser, password: envAdminPass } = getEnvAdminConfig();
  if (envAdminPass.length > 0 && payload.username === envAdminUser && payload.uid === 'env-admin') {
    return {
      id: 'env-admin',
      username: envAdminUser,
      name: store.shopSettings.adminDisplayName || 'Administrator',
      role: 'admin',
      permissions: [...VALID_PERMISSIONS],
      active: true,
      createdAt: new Date(0).toISOString(),
      updatedAt: new Date(0).toISOString(),
    };
  }
  const found = store.users.find((u) => u.id === payload.uid);
  if (!found || !found.active) return null;
  return sanitizeUser(found);
}

interface AuthedRequest extends Request {
  authUser?: ReturnType<typeof sanitizeUser>;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ ok: false, error: 'লগিন টোকেন পাওয়া যায়নি।' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ ok: false, error: 'সেশন মেয়াদোত্তীর্ণ হয়েছে। আবার লগিন করুন।' });
    return;
  }
  const activeUser = getActiveUserForPayload(payload);
  if (!activeUser) {
    res.status(403).json({ ok: false, error: 'আপনার অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে।' });
    return;
  }
  req.authUser = activeUser;
  next();
}

function requirePermission(perm: AppPermission) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ ok: false, error: 'অননুমোদিত প্রবেশ।' });
      return;
    }
    if (user.role === 'admin' || user.permissions.includes(perm)) {
      next();
      return;
    }
    res.status(403).json({
      ok: false,
      error: 'এই অপশনটি ব্যবহার করার অনুমতি আপনার অ্যাকাউন্টে নেই।',
    });
  };
}

function clampStr(val: unknown, max: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, max);
}

function clampNum(val: unknown, min = 0, max = 10_000_000): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function sanitizeImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 350_000 ? trimmed : undefined;
  }
  if (
    (trimmed.startsWith('https://') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('/src/assets/')) &&
    trimmed.length <= 500
  ) {
    return trimmed;
  }
  return undefined;
}

function filterPermissions(raw: unknown, role: 'admin' | 'staff'): AppPermission[] {
  if (role === 'admin') return [...VALID_PERMISSIONS];
  if (!Array.isArray(raw)) return ['pos'];
  const clean = raw.filter((p): p is AppPermission =>
    typeof p === 'string' && VALID_PERMISSIONS.includes(p as AppPermission)
  );
  return clean.length > 0 ? Array.from(new Set(clean)) : ['pos'];
}

function appendAudit(action: StoredAuditLog['action'], details: string, user: ReturnType<typeof sanitizeUser>) {
  store.auditLogs.unshift({
    id: crypto.randomUUID(),
    shopId: SHOP_ID,
    action,
    details: details.slice(0, 300),
    actorUid: user.id,
    actorEmail: user.username,
    createdAt: new Date().toISOString(),
  });
  store.auditLogs = store.auditLogs.slice(0, 100);
}

// SSRF Protection for SMS Gateway URLs
function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    return (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80') ||
      normalized.startsWith('::ffff:127.') ||
      normalized.startsWith('::ffff:10.') ||
      normalized.startsWith('::ffff:192.168.') ||
      normalized.startsWith('::ffff:169.254.')
    );
  }
  return true;
}

async function validateExternalSmsUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid SMS API URL format.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('SMS API URL must use http or https protocol.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Blocked internal or restricted SMS API host.');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Blocked private IP address for SMS API.');
    return parsed;
  }
  const records = await dns.lookup(host, { all: true });
  if (!records.length) throw new Error('Could not resolve SMS API host.');
  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error('SMS API host resolves to a restricted private IP.');
    }
  }
  return parsed;
}

function renderTemplate(template: string, vars: Record<string, string | number>): string {
  let out = template;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{${k}}`, String(v));
  }
  return out.trim().slice(0, 500);
}

async function sendSmsInternal(
  recipientPhone: string,
  customerName: string,
  message: string,
  sentByUid: string,
  overrideConfig?: Partial<StoredSmsSettings>
): Promise<{ ok: boolean; gatewayResponse: string }> {
  const cfg = overrideConfig || store.smsSettings;
  if (!cfg || !cfg.apiUrl) {
    return { ok: false, gatewayResponse: 'SMS API endpoint URL is not configured.' };
  }

  let ok = false;
  let gatewayResponse = '';
  try {
    const validatedUrl = await validateExternalSmsUrl(cfg.apiUrl);
    const httpMethod = cfg.httpMethod === 'GET' ? 'GET' : 'POST';
    const effectiveApiKey =
      (process.env.SMS_API_KEY && process.env.SMS_API_KEY.trim()) ||
      (cfg.apiKey ? cfg.apiKey.trim() : '');
    const params = new URLSearchParams();
    params.set(cfg.phoneParam || 'number', recipientPhone.replace(/\s+/g, ''));
    params.set(cfg.messageParam || 'message', message);
    if (effectiveApiKey) params.set(cfg.apiKeyParam || 'api_key', effectiveApiKey);
    if (cfg.senderId) params.set(cfg.senderParam || 'senderid', cfg.senderId);

    let gatewayRes: globalThis.Response;
    if (httpMethod === 'GET') {
      const target = new URL(validatedUrl.toString());
      params.forEach((v, k) => target.searchParams.set(k, v));
      gatewayRes = await fetch(target.toString(), {
        method: 'GET',
        signal: AbortSignal.timeout(10000),
      });
    } else {
      gatewayRes = await fetch(validatedUrl.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: params.toString(),
        signal: AbortSignal.timeout(10000),
      });
    }
    const text = await gatewayRes.text();
    ok = gatewayRes.ok;
    gatewayResponse = (text || `HTTP ${gatewayRes.status}`).slice(0, 400);
  } catch (err) {
    ok = false;
    gatewayResponse = (err instanceof Error ? err.message : 'SMS dispatch error').slice(0, 400);
  }

  store.smsLogs.unshift({
    id: crypto.randomUUID(),
    shopId: SHOP_ID,
    recipientPhone: recipientPhone.slice(0, 24),
    customerName: (customerName || 'Walk-in').slice(0, 120),
    message: message.slice(0, 500),
    provider: String(cfg.providerPreset || 'custom').slice(0, 40),
    status: ok ? 'sent' : 'failed',
    gatewayResponse,
    sentByUid,
    createdAt: new Date().toISOString(),
  });
  store.smsLogs = store.smsLogs.slice(0, 200);
  saveStore(store);
  broadcastSync('sms');
  return { ok, gatewayResponse };
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, status: 'healthy', timestamp: new Date().toISOString() });
  });

  // --- AUTH ROUTES ---
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const { username: defaultUsername, password: envPass } = getEnvAdminConfig();
    const needsInitialSetup = envPass.length === 0 && store.users.length === 0;
    res.json({
      ok: true,
      needsInitialSetup,
      defaultUsername: needsInitialSetup ? defaultUsername : '',
    });
  });

  app.post('/api/auth/setup', (req: Request, res: Response) => {
    const { username: envAdminUser, password: envPass } = getEnvAdminConfig();
    if (envPass.length > 0 || store.users.length > 0) {
      res.status(409).json({
        ok: false,
        error: 'অ্যাডমিন অ্যাকাউন্ট আগেই সেট করা হয়েছে। অনুগ্রহ করে লগিন করুন।',
      });
      return;
    }

    const body = req.body as { username?: unknown; password?: unknown; name?: unknown };
    const rawUser = clampStr(body.username, 40).toLowerCase() || envAdminUser;
    if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(rawUser)) {
      res.status(400).json({ ok: false, error: 'ইউজারনেম ৩-৪০ অক্ষরের হতে হবে (অক্ষর/সংখ্যা)।' });
      return;
    }
    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ ok: false, error: 'পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।' });
      return;
    }
    const now = new Date().toISOString();
    const adminUser: StoredUser = {
      id: crypto.randomUUID(),
      username: rawUser,
      name: clampStr(body.name, 100) || 'Shop Admin',
      role: 'admin',
      permissions: [...VALID_PERMISSIONS],
      active: true,
      passwordHash: hashPassword(password),
      createdAt: now,
      updatedAt: now,
    };
    store.users.push(adminUser);
    saveStore(store);

    const token = signSessionToken(adminUser.id, adminUser.username);
    res.json({ ok: true, token, user: sanitizeUser(adminUser) });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const body = req.body as { username?: unknown; password?: unknown };
    const username = clampStr(body.username, 80).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';

    if (!username || !password) {
      res.status(400).json({ ok: false, error: 'ইউজারনেম ও পাসওয়ার্ড দিন।' });
      return;
    }

    const { username: envAdminUser, password: envPass } = getEnvAdminConfig();
    if (envPass.length > 0 && username === envAdminUser) {
      if (!verifyPlainSecret(password, envPass)) {
        res.status(401).json({ ok: false, error: 'ইউজারনেম বা পাসওয়ার্ড সঠিক নয়।' });
        return;
      }
      const envUser = {
        id: 'env-admin',
        username: envAdminUser,
        name: store.shopSettings.adminDisplayName || 'Administrator',
        role: 'admin' as const,
        permissions: [...VALID_PERMISSIONS],
        active: true,
        createdAt: new Date(0).toISOString(),
        updatedAt: new Date(0).toISOString(),
      };
      const token = signSessionToken(envUser.id, envUser.username);
      res.json({ ok: true, token, user: envUser });
      return;
    }

    const found = store.users.find((u) => u.username === username);
    if (!found || !verifyPasswordHash(password, found.passwordHash)) {
      res.status(401).json({ ok: false, error: 'ইউজারনেম বা পাসওয়ার্ড সঠিক নয়।' });
      return;
    }
    if (!found.active) {
      res.status(403).json({
        ok: false,
        error: 'আপনার অ্যাকাউন্টটি অ্যাডমিন দ্বারা নিষ্ক্রিয় করা হয়েছে।',
      });
      return;
    }

    const token = signSessionToken(found.id, found.username);
    res.json({ ok: true, token, user: sanitizeUser(found) });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ ok: true, user: req.authUser });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as { name?: unknown; username?: unknown };
    const cleanName = clampStr(body.name, 100);
    if (!cleanName) {
      res.status(400).json({ ok: false, error: 'সঠিক নাম লিখুন।' });
      return;
    }

    const u = req.authUser!;
    const now = new Date().toISOString();

    if (u.id === 'env-admin') {
      store.shopSettings.adminDisplayName = cleanName;
      store.shopSettings.updatedBy = u.id;
      store.shopSettings.updatedAt = now;
      appendAudit('staff_update', `Updated admin display name to "${cleanName}"`, u);
      saveStore(store);
      broadcastSync('users');
      res.json({
        ok: true,
        user: { ...u, name: cleanName, updatedAt: now },
      });
      return;
    }

    const target = store.users.find((x) => x.id === u.id);
    if (!target) {
      res.status(404).json({ ok: false, error: 'ইউজার পাওয়া যায়নি।' });
      return;
    }

    if (typeof body.username === 'string' && body.username.trim()) {
      const nextUsername = clampStr(body.username, 40).toLowerCase();
      if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(nextUsername)) {
        res.status(400).json({ ok: false, error: 'ইউজারনেম ৩-৪০ অক্ষরের হতে হবে (স্পেস ছাড়া)।' });
        return;
      }
      const { username: envAdminUser } = getEnvAdminConfig();
      const duplicate =
        store.users.some((x) => x.id !== target.id && x.username === nextUsername) ||
        (process.env.ADMIN_PASSWORD && nextUsername === envAdminUser);
      if (duplicate) {
        res.status(409).json({ ok: false, error: 'এই ইউজারনেমটি আগে থেকেই আছে।' });
        return;
      }
      target.username = nextUsername;
    }

    target.name = cleanName;
    target.updatedAt = now;
    appendAudit('staff_update', `Updated profile ${target.username} (name="${cleanName}")`, u);
    saveStore(store);
    broadcastSync('users');
    res.json({ ok: true, user: sanitizeUser(target) });
  });

  // --- REAL-TIME SSE STREAM ---
  app.get('/api/events', requireAuth, (req: AuthedRequest, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);
    sseClients.add(res);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // --- POS STATE SNAPSHOT ---
  app.get('/api/pos/state', requireAuth, (req: AuthedRequest, res: Response) => {
    const u = req.authUser!;
    const canSeeProducts =
      u.role === 'admin' ||
      u.permissions.includes('pos') ||
      u.permissions.includes('stock') ||
      u.permissions.includes('sales') ||
      u.permissions.includes('challan');
    const canSeeCustomers =
      u.role === 'admin' ||
      u.permissions.includes('pos') ||
      u.permissions.includes('customers') ||
      u.permissions.includes('sales');
    const canSeeSales =
      u.role === 'admin' ||
      u.permissions.includes('sales') ||
      u.permissions.includes('customers') ||
      u.permissions.includes('challan');
    const canSeeChallans =
      u.role === 'admin' ||
      u.permissions.includes('challan') ||
      u.permissions.includes('sales') ||
      u.permissions.includes('pos');
    const isAdmin = u.role === 'admin' || u.permissions.includes('admin');

    res.json({
      ok: true,
      user: u,
      products: canSeeProducts ? store.products : [],
      customers: canSeeCustomers ? store.customers : [],
      sales: canSeeSales ? store.sales : [],
      challans: canSeeChallans ? store.challans : [],
      shopSettings: store.shopSettings,
      smsEnabled: Boolean(store.smsSettings?.enabled),
      autoSendOnSale: Boolean(store.smsSettings?.autoSendOnSale),
      smsSettings: isAdmin ? store.smsSettings : null,
      smsLogs: isAdmin ? store.smsLogs : [],
      auditLogs: isAdmin ? store.auditLogs : [],
      users: isAdmin ? store.users.map(sanitizeUser) : [],
    });
  });

  // --- USER & PERMISSION MANAGEMENT (ADMIN ONLY) ---
  app.post('/api/users', requireAuth, requirePermission('admin'), (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      username?: unknown;
      name?: unknown;
      password?: unknown;
      role?: unknown;
      permissions?: unknown;
    };
    const username = clampStr(body.username, 40).toLowerCase();
    const name = clampStr(body.name, 100);
    const password = typeof body.password === 'string' ? body.password : '';
    const role: 'admin' | 'staff' = body.role === 'admin' ? 'admin' : 'staff';

    if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username)) {
      res.status(400).json({ ok: false, error: 'ইউজারনেম ৩-৪০ অক্ষরের হতে হবে (স্পেস ছাড়া)।' });
      return;
    }
    if (!name) {
      res.status(400).json({ ok: false, error: 'ইউজারের নাম লিখুন।' });
      return;
    }
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ ok: false, error: 'পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।' });
      return;
    }
    const { username: envAdminUser } = getEnvAdminConfig();
    if (
      store.users.some((u) => u.username === username) ||
      (process.env.ADMIN_PASSWORD && username === envAdminUser)
    ) {
      res.status(409).json({ ok: false, error: 'এই ইউজারনেমটি আগে থেকেই আছে।' });
      return;
    }

    const now = new Date().toISOString();
    const newUser: StoredUser = {
      id: crypto.randomUUID(),
      username,
      name,
      role,
      permissions: filterPermissions(body.permissions, role),
      active: true,
      passwordHash: hashPassword(password),
      createdAt: now,
      updatedAt: now,
    };
    store.users.push(newUser);
    appendAudit(
      'staff_update',
      `Created user ${username} (${role}) [${newUser.permissions.join(',')}]`,
      req.authUser!
    );
    saveStore(store);
    broadcastSync('users');
    res.json({ ok: true, user: sanitizeUser(newUser) });
  });

  app.patch('/api/users/:id', requireAuth, requirePermission('admin'), (req: AuthedRequest, res: Response) => {
    const target = store.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ ok: false, error: 'ইউজার পাওয়া যায়নি।' });
      return;
    }
    const body = req.body as {
      name?: unknown;
      username?: unknown;
      role?: unknown;
      permissions?: unknown;
      active?: unknown;
      password?: unknown;
    };

    if (typeof body.name === 'string') {
      const cleanName = clampStr(body.name, 100);
      if (!cleanName) {
        res.status(400).json({ ok: false, error: 'নাম খালি রাখা যাবে না।' });
        return;
      }
      target.name = cleanName;
    }
    if (typeof body.username === 'string' && body.username.trim()) {
      const nextUsername = clampStr(body.username, 40).toLowerCase();
      if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(nextUsername)) {
        res.status(400).json({ ok: false, error: 'ইউজারনেম ৩-৪০ অক্ষরের হতে হবে (স্পেস ছাড়া)।' });
        return;
      }
      const { username: envAdminUser } = getEnvAdminConfig();
      const duplicate =
        store.users.some((x) => x.id !== target.id && x.username === nextUsername) ||
        (process.env.ADMIN_PASSWORD && nextUsername === envAdminUser);
      if (duplicate) {
        res.status(409).json({ ok: false, error: 'এই ইউজারনেমটি আগে থেকেই আছে।' });
        return;
      }
      target.username = nextUsername;
    }
    if (body.role === 'admin' || body.role === 'staff') {
      if (target.id === req.authUser!.id && body.role !== 'admin') {
        res.status(400).json({ ok: false, error: 'নিজের Admin রোল পরিবর্তন করা যাবে না।' });
        return;
      }
      target.role = body.role;
    }
    if (body.permissions !== undefined) {
      target.permissions = filterPermissions(body.permissions, target.role);
    }
    if (typeof body.active === 'boolean') {
      if (target.id === req.authUser!.id && !body.active) {
        res.status(400).json({ ok: false, error: 'নিজের অ্যাকাউন্ট নিষ্ক্রিয় করা যাবে না।' });
        return;
      }
      target.active = body.active;
    }
    if (typeof body.password === 'string' && body.password.length > 0) {
      if (body.password.length < 4 || body.password.length > 128) {
        res.status(400).json({ ok: false, error: 'পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।' });
        return;
      }
      target.passwordHash = hashPassword(body.password);
    }

    target.updatedAt = new Date().toISOString();
    appendAudit(
      'staff_update',
      `Updated user ${target.username} (active=${target.active}, perms=${target.permissions.join(',')})`,
      req.authUser!
    );
    saveStore(store);
    broadcastSync('users');
    res.json({ ok: true, user: sanitizeUser(target) });
  });

  app.delete('/api/users/:id', requireAuth, requirePermission('admin'), (req: AuthedRequest, res: Response) => {
    const idx = store.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: 'ইউজার পাওয়া যায়নি।' });
      return;
    }
    if (store.users[idx].id === req.authUser!.id) {
      res.status(400).json({ ok: false, error: 'নিজের অ্যাকাউন্ট ডিলিট করা যাবে না।' });
      return;
    }
    const removed = store.users.splice(idx, 1)[0];
    appendAudit('staff_update', `Deleted user ${removed.username}`, req.authUser!);
    saveStore(store);
    broadcastSync('users');
    res.json({ ok: true });
  });

  // --- PRODUCTS / STOCK ROUTES ---
  app.post('/api/pos/products', requireAuth, requirePermission('stock'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const now = new Date().toISOString();
    const product: StoredProduct = {
      id: crypto.randomUUID(),
      shopId: SHOP_ID,
      name: clampStr(b.name, 140) || 'Battery',
      brand: clampStr(b.brand, 60) || 'Generic',
      category: ['automotive', 'ips', 'motorcycle', 'solar', 'ups'].includes(String(b.category))
        ? (b.category as StoredProduct['category'])
        : 'automotive',
      sku: clampStr(b.sku, 60) || `SKU-${Date.now().toString().slice(-6)}`,
      voltage: clampStr(b.voltage, 20) || '12V',
      capacityAh: clampNum(b.capacityAh, 0, 5000),
      purchasePrice: clampNum(b.purchasePrice, 0, 10_000_000),
      sellingPrice: clampNum(b.sellingPrice, 0, 10_000_000),
      stock: Math.floor(clampNum(b.stock, 0, 100_000)),
      minStockAlert: Math.floor(clampNum(b.minStockAlert, 0, 10_000)),
      warrantyMonths: Math.floor(clampNum(b.warrantyMonths, 0, 240)),
      imageKey: ['car', 'ips', 'bike', 'solar'].includes(String(b.imageKey))
        ? (b.imageKey as StoredProduct['imageKey'])
        : 'car',
      imageUrl: sanitizeImageUrl(b.imageUrl) || '',
      createdBy: req.authUser!.id,
      createdAt: now,
      updatedAt: now,
    };
    store.products.unshift(product);
    saveStore(store);
    broadcastSync('products');
    res.json({ ok: true, product });
  });

  app.patch('/api/pos/products/:id', requireAuth, requirePermission('stock'), (req: AuthedRequest, res: Response) => {
    const product = store.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ ok: false, error: 'পণ্যটি পাওয়া যায়নি।' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    if (typeof b.name === 'string') product.name = clampStr(b.name, 140) || product.name;
    if (typeof b.brand === 'string') product.brand = clampStr(b.brand, 60) || product.brand;
    if (['automotive', 'ips', 'motorcycle', 'solar', 'ups'].includes(String(b.category))) {
      product.category = b.category as StoredProduct['category'];
    }
    if (typeof b.sku === 'string') product.sku = clampStr(b.sku, 60) || product.sku;
    if (typeof b.voltage === 'string') product.voltage = clampStr(b.voltage, 20) || product.voltage;
    if (b.capacityAh !== undefined) product.capacityAh = clampNum(b.capacityAh, 0, 5000);
    if (b.purchasePrice !== undefined) product.purchasePrice = clampNum(b.purchasePrice, 0, 10_000_000);
    if (b.sellingPrice !== undefined) product.sellingPrice = clampNum(b.sellingPrice, 0, 10_000_000);
    if (b.stock !== undefined) product.stock = Math.floor(clampNum(b.stock, 0, 100_000));
    if (b.minStockAlert !== undefined) product.minStockAlert = Math.floor(clampNum(b.minStockAlert, 0, 10_000));
    if (b.warrantyMonths !== undefined) product.warrantyMonths = Math.floor(clampNum(b.warrantyMonths, 0, 240));
    if (['car', 'ips', 'bike', 'solar'].includes(String(b.imageKey))) {
      product.imageKey = b.imageKey as StoredProduct['imageKey'];
    }
    if (b.imageUrl !== undefined) {
      const cleanImg = sanitizeImageUrl(b.imageUrl);
      if (cleanImg !== undefined) product.imageUrl = cleanImg;
    }
    product.updatedAt = new Date().toISOString();
    saveStore(store);
    broadcastSync('products');
    res.json({ ok: true, product });
  });

  app.delete('/api/pos/products/:id', requireAuth, requirePermission('stock'), (req: AuthedRequest, res: Response) => {
    const idx = store.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: 'পণ্যটি পাওয়া যায়নি।' });
      return;
    }
    store.products.splice(idx, 1);
    saveStore(store);
    broadcastSync('products');
    res.json({ ok: true });
  });

  // --- CUSTOMERS ROUTES ---
  app.post('/api/pos/customers', requireAuth, (req: AuthedRequest, res: Response) => {
    const u = req.authUser!;
    if (u.role !== 'admin' && !u.permissions.includes('customers') && !u.permissions.includes('pos')) {
      res.status(403).json({ ok: false, error: 'কাস্টমার যোগ করার অনুমতি নেই।' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const name = clampStr(b.name, 120);
    const phone = clampStr(b.phone, 24);
    if (!name || !/^[0-9+\- ]{6,24}$/.test(phone)) {
      res.status(400).json({ ok: false, error: 'সঠিক নাম এবং মোবাইল নম্বর দিন।' });
      return;
    }
    const now = new Date().toISOString();
    const customer: StoredCustomer = {
      id: crypto.randomUUID(),
      shopId: SHOP_ID,
      name,
      phone,
      address: clampStr(b.address, 250),
      vehicleOrUse: clampStr(b.vehicleOrUse, 100),
      totalPurchases: 0,
      totalSpent: 0,
      dueBalance: 0,
      notes: clampStr(b.notes, 300),
      createdBy: u.id,
      createdAt: now,
      updatedAt: now,
    };
    store.customers.unshift(customer);
    saveStore(store);
    broadcastSync('customers');
    res.json({ ok: true, customer });
  });

  app.patch('/api/pos/customers/:id', requireAuth, requirePermission('customers'), (req: AuthedRequest, res: Response) => {
    const customer = store.customers.find((c) => c.id === req.params.id);
    if (!customer) {
      res.status(404).json({ ok: false, error: 'কাস্টমার পাওয়া যায়নি।' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    if (typeof b.name === 'string' && b.name.trim()) customer.name = clampStr(b.name, 120);
    if (typeof b.phone === 'string' && /^[0-9+\- ]{6,24}$/.test(b.phone.trim())) {
      customer.phone = clampStr(b.phone, 24);
    }
    if (typeof b.address === 'string') customer.address = clampStr(b.address, 250);
    if (typeof b.vehicleOrUse === 'string') customer.vehicleOrUse = clampStr(b.vehicleOrUse, 100);
    if (typeof b.notes === 'string') customer.notes = clampStr(b.notes, 300);
    customer.updatedAt = new Date().toISOString();
    saveStore(store);
    broadcastSync('customers');
    res.json({ ok: true, customer });
  });

  app.delete('/api/pos/customers/:id', requireAuth, requirePermission('customers'), (req: AuthedRequest, res: Response) => {
    const idx = store.customers.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: 'কাস্টমার পাওয়া যায়নি।' });
      return;
    }
    store.customers.splice(idx, 1);
    saveStore(store);
    broadcastSync('customers');
    res.json({ ok: true });
  });

  // --- POS CHECKOUT & DUE COLLECTION ---
  app.post('/api/pos/checkout', requireAuth, requirePermission('pos'), async (req: AuthedRequest, res: Response) => {
    const b = req.body as {
      customerId?: unknown;
      customerName?: unknown;
      customerPhone?: unknown;
      items?: Array<{ productId?: unknown; qty?: unknown; serialNo?: unknown }>;
      tradeInDiscount?: unknown;
      discount?: unknown;
      paidAmount?: unknown;
      paymentMethod?: unknown;
      notes?: unknown;
      sendSms?: unknown;
    };

    const rawItems = Array.isArray(b.items) ? b.items : [];
    if (rawItems.length === 0 || rawItems.length > 30) {
      res.status(400).json({ ok: false, error: 'কার্টে ১ থেকে ৩০টি আইটেম থাকতে হবে।' });
      return;
    }

    const resolvedItems: StoredSaleItem[] = [];
    for (const rawItem of rawItems) {
      const product = store.products.find((p) => p.id === rawItem.productId);
      if (!product) {
        res.status(400).json({ ok: false, error: 'নির্বাচিত পণ্যটি স্টকে পাওয়া যায়নি।' });
        return;
      }
      const qty = Math.floor(clampNum(rawItem.qty, 1, 10000));
      if (product.stock < qty) {
        res.status(400).json({
          ok: false,
          error: `${product.name}-এর পর্যাপ্ত স্টক নেই (বর্তমান স্টক: ${product.stock})।`,
        });
        return;
      }
      resolvedItems.push({
        productId: product.id,
        name: product.name,
        sku: product.sku,
        qty,
        deliveredQty: 0,
        unitPrice: product.sellingPrice,
        purchasePrice: product.purchasePrice,
        serialNo: clampStr(rawItem.serialNo, 80),
        warrantyMonths: product.warrantyMonths,
        lineTotal: product.sellingPrice * qty,
      });
    }

    const subtotal = resolvedItems.reduce((s, it) => s + it.lineTotal, 0);
    const totalCost = resolvedItems.reduce((s, it) => s + it.purchasePrice * it.qty, 0);
    const tradeInDiscount = clampNum(b.tradeInDiscount, 0, subtotal);
    const discount = clampNum(b.discount, 0, Math.max(0, subtotal - tradeInDiscount));
    const total = Math.max(0, subtotal - tradeInDiscount - discount);
    const paymentMethod: StoredSale['paymentMethod'] = [
      'cash',
      'bkash',
      'nagad',
      'bank',
      'due',
    ].includes(String(b.paymentMethod))
      ? (b.paymentMethod as StoredSale['paymentMethod'])
      : 'cash';

    const paidAmount =
      paymentMethod === 'due' ? 0 : clampNum(b.paidAmount ?? total, 0, total);
    const dueAmount = Math.max(0, total - paidAmount);
    const status: StoredSale['status'] =
      dueAmount === 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'due';

    const customer =
      typeof b.customerId === 'string' && b.customerId
        ? store.customers.find((c) => c.id === b.customerId) || null
        : null;

    if (dueAmount > 0 && !customer) {
      res.status(400).json({
        ok: false,
        error: 'বাকিতে বিক্রির জন্য কাস্টমার নির্বাচন করুন।',
      });
      return;
    }

    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate()
    ).padStart(2, '0')}`;
    const invoiceNo = `INV-${ymd}-${Math.floor(1000 + Math.random() * 9000)}`;
    const saleDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(
      2,
      '0'
    )}:${String(now.getMinutes()).padStart(2, '0')}`;

    // Atomic stock deduction + customer totals update
    for (const it of resolvedItems) {
      const prod = store.products.find((p) => p.id === it.productId)!;
      prod.stock -= it.qty;
      prod.updatedAt = now.toISOString();
    }

    if (customer) {
      customer.totalPurchases += 1;
      customer.totalSpent += total;
      customer.dueBalance += dueAmount;
      customer.updatedAt = now.toISOString();
    }

    const customerName = customer
      ? customer.name
      : clampStr(b.customerName, 120) || 'সাধারণ ক্রেতা';
    const customerPhone = customer
      ? customer.phone
      : clampStr(b.customerPhone, 24);

    const sale: StoredSale = {
      id: crypto.randomUUID(),
      shopId: SHOP_ID,
      invoiceNo,
      saleDate,
      customerId: customer ? customer.id : '',
      customerName,
      customerPhone,
      items: resolvedItems,
      subtotal,
      tradeInDiscount,
      discount,
      total,
      paidAmount,
      dueAmount,
      profit: total - totalCost,
      paymentMethod,
      status,
      challanStatus: 'pending',
      sendLocked: false,
      notes: clampStr(b.notes, 300),
      soldByUid: req.authUser!.id,
      soldByName: req.authUser!.name,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    store.sales.unshift(sale);
    saveStore(store);
    broadcastSync('sale');

    // Auto-send SMS if enabled
    if (
      b.sendSms !== false &&
      store.smsSettings?.enabled &&
      store.smsSettings.autoSendOnSale &&
      /^[0-9+\- ]{6,24}$/.test(customerPhone)
    ) {
      const msg = renderTemplate(store.smsSettings.saleTemplate, {
        customer: customerName,
        invoice: invoiceNo,
        total,
        paid: paidAmount,
        due: dueAmount,
        shop: store.shopSettings.shopName,
      });
      void sendSmsInternal(customerPhone, customerName, msg, req.authUser!.id);
    }

    res.json({ ok: true, sale });
  });

  app.post('/api/pos/sales/:id/collect-due', requireAuth, requirePermission('sales'), (req: AuthedRequest, res: Response) => {
    const sale = store.sales.find((s) => s.id === req.params.id);
    if (!sale) {
      res.status(404).json({ ok: false, error: 'ইনভয়েস পাওয়া যায়নি।' });
      return;
    }
    if (sale.dueAmount <= 0 || sale.status === 'paid') {
      res.status(400).json({ ok: false, error: 'এই ইনভয়েসে কোনো বাকি নেই।' });
      return;
    }
    const pay = clampNum((req.body as { amount?: unknown }).amount, 1, sale.dueAmount);
    const applied = Math.min(pay, sale.dueAmount);
    sale.paidAmount += applied;
    sale.dueAmount = Math.max(0, sale.dueAmount - applied);
    sale.status = sale.dueAmount === 0 ? 'paid' : 'partial';
    sale.updatedAt = new Date().toISOString();

    if (sale.customerId) {
      const cust = store.customers.find((c) => c.id === sale.customerId);
      if (cust) {
        cust.dueBalance = Math.max(0, cust.dueBalance - applied);
        cust.updatedAt = new Date().toISOString();
      }
    }

    saveStore(store);
    broadcastSync('sale');
    res.json({ ok: true, sale });
  });

  // --- CHALLAN DELIVERY (FULL OR SPLIT / PARTIAL) ---
  app.post('/api/pos/sales/:id/deliver', requireAuth, (req: AuthedRequest, res: Response) => {
    const u = req.authUser!;
    if (
      u.role !== 'admin' &&
      !u.permissions.includes('challan') &&
      !u.permissions.includes('pos')
    ) {
      res.status(403).json({ ok: false, error: 'চালান ডেলিভারি করার অনুমতি নেই।' });
      return;
    }

    const sale = store.sales.find((s) => s.id === req.params.id);
    if (!sale) {
      res.status(404).json({ ok: false, error: 'ইনভয়েস পাওয়া যায়নি।' });
      return;
    }

    if (sale.sendLocked) {
      res.status(409).json({
        ok: false,
        error: 'এই ইনভয়েসের চালান সেন্ড বাটন লক করা আছে। পরিবর্তন করতে ইনভয়েস নতুন করে এডিট করুন।',
      });
      return;
    }

    const body = req.body as {
      mode?: unknown;
      items?: Array<{ productId?: unknown; deliverQty?: unknown }>;
      note?: unknown;
    };
    const mode = body.mode === 'partial' ? 'partial' : 'full';
    const note = clampStr(body.note, 240);

    const deliveredItems: StoredDeliveryChallanItem[] = [];
    let isReconfirm = false;

    if (mode === 'full') {
      for (const item of sale.items) {
        const already = Math.max(0, Number(item.deliveredQty) || 0);
        const rem = Math.max(0, item.qty - already);
        if (rem > 0) {
          item.deliveredQty = item.qty;
          deliveredItems.push({
            productId: item.productId,
            name: item.name,
            sku: item.sku,
            qty: rem,
            serialNo: item.serialNo,
          });
        }
      }
      if (deliveredItems.length === 0) {
        // Unlocked via invoice edit without adding extra quantities — reconfirm challan & re-lock
        isReconfirm = true;
        for (const item of sale.items) {
          item.deliveredQty = item.qty;
          deliveredItems.push({
            productId: item.productId,
            name: item.name,
            sku: item.sku,
            qty: item.qty,
            serialNo: item.serialNo,
          });
        }
      }
    } else {
      const requested = Array.isArray(body.items) ? body.items : [];
      for (const item of sale.items) {
        const already = Math.max(0, Number(item.deliveredQty) || 0);
        const rem = Math.max(0, item.qty - already);
        const reqEntry = requested.find((r) => r.productId === item.productId);
        const want = Math.floor(clampNum(reqEntry?.deliverQty, 0, rem));
        if (want > 0) {
          item.deliveredQty = already + want;
          deliveredItems.push({
            productId: item.productId,
            name: item.name,
            sku: item.sku,
            qty: want,
            serialNo: item.serialNo,
          });
        }
      }
      if (deliveredItems.length === 0) {
        res.status(400).json({ ok: false, error: 'কমপক্ষে ১টি পণ্যের ডেলিভারি পরিমাণ দিন।' });
        return;
      }
    }

    const allDelivered = sale.items.every(
      (it) => Math.max(0, Number(it.deliveredQty) || 0) >= it.qty
    );
    const anyDelivered = sale.items.some(
      (it) => Math.max(0, Number(it.deliveredQty) || 0) > 0
    );

    sale.challanStatus = allDelivered ? 'delivered' : anyDelivered ? 'partial' : 'pending';
    sale.sendLocked = allDelivered;
    const now = new Date();
    sale.updatedAt = now.toISOString();

    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate()
    ).padStart(2, '0')}`;
    const challanNo = `CHLN-${ymd}-${Math.floor(1000 + Math.random() * 9000)}`;
    const deliveredAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(
      2,
      '0'
    )}:${String(now.getMinutes()).padStart(2, '0')}`;

    const challan: StoredDeliveryChallan = {
      id: crypto.randomUUID(),
      shopId: SHOP_ID,
      challanNo,
      saleId: sale.id,
      invoiceNo: sale.invoiceNo,
      customerId: sale.customerId,
      customerName: sale.customerName,
      customerPhone: sale.customerPhone,
      deliveryType: isReconfirm ? 'reconfirm' : allDelivered && mode === 'full' ? 'full' : 'partial',
      items: deliveredItems,
      note,
      deliveredByUid: u.id,
      deliveredByName: u.name,
      deliveredAt,
    };

    store.challans.unshift(challan);
    saveStore(store);
    broadcastSync('challan');
    res.json({ ok: true, sale, challan });
  });

  // --- EDIT INVOICE (ADJUSTS STOCK/CUSTOMER BALANCE & UNLOCKS CHALLAN SEND BUTTON) ---
  app.patch('/api/pos/sales/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const u = req.authUser!;
    if (
      u.role !== 'admin' &&
      !u.permissions.includes('sales') &&
      !u.permissions.includes('challan') &&
      !u.permissions.includes('pos')
    ) {
      res.status(403).json({ ok: false, error: 'ইনভয়েস এডিট করার অনুমতি নেই।' });
      return;
    }

    const sale = store.sales.find((s) => s.id === req.params.id);
    if (!sale) {
      res.status(404).json({ ok: false, error: 'ইনভয়েস পাওয়া যায়নি।' });
      return;
    }

    const b = req.body as {
      items?: Array<{ productId?: unknown; qty?: unknown; serialNo?: unknown }>;
      tradeInDiscount?: unknown;
      discount?: unknown;
      paidAmount?: unknown;
      paymentMethod?: unknown;
      notes?: unknown;
    };

    const rawItems = Array.isArray(b.items) ? b.items : [];
    if (rawItems.length === 0 || rawItems.length > 30) {
      res.status(400).json({ ok: false, error: 'ইনভয়েসে ১ থেকে ৩০টি আইটেম থাকতে হবে।' });
      return;
    }

    // Compute temporary stock levels after restoring old items
    const oldQtyByProd = new Map<string, number>();
    const oldDeliveredByProd = new Map<string, number>();
    for (const oldIt of sale.items) {
      oldQtyByProd.set(oldIt.productId, (oldQtyByProd.get(oldIt.productId) || 0) + oldIt.qty);
      oldDeliveredByProd.set(
        oldIt.productId,
        Math.max(0, Number(oldIt.deliveredQty) || 0)
      );
    }

    const newItems: StoredSaleItem[] = [];
    const newQtyByProd = new Map<string, number>();

    for (const rawIt of rawItems) {
      const prodId = typeof rawIt.productId === 'string' ? rawIt.productId : '';
      const qty = Math.floor(clampNum(rawIt.qty, 1, 10000));
      const existingLine = sale.items.find((x) => x.productId === prodId);
      const product = store.products.find((p) => p.id === prodId);

      if (!product && !existingLine) {
        res.status(400).json({ ok: false, error: 'নির্বাচিত পণ্যটি স্টকে পাওয়া যায়নি।' });
        return;
      }

      const unitPrice = existingLine ? existingLine.unitPrice : product!.sellingPrice;
      const purchasePrice = existingLine ? existingLine.purchasePrice : product!.purchasePrice;
      const name = product ? product.name : existingLine!.name;
      const sku = product ? product.sku : existingLine!.sku;
      const warrantyMonths = product ? product.warrantyMonths : existingLine!.warrantyMonths;

      const availableAfterRestore =
        (product ? product.stock : 0) + (oldQtyByProd.get(prodId) || 0);
      const alreadyPlanned = newQtyByProd.get(prodId) || 0;
      if (product && alreadyPlanned + qty > availableAfterRestore) {
        res.status(400).json({
          ok: false,
          error: `${name}-এর পর্যাপ্ত স্টক নেই (সর্বোচ্চ: ${availableAfterRestore})।`,
        });
        return;
      }
      newQtyByProd.set(prodId, alreadyPlanned + qty);

      const prevDelivered = oldDeliveredByProd.get(prodId) || 0;
      newItems.push({
        productId: prodId,
        name,
        sku,
        qty,
        deliveredQty: Math.min(prevDelivered, qty),
        unitPrice,
        purchasePrice,
        serialNo: clampStr(rawIt.serialNo, 80),
        warrantyMonths,
        lineTotal: unitPrice * qty,
      });
    }

    const subtotal = newItems.reduce((s, it) => s + it.lineTotal, 0);
    const totalCost = newItems.reduce((s, it) => s + it.purchasePrice * it.qty, 0);
    const tradeInDiscount = clampNum(b.tradeInDiscount ?? sale.tradeInDiscount, 0, subtotal);
    const discount = clampNum(
      b.discount ?? sale.discount,
      0,
      Math.max(0, subtotal - tradeInDiscount)
    );
    const total = Math.max(0, subtotal - tradeInDiscount - discount);
    const paymentMethod: StoredSale['paymentMethod'] = [
      'cash',
      'bkash',
      'nagad',
      'bank',
      'due',
    ].includes(String(b.paymentMethod))
      ? (b.paymentMethod as StoredSale['paymentMethod'])
      : sale.paymentMethod;
    const paidAmount =
      paymentMethod === 'due'
        ? 0
        : clampNum(b.paidAmount ?? sale.paidAmount, 0, total);
    const dueAmount = Math.max(0, total - paidAmount);
    const status: StoredSale['status'] =
      dueAmount === 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'due';

    const customer = sale.customerId
      ? store.customers.find((c) => c.id === sale.customerId) || null
      : null;

    if (dueAmount > 0 && !customer) {
      res.status(400).json({
        ok: false,
        error: 'বাকিতে ইনভয়েস রাখতে হলে নিবন্ধিত কাস্টমার থাকতে হবে।',
      });
      return;
    }

    const nowIso = new Date().toISOString();

    // Apply product stock deltas
    for (const [prodId, oldQty] of oldQtyByProd.entries()) {
      const prod = store.products.find((p) => p.id === prodId);
      if (prod) {
        prod.stock += oldQty;
        prod.updatedAt = nowIso;
      }
    }
    for (const [prodId, newQty] of newQtyByProd.entries()) {
      const prod = store.products.find((p) => p.id === prodId);
      if (prod) {
        prod.stock = Math.max(0, prod.stock - newQty);
        prod.updatedAt = nowIso;
      }
    }

    // Apply customer balance deltas
    if (customer) {
      const totalDelta = total - sale.total;
      const dueDelta = dueAmount - sale.dueAmount;
      customer.totalSpent = Math.max(0, customer.totalSpent + totalDelta);
      customer.dueBalance = Math.max(0, customer.dueBalance + dueDelta);
      customer.updatedAt = nowIso;
    }

    sale.items = newItems;
    sale.subtotal = subtotal;
    sale.tradeInDiscount = tradeInDiscount;
    sale.discount = discount;
    sale.total = total;
    sale.paidAmount = paidAmount;
    sale.dueAmount = dueAmount;
    sale.profit = total - totalCost;
    sale.paymentMethod = paymentMethod;
    sale.status = status;
    if (typeof b.notes === 'string') {
      sale.notes = clampStr(b.notes, 300);
    }

    const allDelivered = newItems.every(
      (it) => Math.max(0, Number(it.deliveredQty) || 0) >= it.qty
    );
    const anyDelivered = newItems.some(
      (it) => Math.max(0, Number(it.deliveredQty) || 0) > 0
    );
    sale.challanStatus = allDelivered ? 'delivered' : anyDelivered ? 'partial' : 'pending';
    // Unlock the challan Send button whenever an invoice is edited
    sale.sendLocked = false;
    sale.lastEditedAt = nowIso;
    sale.updatedAt = nowIso;

    appendAudit('staff_update', `Edited invoice ${sale.invoiceNo} (challan unlocked)`, u);
    saveStore(store);
    broadcastSync('sale');
    res.json({ ok: true, sale });
  });

  // --- SAMPLE DATA SEED ---
  app.post('/api/pos/seed-sample', requireAuth, (req: AuthedRequest, res: Response) => {
    const u = req.authUser!;
    if (u.role !== 'admin' && !u.permissions.includes('stock') && !u.permissions.includes('admin')) {
      res.status(403).json({ ok: false, error: 'নমুনা ডাটা লোড করার অনুমতি নেই।' });
      return;
    }
    const body = req.body as {
      batteries?: Array<Record<string, unknown>>;
      customers?: Array<Record<string, unknown>>;
    };
    const now = new Date().toISOString();
    let count = 0;

    if (Array.isArray(body.batteries)) {
      for (const item of body.batteries.slice(0, 10)) {
        store.products.unshift({
          id: crypto.randomUUID(),
          shopId: SHOP_ID,
          name: clampStr(item.name, 140) || 'Battery',
          brand: clampStr(item.brand, 60) || 'Generic',
          category: ['automotive', 'ips', 'motorcycle', 'solar', 'ups'].includes(String(item.category))
            ? (item.category as StoredProduct['category'])
            : 'automotive',
          sku: clampStr(item.sku, 60) || `SKU-${count}`,
          voltage: clampStr(item.voltage, 20) || '12V',
          capacityAh: clampNum(item.capacityAh, 0, 5000),
          purchasePrice: clampNum(item.purchasePrice, 0, 10_000_000),
          sellingPrice: clampNum(item.sellingPrice, 0, 10_000_000),
          stock: Math.floor(clampNum(item.stock, 0, 100_000)),
          minStockAlert: Math.floor(clampNum(item.minStockAlert, 0, 10_000)),
          warrantyMonths: Math.floor(clampNum(item.warrantyMonths, 0, 240)),
          imageKey: ['car', 'ips', 'bike', 'solar'].includes(String(item.imageKey))
            ? (item.imageKey as StoredProduct['imageKey'])
            : 'car',
          imageUrl: sanitizeImageUrl(item.imageUrl) || '',
          createdBy: u.id,
          createdAt: now,
          updatedAt: now,
        });
        count++;
      }
    }
    if (Array.isArray(body.customers)) {
      for (const c of body.customers.slice(0, 10)) {
        store.customers.unshift({
          id: crypto.randomUUID(),
          shopId: SHOP_ID,
          name: clampStr(c.name, 120) || 'Customer',
          phone: clampStr(c.phone, 24) || '01700000000',
          address: clampStr(c.address, 250),
          vehicleOrUse: clampStr(c.vehicleOrUse, 100),
          totalPurchases: 0,
          totalSpent: 0,
          dueBalance: 0,
          notes: clampStr(c.notes, 300),
          createdBy: u.id,
          createdAt: now,
          updatedAt: now,
        });
        count++;
      }
    }
    appendAudit('sample_seed', `Seeded ${count} sample records`, u);
    saveStore(store);
    broadcastSync('seed');
    res.json({ ok: true, count });
  });

  // --- ADMIN SETTINGS, BACKUP, RESTORE, RESET & SMS ---
  app.put('/api/pos/shop-settings', requireAuth, requirePermission('admin'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    store.shopSettings = {
      ...store.shopSettings,
      shopName: clampStr(b.shopName, 120) || store.shopSettings.shopName,
      phone: clampStr(b.phone, 30),
      address: clampStr(b.address, 250),
      receiptFooter: clampStr(b.receiptFooter, 250),
      currencySymbol: clampStr(b.currencySymbol, 10) || '৳',
      updatedBy: req.authUser!.id,
      updatedAt: new Date().toISOString(),
    };
    saveStore(store);
    broadcastSync('settings');
    res.json({ ok: true, shopSettings: store.shopSettings });
  });

  app.put('/api/sms/config', requireAuth, requirePermission('admin'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const now = new Date().toISOString();
    store.smsSettings = {
      id: 'default',
      shopId: SHOP_ID,
      enabled: Boolean(b.enabled),
      autoSendOnSale: Boolean(b.autoSendOnSale),
      providerPreset: ['bulksmsbd', 'greenweb', 'mimsms', 'custom'].includes(String(b.providerPreset))
        ? (b.providerPreset as StoredSmsSettings['providerPreset'])
        : 'custom',
      apiUrl: clampStr(b.apiUrl, 300),
      httpMethod: b.httpMethod === 'GET' ? 'GET' : 'POST',
      apiKey: clampStr(b.apiKey, 200),
      senderId: clampStr(b.senderId, 40),
      phoneParam: clampStr(b.phoneParam, 40) || 'number',
      messageParam: clampStr(b.messageParam, 40) || 'message',
      apiKeyParam: clampStr(b.apiKeyParam, 40) || 'api_key',
      senderParam: clampStr(b.senderParam, 40) || 'senderid',
      saleTemplate: clampStr(b.saleTemplate, 400),
      dueTemplate: clampStr(b.dueTemplate, 400),
      updatedBy: req.authUser!.id,
      createdAt: store.smsSettings?.createdAt || now,
      updatedAt: now,
    };
    appendAudit(
      'sms_config_update',
      `Updated SMS API (${store.smsSettings.providerPreset}, enabled=${store.smsSettings.enabled})`,
      req.authUser!
    );
    saveStore(store);
    broadcastSync('sms');
    res.json({ ok: true, smsSettings: store.smsSettings });
  });

  app.get('/api/sms/env-status', requireAuth, requirePermission('admin'), (_req: AuthedRequest, res: Response) => {
    res.json({
      ok: true,
      hasServerSmsKey: Boolean(process.env.SMS_API_KEY && process.env.SMS_API_KEY.trim().length > 0),
    });
  });

  app.post('/api/sms/send', requireAuth, async (req: AuthedRequest, res: Response) => {
    const u = req.authUser!;
    if (u.role !== 'admin' && !u.permissions.includes('customers') && !u.permissions.includes('pos')) {
      res.status(403).json({ ok: false, error: 'SMS পাঠানোর অনুমতি নেই।' });
      return;
    }
    const body = req.body as {
      recipientPhone?: unknown;
      customerName?: unknown;
      message?: unknown;
      config?: Partial<StoredSmsSettings>;
    };
    const recipientPhone = clampStr(body.recipientPhone, 24);
    const message = clampStr(body.message, 500);
    if (!/^[0-9+\- ]{6,24}$/.test(recipientPhone) || !message) {
      res.status(400).json({ ok: false, error: 'সঠিক মোবাইল নম্বর ও বার্তা দিন।' });
      return;
    }

    const override = u.role === 'admin' && body.config ? body.config : undefined;
    const result = await sendSmsInternal(
      recipientPhone,
      clampStr(body.customerName, 120),
      message,
      u.id,
      override
    );
    res.json(result);
  });

  // --- BULK DUE REMINDER SMS ---
  app.post('/api/sms/send-bulk', requireAuth, async (req: AuthedRequest, res: Response) => {
    const u = req.authUser!;
    if (u.role !== 'admin' && !u.permissions.includes('customers')) {
      res.status(403).json({ ok: false, error: 'একসাথে SMS পাঠানোর অনুমতি নেই।' });
      return;
    }
    const body = req.body as { customerIds?: unknown; template?: unknown };
    const requestedIds = Array.isArray(body.customerIds)
      ? body.customerIds.filter((id): id is string => typeof id === 'string')
      : [];

    const targets = store.customers
      .filter((c) => c.dueBalance > 0 && /^[0-9+\- ]{6,24}$/.test(c.phone))
      .filter((c) => requestedIds.length === 0 || requestedIds.includes(c.id))
      .slice(0, 100);

    if (targets.length === 0) {
      res.status(400).json({ ok: false, error: 'বকেয়া কোনো কাস্টমার বা সঠিক মোবাইল নম্বর পাওয়া যায়নি।' });
      return;
    }

    const rawTemplate =
      clampStr(body.template, 400) ||
      store.smsSettings?.dueTemplate ||
      'সম্মানিত {customer}, {shop}-এ আপনার বর্তমান বকেয়া {due}৳। অনুগ্রহ করে পরিশোধ করুন।';

    let sentCount = 0;
    let failedCount = 0;
    const results: Array<{ customerId: string; name: string; ok: boolean; gatewayResponse: string }> = [];

    for (const c of targets) {
      const msg = renderTemplate(rawTemplate, {
        customer: c.name,
        due: c.dueBalance,
        shop: store.shopSettings.shopName,
        total: c.totalSpent,
      });
      const r = await sendSmsInternal(c.phone, c.name, msg, u.id);
      if (r.ok) sentCount++;
      else failedCount++;
      results.push({
        customerId: c.id,
        name: c.name,
        ok: r.ok,
        gatewayResponse: r.gatewayResponse,
      });
    }

    res.json({
      ok: sentCount > 0,
      total: targets.length,
      sentCount,
      failedCount,
      results,
    });
  });

  app.get('/api/pos/backup', requireAuth, requirePermission('admin'), (req: AuthedRequest, res: Response) => {
    appendAudit(
      'backup_export',
      `Exported ${store.products.length} products, ${store.customers.length} customers, ${store.sales.length} sales, ${store.challans.length} challans`,
      req.authUser!
    );
    saveStore(store);
    res.json({
      ok: true,
      backup: {
        exportedAt: new Date().toISOString(),
        shopSettings: store.shopSettings,
        products: store.products,
        customers: store.customers,
        sales: store.sales,
        challans: store.challans,
      },
    });
  });

  app.post('/api/pos/restore', requireAuth, requirePermission('admin'), (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      products?: unknown;
      customers?: unknown;
      sales?: unknown;
      shopSettings?: unknown;
    };
    let count = 0;
    const now = new Date().toISOString();

    if (Array.isArray(body.products)) {
      store.products = body.products.slice(0, 1000).map((raw: Record<string, unknown>) => {
        count++;
        return {
          id: typeof raw.id === 'string' && raw.id ? raw.id : crypto.randomUUID(),
          shopId: SHOP_ID,
          name: clampStr(raw.name, 140) || 'Battery',
          brand: clampStr(raw.brand, 60) || 'Generic',
          category: ['automotive', 'ips', 'motorcycle', 'solar', 'ups'].includes(String(raw.category))
            ? (raw.category as StoredProduct['category'])
            : 'automotive',
          sku: clampStr(raw.sku, 60) || `SKU-${count}`,
          voltage: clampStr(raw.voltage, 20) || '12V',
          capacityAh: clampNum(raw.capacityAh, 0, 5000),
          purchasePrice: clampNum(raw.purchasePrice, 0, 10_000_000),
          sellingPrice: clampNum(raw.sellingPrice, 0, 10_000_000),
          stock: Math.floor(clampNum(raw.stock, 0, 100_000)),
          minStockAlert: Math.floor(clampNum(raw.minStockAlert, 0, 10_000)),
          warrantyMonths: Math.floor(clampNum(raw.warrantyMonths, 0, 240)),
          imageKey: ['car', 'ips', 'bike', 'solar'].includes(String(raw.imageKey))
            ? (raw.imageKey as StoredProduct['imageKey'])
            : 'car',
          imageUrl: sanitizeImageUrl(raw.imageUrl) || '',
          createdBy: req.authUser!.id,
          createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
          updatedAt: now,
        };
      });
    }

    if (Array.isArray(body.customers)) {
      store.customers = body.customers.slice(0, 1000).map((raw: Record<string, unknown>) => {
        count++;
        return {
          id: typeof raw.id === 'string' && raw.id ? raw.id : crypto.randomUUID(),
          shopId: SHOP_ID,
          name: clampStr(raw.name, 120) || 'Customer',
          phone: clampStr(raw.phone, 24) || '01700000000',
          address: clampStr(raw.address, 250),
          vehicleOrUse: clampStr(raw.vehicleOrUse, 100),
          totalPurchases: clampNum(raw.totalPurchases, 0, 100_000),
          totalSpent: clampNum(raw.totalSpent, 0, 100_000_000),
          dueBalance: clampNum(raw.dueBalance, 0, 100_000_000),
          notes: clampStr(raw.notes, 300),
          createdBy: req.authUser!.id,
          createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
          updatedAt: now,
        };
      });
    }

    if (Array.isArray(body.sales)) {
      store.sales = body.sales.slice(0, 2000).map((raw: Record<string, unknown>) => {
        count++;
        return {
          id: typeof raw.id === 'string' && raw.id ? raw.id : crypto.randomUUID(),
          shopId: SHOP_ID,
          invoiceNo: clampStr(raw.invoiceNo, 40) || `INV-${count}`,
          saleDate: clampStr(raw.saleDate, 40) || now.slice(0, 16),
          customerId: clampStr(raw.customerId, 128),
          customerName: clampStr(raw.customerName, 120) || 'Walk-in',
          customerPhone: clampStr(raw.customerPhone, 24),
          items: Array.isArray(raw.items) ? (raw.items as StoredSaleItem[]).slice(0, 30) : [],
          subtotal: clampNum(raw.subtotal, 0, 100_000_000),
          tradeInDiscount: clampNum(raw.tradeInDiscount, 0, 100_000_000),
          discount: clampNum(raw.discount, 0, 100_000_000),
          total: clampNum(raw.total, 0, 100_000_000),
          paidAmount: clampNum(raw.paidAmount, 0, 100_000_000),
          dueAmount: clampNum(raw.dueAmount, 0, 100_000_000),
          profit: Number(raw.profit) || 0,
          paymentMethod: ['cash', 'bkash', 'nagad', 'bank', 'due'].includes(String(raw.paymentMethod))
            ? (raw.paymentMethod as StoredSale['paymentMethod'])
            : 'cash',
          status: ['paid', 'partial', 'due'].includes(String(raw.status))
            ? (raw.status as StoredSale['status'])
            : 'paid',
          notes: clampStr(raw.notes, 300),
          soldByUid: req.authUser!.id,
          soldByName: clampStr(raw.soldByName, 100) || req.authUser!.name,
          createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
          updatedAt: now,
        };
      });
    }

    if (Array.isArray((body as { challans?: unknown }).challans)) {
      store.challans = ((body as { challans: Array<Record<string, unknown>> }).challans)
        .slice(0, 3000)
        .map((raw) => {
          count++;
          return {
            id: typeof raw.id === 'string' && raw.id ? raw.id : crypto.randomUUID(),
            shopId: SHOP_ID,
            challanNo: clampStr(raw.challanNo, 40) || `CHLN-${count}`,
            saleId: clampStr(raw.saleId, 128),
            invoiceNo: clampStr(raw.invoiceNo, 40),
            customerId: clampStr(raw.customerId, 128),
            customerName: clampStr(raw.customerName, 120) || 'Walk-in',
            customerPhone: clampStr(raw.customerPhone, 24),
            deliveryType: ['full', 'partial', 'reconfirm'].includes(String(raw.deliveryType))
              ? (raw.deliveryType as StoredDeliveryChallan['deliveryType'])
              : 'full',
            items: Array.isArray(raw.items) ? (raw.items as StoredDeliveryChallanItem[]).slice(0, 30) : [],
            note: clampStr(raw.note, 240),
            deliveredByUid: req.authUser!.id,
            deliveredByName: clampStr(raw.deliveredByName, 100) || req.authUser!.name,
            deliveredAt: clampStr(raw.deliveredAt, 40) || now.slice(0, 16),
          };
        });
    }

    appendAudit('backup_restore', `Restored ${count} records from JSON backup`, req.authUser!);
    saveStore(store);
    broadcastSync('restore');
    res.json({ ok: true, count });
  });

  app.post('/api/pos/reset', requireAuth, requirePermission('admin'), (req: AuthedRequest, res: Response) => {
    const mode = (req.body as { mode?: unknown }).mode;
    let deleted = 0;
    if (mode === 'reset_sales' || mode === 'factory_reset') {
      deleted += store.sales.length + store.challans.length;
      store.sales = [];
      store.challans = [];
    }
    if (mode === 'reset_customers' || mode === 'factory_reset') {
      deleted += store.customers.length;
      store.customers = [];
    }
    if (mode === 'reset_products' || mode === 'factory_reset') {
      deleted += store.products.length;
      store.products = [];
    }
    if (mode === 'factory_reset') {
      deleted += store.smsLogs.length;
      store.smsLogs = [];
    }
    if (
      mode === 'reset_sales' ||
      mode === 'reset_customers' ||
      mode === 'reset_products' ||
      mode === 'factory_reset'
    ) {
      appendAudit(mode, `Reset ${deleted} records`, req.authUser!);
      saveStore(store);
      broadcastSync('reset');
      res.json({ ok: true, deleted });
      return;
    }
    res.status(400).json({ ok: false, error: 'Invalid reset mode.' });
  });

  const distPath = path.resolve(ROOT_DIR, 'dist');
  const hasDistBuild = fs.existsSync(path.join(distPath, 'index.html'));
  const useProductionStatic =
    process.env.NODE_ENV === 'production' || (isCompiledCjs && hasDistBuild);

  if (useProductionStatic) {
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const rawPort = process.env.PORT;
  const portOrPipe: string | number =
    rawPort && !Number.isNaN(Number(rawPort)) ? Number(rawPort) : rawPort || 3000;

  if (typeof portOrPipe === 'string') {
    app.listen(portOrPipe, () => {
      console.log(`VoltGrid Battery POS server listening on ${portOrPipe}`);
    });
  } else {
    app.listen(portOrPipe, '0.0.0.0', () => {
      console.log(`VoltGrid Battery POS server listening on http://0.0.0.0:${portOrPipe}`);
    });
  }
}

createServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
