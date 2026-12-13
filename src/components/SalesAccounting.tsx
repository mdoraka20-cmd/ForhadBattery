import { useMemo, useState } from 'react';
import { Banknote, Calendar, Edit3, FileText, Printer, Receipt, Search, Users, X } from 'lucide-react';
import { apiRequest } from '../lib/apiClient';
import { triggerReportPrint } from '../lib/printHelper';
import type {
  AuthSession,
  BatteryProduct,
  Customer,
  SaleInvoice,
  SaleStatus,
  ShopSettings,
} from '../lib/types';
import { clampNum, formatCurrency } from '../lib/validation';
import { EditInvoiceModal } from './EditInvoiceModal';
import { ReceiptModal, ReceiptSeal } from './ReceiptModal';
import { ShopLogo } from './ShopLogo';

interface SalesAccountingProps {
  session: AuthSession;
  sales: SaleInvoice[];
  customers: Customer[];
  products: BatteryProduct[];
  shopSettings: ShopSettings;
  onRefresh: () => Promise<void>;
}

type SearchBy = 'all' | 'invoice' | 'name' | 'phone';
type ReportView = 'invoices' | 'customer_report';

export function SalesAccounting({
  session,
  sales,
  customers,
  products,
  shopSettings,
  onRefresh,
}: SalesAccountingProps) {
  const [view, setView] = useState<ReportView>('invoices');
  const [editingSale, setEditingSale] = useState<SaleInvoice | null>(null);

  // Invoice List filters
  const [search, setSearch] = useState('');
  const [searchBy, setSearchBy] = useState<SearchBy>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | SaleStatus>('all');
  const [dateRange, setDateRange] = useState<'today' | '7d' | 'all' | 'custom'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [previewSale, setPreviewSale] = useState<SaleInvoice | null>(null);

  // Due collection modal
  const [collectSale, setCollectSale] = useState<SaleInvoice | null>(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [collecting, setCollecting] = useState(false);

  // Customer Transaction Report filters
  const [custQuery, setCustQuery] = useState('');
  const [selectedCustomerKey, setSelectedCustomerKey] = useState<string>('all');
  const [custStatusFilter, setCustStatusFilter] = useState<'all' | 'paid' | 'due'>('all');

  // Print states
  const [printingInvoices, setPrintingInvoices] = useState(false);
  const [printingCustReport, setPrintingCustReport] = useState(false);

  const cur = shopSettings.currencySymbol || '৳';

  const todayPrefix = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  }, []);

  const sevenDaysAgoPrefix = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  }, []);

  function applyDatePreset(preset: 'today' | '7d' | 'all') {
    setDateRange(preset);
    if (preset === 'today') {
      setFromDate(todayPrefix);
      setToDate(todayPrefix);
    } else if (preset === '7d') {
      setFromDate(sevenDaysAgoPrefix);
      setToDate(todayPrefix);
    } else {
      setFromDate('');
      setToDate('');
    }
  }

  const last7Days = useMemo(() => {
    const arr: { date: string; label: string; total: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const daySales = sales
        .filter((s) => s.saleDate.startsWith(ymd))
        .reduce((sum, s) => sum + s.total, 0);
      arr.push({
        date: ymd,
        label: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`,
        total: daySales,
      });
    }
    return arr;
  }, [sales]);

  const maxChartVal = Math.max(1, ...last7Days.map((d) => d.total));

  const kpis = useMemo(() => {
    const todaySales = sales
      .filter((s) => s.saleDate.startsWith(todayPrefix))
      .reduce((sum, s) => sum + s.total, 0);
    const totalRevenue = sales.reduce((sum, s) => sum + s.total, 0);
    const totalProfit = sales.reduce((sum, s) => sum + s.profit, 0);
    const totalDue = sales.reduce((sum, s) => sum + s.dueAmount, 0);
    return { todaySales, totalRevenue, totalProfit, totalDue };
  }, [sales, todayPrefix]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const startBound = fromDate && toDate ? (fromDate <= toDate ? fromDate : toDate) : fromDate;
    const endBound = fromDate && toDate ? (fromDate <= toDate ? toDate : fromDate) : toDate;

    return sales.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      const saleYmd = s.saleDate.slice(0, 10);

      if (dateRange === 'today') {
        if (saleYmd !== todayPrefix) return false;
      } else if (dateRange === '7d') {
        if (saleYmd < sevenDaysAgoPrefix) return false;
      } else if (startBound || endBound) {
        if (startBound && saleYmd < startBound) return false;
        if (endBound && saleYmd > endBound) return false;
      }

      if (!q) return true;

      if (searchBy === 'invoice') return s.invoiceNo.toLowerCase().includes(q);
      if (searchBy === 'name') return s.customerName.toLowerCase().includes(q);
      if (searchBy === 'phone') return s.customerPhone.toLowerCase().includes(q);

      return (
        s.invoiceNo.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.customerPhone.toLowerCase().includes(q)
      );
    });
  }, [sales, statusFilter, dateRange, fromDate, toDate, search, searchBy, todayPrefix, sevenDaysAgoPrefix]);

  const filteredTotals = useMemo(() => {
    return filtered.reduce(
      (acc, s) => {
        acc.total += s.total;
        acc.paid += s.paidAmount;
        acc.due += s.dueAmount;
        acc.profit += s.profit;
        return acc;
      },
      { total: 0, paid: 0, due: 0, profit: 0 }
    );
  }, [filtered]);

  // Build customer-wise summaries merging registered customers and walk-in invoice records
  const customerSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        name: string;
        phone: string;
        invoiceCount: number;
        totalBilled: number;
        totalPaid: number;
        totalDue: number;
        lastDate: string;
      }
    >();

    for (const c of customers) {
      const key = c.id;
      map.set(key, {
        key,
        name: c.name,
        phone: c.phone,
        invoiceCount: 0,
        totalBilled: 0,
        totalPaid: 0,
        totalDue: 0,
        lastDate: '',
      });
    }

    for (const s of sales) {
      const matchedCust = s.customerId
        ? customers.find((c) => c.id === s.customerId)
        : customers.find((c) => c.phone && s.customerPhone && c.phone === s.customerPhone);
      const key = matchedCust
        ? matchedCust.id
        : `walkin:${s.customerPhone || s.customerName || 'সাধারণ ক্রেতা'}`;

      const existing = map.get(key) || {
        key,
        name: s.customerName || 'সাধারণ ক্রেতা',
        phone: s.customerPhone || '',
        invoiceCount: 0,
        totalBilled: 0,
        totalPaid: 0,
        totalDue: 0,
        lastDate: '',
      };

      existing.invoiceCount += 1;
      existing.totalBilled += s.total;
      existing.totalPaid += s.paidAmount;
      existing.totalDue += s.dueAmount;
      if (!existing.lastDate || s.saleDate > existing.lastDate) {
        existing.lastDate = s.saleDate;
      }
      map.set(key, existing);
    }

    const q = custQuery.trim().toLowerCase();
    return Array.from(map.values())
      .filter((row) => {
        if (custStatusFilter === 'due' && row.totalDue <= 0) return false;
        if (custStatusFilter === 'paid' && row.totalDue > 0) return false;
        if (!q) return true;
        return row.name.toLowerCase().includes(q) || row.phone.toLowerCase().includes(q);
      })
      .sort((a, b) => b.totalDue - a.totalDue || b.totalBilled - a.totalBilled);
  }, [customers, sales, custQuery, custStatusFilter]);

  const customerReportSales = useMemo(() => {
    const q = custQuery.trim().toLowerCase();
    return sales.filter((s) => {
      if (selectedCustomerKey !== 'all') {
        const matchedCust = s.customerId
          ? customers.find((c) => c.id === s.customerId)
          : customers.find((c) => c.phone && s.customerPhone && c.phone === s.customerPhone);
        const rowKey = matchedCust
          ? matchedCust.id
          : `walkin:${s.customerPhone || s.customerName || 'সাধারণ ক্রেতা'}`;
        if (rowKey !== selectedCustomerKey) return false;
      }
      if (custStatusFilter === 'due' && s.dueAmount <= 0) return false;
      if (custStatusFilter === 'paid' && s.dueAmount > 0) return false;
      if (!q) return true;
      return (
        s.customerName.toLowerCase().includes(q) ||
        s.customerPhone.toLowerCase().includes(q) ||
        s.invoiceNo.toLowerCase().includes(q)
      );
    });
  }, [sales, customers, selectedCustomerKey, custStatusFilter, custQuery]);

  const reportTotals = useMemo(() => {
    const billed = customerReportSales.reduce((sum, s) => sum + s.total, 0);
    const paid = customerReportSales.reduce((sum, s) => sum + s.paidAmount, 0);
    const due = customerReportSales.reduce((sum, s) => sum + s.dueAmount, 0);
    return { count: customerReportSales.length, billed, paid, due };
  }, [customerReportSales]);

  const selectedCustomerObj = useMemo(
    () => customerSummaries.find((c) => c.key === selectedCustomerKey) || null,
    [customerSummaries, selectedCustomerKey]
  );

  async function handleCollectDue(e: React.FormEvent) {
    e.preventDefault();
    if (!collectSale) return;
    const pay = clampNum(Number(collectAmount), 1, collectSale.dueAmount);
    setCollecting(true);
    try {
      await apiRequest(`/api/pos/sales/${collectSale.id}/collect-due`, {
        method: 'POST',
        token: session.token,
        body: { amount: pay },
      });
      setCollectSale(null);
      setCollectAmount('');
      await onRefresh();
    } finally {
      setCollecting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Sub-navigation between Invoice List & Customer Transaction Report */}
      <div className="bg-white border border-slate-200 rounded-xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setView('invoices')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
              view === 'invoices'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Receipt className="w-4 h-4" />
            <span>ইনভয়েস লিস্ট ও বিক্রির হিসাব</span>
          </button>
          <button
            type="button"
            onClick={() => setView('customer_report')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
              view === 'customer_report'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>কাস্টমার ট্রান্সেকশান রিপোর্ট</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">আজকের বিক্রি</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatCurrency(kpis.todaySales, cur)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">সর্বমোট বিক্রি ({sales.length} বিল)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatCurrency(kpis.totalRevenue, cur)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">মোট নিট লাভ</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {formatCurrency(kpis.totalProfit, cur)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">মোট বকেয়া (Due)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-red-600 mt-1">
            {formatCurrency(kpis.totalDue, cur)}
          </div>
        </div>
      </div>

      {view === 'invoices' ? (
        <>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5">
            <div className="flex items-center justify-between mb-3 sm:mb-4">
              <h3 className="text-sm font-bold text-slate-900">গত ৭ দিনের বিক্রির হিসাব</h3>
              <span className="text-xs text-slate-500 font-mono">দৈনিক বিক্রয় (৳)</span>
            </div>
            <div className="grid grid-cols-7 gap-1.5 sm:gap-3 items-end h-36 pt-4">
              {last7Days.map((day) => {
                const pct = Math.round((day.total / maxChartVal) * 100);
                return (
                  <div
                    key={day.date}
                    className="flex flex-col items-center h-full justify-end gap-1.5 min-w-0"
                  >
                    <div className="text-[9px] sm:text-[10px] font-mono tabular-nums text-slate-500 truncate max-w-full">
                      {day.total > 0 ? formatCurrency(day.total, cur) : '0'}
                    </div>
                    <div className="w-full max-w-[34px] sm:max-w-[42px] bg-slate-100 rounded-t-md h-24 flex items-end overflow-hidden">
                      <div
                        className="w-full bg-slate-900 rounded-t-md transition-all"
                        style={{ height: `${Math.max(day.total > 0 ? 8 : 0, pct)}%` }}
                      />
                    </div>
                    <div className="text-[10px] sm:text-[11px] font-mono text-slate-600">{day.label}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Search & Filters */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1">
                <div className="relative flex-1 min-w-0 sm:max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={
                      searchBy === 'invoice'
                        ? 'ইনভয়েস নাম্বার লিখুন (যেমন: INV-)...'
                        : searchBy === 'name'
                          ? 'কাস্টমারের নাম লিখুন...'
                          : searchBy === 'phone'
                            ? 'মোবাইল নাম্বার লিখুন...'
                            : 'নাম, মোবাইল নাম্বার বা ইনভয়েস নাম্বার...'
                    }
                    className="w-full pl-9 pr-3 py-2.5 sm:py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
                <select
                  value={searchBy}
                  onChange={(e) => setSearchBy(e.target.value as SearchBy)}
                  className="w-full sm:w-auto px-3 py-2.5 sm:py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
                >
                  <option value="all">সব (নাম / নাম্বার / ইনভয়েস)</option>
                  <option value="invoice">শুধু ইনভয়েস নাম্বার</option>
                  <option value="name">শুধু কাস্টমার নাম</option>
                  <option value="phone">শুধু মোবাইল নাম্বার</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['today', '7d', 'all'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => applyDatePreset(r)}
                      className={`px-2.5 sm:px-3 py-1.5 sm:py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                        dateRange === r ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {r === 'today' ? 'আজ' : r === '7d' ? '৭ দিন' : 'সকল'}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['all', 'paid', 'partial', 'due'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-2.5 sm:px-3 py-1.5 sm:py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                        statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {st === 'all'
                        ? 'সব'
                        : st === 'paid'
                          ? 'PAID'
                          : st === 'partial'
                            ? 'আংশিক'
                            : 'DUE'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => triggerReportPrint(setPrintingInvoices)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>ইনভয়েস প্রিন্ট</span>
                </button>
              </div>
            </div>

            {/* Date-to-Date Search Bar */}
            <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  <span>তারিখ থেকে তারিখ (Date to Date):</span>
                </div>
                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
                  <label className="flex flex-col sm:inline-flex sm:flex-row sm:items-center gap-1 text-xs text-slate-500">
                    <span>শুরু</span>
                    <input
                      type="date"
                      value={fromDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFromDate(val);
                        setDateRange(val || toDate ? 'custom' : 'all');
                      }}
                      className="w-full sm:w-auto px-2.5 py-2 sm:py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </label>
                  <span className="hidden sm:inline text-xs text-slate-400">—</span>
                  <label className="flex flex-col sm:inline-flex sm:flex-row sm:items-center gap-1 text-xs text-slate-500">
                    <span>শেষ</span>
                    <input
                      type="date"
                      value={toDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setToDate(val);
                        setDateRange(fromDate || val ? 'custom' : 'all');
                      }}
                      className="w-full sm:w-auto px-2.5 py-2 sm:py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </label>
                  {(fromDate || toDate || dateRange !== 'all') && (
                    <button
                      type="button"
                      onClick={() => applyDatePreset('all')}
                      className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>তারিখ মুছুন</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 font-mono tabular-nums">
                <span>পাওয়া গেছে: {filtered.length} টি</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>মোট: {formatCurrency(filteredTotals.total, cur)}</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="text-emerald-700">জমা: {formatCurrency(filteredTotals.paid, cur)}</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="text-red-600">বাকি: {formatCurrency(filteredTotals.due, cur)}</span>
              </div>
            </div>
          </div>

          {/* Invoice List Table */}
          <div
            className={`bg-white border border-slate-200 rounded-xl overflow-hidden ${
              printingInvoices ? 'pos-print-report-active' : ''
            }`}
          >
            {printingInvoices && (
              <div className="p-4 border-b border-slate-200 flex flex-col items-center text-center">
                <ShopLogo shop={shopSettings} size="sm" className="mb-1.5" />
                <h2 className="text-lg font-bold text-slate-900">{shopSettings.shopName}</h2>
                <p className="text-xs text-slate-600">
                  ইনভয়েস তালিকা রিপোর্ট · মোট {filtered.length}টি ইনভয়েস
                  {(fromDate || toDate) &&
                    ` · তারিখ: ${fromDate || '...'} থেকে ${toDate || '...'}`}
                </p>
              </div>
            )}
            {/* Mobile Invoice Cards (hidden on print & md+) */}
            <div className="md:hidden print:hidden divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">কোনো ইনভয়েস পাওয়া যায়নি</div>
              ) : (
                filtered.map((s) => (
                  <div key={s.id} className="p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => setPreviewSale(s)}
                          className="font-mono font-bold text-slate-900 text-sm hover:underline cursor-pointer text-left"
                        >
                          {s.invoiceNo}
                        </button>
                        <div className="font-mono text-[11px] text-slate-500">{s.saleDate}</div>
                      </div>
                      <ReceiptSeal isDue={s.dueAmount > 0} compact />
                    </div>

                    <div>
                      <span className="font-semibold text-slate-900">{s.customerName}</span>
                      {s.customerPhone && (
                        <span className="font-mono text-slate-500"> · {s.customerPhone}</span>
                      )}
                    </div>

                    <div className="text-slate-600 bg-slate-50 border border-slate-100 rounded-lg p-2 space-y-0.5">
                      {s.items.map((it, idx) => (
                        <div key={idx}>
                          <span className="font-mono font-semibold">{it.qty}×</span> {it.name}
                          {it.serialNo ? ` (${it.serialNo})` : ''}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-3 gap-2 font-mono tabular-nums pt-0.5">
                      <div>
                        <div className="text-[10px] text-slate-500 font-sans">মোট বিল</div>
                        <div className="font-bold text-slate-900">{formatCurrency(s.total, cur)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500 font-sans">জমা</div>
                        <div className="font-semibold text-emerald-700">{formatCurrency(s.paidAmount, cur)}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-slate-500 font-sans">বাকি</div>
                        <div className={`font-bold ${s.dueAmount > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                          {formatCurrency(s.dueAmount, cur)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      {s.dueAmount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCollectSale(s);
                            setCollectAmount(String(s.dueAmount));
                          }}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer min-h-[38px]"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          <span>আদায়</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingSale(s)}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-amber-800 hover:bg-amber-50 border border-amber-200 rounded-lg cursor-pointer min-h-[38px]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>এডিট</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewSale(s)}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold border border-slate-200 text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer min-h-[38px]"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>রিসিট</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop & Print Table */}
            <div className="hidden md:block print:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                    <th className="py-3 px-4 font-medium">ইনভয়েস ও তারিখ</th>
                    <th className="py-3 px-4 font-medium">কাস্টমার (নাম ও নাম্বার)</th>
                    <th className="py-3 px-4 font-medium">পণ্য</th>
                    <th className="py-3 px-4 font-medium text-center">সীল</th>
                    <th className="py-3 px-4 font-medium text-right">মোট বিল</th>
                    <th className="py-3 px-4 font-medium text-right">জমা</th>
                    <th className="py-3 px-4 font-medium text-right">বাকি</th>
                    <th className="py-3 px-4 font-medium text-right">লাভ</th>
                    <th className="py-3 px-4 font-medium text-right no-print">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-xs text-slate-400">
                        কোনো ইনভয়েস পাওয়া যায়নি
                      </td>
                    </tr>
                  ) : (
                    filtered.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => setPreviewSale(s)}
                            className="font-mono font-semibold text-slate-900 text-xs hover:underline cursor-pointer text-left"
                          >
                            {s.invoiceNo}
                          </button>
                          <div className="font-mono text-[11px] text-slate-500">{s.saleDate}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{s.customerName}</div>
                          <div className="font-mono text-xs text-slate-500">
                            {s.customerPhone || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">
                          {s.items.map((it, idx) => (
                            <div key={idx} className="truncate">
                              {it.qty}× {it.name}
                              {it.serialNo ? ` (${it.serialNo})` : ''}
                            </div>
                          ))}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <ReceiptSeal isDue={s.dueAmount > 0} compact />
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatCurrency(s.total, cur)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                          {formatCurrency(s.paidAmount, cur)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                            s.dueAmount > 0 ? 'text-red-600' : 'text-slate-400'
                          }`}
                        >
                          {formatCurrency(s.dueAmount, cur)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatCurrency(s.profit, cur)}
                        </td>
                        <td className="py-3 px-4 text-right no-print">
                          <div className="inline-flex items-center gap-1.5">
                            {s.dueAmount > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCollectSale(s);
                                  setCollectAmount(String(s.dueAmount));
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded hover:bg-amber-100 cursor-pointer"
                              >
                                <Banknote className="w-3.5 h-3.5" />
                                <span>আদায়</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditingSale(s)}
                              className="p-1.5 text-amber-700 hover:bg-amber-50 border border-amber-200 rounded cursor-pointer"
                              title="ইনভয়েস এডিট (চালান আনলক)"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPreviewSale(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-200 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                              title="রিসিট ও সীল দেখুন"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>রিসিট</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* CUSTOMER TRANSACTION REPORT VIEW */
        <div className="space-y-6">
          {/* Customer Report Filters */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-0 sm:max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={custQuery}
                  onChange={(e) => setCustQuery(e.target.value)}
                  placeholder="কাস্টমার নাম, নাম্বার বা ইনভয়েস..."
                  className="w-full pl-9 pr-3 py-2.5 sm:py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <select
                value={selectedCustomerKey}
                onChange={(e) => setSelectedCustomerKey(e.target.value)}
                className="w-full sm:w-auto px-3 py-2.5 sm:py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-800 sm:max-w-xs"
              >
                <option value="all">সকল কাস্টমারের ট্রান্সেকশান</option>
                {customerSummaries.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.name} {c.phone ? `(${c.phone})` : ''}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['all', 'paid', 'due'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setCustStatusFilter(st)}
                    className={`px-2.5 sm:px-3 py-1.5 sm:py-1 text-xs font-medium rounded-md cursor-pointer ${
                      custStatusFilter === st
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {st === 'all' ? 'সব' : st === 'paid' ? 'শুধু PAID' : 'শুধু DUE'}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => triggerReportPrint(setPrintingCustReport)}
              className="w-full lg:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>রিপোর্ট প্রিন্ট করুন</span>
            </button>
          </div>

          <div className={printingCustReport ? 'pos-print-report-active space-y-5' : 'space-y-6'}>
            {printingCustReport && (
              <div className="flex flex-col items-center text-center border-b border-slate-300 pb-3">
                <ShopLogo shop={shopSettings} size="sm" className="mb-1.5" />
                <h2 className="text-lg font-bold text-slate-900">{shopSettings.shopName}</h2>
                <p className="text-xs text-slate-600">
                  কাস্টমার ট্রান্সেকশান রিপোর্ট{' '}
                  {selectedCustomerObj ? `· ${selectedCustomerObj.name} (${selectedCustomerObj.phone})` : '· সকল কাস্টমার'}
                </p>
              </div>
            )}

            {/* Report Summary Totals */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">মোট লেনদেন (ইনভয়েস)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {reportTotals.count} টি
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">মোট বিলকৃত টাকা</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {formatCurrency(reportTotals.billed, cur)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">মোট জমা (Paid)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                  {formatCurrency(reportTotals.paid, cur)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">মোট বকেয়া (Due)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-red-600 mt-1">
                  {formatCurrency(reportTotals.due, cur)}
                </div>
              </div>
            </div>

            {/* Customer Summary Overview (when viewing all customers) */}
            {selectedCustomerKey === 'all' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                    <Users className="w-4 h-4" />
                    <span>কাস্টমার ভিত্তিক লেনদেন সারাংশ ({customerSummaries.length} জন)</span>
                  </div>
                  <span className="text-[11px] text-slate-500 no-print">
                    বিস্তারিত দেখতে নামের ওপর ট্যাপ করুন
                  </span>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden print:hidden divide-y divide-slate-100">
                  {customerSummaries.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">কোনো কাস্টমার পাওয়া যায়নি</div>
                  ) : (
                    customerSummaries.map((c) => (
                      <div key={c.key} className="p-3.5 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <button
                              type="button"
                              onClick={() => setSelectedCustomerKey(c.key)}
                              className="font-semibold text-slate-900 text-sm hover:underline text-left cursor-pointer"
                            >
                              {c.name}
                            </button>
                            <div className="font-mono text-slate-500">
                              {c.phone || '—'} · {c.invoiceCount} টি ইনভয়েস
                            </div>
                          </div>
                          <ReceiptSeal isDue={c.totalDue > 0} compact />
                        </div>
                        <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                          <div>
                            <div className="text-[10px] text-slate-500 font-sans">মোট বিল</div>
                            <div className="font-semibold">{formatCurrency(c.totalBilled, cur)}</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500 font-sans">মোট জমা</div>
                            <div className="text-emerald-700 font-semibold">{formatCurrency(c.totalPaid, cur)}</div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] text-slate-500 font-sans">বকেয়া</div>
                            <div className={`font-bold ${c.totalDue > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                              {formatCurrency(c.totalDue, cur)}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="hidden md:block print:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                        <th className="py-2.5 px-4 font-medium">কাস্টমারের নাম ও মোবাইল</th>
                        <th className="py-2.5 px-4 font-medium text-center">ইনভয়েস</th>
                        <th className="py-2.5 px-4 font-medium text-right">মোট বিল</th>
                        <th className="py-2.5 px-4 font-medium text-right">মোট জমা</th>
                        <th className="py-2.5 px-4 font-medium text-right">বকেয়া</th>
                        <th className="py-2.5 px-4 font-medium text-center">সীল</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {customerSummaries.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400">
                            কোনো কাস্টমার পাওয়া যায়নি
                          </td>
                        </tr>
                      ) : (
                        customerSummaries.map((c) => (
                          <tr key={c.key} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4">
                              <button
                                type="button"
                                onClick={() => setSelectedCustomerKey(c.key)}
                                className="font-semibold text-slate-900 hover:underline text-left cursor-pointer"
                              >
                                {c.name}
                              </button>
                              <div className="font-mono text-slate-500">{c.phone || '—'}</div>
                            </td>
                            <td className="py-2.5 px-4 text-center font-mono tabular-nums">
                              {c.invoiceCount}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium">
                              {formatCurrency(c.totalBilled, cur)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                              {formatCurrency(c.totalPaid, cur)}
                            </td>
                            <td
                              className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                                c.totalDue > 0 ? 'text-red-600' : 'text-slate-400'
                              }`}
                            >
                              {formatCurrency(c.totalDue, cur)}
                            </td>
                            <td className="py-2.5 px-4 text-center">
                              <ReceiptSeal isDue={c.totalDue > 0} compact />
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Detailed Invoice Ledger */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">
                  ট্রান্সেকশান বিবরণী ({customerReportSales.length} টি লেনদেন)
                </span>
                {selectedCustomerKey !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setSelectedCustomerKey('all')}
                    className="text-xs font-medium text-slate-700 hover:text-slate-900 underline cursor-pointer no-print"
                  >
                    সব কাস্টমার দেখুন
                  </button>
                )}
              </div>

              {/* Mobile Ledger Cards */}
              <div className="md:hidden print:hidden divide-y divide-slate-100">
                {customerReportSales.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">কোনো ট্রান্সেকশান পাওয়া যায়নি</div>
                ) : (
                  customerReportSales.map((s) => (
                    <div key={s.id} className="p-3.5 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-mono font-bold text-slate-900">{s.invoiceNo}</div>
                          <div className="font-mono text-[11px] text-slate-500">{s.saleDate}</div>
                        </div>
                        <ReceiptSeal isDue={s.dueAmount > 0} compact />
                      </div>
                      <div>
                        <span className="font-semibold text-slate-900">{s.customerName}</span>
                        {s.customerPhone && (
                          <span className="font-mono text-slate-500"> · {s.customerPhone}</span>
                        )}
                      </div>
                      <div className="text-slate-600 bg-slate-50 border border-slate-100 rounded-lg p-2">
                        {s.items.map((it) => `${it.qty}× ${it.name}`).join(', ')}
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                        <div>
                          <div className="text-[10px] text-slate-500 font-sans">মোট</div>
                          <div className="font-semibold">{formatCurrency(s.total, cur)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500 font-sans">জমা</div>
                          <div className="text-emerald-700 font-semibold">{formatCurrency(s.paidAmount, cur)}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-slate-500 font-sans">বাকি</div>
                          <div className={`font-bold ${s.dueAmount > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                            {formatCurrency(s.dueAmount, cur)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        {s.dueAmount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setCollectSale(s);
                              setCollectAmount(String(s.dueAmount));
                            }}
                            className="px-3 py-1.5 text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer"
                          >
                            আদায়
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPreviewSale(s)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>রিসিট</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="hidden md:block print:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                      <th className="py-2.5 px-4 font-medium">তারিখ ও ইনভয়েস</th>
                      <th className="py-2.5 px-4 font-medium">কাস্টমার</th>
                      <th className="py-2.5 px-4 font-medium">পণ্য ও পেমেন্ট</th>
                      <th className="py-2.5 px-4 font-medium text-center">সীল</th>
                      <th className="py-2.5 px-4 font-medium text-right">মোট বিল</th>
                      <th className="py-2.5 px-4 font-medium text-right">জমা</th>
                      <th className="py-2.5 px-4 font-medium text-right">বাকি</th>
                      <th className="py-2.5 px-4 font-medium text-right no-print">রিসিট</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {customerReportSales.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-400">
                          কোনো ট্রান্সেকশান পাওয়া যায়নি
                        </td>
                      </tr>
                    ) : (
                      customerReportSales.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4">
                            <div className="font-mono font-semibold text-slate-900">
                              {s.invoiceNo}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">{s.saleDate}</div>
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-semibold text-slate-900">{s.customerName}</div>
                            <div className="font-mono text-slate-500">
                              {s.customerPhone || '—'}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 max-w-xs">
                            <div className="truncate">
                              {s.items.map((it) => `${it.qty}× ${it.name}`).join(', ')}
                            </div>
                            <div className="font-mono text-[10px] text-slate-400 uppercase">
                              মাধ্যম: {s.paymentMethod}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-center">
                            <ReceiptSeal isDue={s.dueAmount > 0} compact />
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                            {formatCurrency(s.total, cur)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                            {formatCurrency(s.paidAmount, cur)}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                              s.dueAmount > 0 ? 'text-red-600' : 'text-slate-400'
                            }`}
                          >
                            {formatCurrency(s.dueAmount, cur)}
                          </td>
                          <td className="py-2.5 px-4 text-right no-print">
                            <div className="inline-flex items-center gap-1">
                              {s.dueAmount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCollectSale(s);
                                    setCollectAmount(String(s.dueAmount));
                                  }}
                                  className="px-2 py-1 text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded hover:bg-amber-100 cursor-pointer"
                                >
                                  আদায়
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setPreviewSale(s)}
                                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                                title="রিসিট ও সীল প্রিন্ট"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {collectSale && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCollectDue}
            className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">বাকি টাকা আদায়</h3>
            <div className="text-xs text-slate-600 space-y-1">
              <div>
                ইনভয়েস: <span className="font-mono font-semibold">{collectSale.invoiceNo}</span>
              </div>
              <div>কাস্টমার: {collectSale.customerName}</div>
              <div>
                বর্তমান বাকি:{' '}
                <span className="font-mono font-bold text-red-600">
                  {formatCurrency(collectSale.dueAmount, cur)}
                </span>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                আদায়কৃত টাকার পরিমাণ (৳)
              </label>
              <input
                type="number"
                required
                min={1}
                max={collectSale.dueAmount}
                value={collectAmount}
                onChange={(e) => setCollectAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCollectSale(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={collecting}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {collecting ? 'আপডেট হচ্ছে...' : 'আদায় নিশ্চিত করুন'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editingSale && (
        <EditInvoiceModal
          session={session}
          sale={editingSale}
          products={products}
          shopSettings={shopSettings}
          onClose={() => setEditingSale(null)}
          onSaved={async () => {
            setEditingSale(null);
            await onRefresh();
          }}
        />
      )}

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
