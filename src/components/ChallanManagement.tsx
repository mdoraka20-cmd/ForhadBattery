import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Lock,
  PackageCheck,
  Printer,
  Search,
  Send,
  Split,
  Truck,
  Unlock,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/apiClient';
import { triggerReportPrint } from '../lib/printHelper';
import type {
  AuthSession,
  BatteryProduct,
  DeliveryChallan,
  SaleInvoice,
  ShopSettings,
} from '../lib/types';
import { formatCurrency } from '../lib/validation';
import { EditInvoiceModal } from './EditInvoiceModal';
import { ReceiptModal, ReceiptSeal } from './ReceiptModal';
import { ShopLogo } from './ShopLogo';

interface ChallanManagementProps {
  session: AuthSession;
  sales: SaleInvoice[];
  challans: DeliveryChallan[];
  products: BatteryProduct[];
  shopSettings: ShopSettings;
  onRefresh: () => Promise<void>;
}

type ChallanSubTab = 'pending' | 'history';

export function ChallanManagement({
  session,
  sales,
  challans,
  products,
  shopSettings,
  onRefresh,
}: ChallanManagementProps) {
  const [subTab, setSubTab] = useState<ChallanSubTab>('pending');
  const [pendingFilter, setPendingFilter] = useState<'pending_only' | 'all_invoices'>('pending_only');
  const [search, setSearch] = useState('');
  const [historyTypeFilter, setHistoryTypeFilter] = useState<'all' | 'full' | 'partial'>('all');

  const [busySaleId, setBusySaleId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Split / Partial delivery modal
  const [splitSale, setSplitSale] = useState<SaleInvoice | null>(null);
  const [splitQuantities, setSplitQuantities] = useState<Record<string, number>>({});
  const [splitNote, setSplitNote] = useState('');
  const [submittingSplit, setSubmittingSplit] = useState(false);

  // Edit invoice modal (unlocks send button)
  const [editingSale, setEditingSale] = useState<SaleInvoice | null>(null);

  // Preview modals
  const [previewSale, setPreviewSale] = useState<SaleInvoice | null>(null);
  const [previewChallan, setPreviewChallan] = useState<DeliveryChallan | null>(null);
  const [printingChallanSlip, setPrintingChallanSlip] = useState(false);
  const [printingChallanList, setPrintingChallanList] = useState(false);

  const cur = shopSettings.currencySymbol || '৳';

  const stats = useMemo(() => {
    const pendingOrUnlocked = sales.filter(
      (s) => !s.sendLocked || (s.challanStatus || 'pending') !== 'delivered'
    ).length;
    const partialCount = sales.filter((s) => s.challanStatus === 'partial').length;
    const lockedCount = sales.filter((s) => Boolean(s.sendLocked)).length;
    return {
      pendingOrUnlocked,
      partialCount,
      lockedCount,
      totalChallans: challans.length,
    };
  }, [sales, challans]);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      const status = s.challanStatus || 'pending';
      const locked = Boolean(s.sendLocked);
      if (pendingFilter === 'pending_only' && locked && status === 'delivered') {
        return false;
      }
      if (!q) return true;
      return (
        s.invoiceNo.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.customerPhone.toLowerCase().includes(q)
      );
    });
  }, [sales, pendingFilter, search]);

  const filteredChallans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return challans.filter((c) => {
      if (historyTypeFilter === 'full' && c.deliveryType !== 'full' && c.deliveryType !== 'reconfirm') {
        return false;
      }
      if (historyTypeFilter === 'partial' && c.deliveryType !== 'partial') {
        return false;
      }
      if (!q) return true;
      return (
        c.challanNo.toLowerCase().includes(q) ||
        c.invoiceNo.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        c.customerPhone.toLowerCase().includes(q)
      );
    });
  }, [challans, historyTypeFilter, search]);

  async function handleFullDelivery(sale: SaleInvoice) {
    if (sale.sendLocked) return;
    setBusySaleId(sale.id);
    setNotice(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        sale: SaleInvoice;
        challan: DeliveryChallan;
      }>(`/api/pos/sales/${sale.id}/deliver`, {
        method: 'POST',
        token: session.token,
        body: { mode: 'full' },
      });
      setNotice({
        type: 'ok',
        text: `${sale.invoiceNo}-এর ফুল ডেলিভারি চালান (${res.challan.challanNo}) সম্পন্ন হয়েছে এবং সেন্ড বাটন লক করা হয়েছে।`,
      });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'ডেলিভারি সম্পন্ন করা যায়নি।',
      });
    } finally {
      setBusySaleId(null);
    }
  }

  function openSplitModal(sale: SaleInvoice) {
    if (sale.sendLocked) return;
    const init: Record<string, number> = {};
    for (const it of sale.items) {
      const rem = Math.max(0, it.qty - (it.deliveredQty || 0));
      init[it.productId] = rem > 0 ? 1 : 0;
    }
    setSplitQuantities(init);
    setSplitNote('');
    setSplitSale(sale);
  }

  async function handleSplitDelivery(e: React.FormEvent) {
    e.preventDefault();
    if (!splitSale) return;
    setSubmittingSplit(true);
    setNotice(null);
    try {
      const items = splitSale.items.map((it) => ({
        productId: it.productId,
        deliverQty: Math.max(0, Number(splitQuantities[it.productId]) || 0),
      }));
      const res = await apiRequest<{
        ok: boolean;
        sale: SaleInvoice;
        challan: DeliveryChallan;
      }>(`/api/pos/sales/${splitSale.id}/deliver`, {
        method: 'POST',
        token: session.token,
        body: { mode: 'partial', items, note: splitNote },
      });
      setSplitSale(null);
      setNotice({
        type: 'ok',
        text: res.sale.sendLocked
          ? `সব পণ্য ডেলিভারি সম্পন্ন (${res.challan.challanNo}) হয়েছে এবং সেন্ড বাটন লক করা হয়েছে।`
          : `আংশিক ডেলিভারি চালান (${res.challan.challanNo}) পাঠানো হয়েছে। বাকি পণ্য পেন্ডিং ঘরে রয়েছে।`,
      });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'আংশিক ডেলিভারি ব্যর্থ হয়েছে।',
      });
    } finally {
      setSubmittingSplit(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1 bg-gradient-to-r from-amber-400 to-orange-500" />
          <div className="p-4">
            <div className="text-xs font-medium text-slate-500">পেন্ডিং / আনলকড চালান</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 mt-1">
              {stats.pendingOrUnlocked} টি
            </div>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1 bg-gradient-to-r from-indigo-500 to-violet-500" />
          <div className="p-4">
            <div className="text-xs font-medium text-slate-500">আংশিক (ভেঙ্গে ডেলিভারি)</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-indigo-700 mt-1">
              {stats.partialCount} টি
            </div>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1 bg-gradient-to-r from-blue-600 to-cyan-500" />
          <div className="p-4">
            <div className="text-xs font-medium text-slate-500">সেন্ড লকড ইনভয়েস</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
              {stats.lockedCount} টি
            </div>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1 bg-gradient-to-r from-emerald-500 to-teal-500" />
          <div className="p-4">
            <div className="text-xs font-medium text-slate-500">মোট ডেলিভারি চালান</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {stats.totalChallans} টি
            </div>
          </div>
        </div>
      </div>

      {/* Sub-navigation & Search */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-xs">
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 w-full lg:w-auto">
          <button
            type="button"
            onClick={() => setSubTab('pending')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 text-xs font-semibold rounded-xl cursor-pointer transition-all ${
              subTab === 'pending'
                ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Truck className="w-4 h-4 shrink-0" />
            <span className="truncate">পেন্ডিং ঘর ({stats.pendingOrUnlocked})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 text-xs font-semibold rounded-xl cursor-pointer transition-all ${
              subTab === 'history'
                ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <ClipboardCheck className="w-4 h-4 shrink-0" />
            <span className="truncate">চালান তালিকা ({challans.length})</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 flex-1 justify-end">
          <div className="relative flex-1 min-w-0 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                subTab === 'pending'
                  ? 'ইনভয়েস নং, নাম বা মোবাইল...'
                  : 'চালান নং, ইনভয়েস, নাম বা মোবাইল...'
              }
              className="w-full pl-9 pr-3 py-2.5 sm:py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {subTab === 'pending' ? (
            <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setPendingFilter('pending_only')}
                className={`px-2.5 sm:px-3 py-1.5 sm:py-1 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                  pendingFilter === 'pending_only'
                    ? 'bg-amber-400 text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                শুধু পেন্ডিং / আনলকড
              </button>
              <button
                type="button"
                onClick={() => setPendingFilter('all_invoices')}
                className={`px-2.5 sm:px-3 py-1.5 sm:py-1 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                  pendingFilter === 'all_invoices'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                সব ইনভয়েস (লকডসহ)
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <select
                value={historyTypeFilter}
                onChange={(e) => setHistoryTypeFilter(e.target.value as typeof historyTypeFilter)}
                className="flex-1 sm:flex-none px-3 py-2.5 sm:py-2 text-xs font-medium border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">সকল ধরন</option>
                <option value="full">ফুল ডেলিভারি</option>
                <option value="partial">ভেঙ্গে / আংশিক</option>
              </select>
              <button
                type="button"
                onClick={() => triggerReportPrint(setPrintingChallanList)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 text-xs font-semibold bg-blue-600 text-white rounded-xl hover:bg-blue-700 cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>তালিকা প্রিন্ট</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-xl text-xs border flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {notice.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* TAB 1: Pending Challan Queue */}
      {subTab === 'pending' && (
        <div className="space-y-4">
          {filteredInvoices.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-400">
              <PackageCheck className="w-7 h-7 text-slate-300 mx-auto mb-2" />
              {pendingFilter === 'pending_only'
                ? 'কোনো পেন্ডিং বা আনলকড চালান নেই। সকল ইনভয়েস দেখতে "সব ইনভয়েস (লকডসহ)" নির্বাচন করুন।'
                : 'কোনো ইনভয়েস পাওয়া যায়নি।'}
            </div>
          ) : (
            filteredInvoices.map((sale) => {
              const locked = Boolean(sale.sendLocked);
              const challanStatus = sale.challanStatus || 'pending';
              const totalQty = sale.items.reduce((s, it) => s + it.qty, 0);
              const deliveredQty = sale.items.reduce(
                (s, it) => s + Math.max(0, Number(it.deliveredQty) || 0),
                0
              );
              const remainingQty = Math.max(0, totalQty - deliveredQty);
              const busy = busySaleId === sale.id;

              return (
                <div
                  key={sale.id}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs"
                >
                  <div
                    className={`h-1 ${
                      challanStatus === 'delivered'
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                        : challanStatus === 'partial'
                          ? 'bg-gradient-to-r from-indigo-500 to-cyan-500'
                          : 'bg-gradient-to-r from-amber-400 via-orange-500 to-pink-500'
                    }`}
                  />
                  <div className="p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewSale(sale)}
                          className="font-mono text-sm font-bold text-blue-700 hover:underline cursor-pointer"
                        >
                          {sale.invoiceNo}
                        </button>
                        <ReceiptSeal isDue={sale.dueAmount > 0} compact />
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                            challanStatus === 'delivered'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : challanStatus === 'partial'
                                ? 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {challanStatus === 'delivered'
                            ? 'ডেলিভারি সম্পন্ন'
                            : challanStatus === 'partial'
                              ? 'আংশিক ডেলিভারি'
                              : 'পেন্ডিং চালান'}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                            locked
                              ? 'bg-slate-100 text-slate-700'
                              : 'bg-sky-50 text-sky-800 border border-sky-200'
                          }`}
                        >
                          {locked ? (
                            <>
                              <Lock className="w-3 h-3" />
                              <span>সেন্ড লকড</span>
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3 h-3" />
                              <span>সেন্ড আনলকড</span>
                            </>
                          )}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600">
                        <span className="font-semibold text-slate-900">{sale.customerName}</span>
                        {sale.customerPhone && (
                          <span className="font-mono text-slate-500"> · {sale.customerPhone}</span>
                        )}
                        <span className="font-mono text-slate-400"> · {sale.saleDate}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                      {/* 1-Click Full Delivery / Send Button (Locks once sent) */}
                      <button
                        type="button"
                        disabled={locked || busy}
                        onClick={() => handleFullDelivery(sale)}
                        className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 text-xs font-bold rounded-xl transition-all min-h-[40px] ${
                          locked
                            ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                            : 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:from-blue-700 hover:to-indigo-700 shadow-xs cursor-pointer'
                        }`}
                        title={
                          locked
                            ? 'চালান চলে গেছে — সেন্ড বাটন লকড। আনলক করতে ইনভয়েস এডিট করুন।'
                            : 'এক ক্লিকে সম্পূর্ণ ডেলিভারি ও চালান সেন্ড করুন'
                        }
                      >
                        {locked ? <Lock className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                        <span>
                          {locked
                            ? 'সেন্ড লকড (চালান সম্পন্ন)'
                            : busy
                              ? 'ডেলিভারি হচ্ছে...'
                              : remainingQty > 0
                                ? `১-ক্লিকে ফুল ডেলিভারি (${remainingQty} পিস)`
                                : 'চালান কনফার্ম ও লক'}
                        </span>
                      </button>

                      {/* Split / Partial Delivery Button */}
                      <button
                        type="button"
                        disabled={locked || remainingQty === 0 || busy}
                        onClick={() => openSplitModal(sale)}
                        className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs font-semibold rounded-xl border transition-colors min-h-[40px] ${
                          locked || remainingQty === 0
                            ? 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                            : 'bg-cyan-50 text-cyan-900 border-cyan-300 hover:bg-cyan-100 cursor-pointer'
                        }`}
                      >
                        <Split className="w-3.5 h-3.5" />
                        <span>ভেঙ্গে ডেলিভারি</span>
                      </button>

                      {/* Edit Invoice Button (Unlocks locked send button) */}
                      <button
                        type="button"
                        onClick={() => setEditingSale(sale)}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs font-semibold rounded-xl border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 cursor-pointer min-h-[40px]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{locked ? 'এডিট (আনলক)' : 'ইনভয়েস এডিট'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPreviewSale(sale)}
                        className="p-2.5 sm:p-2 text-blue-700 hover:bg-blue-50 rounded-xl border border-blue-200 bg-blue-50/40 cursor-pointer min-h-[40px] min-w-[40px] inline-flex items-center justify-center"
                        title="ইনভয়েস রিসিট"
                      >
                        <Printer className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Mobile Compact Item Progress List */}
                  <div className="sm:hidden divide-y divide-slate-100 text-xs">
                    {sale.items.map((it, idx) => {
                      const del = Math.max(0, Number(it.deliveredQty) || 0);
                      const rem = Math.max(0, it.qty - del);
                      return (
                        <div key={`${it.productId}-${idx}`} className="py-2 first:pt-0 last:pb-0 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-medium text-slate-900">{it.name}</div>
                            <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                              {formatCurrency(it.lineTotal, cur)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500">
                            <span>বিল: {it.qty}</span>
                            <span>·</span>
                            <span className="text-emerald-700 font-semibold">ডেলিভারি: {del}</span>
                            <span>·</span>
                            <span className={rem > 0 ? 'text-amber-600 font-bold' : 'text-slate-400'}>
                              বাকি: {rem}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Item Delivery Progress Table */}
                  <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 text-slate-500">
                          <th className="py-1.5 pr-3 font-medium">পণ্য ও সিরিয়াল</th>
                          <th className="py-1.5 px-3 font-medium text-center">বিলকৃত পরিমাণ</th>
                          <th className="py-1.5 px-3 font-medium text-center">ডেলিভারি হয়েছে</th>
                          <th className="py-1.5 px-3 font-medium text-center">বাকি আছে</th>
                          <th className="py-1.5 pl-3 font-medium text-right">মূল্য</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {sale.items.map((it, idx) => {
                          const del = Math.max(0, Number(it.deliveredQty) || 0);
                          const rem = Math.max(0, it.qty - del);
                          return (
                            <tr key={`${it.productId}-${idx}`}>
                              <td className="py-2 pr-3">
                                <div className="font-medium text-slate-900">{it.name}</div>
                                <div className="font-mono text-[11px] text-slate-400">
                                  {it.sku}
                                  {it.serialNo ? ` · S/N: ${it.serialNo}` : ''}
                                </div>
                              </td>
                              <td className="py-2 px-3 text-center font-mono tabular-nums font-semibold">
                                {it.qty}
                              </td>
                              <td className="py-2 px-3 text-center font-mono tabular-nums text-emerald-700 font-semibold">
                                {del}
                              </td>
                              <td
                                className={`py-2 px-3 text-center font-mono tabular-nums font-bold ${
                                  rem > 0 ? 'text-amber-600' : 'text-slate-400'
                                }`}
                              >
                                {rem}
                              </td>
                              <td className="py-2 pl-3 text-right font-mono tabular-nums">
                                {formatCurrency(it.lineTotal, cur)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: Delivery Challan List (Verification History) */}
      {subTab === 'history' && (
        <div
          className={`bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs ${
            printingChallanList ? 'pos-print-report-active' : ''
          }`}
        >
          <div className="h-1 bg-gradient-to-r from-blue-600 via-cyan-500 to-emerald-500 no-print" />
          {printingChallanList && (
            <div className="p-4 border-b border-slate-200 text-center">
              <h2 className="text-lg font-bold text-slate-900">{shopSettings.shopName}</h2>
              <p className="text-xs text-slate-600">
                ডেলিভারি চালান তালিকা · মোট {filteredChallans.length}টি চালান
              </p>
            </div>
          )}

          {/* Mobile Card List (hidden on print & md+) */}
          <div className="md:hidden print:hidden divide-y divide-slate-100">
            {filteredChallans.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                এখনও কোনো ডেলিভারি চালান তৈরি হয়নি
              </div>
            ) : (
              filteredChallans.map((c) => (
                <div key={c.id} className="p-3.5 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-bold text-slate-900">{c.challanNo}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        ইনভয়েস: {c.invoiceNo} · {c.deliveredAt}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>ডেলিভারি হয়েছে</span>
                    </span>
                  </div>

                  <div>
                    <span className="font-semibold text-slate-900">{c.customerName}</span>
                    {c.customerPhone && (
                      <span className="font-mono text-slate-500"> · {c.customerPhone}</span>
                    )}
                  </div>

                  <div className="bg-slate-50 border border-slate-100 rounded-lg p-2 space-y-0.5 text-slate-700">
                    {c.items.map((it, idx) => (
                      <div key={idx}>
                        <span className="font-mono font-semibold">{it.qty}×</span> {it.name}
                        {it.serialNo ? ` (${it.serialNo})` : ''}
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-slate-500">
                      {c.deliveryType === 'full'
                        ? 'ফুল ডেলিভারি'
                        : c.deliveryType === 'reconfirm'
                          ? 'আপডেট চালান'
                          : 'ভেঙ্গে ডেলিভারি'}{' '}
                      · {c.deliveredByName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewChallan(c)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-slate-800 font-medium hover:bg-slate-100 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>চালান প্রিন্ট</span>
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
                  <th className="py-3 px-4 font-medium">চালান নং ও সময়</th>
                  <th className="py-3 px-4 font-medium">ইনভয়েস নং</th>
                  <th className="py-3 px-4 font-medium">কাস্টমার</th>
                  <th className="py-3 px-4 font-medium">ডেলিভারিকৃত পণ্য</th>
                  <th className="py-3 px-4 font-medium text-center">ধরন</th>
                  <th className="py-3 px-4 font-medium text-center">নিশ্চিত অবস্থা</th>
                  <th className="py-3 px-4 font-medium">ডেলিভারি প্রতিনিধি</th>
                  <th className="py-3 px-4 font-medium text-right no-print">প্রিন্ট</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredChallans.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      এখনও কোনো ডেলিভারি চালান তৈরি হয়নি
                    </td>
                  </tr>
                ) : (
                  filteredChallans.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-slate-900">{c.challanNo}</div>
                        <div className="font-mono text-[11px] text-slate-500">{c.deliveredAt}</div>
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-800">
                        {c.invoiceNo}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{c.customerName}</div>
                        <div className="font-mono text-slate-500">{c.customerPhone || '—'}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 max-w-xs">
                        {c.items.map((it, idx) => (
                          <div key={idx} className="truncate">
                            <span className="font-mono font-semibold">{it.qty}×</span> {it.name}
                            {it.serialNo ? ` (${it.serialNo})` : ''}
                          </div>
                        ))}
                        {c.note && <div className="text-[11px] text-slate-400 mt-0.5">নোট: {c.note}</div>}
                      </td>
                      <td className="py-3 px-4 text-center font-medium">
                        {c.deliveryType === 'full' ? (
                          <span className="text-slate-900">ফুল ডেলিভারি</span>
                        ) : c.deliveryType === 'reconfirm' ? (
                          <span className="text-slate-700">আপডেট চালান</span>
                        ) : (
                          <span className="text-indigo-700">ভেঙ্গে ডেলিভারি</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>ডেলিভারি হয়েছে</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{c.deliveredByName}</td>
                      <td className="py-3 px-4 text-right no-print">
                        <button
                          type="button"
                          onClick={() => setPreviewChallan(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 rounded text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>চালান</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Split / Partial Delivery Modal */}
      {splitSale && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSplitDelivery}
            className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  ভেঙ্গে ডেলিভারি (আংশিক চালান) · {splitSale.invoiceNo}
                </h3>
                <p className="text-xs text-slate-500">{splitSale.customerName}</p>
              </div>
              <button
                type="button"
                onClick={() => setSplitSale(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              {splitSale.items.map((it) => {
                const delivered = Math.max(0, Number(it.deliveredQty) || 0);
                const rem = Math.max(0, it.qty - delivered);
                return (
                  <div
                    key={it.productId}
                    className="p-3 border border-slate-200 rounded-lg flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{it.name}</div>
                      <div className="font-mono text-slate-500">
                        মোট: {it.qty} · ডেলিভারি হয়েছে: {delivered} · বাকি: {rem}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-slate-500">এখন দিবেন:</span>
                      <input
                        type="number"
                        min={0}
                        max={rem}
                        disabled={rem === 0}
                        value={splitQuantities[it.productId] ?? 0}
                        onChange={(e) =>
                          setSplitQuantities((prev) => ({
                            ...prev,
                            [it.productId]: Math.max(
                              0,
                              Math.min(rem, Math.floor(Number(e.target.value) || 0))
                            ),
                          }))
                        }
                        className="w-16 px-2 py-1.5 text-center font-mono font-bold border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                );
              })}

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  ড্রাইভার / গাড়ি / ডেলিভারি নোট (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={splitNote}
                  onChange={(e) => setSplitNote(e.target.value)}
                  maxLength={240}
                  placeholder="যেমন: ভ্যান ডেলিভারি - ১ম কিস্তি"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSplitSale(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={submittingSplit}
                className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                {submittingSplit ? 'পাঠানো হচ্ছে...' : 'আংশিক চালান পাঠান'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Challan Slip Modal */}
      {previewChallan && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="h-1 bg-gradient-to-r from-blue-600 via-cyan-500 to-emerald-500 shrink-0 no-print" />
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between no-print">
              <h3 className="text-sm font-bold text-slate-900">
                ডেলিভারি চালান স্লিপ · {previewChallan.challanNo}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerReportPrint(setPrintingChallanSlip)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>চালান প্রিন্ট</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewChallan(null)}
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto">
              <div
                className={`space-y-4 text-slate-900 ${
                  printingChallanSlip ? 'pos-print-report-active' : ''
                }`}
              >
                <div className="flex flex-col items-center text-center border-b border-dashed border-slate-300 pb-3">
                  <ShopLogo shop={shopSettings} size="sm" className="mb-2" />
                  <div className="text-[11px] font-mono uppercase tracking-widest text-slate-500">
                    DELIVERY CHALLAN
                  </div>
                  <h2 className="text-lg font-bold">{shopSettings.shopName}</h2>
                  {shopSettings.address && (
                    <p className="text-xs text-slate-600">{shopSettings.address}</p>
                  )}
                  {shopSettings.phone && (
                    <p className="text-xs font-mono text-slate-600">ফোন: {shopSettings.phone}</p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs border-b border-dashed border-slate-300 pb-3">
                  <div>
                    <div className="text-slate-500">চালান নং</div>
                    <div className="font-mono font-bold">{previewChallan.challanNo}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-slate-500">ইনভয়েস নং</div>
                    <div className="font-mono font-semibold">{previewChallan.invoiceNo}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">কাস্টমার</div>
                    <div className="font-semibold">{previewChallan.customerName}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-slate-500">তারিখ ও সময়</div>
                    <div className="font-mono">{previewChallan.deliveredAt}</div>
                  </div>
                </div>

                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 text-left font-medium">পণ্য ও বিবরণ</th>
                      <th className="py-2 text-right font-medium">ডেলিভারি পরিমাণ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewChallan.items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="py-2">
                          <div className="font-medium text-slate-900">{it.name}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {it.sku}
                            {it.serialNo ? ` · S/N: ${it.serialNo}` : ''}
                          </div>
                        </td>
                        <td className="py-2 text-right font-mono font-bold text-sm">
                          {it.qty} পিস
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {previewChallan.note && (
                  <div className="text-xs bg-slate-50 border border-slate-200 rounded p-2 text-slate-700">
                    নোট: {previewChallan.note}
                  </div>
                )}

                <div className="flex items-center justify-between pt-4 border-t border-dashed border-slate-300 text-xs">
                  <div className="border-2 border-emerald-700 text-emerald-700 px-3 py-1 rounded font-display font-extrabold tracking-widest uppercase -rotate-3">
                    DELIVERED
                  </div>
                  <div className="text-right space-y-4">
                    <div className="text-[11px] text-slate-500">
                      প্রতিনিধি: {previewChallan.deliveredByName}
                    </div>
                    <div className="border-t border-slate-400 pt-1 text-[11px] text-slate-600">
                      গ্রহীতার স্বাক্ষর
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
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
            setNotice({
              type: 'ok',
              text: 'ইনভয়েস আপডেট হয়েছে এবং চালানের সেন্ড বাটন আনলক করা হয়েছে।',
            });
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
