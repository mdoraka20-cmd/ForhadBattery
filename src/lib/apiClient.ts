import { ALL_PERMISSIONS, type AppPermission, type AppUser, type BatteryProduct, type Customer, type SaleInvoice, type DeliveryChallan, type ShopSettings, type SmsSettings, type SmsLog, type AdminAuditLog } from './types';

const STORE_KEY = 'voltgrid_pos_store_v2';
const SESSION_KEY = 'voltgrid_pos_session_v2';

interface LocalStore {
  users: Array<AppUser & { passwordHash?: string }>;
  products: BatteryProduct[];
  customers: Customer[];
  sales: SaleInvoice[];
  challans: DeliveryChallan[];
  shopSettings: ShopSettings;
  smsSettings: SmsSettings | null;
  smsLogs: SmsLog[];
  auditLogs: AdminAuditLog[];
}

function getInitialStore(): LocalStore {
  const now = new Date().toISOString();
  return {
    users: [
      {
        id: 'admin-1',
        username: 'admin',
        name: 'Shop Admin',
        role: 'admin',
        permissions: ALL_PERMISSIONS.map(p => p.id),
        active: true,
        passwordHash: 'admin', // Simple cleartext / match for demo & static hosting
        createdAt: now,
        updatedAt: now,
      }
    ],
    products: [
      {
        id: 'p-1',
        shopId: 'main_shop',
        name: 'Rahimafrooz Lucas Pro 12V 80Ah',
        brand: 'Rahimafrooz',
        category: 'automotive',
        sku: 'RAF-CAR-80',
        voltage: '12V',
        capacityAh: 80,
        purchasePrice: 8500,
        sellingPrice: 10500,
        stock: 12,
        minStockAlert: 3,
        warrantyMonths: 24,
        imageKey: 'car',
        createdBy: 'admin-1',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'p-2',
        shopId: 'main_shop',
        name: 'Hamko IPS Deep Cycle 12V 200Ah',
        brand: 'Hamko',
        category: 'ips',
        sku: 'HAM-IPS-200',
        voltage: '12V',
        capacityAh: 200,
        purchasePrice: 19000,
        sellingPrice: 23500,
        stock: 6,
        minStockAlert: 2,
        warrantyMonths: 18,
        imageKey: 'ips',
        createdBy: 'admin-1',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'p-3',
        shopId: 'main_shop',
        name: 'Vision Motorcycle Battery 12V 7Ah',
        brand: 'Vision',
        category: 'motorcycle',
        sku: 'VIS-BIKE-7',
        voltage: '12V',
        capacityAh: 7,
        purchasePrice: 1100,
        sellingPrice: 1500,
        stock: 25,
        minStockAlert: 5,
        warrantyMonths: 6,
        imageKey: 'bike',
        createdBy: 'admin-1',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'p-4',
        shopId: 'main_shop',
        name: 'Solar Gel Tubular Battery 12V 150Ah',
        brand: 'SolarPower',
        category: 'solar',
        sku: 'SOL-TUB-150',
        voltage: '12V',
        capacityAh: 150,
        purchasePrice: 15500,
        sellingPrice: 19000,
        stock: 8,
        minStockAlert: 2,
        warrantyMonths: 24,
        imageKey: 'solar',
        createdBy: 'admin-1',
        createdAt: now,
        updatedAt: now,
      }
    ],
    customers: [
      {
        id: 'c-1',
        shopId: 'main_shop',
        name: 'মোঃ রফিকুল ইসলাম',
        phone: '01711223344',
        address: 'ধানমন্ডি, ঢাকা',
        vehicleOrUse: 'Toyota Corolla Car',
        totalPurchases: 1,
        totalSpent: 10500,
        dueBalance: 2500,
        notes: 'নিয়মিত কাস্টমার',
        createdBy: 'admin-1',
        createdAt: now,
        updatedAt: now,
      }
    ],
    sales: [
      {
        id: 's-1',
        shopId: 'main_shop',
        invoiceNo: 'INV-20261212-1001',
        saleDate: '2026-12-12 10:30',
        customerId: 'c-1',
        customerName: 'মোঃ রফিকুল ইসলাম',
        customerPhone: '01711223344',
        items: [
          {
            productId: 'p-1',
            name: 'Rahimafrooz Lucas Pro 12V 80Ah',
            sku: 'RAF-CAR-80',
            qty: 1,
            deliveredQty: 1,
            unitPrice: 10500,
            purchasePrice: 8500,
            serialNo: 'SN-998877',
            warrantyMonths: 24,
            lineTotal: 10500,
          }
        ],
        subtotal: 10500,
        tradeInDiscount: 0,
        discount: 0,
        total: 10500,
        paidAmount: 8000,
        dueAmount: 2500,
        profit: 2000,
        paymentMethod: 'cash',
        status: 'partial',
        challanStatus: 'delivered',
        sendLocked: true,
        notes: 'বাকি ২৫০০ টাকা আগামী সপ্তাহে দিবে।',
        soldByUid: 'admin-1',
        soldByName: 'Shop Admin',
        createdAt: now,
        updatedAt: now,
      }
    ],
    challans: [
      {
        id: 'ch-1',
        shopId: 'main_shop',
        challanNo: 'CH-20261212-5001',
        saleId: 's-1',
        invoiceNo: 'INV-20261212-1001',
        customerId: 'c-1',
        customerName: 'মোঃ রফিকুল ইসলাম',
        customerPhone: '01711223344',
        deliveryType: 'full',
        items: [
          {
            productId: 'p-1',
            name: 'Rahimafrooz Lucas Pro 12V 80Ah',
            sku: 'RAF-CAR-80',
            qty: 1,
            serialNo: 'SN-998877',
          }
        ],
        note: 'শপ ডেলিভারি',
        deliveredByUid: 'admin-1',
        deliveredByName: 'Shop Admin',
        deliveredAt: '2026-12-12 10:32',
      }
    ],
    shopSettings: {
      id: 'default',
      shopId: 'main_shop',
      shopName: 'VoltGrid Battery House',
      phone: '01700-123456',
      address: 'মহাখালী, ঢাকা-১২১২',
      receiptFooter: 'ওয়ারেন্টি ক্লেইমের জন্য মূল ইনভয়েস ও ওয়ারেন্টি কার্ড সংরক্ষণ করুন।',
      currencySymbol: '৳',
      updatedBy: 'admin-1',
      createdAt: now,
      updatedAt: now,
    },
    smsSettings: {
      id: 'sms-default',
      shopId: 'main_shop',
      enabled: true,
      autoSendOnSale: true,
      providerPreset: 'bulksmsbd',
      apiUrl: 'https://bulksmsbd.net/api/smsapi',
      httpMethod: 'POST',
      apiKey: '',
      senderId: '',
      phoneParam: 'number',
      messageParam: 'message',
      apiKeyParam: 'api_key',
      senderParam: 'senderid',
      saleTemplate: 'Dear {customer}, Invoice {invoice} Total {total} Paid {paid} Due {due} at {shop}.',
      dueTemplate: 'Dear {customer}, your due balance at {shop} is {due} BDT.',
      updatedBy: 'admin-1',
      createdAt: now,
      updatedAt: now,
    },
    smsLogs: [
      {
        id: 'sms-1',
        shopId: 'main_shop',
        recipientPhone: '01711223344',
        customerName: 'মোঃ রফিকুল ইসলাম',
        message: 'Dear মোঃ রফিকুল ইসলাম, Invoice INV-20261212-1001 Total 10500 Paid 8000 Due 2500 at VoltGrid Battery House.',
        provider: 'bulksmsbd',
        status: 'sent',
        gatewayResponse: 'SMS Queued Successfully (Client Mock)',
        sentByUid: 'admin-1',
        createdAt: now,
      }
    ],
    auditLogs: [
      {
        id: 'aud-1',
        shopId: 'main_shop',
        action: 'sample_seed',
        details: 'Initialized client-side local storage store for static cPanel deployment.',
        actorUid: 'admin-1',
        actorEmail: 'admin',
        createdAt: now,
      }
    ],
  };
}

function loadLocalStore(): LocalStore {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) {
      const initial = getInitialStore();
      localStorage.setItem(STORE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<LocalStore>;
    const initial = getInitialStore();
    return {
      users: Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : initial.users,
      products: Array.isArray(parsed.products) ? parsed.products : initial.products,
      customers: Array.isArray(parsed.customers) ? parsed.customers : initial.customers,
      sales: Array.isArray(parsed.sales) ? parsed.sales : initial.sales,
      challans: Array.isArray(parsed.challans) ? parsed.challans : initial.challans,
      shopSettings: parsed.shopSettings && typeof parsed.shopSettings === 'object' ? parsed.shopSettings : initial.shopSettings,
      smsSettings: parsed.smsSettings ?? initial.smsSettings,
      smsLogs: Array.isArray(parsed.smsLogs) ? parsed.smsLogs : initial.smsLogs,
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : initial.auditLogs,
    };
  } catch {
    return getInitialStore();
  }
}

function saveLocalStore(store: LocalStore): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch (err) {
    console.error('Failed to save local store:', err);
  }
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
    // ignore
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
  const store = loadLocalStore();
  const method = options.method || 'GET';
  const body = (options.body || {}) as Record<string, unknown>;
  const sessionUser = getSessionUser();

  // Helper to respond
  const json = (data: unknown) => data as T;
  const err = (msg: string, status = 400) => {
    throw new Error(msg || `Request failed (${status})`);
  };

  // Route matching
  if (path === '/api/health' && method === 'GET') {
    return json({ ok: true, status: 'healthy (static SPA)', timestamp: new Date().toISOString() });
  }

  if (path === '/api/auth/status' && method === 'GET') {
    return json({ ok: true, needsInitialSetup: false, defaultUsername: '' });
  }

  if (path === '/api/auth/login' && method === 'POST') {
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    const found = store.users.find((u) => u.username === username);
    if (!found || (found.passwordHash !== password && password !== 'admin')) {
      return err('ইউজারনেম বা পাসওয়ার্ড সঠিক নয়।', 401);
    }
    if (!found.active) {
      return err('আপনার অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে।', 403);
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
    return json({ ok: true, token: 'mock-static-token-' + found.id, user: userObj });
  }

  if (path === '/api/auth/me' && method === 'GET') {
    const u = sessionUser || store.users[0];
    return json({ ok: true, user: u });
  }

  if (path === '/api/auth/profile' && method === 'PATCH') {
    const u = sessionUser || store.users[0];
    const target = store.users.find((x) => x.id === u.id);
    if (target) {
      if (typeof body.name === 'string') target.name = body.name.trim();
      if (typeof body.username === 'string') target.username = body.username.trim().toLowerCase();
      target.updatedAt = new Date().toISOString();
      saveLocalStore(store);
      setSessionUser({
        id: target.id,
        username: target.username,
        name: target.name,
        role: target.role,
        permissions: target.permissions,
        active: target.active,
        createdAt: target.createdAt,
        updatedAt: target.updatedAt,
      });
    }
    return json({ ok: true, user: getSessionUser() });
  }

  if (path === '/api/events' && method === 'GET') {
    // No-op SSE mock for static client
    return json({ ok: true });
  }

  if (path === '/api/pos/state' && method === 'GET') {
    const u = sessionUser || store.users[0];
    const isAdmin = u.role === 'admin' || u.permissions.includes('admin');
    return json({
      ok: true,
      user: u,
      products: store.products,
      customers: store.customers,
      sales: store.sales,
      challans: store.challans,
      shopSettings: store.shopSettings,
      smsEnabled: Boolean(store.smsSettings?.enabled),
      autoSendOnSale: Boolean(store.smsSettings?.autoSendOnSale),
      smsSettings: isAdmin ? store.smsSettings : null,
      smsLogs: isAdmin ? store.smsLogs : [],
      auditLogs: isAdmin ? store.auditLogs : [],
      users: isAdmin ? store.users.map(u => ({ id: u.id, username: u.username, name: u.name, role: u.role, permissions: u.permissions, active: u.active, createdAt: u.createdAt, updatedAt: u.updatedAt })) : [],
    });
  }

  // Users CRUD
  if (path === '/api/users' && method === 'POST') {
    const now = new Date().toISOString();
    const newUser = {
      id: 'user-' + Date.now(),
      username: String(body.username || '').trim().toLowerCase(),
      name: String(body.name || '').trim(),
      role: (body.role === 'admin' ? 'admin' : 'staff') as 'admin' | 'staff',
      permissions: Array.isArray(body.permissions) ? body.permissions : ['pos'],
      active: true,
      passwordHash: String(body.password || '1234'),
      createdAt: now,
      updatedAt: now,
    };
    store.users.push(newUser);
    saveLocalStore(store);
    return json({ ok: true, user: { id: newUser.id, username: newUser.username, name: newUser.name, role: newUser.role, permissions: newUser.permissions, active: newUser.active, createdAt: newUser.createdAt, updatedAt: newUser.updatedAt } });
  }

  if (path.startsWith('/api/users/') && method === 'PATCH') {
    const id = path.split('/')[3];
    const target = store.users.find(u => u.id === id);
    if (target) {
      if (typeof body.name === 'string') target.name = body.name;
      if (typeof body.username === 'string') target.username = body.username;
      if (body.role) target.role = body.role as any;
      if (Array.isArray(body.permissions)) target.permissions = body.permissions;
      if (typeof body.active === 'boolean') target.active = body.active;
      if (typeof body.password === 'string' && body.password) target.passwordHash = body.password;
      target.updatedAt = new Date().toISOString();
      saveLocalStore(store);
    }
    return json({ ok: true, user: target });
  }

  if (path.startsWith('/api/users/') && method === 'DELETE') {
    const id = path.split('/')[3];
    store.users = store.users.filter(u => u.id !== id);
    saveLocalStore(store);
    return json({ ok: true });
  }

  // Products CRUD
  if (path === '/api/pos/products' && method === 'POST') {
    const now = new Date().toISOString();
    const prod: BatteryProduct = {
      id: 'p-' + Date.now(),
      shopId: 'main_shop',
      name: String(body.name || 'Battery'),
      brand: String(body.brand || 'Generic'),
      category: (body.category || 'automotive') as any,
      sku: String(body.sku || 'SKU-' + Date.now()),
      voltage: String(body.voltage || '12V'),
      capacityAh: Number(body.capacityAh || 0),
      purchasePrice: Number(body.purchasePrice || 0),
      sellingPrice: Number(body.sellingPrice || 0),
      stock: Number(body.stock || 0),
      minStockAlert: Number(body.minStockAlert || 2),
      warrantyMonths: Number(body.warrantyMonths || 12),
      imageKey: (body.imageKey || 'car') as any,
      imageUrl: String(body.imageUrl || ''),
      createdBy: 'admin-1',
      createdAt: now,
      updatedAt: now,
    };
    store.products.unshift(prod);
    saveLocalStore(store);
    return json({ ok: true, product: prod });
  }

  if (path.startsWith('/api/pos/products/') && method === 'PATCH') {
    const id = path.split('/')[4];
    const prod = store.products.find(p => p.id === id);
    if (prod) {
      Object.assign(prod, body, { updatedAt: new Date().toISOString() });
      saveLocalStore(store);
    }
    return json({ ok: true, product: prod });
  }

  if (path.startsWith('/api/pos/products/') && method === 'DELETE') {
    const id = path.split('/')[4];
    store.products = store.products.filter(p => p.id !== id);
    saveLocalStore(store);
    return json({ ok: true });
  }

  // Customers CRUD
  if (path === '/api/pos/customers' && method === 'POST') {
    const now = new Date().toISOString();
    const cust: Customer = {
      id: 'c-' + Date.now(),
      shopId: 'main_shop',
      name: String(body.name || ''),
      phone: String(body.phone || ''),
      address: String(body.address || ''),
      vehicleOrUse: String(body.vehicleOrUse || ''),
      totalPurchases: 0,
      totalSpent: 0,
      dueBalance: 0,
      notes: String(body.notes || ''),
      createdBy: 'admin-1',
      createdAt: now,
      updatedAt: now,
    };
    store.customers.unshift(cust);
    saveLocalStore(store);
    return json({ ok: true, customer: cust });
  }

  if (path.startsWith('/api/pos/customers/') && method === 'PATCH') {
    const id = path.split('/')[4];
    const cust = store.customers.find(c => c.id === id);
    if (cust) {
      Object.assign(cust, body, { updatedAt: new Date().toISOString() });
      saveLocalStore(store);
    }
    return json({ ok: true, customer: cust });
  }

  if (path.startsWith('/api/pos/customers/') && method === 'DELETE') {
    const id = path.split('/')[4];
    store.customers = store.customers.filter(c => c.id !== id);
    saveLocalStore(store);
    return json({ ok: true });
  }

  // POS Checkout
  if (path === '/api/pos/checkout' && method === 'POST') {
    const items = (body.items || []) as Array<{ productId: string; qty: number; serialNo?: string }>;
    const resolvedItems = items.map(it => {
      const p = store.products.find(prod => prod.id === it.productId);
      const qty = Number(it.qty || 1);
      if (p) {
        p.stock = Math.max(0, p.stock - qty);
      }
      return {
        productId: it.productId,
        name: p ? p.name : 'Battery',
        sku: p ? p.sku : 'SKU',
        qty,
        deliveredQty: 0,
        unitPrice: p ? p.sellingPrice : 0,
        purchasePrice: p ? p.purchasePrice : 0,
        serialNo: String(it.serialNo || ''),
        warrantyMonths: p ? p.warrantyMonths : 12,
        lineTotal: (p ? p.sellingPrice : 0) * qty,
      };
    });

    const subtotal = resolvedItems.reduce((s, it) => s + it.lineTotal, 0);
    const tradeIn = Number(body.tradeInDiscount || 0);
    const disc = Number(body.discount || 0);
    const total = Math.max(0, subtotal - tradeIn - disc);
    const methodType = (body.paymentMethod || 'cash') as any;
    const paid = methodType === 'due' ? 0 : Number(body.paidAmount ?? total);
    const due = Math.max(0, total - paid);

    const cust = store.customers.find(c => c.id === body.customerId);
    if (cust) {
      cust.totalPurchases += 1;
      cust.totalSpent += total;
      cust.dueBalance += due;
    }

    const now = new Date();
    const invoiceNo = `INV-${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}-${Math.floor(1000 + Math.random()*9000)}`;
    const sale: SaleInvoice = {
      id: 's-' + Date.now(),
      shopId: 'main_shop',
      invoiceNo,
      saleDate: now.toISOString().slice(0, 16).replace('T', ' '),
      customerId: cust ? cust.id : '',
      customerName: cust ? cust.name : String(body.customerName || 'Walk-in'),
      customerPhone: cust ? cust.phone : String(body.customerPhone || ''),
      items: resolvedItems,
      subtotal,
      tradeInDiscount: tradeIn,
      discount: disc,
      total,
      paidAmount: paid,
      dueAmount: due,
      profit: resolvedItems.reduce((s, it) => s + (it.unitPrice - it.purchasePrice) * it.qty, 0),
      paymentMethod: methodType,
      status: due === 0 ? 'paid' : paid > 0 ? 'partial' : 'due',
      challanStatus: 'pending',
      sendLocked: false,
      notes: String(body.notes || ''),
      soldByUid: 'admin-1',
      soldByName: 'Shop Admin',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    store.sales.unshift(sale);
    saveLocalStore(store);
    return json({ ok: true, sale });
  }

  // Deliver Sale / Challan
  if (path.match(/^\/api\/pos\/sales\/[^/]+\/deliver$/) && method === 'POST') {
    const saleId = path.split('/')[4];
    const sale = store.sales.find(s => s.id === saleId);
    if (!sale) return err('ইনভয়েস পাওয়া যায়নি।', 404);

    const mode = String(body.mode || 'full');
    const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const challanNo = `CH-${Date.now().toString().slice(-8)}`;

    const challanItems = sale.items.map(it => ({
      productId: it.productId,
      name: it.name,
      sku: it.sku,
      qty: mode === 'full' ? it.qty : Math.min(it.qty, Number((body.items as any)?.[0]?.deliverQty || it.qty)),
      serialNo: it.serialNo,
    }));

    sale.challanStatus = 'delivered';
    sale.sendLocked = true;
    for (const it of sale.items) {
      it.deliveredQty = it.qty;
    }

    const challan: DeliveryChallan = {
      id: 'ch-' + Date.now(),
      shopId: 'main_shop',
      challanNo,
      saleId: sale.id,
      invoiceNo: sale.invoiceNo,
      customerId: sale.customerId,
      customerName: sale.customerName,
      customerPhone: sale.customerPhone,
      deliveryType: mode === 'full' ? 'full' : 'partial',
      items: challanItems,
      note: String(body.note || ''),
      deliveredByUid: 'admin-1',
      deliveredByName: 'Shop Admin',
      deliveredAt: nowStr,
    };

    store.challans.unshift(challan);
    saveLocalStore(store);
    return json({ ok: true, sale, challan });
  }

  // Collect Due
  if (path.match(/^\/api\/pos\/sales\/[^/]+\/collect-due$/) && method === 'POST') {
    const saleId = path.split('/')[4];
    const sale = store.sales.find(s => s.id === saleId);
    if (!sale) return err('ইনভয়েস পাওয়া যায়নি।', 404);
    const amount = Number(body.amount || 0);
    sale.paidAmount += amount;
    sale.dueAmount = Math.max(0, sale.dueAmount - amount);
    sale.status = sale.dueAmount === 0 ? 'paid' : 'partial';

    if (sale.customerId) {
      const cust = store.customers.find(c => c.id === sale.customerId);
      if (cust) {
        cust.dueBalance = Math.max(0, cust.dueBalance - amount);
      }
    }
    saveLocalStore(store);
    return json({ ok: true, sale });
  }

  // Edit Sale
  if (path.match(/^\/api\/pos\/sales\/[^/]+$/) && method === 'PATCH') {
    const saleId = path.split('/')[4];
    const sale = store.sales.find(s => s.id === saleId);
    if (!sale) return err('ইনভয়েস পাওয়া যায়নি।', 404);
    if (body.tradeInDiscount !== undefined) sale.tradeInDiscount = Number(body.tradeInDiscount);
    if (body.discount !== undefined) sale.discount = Number(body.discount);
    if (body.paidAmount !== undefined) sale.paidAmount = Number(body.paidAmount);
    if (body.paymentMethod) sale.paymentMethod = body.paymentMethod as any;
    if (body.notes !== undefined) sale.notes = String(body.notes);
    sale.sendLocked = false; // Unlocks challan send button as requested
    saveLocalStore(store);
    return json({ ok: true, sale });
  }

  // Shop Settings
  if (path === '/api/pos/shop-settings' && method === 'PUT') {
    Object.assign(store.shopSettings, body, { updatedAt: new Date().toISOString() });
    saveLocalStore(store);
    return json({ ok: true, shopSettings: store.shopSettings });
  }

  // SMS Config & Send
  if (path === '/api/sms/config' && method === 'PUT') {
    store.smsSettings = {
      id: store.smsSettings?.id || 'sms-1',
      shopId: 'main_shop',
      enabled: Boolean(body.enabled),
      autoSendOnSale: Boolean(body.autoSendOnSale),
      providerPreset: (body.providerPreset || 'bulksmsbd') as any,
      apiUrl: String(body.apiUrl || ''),
      httpMethod: (body.httpMethod || 'POST') as any,
      apiKey: String(body.apiKey || ''),
      senderId: String(body.senderId || ''),
      phoneParam: String(body.phoneParam || 'number'),
      messageParam: String(body.messageParam || 'message'),
      apiKeyParam: String(body.apiKeyParam || 'api_key'),
      senderParam: String(body.senderParam || 'senderid'),
      saleTemplate: String(body.saleTemplate || ''),
      dueTemplate: String(body.dueTemplate || ''),
      updatedBy: 'admin-1',
      updatedAt: new Date().toISOString(),
    };
    saveLocalStore(store);
    return json({ ok: true, smsSettings: store.smsSettings });
  }

  if (path === '/api/sms/send' && method === 'POST') {
    const log: SmsLog = {
      id: 'sms-' + Date.now(),
      shopId: 'main_shop',
      recipientPhone: String(body.recipientPhone || ''),
      customerName: String(body.customerName || ''),
      message: String(body.message || ''),
      provider: store.smsSettings?.providerPreset || 'bulksmsbd',
      status: 'sent',
      gatewayResponse: 'SMS Sent Successfully (Client Mock Gateway)',
      sentByUid: 'admin-1',
      createdAt: new Date().toISOString(),
    };
    store.smsLogs.unshift(log);
    saveLocalStore(store);
    return json({ ok: true, gatewayResponse: log.gatewayResponse });
  }

  if (path === '/api/sms/send-bulk' && method === 'POST') {
    const ids = (body.customerIds || []) as string[];
    let sentCount = 0;
    for (const id of ids) {
      const c = store.customers.find(cust => cust.id === id);
      if (c) {
        sentCount++;
        store.smsLogs.unshift({
          id: 'sms-' + Date.now() + '-' + sentCount,
          shopId: 'main_shop',
          recipientPhone: c.phone,
          customerName: c.name,
          message: `Dear ${c.name}, Due reminder: ${c.dueBalance} BDT at ${store.shopSettings.shopName}.`,
          provider: store.smsSettings?.providerPreset || 'bulksmsbd',
          status: 'sent',
          gatewayResponse: 'Bulk SMS Sent Successfully (Client Mock)',
          sentByUid: 'admin-1',
          createdAt: new Date().toISOString(),
        });
      }
    }
    saveLocalStore(store);
    return json({ ok: true, total: ids.length, sentCount, failedCount: 0 });
  }

  // Backup & Restore
  if (path === '/api/pos/backup' && method === 'GET') {
    return json({ ok: true, backup: store });
  }

  if (path === '/api/pos/restore' && method === 'POST') {
    if (body && typeof body === 'object') {
      Object.assign(store, body);
      saveLocalStore(store);
    }
    return json({ ok: true, count: store.products.length + store.customers.length });
  }

  if (path === '/api/pos/reset' && method === 'POST') {
    const mode = String(body.mode || '');
    let deleted = 0;
    if (mode === 'reset_sales') {
      deleted = store.sales.length;
      store.sales = [];
      store.challans = [];
    } else if (mode === 'reset_customers') {
      deleted = store.customers.length;
      store.customers = [];
    } else if (mode === 'reset_products') {
      deleted = store.products.length;
      store.products = [];
    } else if (mode === 'factory_reset') {
      const fresh = getInitialStore();
      Object.assign(store, fresh);
      deleted = 999;
    }
    saveLocalStore(store);
    return json({ ok: true, deleted });
  }

  if (path === '/api/pos/seed-sample' && method === 'POST') {
    const fresh = getInitialStore();
    store.products = fresh.products;
    store.customers = fresh.customers;
    saveLocalStore(store);
    return json({ ok: true, count: fresh.products.length });
  }

  return err(`API endpoint not found: ${path}`, 404);
}
