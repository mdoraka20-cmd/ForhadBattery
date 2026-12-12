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
      setLiveUser(data.user);
      setProducts(data.products || []);
      setCustomers(data.customers || []);
      setSales(data.sales || []);
      setChallans(data.challans || []);
      if (data.shopSettings) setShopSettings(data.shopSettings);
      setSmsEnabled(Boolean(data.smsEnabled));
      setSmsSettings(data.smsSettings ?? null);
      setSmsLogs(data.smsLogs || []);
      setAuditLogs(data.auditLogs || []);
      setUsers(data.users || []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('সেশন') || msg.includes('লগিন') || msg.includes('নিষ্ক্রিয়')) {
        onSignOut();
      }
    }
  }, [session.token, onSignOut]);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  // Real-time SSE sync over authenticated fetch stream
  useEffect(() => {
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
          if (res.status === 401 || res.status === 403) {
            onSignOut();
            return;
          }
          throw new Error(`SSE HTTP ${res.status}`);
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
        }, 3000);
      }
    }

    void connectSse();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      controller.abort();
    };
  }, [session.token, refreshState, onSignOut]);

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
    <div className="min-h-screen bg-slate-50 flex">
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
          <aside className="relative w-64 bg-slate-900 text-white flex flex-col h-full z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <span className="font-display font-bold text-base truncate">
                {shopSettings.shopName}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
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
                    className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-medium rounded-lg ${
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
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={onSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-slate-800 text-slate-200 rounded-lg"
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
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-lg font-bold text-slate-900 truncate whitespace-nowrap">
              {activeLabel}
            </h1>
          </div>

          <div className="hidden sm:flex items-center gap-3 text-xs text-slate-500 whitespace-nowrap shrink-0">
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
                className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                নতুন বিল
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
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
