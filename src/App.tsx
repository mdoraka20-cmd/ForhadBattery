import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BatteryCharging,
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
import { ErrorBoundary } from './components/ErrorBoundary';
import { PosTerminal } from './components/PosTerminal';
import { SalesAccounting } from './components/SalesAccounting';
import { StockManagement } from './components/StockManagement';
import { apiRequest } from './lib/apiClient';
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

interface PosStateResponse {
  ok: boolean;
  user: AppUser;
  products: BatteryProduct[];
  customers: Customer[];
  sales: SaleInvoice[];
  challans: DeliveryChallan[];
  shopSettings: ShopSettings;
  smsEnabled: boolean;
  autoSendOnSale: boolean;
  smsSettings: SmsSettings | null;
  smsLogs: SmsLog[];
  auditLogs: AdminAuditLog[];
  users: AppUser[];
}

function PosWorkspace({
  session,
  onSignOut,
}: {
  session: AuthSession;
  onSignOut: () => void;
}) {
  const [liveUser, setLiveUser] = useState<AppUser>(session.user);
  const [activeTab, setActiveTab] = useState<ActiveTab>(
    session.user.role === 'admin'
      ? 'pos'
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

  const refreshState = useCallback(async () => {
    try {
      const data = await apiRequest<PosStateResponse>('/api/pos/state', {
        token: session.token,
      });
      if (data?.user) setLiveUser(data.user);
      if (data?.products) setProducts(data.products);
      if (data?.customers) setCustomers(data.customers);
      if (data?.sales) setSales(data.sales);
      if (data?.challans) setChallans(data.challans);
      if (data?.shopSettings) setShopSettings(data.shopSettings);
      setSmsEnabled(Boolean(data?.smsEnabled));
      setSmsSettings(data?.smsSettings ?? null);
      if (data?.smsLogs) setSmsLogs(data.smsLogs);
      if (data?.auditLogs) setAuditLogs(data.auditLogs);
      if (data?.users) setUsers(data.users);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('সেশন শেষ') || msg.includes('অ্যাকাউন্টটি নিষ্ক্রিয়')) {
        onSignOut();
      }
    }
  }, [session.token, onSignOut]);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  // Real-time synchronization:
  // 1. Storage events for multi-tab synchronization in static cPanel deployment
  // 2. Network SSE ONLY when running full-stack dev server (never in static mock mode)
  useEffect(() => {
    function handleStorageChange(e: StorageEvent) {
      if (e.key === 'voltgrid_pos_store_v2') {
        void refreshState();
      }
    }
    window.addEventListener('storage', handleStorageChange);

    // If running in static cPanel mode with mock static token, do NOT attempt network fetch to /api/events!
    // Apache mod_security on cPanel returns 403 on non-existent endpoints which causes unwanted logouts.
    if (session.token.startsWith('mock-static-token-')) {
      return () => {
        window.removeEventListener('storage', handleStorageChange);
      };
    }

    let closed = false;
    let controller = new AbortController();
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    async function connectSse() {
      if (closed) return;
      controller = new AbortController();
      try {
        const res = await fetch('/api/events', {
          headers: { Authorization: `Bearer ${session.token}` },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          // Do NOT call onSignOut() on SSE stream failure! Network drops should never log user out.
          return;
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!closed) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            try {
              const evt = JSON.parse(line.slice(5).trim()) as { type?: string };
              if (evt.type === 'sync') {
                void refreshState();
              }
            } catch {
              // ignore heartbeat/malformed chunk
            }
          }
        }
      } catch {
        // Reconnect on transient drop unless unmounted
      }
      if (!closed) {
        reconnectTimer = setTimeout(() => {
          void connectSse();
        }, 5000);
      }
    }

    void connectSse();

    return () => {
      closed = true;
      window.removeEventListener('storage', handleStorageChange);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      controller.abort();
    };
  }, [session.token, refreshState]);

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
      <aside className="hidden md:flex md:w-64 md:flex-col bg-slate-900 text-white shrink-0">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-800">
          <BatteryCharging className="w-5 h-5 text-amber-400 shrink-0" />
          <span className="font-display font-bold text-base tracking-tight truncate">
            {shopSettings.shopName}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.suffix && (
                  <span
                    className={`font-mono text-xs ${
                      active ? 'text-amber-700 font-bold' : 'text-amber-400'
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
          <div className="text-xs">
            <div className="font-semibold text-white truncate">{liveUser.name}</div>
            <div className="font-mono text-[11px] text-slate-400 truncate">
              {liveUser.role === 'admin' ? 'Admin' : 'Staff'} · @{liveUser.username}
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-slate-800 text-slate-200 rounded-lg hover:bg-slate-700 transition-colors cursor-pointer"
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
          <aside className="relative w-72 max-w-[85vw] bg-slate-900 text-white flex flex-col h-full z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <BatteryCharging className="w-4 h-4 text-amber-400 shrink-0" />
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
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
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
                    className={`w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-medium rounded-lg ${
                      active ? 'bg-white text-slate-900' : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-3">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.suffix && <span className="font-mono text-xs">{item.suffix}</span>}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800 space-y-3">
              <div className="text-xs">
                <div className="font-semibold text-white truncate">{liveUser.name}</div>
                <div className="font-mono text-[11px] text-slate-400 truncate">
                  {liveUser.role === 'admin' ? 'Admin' : 'Staff'} · @{liveUser.username}
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-slate-800 text-slate-200 rounded-lg"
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
        <header className="h-14 sm:h-16 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-3 sm:gap-6 shrink-0 no-print">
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

          <div className="hidden lg:flex items-center gap-3 text-xs text-slate-500 whitespace-nowrap shrink-0">
            <span>রিয়েল-টাইম সিংক</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{pendingChallanCount} পেন্ডিং চালান</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{sales.length} ইনভয়েস</span>
          </div>

          <div className="shrink-0 flex items-center gap-2">
            {hasPerm('challan') && (
              <button
                type="button"
                onClick={() => setActiveTab('challan')}
                className="hidden sm:inline-flex px-3 py-2 border border-slate-200 bg-white text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                পেন্ডিং চালান ({pendingChallanCount})
              </button>
            )}
            {hasPerm('pos') && (
              <button
                type="button"
                onClick={() => setActiveTab('pos')}
                className="px-3.5 sm:px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                নতুন বিল
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-6 pb-20 md:pb-6 max-w-[1440px] w-full mx-auto min-w-0">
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
              item.id === 'pos'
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
                  active ? 'text-slate-900 font-semibold' : 'text-slate-500'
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
