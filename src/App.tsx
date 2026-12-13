import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { AuthGate } from './components/AuthGate';
import { ChallanManagement } from './components/ChallanManagement';
import { CustomerDatabase } from './components/CustomerDatabase';
import { DashboardOverview } from './components/DashboardOverview';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PosTerminal } from './components/PosTerminal';
import { SalesAccounting } from './components/SalesAccounting';
import { ShopLogo } from './components/ShopLogo';
import { StockManagement } from './components/StockManagement';
import {
  mapAuditLogDoc,
  mapChallanDoc,
  mapCustomerDoc,
  mapPosUserDoc,
  mapProductDoc,
  mapSaleDoc,
  mapShopSettingsDoc,
  mapSmsLogDoc,
  mapSmsSettingsDoc,
  setSessionUser,
} from './lib/apiClient';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import type {
  ActiveTab,
  AdminAuditLog,
  AppPermission,
  AppUser,
  AuthSession,
  BatteryProduct,
  Customer,
  DeliveryChallan,
  SaleInvoice,
  ShopSettings,
  SmsLog,
  SmsSettings,
} from './lib/types';
import { SHOP_ID } from './lib/validation';

const DEFAULT_SHOP: ShopSettings = {
  id: 'default',
  shopId: SHOP_ID,
  shopName: 'VoltGrid Battery House',
  phone: '01700-000000',
  address: 'ঢাকা, বাংলাদেশ',
  receiptFooter: 'ওয়ারেন্টি ক্লেইমের জন্য মূল ইনভয়েস ও ওয়ারেন্টি কার্ড সংরক্ষণ করুন।',
  currencySymbol: '৳',
  updatedBy: 'system',
};

function PosWorkspace({
  session,
  onSignOut,
}: {
  session: AuthSession;
  onSignOut: () => void;
}) {
  const [liveUser, setLiveUser] = useState<AppUser>(session.user);
  const [activeTab, setActiveTab] = useState<ActiveTab>(
    session.user.role === 'admin' || session.user.permissions.includes('dashboard')
      ? 'dashboard'
      : session.user.permissions[0] || 'pos'
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [products, setProducts] = useState<BatteryProduct[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<SaleInvoice[]>([]);
  const [challans, setChallans] = useState<DeliveryChallan[]>([]);
  const [shopSettings, setShopSettings] = useState<ShopSettings>(DEFAULT_SHOP);
  const [smsEnabled, setSmsEnabled] = useState(false);
  const [smsSettings, setSmsSettings] = useState<SmsSettings | null>(null);
  const [smsLogs, setSmsLogs] = useState<SmsLog[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);

  const effectiveSession = useMemo<AuthSession>(
    () => ({ token: session.token, user: liveUser }),
    [session.token, liveUser]
  );

  const hasPerm = useCallback(
    (perm: AppPermission) =>
      liveUser.role === 'admin' || liveUser.permissions.includes(perm),
    [liveUser]
  );

  const isPosAdmin = liveUser.role === 'admin';

  // OnSnapshot handles live multi-device updates automatically; keep no-op callback for child components
  const refreshState = useCallback(async () => {
    // Firestore onSnapshot listeners update state in real-time across all devices
  }, []);

  const activeUserId = session.user.id;

  // Real-time Firestore onSnapshot listeners for shared POS collections
  useEffect(() => {
    if (!activeUserId) return;

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), where('shopId', '==', SHOP_ID), limit(500)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapProductDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setProducts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'products')
    );

    const unsubCustomers = onSnapshot(
      query(collection(db, 'customers'), where('shopId', '==', SHOP_ID), limit(500)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapCustomerDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setCustomers(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
    );

    const unsubSales = onSnapshot(
      query(collection(db, 'sales'), where('shopId', '==', SHOP_ID), limit(500)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapSaleDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => (b.createdAt || b.saleDate || '').localeCompare(a.createdAt || a.saleDate || ''));
        setSales(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'sales')
    );

    const unsubChallans = onSnapshot(
      query(collection(db, 'challans'), where('shopId', '==', SHOP_ID), limit(500)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapChallanDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => (b.deliveredAt || '').localeCompare(a.deliveredAt || ''));
        setChallans(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'challans')
    );

    const unsubShop = onSnapshot(
      query(collection(db, 'shop_settings'), where('shopId', '==', SHOP_ID), limit(5)),
      (snap) => {
        if (!snap.empty) {
          const d = snap.docs[0];
          setShopSettings(mapShopSettingsDoc(d.id, d.data() as Record<string, unknown>));
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'shop_settings')
    );

    const unsubPosUsers = onSnapshot(
      query(collection(db, 'pos_users'), where('shopId', '==', SHOP_ID), limit(100)),
      (snap) => {
        const list: AppUser[] = snap.docs.map((d) => {
          const u = mapPosUserDoc(d.id, d.data() as Record<string, unknown>);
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
        });
        setUsers(list);

        const currentMatch = list.find((u) => u.id === session.user.id);
        if (currentMatch) {
          if (!currentMatch.active) {
            setSessionUser(null);
            onSignOut();
          } else {
            setLiveUser(currentMatch);
            if (localStorage.getItem('voltgrid_pos_session_v3')) {
              setSessionUser(currentMatch);
            }
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'pos_users')
    );

    const unsubSmsLogs = onSnapshot(
      query(collection(db, 'sms_logs'), where('shopId', '==', SHOP_ID), limit(200)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapSmsLogDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setSmsLogs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'sms_logs')
    );

    return () => {
      unsubProducts();
      unsubCustomers();
      unsubSales();
      unsubChallans();
      unsubShop();
      unsubPosUsers();
      unsubSmsLogs();
    };
  }, [activeUserId, session.user.id, onSignOut]);

  // Admin-only real-time listeners (SMS API keys & Audit logs)
  useEffect(() => {
    if (!activeUserId || !isPosAdmin) return;

    const unsubSmsSettings = onSnapshot(
      query(collection(db, 'sms_settings'), where('shopId', '==', SHOP_ID), limit(5)),
      (snap) => {
        if (!snap.empty) {
          const d = snap.docs[0];
          const cfg = mapSmsSettingsDoc(d.id, d.data() as Record<string, unknown>);
          setSmsSettings(cfg);
          setSmsEnabled(cfg.enabled);
        } else {
          setSmsSettings(null);
          setSmsEnabled(false);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'sms_settings')
    );

    const unsubAudit = onSnapshot(
      query(collection(db, 'admin_audit_logs'), where('shopId', '==', SHOP_ID), limit(200)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapAuditLogDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setAuditLogs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'admin_audit_logs')
    );

    return () => {
      unsubSmsSettings();
      unsubAudit();
    };
  }, [activeUserId, isPosAdmin]);

  const pendingChallanCount = useMemo(
    () =>
      sales.filter(
        (s) => !s.sendLocked || (s.challanStatus || 'pending') !== 'delivered'
      ).length,
    [sales]
  );

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof ShoppingCart;
    suffix?: string;
  }> = [
    { id: 'dashboard', label: 'ড্যাশবোর্ড', icon: LayoutDashboard },
    { id: 'pos', label: 'POS বিলিং', icon: ShoppingCart },
    {
      id: 'challan',
      label: 'চালান ও ডেলিভারি',
      icon: Truck,
      suffix: pendingChallanCount > 0 ? `(${pendingChallanCount})` : undefined,
    },
    { id: 'stock', label: 'স্টক ও প্রোডাক্ট লিস্ট', icon: Package },
    { id: 'sales', label: 'ইনভয়েস ও বিক্রি রিপোর্ট', icon: Receipt },
    { id: 'customers', label: 'কাস্টমার ও ডিউ লিস্ট', icon: Users },
    { id: 'admin', label: 'এডমিন প্যানেল', icon: Settings },
  ];

  const visibleNav = navItems.filter((item) => hasPerm(item.id));

  useEffect(() => {
    if (visibleNav.length > 0 && !visibleNav.some((item) => item.id === activeTab)) {
      setActiveTab(visibleNav[0].id);
    }
  }, [visibleNav, activeTab]);

  const activeLabel = visibleNav.find((n) => n.id === activeTab)?.label || 'POS';

  return (
    <div className="min-h-screen bg-slate-50 flex overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col bg-slate-950 text-white shrink-0 border-r border-slate-800/80">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-800/90">
          <ShopLogo shop={shopSettings} size="xs" />
          <span className="font-display font-bold text-base tracking-tight truncate text-white">
            {shopSettings.shopName}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1.5">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-md shadow-blue-950/50'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-3">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </span>
                {item.suffix && (
                  <span
                    className={`font-mono text-xs font-bold px-1.5 py-0.5 rounded-md ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-amber-400/15 text-amber-300'
                    }`}
                  >
                    {item.suffix}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/90 space-y-3">
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-2.5 text-xs">
            <div className="font-semibold text-white truncate">{liveUser.name}</div>
            <div className="font-mono text-[11px] text-cyan-300/90 truncate mt-0.5">
              {liveUser.role === 'admin' ? 'Admin' : 'Staff'} · @{liveUser.username}
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold bg-slate-800/90 hover:bg-rose-600/90 text-slate-200 hover:text-white border border-slate-700/70 hover:border-rose-500 rounded-xl transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>লগআউট</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-slate-950 text-white flex flex-col h-full z-10 border-r border-slate-800">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <ShopLogo shop={shopSettings} size="xs" />
                <span className="font-display font-bold text-sm truncate">
                  {shopSettings.shopName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-white"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-semibold rounded-xl transition-all ${
                      active
                        ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-md'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-3">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.suffix && (
                      <span
                        className={`font-mono text-xs font-bold ${
                          active ? 'text-white' : 'text-amber-300'
                        }`}
                      >
                        {item.suffix}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800 space-y-3">
              <div className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs">
                <div className="font-semibold text-white truncate">{liveUser.name}</div>
                <div className="font-mono text-[11px] text-cyan-300 truncate">
                  {liveUser.role === 'admin' ? 'Admin' : 'Staff'} · @{liveUser.username}
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white rounded-xl transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>লগআউট</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 sm:h-16 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-3 sm:gap-6 shrink-0 no-print shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate whitespace-nowrap">
              {activeLabel}
            </h1>
          </div>

          <div className="hidden lg:flex items-center gap-2 text-xs whitespace-nowrap shrink-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>রিয়েল-টাইম সিংক</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-mono font-semibold tabular-nums">
              {pendingChallanCount} পেন্ডিং চালান
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-50 border border-sky-200 text-sky-800 font-mono font-semibold tabular-nums">
              {sales.length} ইনভয়েস
            </span>
          </div>

          <div className="shrink-0 flex items-center gap-2">
            {hasPerm('challan') && (
              <button
                type="button"
                onClick={() => setActiveTab('challan')}
                className="hidden sm:inline-flex px-3.5 py-2 bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                পেন্ডিং চালান ({pendingChallanCount})
              </button>
            )}
            {hasPerm('pos') && (
              <button
                type="button"
                onClick={() => setActiveTab('pos')}
                className="px-3.5 sm:px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                নতুন বিল
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-6 pb-20 md:pb-6 max-w-[1440px] w-full mx-auto min-w-0">
          {activeTab === 'dashboard' && hasPerm('dashboard') && (
            <DashboardOverview
              user={liveUser}
              products={products}
              customers={customers}
              sales={sales}
              challans={challans}
              shopSettings={shopSettings}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}
          {activeTab === 'pos' && hasPerm('pos') && (
            <PosTerminal
              session={effectiveSession}
              products={products}
              customers={customers}
              shopSettings={shopSettings}
              smsEnabled={smsEnabled}
              onRefresh={refreshState}
            />
          )}
          {activeTab === 'challan' && hasPerm('challan') && (
            <ChallanManagement
              session={effectiveSession}
              sales={sales}
              challans={challans}
              products={products}
              shopSettings={shopSettings}
              onRefresh={refreshState}
            />
          )}
          {activeTab === 'stock' && hasPerm('stock') && (
            <StockManagement
              session={effectiveSession}
              products={products}
              currencySymbol={shopSettings.currencySymbol || '৳'}
              onRefresh={refreshState}
            />
          )}
          {activeTab === 'sales' && hasPerm('sales') && (
            <SalesAccounting
              session={effectiveSession}
              sales={sales}
              customers={customers}
              products={products}
              shopSettings={shopSettings}
              onRefresh={refreshState}
            />
          )}
          {activeTab === 'customers' && hasPerm('customers') && (
            <CustomerDatabase
              session={effectiveSession}
              customers={customers}
              sales={sales}
              shopSettings={shopSettings}
              smsEnabled={smsEnabled}
              onRefresh={refreshState}
            />
          )}
          {activeTab === 'admin' && hasPerm('admin') && (
            <AdminPanel
              session={effectiveSession}
              products={products}
              customers={customers}
              sales={sales}
              shopSettings={shopSettings}
              smsSettings={smsSettings}
              smsLogs={smsLogs}
              auditLogs={auditLogs}
              users={users}
              onRefresh={refreshState}
            />
          )}
        </main>
      </div>

      {/* Fixed Mobile Bottom Navigation Bar */}
      <nav
        aria-label="মোবাইল ন্যাভিগেশন"
        className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 md:hidden pb-safe no-print"
      >
        <div
          className="grid h-14 items-center"
          style={{
            gridTemplateColumns: `repeat(${Math.min(4, visibleNav.length) + 1}, minmax(0, 1fr))`,
          }}
        >
          {visibleNav.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const shortLabel =
              item.id === 'dashboard'
                ? 'ড্যাশবোর্ড'
                : item.id === 'pos'
                  ? 'POS'
                  : item.id === 'challan'
                    ? 'চালান'
                    : item.id === 'stock'
                      ? 'স্টক'
                      : item.id === 'sales'
                        ? 'ইনভয়েস'
                        : item.id === 'customers'
                          ? 'কাস্টমার'
                          : 'এডমিন';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative h-full flex flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                  active ? 'text-blue-600 font-bold' : 'text-slate-500'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {item.id === 'challan' && pendingChallanCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-mono font-bold flex items-center justify-center">
                      {pendingChallanCount}
                    </span>
                  )}
                </div>
                <span className="text-[10px] leading-none truncate max-w-full">{shortLabel}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="h-full flex flex-col items-center justify-center gap-0.5 px-1 text-slate-600"
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10px] leading-none">মেনু</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthGate>
        {(session, handleSignOut) => (
          <PosWorkspace session={session} onSignOut={handleSignOut} />
        )}
      </AuthGate>
    </ErrorBoundary>
  );
}
