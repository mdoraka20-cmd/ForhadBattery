import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  BatteryCharging,
  ChevronRight,
  Package,
  Plus,
  Printer,
  Receipt,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react';
import type {
  ActiveTab,
  AppPermission,
  AppUser,
  BatteryCategory,
  BatteryProduct,
  Customer,
  DeliveryChallan,
  SaleInvoice,
  ShopSettings,
} from '../lib/types';
import { CATEGORY_LABELS, formatCurrency } from '../lib/validation';
import { ReceiptModal, ReceiptSeal } from './ReceiptModal';

interface DashboardOverviewProps {
  user: AppUser;
  products: BatteryProduct[];
  customers: Customer[];
  sales: SaleInvoice[];
  challans: DeliveryChallan[];
  shopSettings: ShopSettings;
  onNavigate: (tab: ActiveTab) => void;
}

type ChartRange = '6m' | '30d' | '7d';
type InvoiceFilter = 'all' | 'paid' | 'due' | 'pending_challan';

const BANGLA_MONTHS = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];

function parseSaleDateMs(sale: SaleInvoice): number {
  const raw = sale.createdAt || sale.saleDate;
  if (!raw) return 0;
  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T');
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : 0;
}

function formatCompactMoney(val: number): string {
  if (val >= 100000) return `${(val / 1000).toFixed(0)}k`;
  if (val >= 1000) return `${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k`;
  return String(Math.round(val));
}

function calcPctDelta(current: number, previous: number): { pct: number; hasBaseline: boolean } {
  if (previous <= 0) {
    return { pct: 0, hasBaseline: false };
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  return { pct, hasBaseline: true };
}

export function DashboardOverview({
  user,
  products,
  customers,
  sales,
  challans,
  shopSettings,
  onNavigate,
}: DashboardOverviewProps) {
  const cur = shopSettings.currencySymbol || '৳';
  const [chartRange, setChartRange] = useState<ChartRange>('6m');
  const [invoiceFilter, setInvoiceFilter] = useState<InvoiceFilter>('all');
  const [hoveredBucketIdx, setHoveredBucketIdx] = useState<number | null>(null);
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);
  const [previewSale, setPreviewSale] = useState<SaleInvoice | null>(null);

  const canSee = (perm: AppPermission) =>
    user.role === 'admin' || user.permissions.includes(perm);
  const canViewProfit = canSee('sales');

  const kpis = useMemo(() => {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const currentStart = now - 30 * dayMs;
    const prevStart = now - 60 * dayMs;

    let totalSales = 0;
    let totalProfit = 0;
    let totalPaid = 0;
    let totalDue = 0;

    let curSales = 0;
    let prevSales = 0;
    let curProfit = 0;
    let prevProfit = 0;
    let curPaid = 0;
    let prevPaid = 0;
    let curDue = 0;
    let prevDue = 0;
    let recentCount = 0;

    for (const s of sales) {
      totalSales += Number(s.total || 0);
      totalProfit += Number(s.profit || 0);
      totalPaid += Number(s.paidAmount || 0);
      totalDue += Number(s.dueAmount || 0);

      const ms = parseSaleDateMs(s);
      if (ms >= currentStart) {
        recentCount += 1;
        curSales += Number(s.total || 0);
        curProfit += Number(s.profit || 0);
        curPaid += Number(s.paidAmount || 0);
        curDue += Number(s.dueAmount || 0);
      } else if (ms >= prevStart && ms < currentStart) {
        prevSales += Number(s.total || 0);
        prevProfit += Number(s.profit || 0);
        prevPaid += Number(s.paidAmount || 0);
        prevDue += Number(s.dueAmount || 0);
      }
    }

    const totalStockUnits = products.reduce((sum, p) => sum + Number(p.stock || 0), 0);
    const totalStockValue = products.reduce(
      (sum, p) => sum + Number(p.stock || 0) * Number(p.purchasePrice || 0),
      0
    );
    const pendingChallans = sales.filter(
      (s) => !s.sendLocked || (s.challanStatus || 'pending') !== 'delivered'
    ).length;

    return {
      totalSales,
      totalProfit,
      totalPaid,
      totalDue,
      recentCount,
      salesDelta: calcPctDelta(curSales, prevSales),
      profitDelta: calcPctDelta(curProfit, prevProfit),
      paidDelta: calcPctDelta(curPaid, prevPaid),
      dueDelta: calcPctDelta(curDue, prevDue),
      totalStockUnits,
      totalStockValue,
      pendingChallans,
      collectionRate: totalSales > 0 ? Math.round((totalPaid / totalSales) * 100) : 0,
    };
  }, [sales, products]);

  const chartBuckets = useMemo(() => {
    const now = new Date();
    const buckets: Array<{
      key: string;
      label: string;
      sales: number;
      secondary: number;
      count: number;
    }> = [];

    if (chartRange === '6m') {
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        buckets.push({
          key,
          label: BANGLA_MONTHS[d.getMonth()],
          sales: 0,
          secondary: 0,
          count: 0,
        });
      }
      for (const s of sales) {
        const ms = parseSaleDateMs(s);
        if (!ms) continue;
        const d = new Date(ms);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const bucket = buckets.find((b) => b.key === key);
        if (bucket) {
          bucket.sales += Number(s.total || 0);
          bucket.secondary += canViewProfit
            ? Math.max(0, Number(s.profit || 0))
            : Number(s.paidAmount || 0);
          bucket.count += 1;
        }
      }
    } else if (chartRange === '7d') {
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        buckets.push({
          key,
          label: `${d.getDate()}/${d.getMonth() + 1}`,
          sales: 0,
          secondary: 0,
          count: 0,
        });
      }
      for (const s of sales) {
        const ms = parseSaleDateMs(s);
        if (!ms) continue;
        const d = new Date(ms);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const bucket = buckets.find((b) => b.key === key);
        if (bucket) {
          bucket.sales += Number(s.total || 0);
          bucket.secondary += canViewProfit
            ? Math.max(0, Number(s.profit || 0))
            : Number(s.paidAmount || 0);
          bucket.count += 1;
        }
      }
    } else {
      // 30d grouped into 6 blocks of 5 days each
      for (let i = 5; i >= 0; i--) {
        const endD = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i * 5);
        const startD = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i * 5 - 4);
        buckets.push({
          key: String(i),
          label: `${startD.getDate()}-${endD.getDate()}/${endD.getMonth() + 1}`,
          sales: 0,
          secondary: 0,
          count: 0,
        });
      }
      const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const dayMs = 24 * 60 * 60 * 1000;
      for (const s of sales) {
        const ms = parseSaleDateMs(s);
        if (!ms) continue;
        const diffDays = Math.floor((todayMidnight + dayMs - 1 - ms) / dayMs);
        if (diffDays >= 0 && diffDays < 30) {
          const idxFromEnd = Math.floor(diffDays / 5);
          const targetIdx = 5 - idxFromEnd;
          if (buckets[targetIdx]) {
            buckets[targetIdx].sales += Number(s.total || 0);
            buckets[targetIdx].secondary += canViewProfit
              ? Math.max(0, Number(s.profit || 0))
              : Number(s.paidAmount || 0);
            buckets[targetIdx].count += 1;
          }
        }
      }
    }

    const rawMax = Math.max(
      1000,
      ...buckets.map((b) => Math.max(b.sales, b.secondary))
    );
    // Nice ceiling multiple
    const step =
      rawMax <= 5000
        ? 1000
        : rawMax <= 25000
          ? 5000
          : rawMax <= 100000
            ? 20000
            : Math.ceil(rawMax / 5 / 10000) * 10000;
    const axisMax = Math.ceil(rawMax / step) * step;

    return { buckets, axisMax };
  }, [sales, chartRange, canViewProfit]);

  const categoryDonut = useMemo(() => {
    const colorMap: Record<BatteryCategory, { color: string; short: string }> = {
      ips: { color: '#84cc16', short: 'আইপিএস' },
      automotive: { color: '#fb7185', short: 'গাড়ি' },
      solar: { color: '#8b5cf6', short: 'সোলার' },
      motorcycle: { color: '#06b6d4', short: 'বাইক' },
      ups: { color: '#f59e0b', short: 'ইউপিএস' },
    };

    const counts: Record<BatteryCategory, number> = {
      ips: 0,
      automotive: 0,
      solar: 0,
      motorcycle: 0,
      ups: 0,
    };

    // Prefer sold qty if sales exist; otherwise stock count by category
    const prodById = new Map(products.map((p) => [p.id, p]));
    let usedSales = false;
    for (const s of sales) {
      for (const it of s.items) {
        const prod = prodById.get(it.productId);
        if (prod) {
          counts[prod.category] = (counts[prod.category] || 0) + Number(it.qty || 1);
          usedSales = true;
        }
      }
    }
    if (!usedSales) {
      for (const p of products) {
        counts[p.category] = (counts[p.category] || 0) + Math.max(1, Number(p.stock || 0));
      }
    }

    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const items = (Object.keys(counts) as BatteryCategory[])
      .map((cat) => ({
        category: cat,
        label: colorMap[cat].short,
        fullLabel: CATEGORY_LABELS[cat] || cat,
        color: colorMap[cat].color,
        value: counts[cat],
        pct: total > 0 ? Math.round((counts[cat] / total) * 100) : 0,
      }))
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value);

    return { items, total, usedSales };
  }, [products, sales]);

  const recentInvoices = useMemo(() => {
    return sales
      .filter((s) => {
        if (invoiceFilter === 'paid') return s.dueAmount <= 0;
        if (invoiceFilter === 'due') return s.dueAmount > 0;
        if (invoiceFilter === 'pending_challan') {
          return !s.sendLocked || (s.challanStatus || 'pending') !== 'delivered';
        }
        return true;
      })
      .slice(0, 6);
  }, [sales, invoiceFilter]);

  const stockAlerts = useMemo(() => {
    return [...products]
      .sort((a, b) => {
        const aRatio = a.stock - a.minStockAlert;
        const bRatio = b.stock - b.minStockAlert;
        return aRatio - bRatio;
      })
      .slice(0, 5);
  }, [products]);

  const lowStockCount = useMemo(
    () => products.filter((p) => p.stock <= p.minStockAlert).length,
    [products]
  );

  // Compute SVG donut arc dasharrays
  const donutSegments = useMemo(() => {
    const r = 58;
    const circ = 2 * Math.PI * r;
    let acc = 0;
    return categoryDonut.items.map((item) => {
      const len = categoryDonut.total > 0 ? (item.value / categoryDonut.total) * circ : 0;
      const seg = {
        ...item,
        dashArray: `${Math.max(0, len - 3)} ${circ}`,
        dashOffset: -acc,
      };
      acc += len;
      return seg;
    });
  }, [categoryDonut]);

  const activeDonutItem = useMemo(() => {
    if (hoveredCat) {
      return categoryDonut.items.find((x) => x.category === hoveredCat) || categoryDonut.items[0];
    }
    return categoryDonut.items[0];
  }, [categoryDonut, hoveredCat]);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Top Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            ড্যাশবোর্ড ওভারভিউ
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {shopSettings.shopName} · {products.length}টি মডেল · {customers.length} জন কাস্টমার · {challans.length}টি ডেলিভারি চালান
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canSee('challan') && (
            <button
              type="button"
              onClick={() => onNavigate('challan')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Truck className="w-3.5 h-3.5 text-amber-600" />
              <span>পেন্ডিং চালান ({kpis.pendingChallans})</span>
            </button>
          )}
          {canSee('pos') && (
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>নতুন বিল করুন</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 KPI Cards (Single-Elevation, Clean Tabular Figures) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Total Sales */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-violet-100 text-violet-600 flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              {sales.length} ইনভয়েস
            </span>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">মোট বিক্রি (Total Sales)</div>
            <div className="font-mono tabular-nums text-2xl font-extrabold text-slate-900 mt-1">
              {formatCurrency(kpis.totalSales, cur)}
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            {kpis.salesDelta.hasBaseline ? (
              <>
                <span
                  className={`inline-flex items-center gap-0.5 font-mono font-semibold ${
                    kpis.salesDelta.pct >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {kpis.salesDelta.pct >= 0 ? (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5" />
                  )}
                  {Math.abs(kpis.salesDelta.pct)}%
                </span>
                <span className="text-slate-500">গত ৩০ দিনের তুলনায়</span>
              </>
            ) : (
              <span className="text-slate-500">গত ৩০ দিনে {kpis.recentCount}টি বিল হয়েছে</span>
            )}
          </div>
        </div>

        {/* Card 2: Total Profit (or Stock Value if Profit restricted) */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              {canViewProfit ? 'নেট মার্জিন' : 'ইনভেন্টরি'}
            </span>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">
              {canViewProfit ? 'মোট লাভ (Total Profit)' : 'মোট স্টক পিস'}
            </div>
            <div className="font-mono tabular-nums text-2xl font-extrabold text-slate-900 mt-1">
              {canViewProfit
                ? formatCurrency(kpis.totalProfit, cur)
                : `${kpis.totalStockUnits} পিস`}
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            {canViewProfit ? (
              kpis.profitDelta.hasBaseline ? (
                <>
                  <span
                    className={`inline-flex items-center gap-0.5 font-mono font-semibold ${
                      kpis.profitDelta.pct >= 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {kpis.profitDelta.pct >= 0 ? (
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowDownRight className="w-3.5 h-3.5" />
                    )}
                    {Math.abs(kpis.profitDelta.pct)}%
                  </span>
                  <span className="text-slate-500">গত ৩০ দিনের তুলনায়</span>
                </>
              ) : (
                <span className="text-slate-500">
                  গড় লাভ:{' '}
                  <span className="font-mono font-semibold text-slate-700">
                    {kpis.totalSales > 0
                      ? `${Math.round((kpis.totalProfit / kpis.totalSales) * 100)}%`
                      : '0%'}
                  </span>
                </span>
              )
            ) : (
              <span className="text-slate-500">{products.length}টি ব্যাটারি মডেল সক্রিয়</span>
            )}
          </div>
        </div>

        {/* Card 3: Payment Received */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-mono text-emerald-700 font-semibold">
              {kpis.collectionRate}% আদায়
            </span>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">মোট জমা (Payment Received)</div>
            <div className="font-mono tabular-nums text-2xl font-extrabold text-slate-900 mt-1">
              {formatCurrency(kpis.totalPaid, cur)}
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            {kpis.paidDelta.hasBaseline ? (
              <>
                <span
                  className={`inline-flex items-center gap-0.5 font-mono font-semibold ${
                    kpis.paidDelta.pct >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {kpis.paidDelta.pct >= 0 ? (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5" />
                  )}
                  {Math.abs(kpis.paidDelta.pct)}%
                </span>
                <span className="text-slate-500">গত ৩০ দিনের তুলনায়</span>
              </>
            ) : (
              <span className="text-slate-500">নগদ, বিকাশ, নগদ ও ব্যাংক জমা</span>
            )}
          </div>
        </div>

        {/* Card 4: Total Due & Stock Value */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-lime-100 text-lime-700 flex items-center justify-center shrink-0">
              <Banknote className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              {lowStockCount > 0 ? `${lowStockCount} কম স্টক` : 'স্টক ঠিক আছে'}
            </span>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">মোট বকেয়া (Due Receivable)</div>
            <div
              className={`font-mono tabular-nums text-2xl font-extrabold mt-1 ${
                kpis.totalDue > 0 ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {formatCurrency(kpis.totalDue, cur)}
            </div>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              মোট স্টক: <strong className="font-mono text-slate-800">{kpis.totalStockUnits} পিস</strong>
            </span>
            {canSee('customers') && kpis.totalDue > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('customers')}
                className="text-blue-600 hover:text-blue-800 font-semibold cursor-pointer whitespace-nowrap"
              >
                ডিউ লিস্ট →
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Middle Row: Sales & Profit Dual Bar Chart + Category Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left 8 cols: Sales & Profit Rounded Pill Bar Chart */}
        <div className="lg:col-span-8 bg-white border border-slate-200/80 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {canViewProfit ? 'বিক্রি ও লাভ (Sales & Profit)' : 'বিক্রি ও আদায় (Sales & Collection)'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                সময়ভিত্তিক বিক্রয় এবং {canViewProfit ? 'নেট লাভের' : 'জমা টাকার'} তুলনা
              </p>
            </div>
            <select
              aria-label="সময়সীমা"
              value={chartRange}
              onChange={(e) => setChartRange(e.target.value as ChartRange)}
              className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-xl bg-slate-50 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              <option value="6m">গত ৬ মাস</option>
              <option value="30d">গত ৩০ দিন</option>
              <option value="7d">গত ৭ দিন</option>
            </select>
          </div>

          {sales.length === 0 ? (
            <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center text-center py-8">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                <Receipt className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-700">এখনও কোনো বিক্রয় রেকর্ড নেই</p>
              <p className="text-xs text-slate-500 mt-1 mb-4">
                প্রথম ইনভয়েস তৈরি করলে এখানে মাসিক ও দৈনিক গ্রাফ দেখা যাবে
              </p>
              {canSee('pos') && (
                <button
                  type="button"
                  onClick={() => onNavigate('pos')}
                  className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-xl hover:bg-slate-800 cursor-pointer"
                >
                  প্রথম বিল তৈরি করুন
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Bar Chart Canvas */}
              <div className="relative h-56 flex items-stretch gap-3 pt-4">
                {/* Y-axis labels */}
                <div className="flex flex-col justify-between text-[11px] font-mono tabular-nums text-slate-400 pb-6 pr-1 shrink-0 select-none">
                  {[1, 0.75, 0.5, 0.25, 0].map((frac) => (
                    <span key={frac} className="leading-none">
                      {formatCompactMoney(chartBuckets.axisMax * frac)}
                    </span>
                  ))}
                </div>

                {/* Gridlines + Bars */}
                <div className="flex-1 relative flex flex-col">
                  <div className="flex-1 relative grid grid-cols-6 gap-2 sm:gap-4 items-end pb-1">
                    {/* Horizontal gridlines */}
                    <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                      {[0, 1, 2, 3, 4].map((line) => (
                        <div key={line} className="border-b border-slate-100 w-full" />
                      ))}
                    </div>

                    {chartBuckets.buckets.map((b, idx) => {
                      const salesPct = Math.min(100, Math.round((b.sales / chartBuckets.axisMax) * 100));
                      const secPct = Math.min(100, Math.round((b.secondary / chartBuckets.axisMax) * 100));
                      const isHovered = hoveredBucketIdx === idx;
                      return (
                        <div
                          key={b.key}
                          onMouseEnter={() => setHoveredBucketIdx(idx)}
                          onMouseLeave={() => setHoveredBucketIdx(null)}
                          onClick={() => setHoveredBucketIdx(isHovered ? null : idx)}
                          className="relative h-full flex items-end justify-center gap-1.5 sm:gap-2 z-10 cursor-pointer group"
                        >
                          {/* Hover Tooltip */}
                          {isHovered && (
                            <div className="absolute -top-2 left-1/2 -translate-x-1/2 -translate-y-full bg-slate-900 text-white text-[11px] rounded-xl px-2.5 py-1.5 shadow-lg whitespace-nowrap z-20 pointer-events-none font-mono tabular-nums">
                              <div className="font-sans font-semibold text-slate-300 mb-0.5">
                                {b.label} ({b.count} বিল)
                              </div>
                              <div className="text-rose-300">বিক্রি: {formatCurrency(b.sales, cur)}</div>
                              <div className="text-violet-300">
                                {canViewProfit ? 'লাভ' : 'আদায়'}: {formatCurrency(b.secondary, cur)}
                              </div>
                            </div>
                          )}

                          {/* Primary Sales Bar inside subtle track */}
                          <div className="w-3.5 sm:w-5 h-full bg-slate-100 rounded-t-full flex items-end overflow-hidden">
                            <div
                              style={{ height: `${b.sales > 0 ? Math.max(6, salesPct) : 0}%` }}
                              className="w-full rounded-t-full bg-gradient-to-t from-rose-500 to-orange-400 transition-all duration-200 group-hover:brightness-105"
                            />
                          </div>

                          {/* Secondary Profit/Paid Bar */}
                          <div className="w-3.5 sm:w-5 h-full bg-slate-50 rounded-t-full flex items-end overflow-hidden">
                            <div
                              style={{ height: `${b.secondary > 0 ? Math.max(6, secPct) : 0}%` }}
                              className="w-full rounded-t-full bg-gradient-to-t from-violet-600 to-indigo-400 transition-all duration-200 group-hover:brightness-105"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* X-axis Labels */}
                  <div className="grid grid-cols-6 gap-2 sm:gap-4 pt-2 text-center">
                    {chartBuckets.buckets.map((b) => (
                      <span
                        key={b.key}
                        className="text-[11px] font-medium text-slate-500 truncate"
                      >
                        {b.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center justify-center gap-5 pt-1 text-xs text-slate-600">
                <div className="inline-flex items-center gap-2">
                  <span className="w-3.5 h-2 rounded-full bg-slate-200 inline-block" />
                  <span>মোট স্কেল</span>
                </div>
                <div className="inline-flex items-center gap-2">
                  <span className="w-3.5 h-2 rounded-full bg-gradient-to-r from-rose-500 to-orange-400 inline-block" />
                  <span>বিক্রি (Sales)</span>
                </div>
                <div className="inline-flex items-center gap-2">
                  <span className="w-3.5 h-2 rounded-full bg-gradient-to-r from-violet-600 to-indigo-400 inline-block" />
                  <span>{canViewProfit ? 'লাভ (Profit)' : 'জমা (Collected)'}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right 4 cols: Battery Category Breakdown Donut */}
        <div className="lg:col-span-4 bg-white border border-slate-200/80 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">ব্যাটারি ক্যাটাগরি</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {categoryDonut.usedSales ? 'বিক্রয় অনুপাত' : 'বর্তমান স্টক অনুপাত'}
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-slate-500">
              {categoryDonut.total} পিস
            </span>
          </div>

          {categoryDonut.items.length === 0 ? (
            <div className="flex-1 min-h-[200px] flex flex-col items-center justify-center text-center">
              <BatteryCharging className="w-8 h-8 text-slate-300 mb-2" />
              <p className="text-xs text-slate-500">কোনো ব্যাটারি ডাটা পাওয়া যায়নি</p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-between gap-4">
              {/* SVG Donut Chart */}
              <div className="relative w-44 h-44 flex items-center justify-center">
                <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
                  <circle
                    cx="80"
                    cy="80"
                    r="58"
                    fill="none"
                    stroke="#f1f5f9"
                    strokeWidth="24"
                  />
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.category}
                      cx="80"
                      cy="80"
                      r="58"
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={hoveredCat === seg.category ? '27' : '24'}
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                      className="transition-all duration-200 cursor-pointer"
                      onMouseEnter={() => setHoveredCat(seg.category)}
                      onMouseLeave={() => setHoveredCat(null)}
                    />
                  ))}
                </svg>
                {activeDonutItem && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
                    <span className="font-mono tabular-nums text-2xl font-extrabold text-slate-900 leading-none">
                      {activeDonutItem.pct}%
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500 mt-1 truncate max-w-full">
                      {activeDonutItem.label}
                    </span>
                  </div>
                )}
              </div>

              {/* Clean Legend */}
              <div className="w-full grid grid-cols-2 gap-x-3 gap-y-2 text-xs pt-2 border-t border-slate-100">
                {categoryDonut.items.map((item) => (
                  <button
                    key={item.category}
                    type="button"
                    onMouseEnter={() => setHoveredCat(item.category)}
                    onMouseLeave={() => setHoveredCat(null)}
                    className="flex items-center justify-between gap-1.5 text-left hover:bg-slate-50 px-1.5 py-1 rounded-lg transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="text-slate-700 font-medium truncate">{item.label}</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 shrink-0">
                      {item.pct}%
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Recent Invoices + Stock History & Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 7 cols: Recent Invoices */}
        <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">সাম্প্রতিক ইনভয়েস (Recent Invoice)</h3>
              <p className="text-xs text-slate-500 mt-0.5">সর্বশেষ বিলসমূহ ও রিসিট প্রিভিউ</p>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="ইনভয়েস ফিল্টার"
                value={invoiceFilter}
                onChange={(e) => setInvoiceFilter(e.target.value as InvoiceFilter)}
                className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-xl bg-slate-50 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value="all">সকল ইনভয়েস</option>
                <option value="paid">শুধু পরিশোধিত</option>
                <option value="due">শুধু বকেয়া</option>
                <option value="pending_challan">পেন্ডিং চালান</option>
              </select>
              {canSee('sales') && (
                <button
                  type="button"
                  onClick={() => onNavigate('sales')}
                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-600 hover:text-blue-800 whitespace-nowrap cursor-pointer"
                >
                  <span>সব দেখুন</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {recentInvoices.length === 0 ? (
            <div className="py-12 px-6 text-center text-xs text-slate-400">
              এই ফিল্টারে কোনো ইনভয়েস পাওয়া যায়নি
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] text-slate-500">
                    <th className="py-2.5 px-4 font-semibold">ইনভয়েস ও কাস্টমার</th>
                    <th className="py-2.5 px-3 font-semibold hidden sm:table-cell">তারিখ</th>
                    <th className="py-2.5 px-3 font-semibold text-center">অবস্থা</th>
                    <th className="py-2.5 px-4 font-semibold text-right">মোট বিল</th>
                    <th className="py-2.5 px-4 font-semibold text-right">রিসিট</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {recentInvoices.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => setPreviewSale(s)}
                          className="font-mono font-bold text-slate-900 hover:text-blue-600 cursor-pointer text-left"
                        >
                          {s.invoiceNo}
                        </button>
                        <div className="text-slate-600 truncate max-w-[180px]">
                          {s.customerName}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-500 hidden sm:table-cell whitespace-nowrap">
                        {s.saleDate}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <ReceiptSeal isDue={s.dueAmount > 0} compact />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div className="font-bold text-slate-900">{formatCurrency(s.total, cur)}</div>
                        {s.dueAmount > 0 && (
                          <div className="text-[11px] text-rose-600 font-semibold">
                            বাকি: {formatCurrency(s.dueAmount, cur)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setPreviewSale(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <Printer className="w-3 h-3" />
                          <span>প্রিন্ট</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right 5 cols: Stock History & Low Stock Watchlist */}
        <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">স্টক হিস্ট্রি (Stock History)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                মোট মজুদ {kpis.totalStockUnits} পিস · মূল্য {formatCurrency(kpis.totalStockValue, cur)}
              </p>
            </div>
            {canSee('stock') && (
              <button
                type="button"
                onClick={() => onNavigate('stock')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Package className="w-3.5 h-3.5" />
                <span>স্টক দেখুন</span>
              </button>
            )}
          </div>

          {stockAlerts.length === 0 ? (
            <div className="py-12 px-6 text-center text-xs text-slate-400">
              স্টকে এখনও কোনো ব্যাটারি যোগ করা হয়নি
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {stockAlerts.map((p) => {
                const isOut = p.stock <= 0;
                const isLow = p.stock > 0 && p.stock <= p.minStockAlert;
                return (
                  <div
                    key={p.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {(isOut || isLow) && (
                          <AlertTriangle
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isOut ? 'text-rose-600' : 'text-amber-500'
                            }`}
                          />
                        )}
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {p.name}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5 truncate">
                        {p.sku} · {p.brand} · {formatCurrency(p.sellingPrice, cur)}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`font-mono tabular-nums text-xs font-extrabold ${
                          isOut
                            ? 'text-rose-600'
                            : isLow
                              ? 'text-amber-600'
                              : 'text-emerald-700'
                        }`}
                      >
                        {isOut ? 'স্টক শেষ' : `${p.stock} পিস`}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        ন্যূনতম: {p.minStockAlert}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {previewSale && (
        <ReceiptModal
          sale={previewSale}
          shop={shopSettings}
          onClose={() => setPreviewSale(null)}
        />
      )}
    </div>
  );
}
