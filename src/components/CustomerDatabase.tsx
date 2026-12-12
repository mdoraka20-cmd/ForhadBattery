import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  FileText,
  MessageSquare,
  Plus,
  Printer,
  Search,
  Send,
  Trash2,
  Users,
} from 'lucide-react';
import { apiRequest } from '../lib/apiClient';
import { triggerReportPrint } from '../lib/printHelper';
import type { AuthSession, Customer, SaleInvoice, ShopSettings } from '../lib/types';
import {
  clampStr,
  formatCurrency,
  LIMITS,
  renderSmsTemplate,
  validatePhone,
} from '../lib/validation';
import { ReceiptModal, ReceiptSeal } from './ReceiptModal';

interface CustomerDatabaseProps {
  session: AuthSession;
  customers: Customer[];
  sales: SaleInvoice[];
  shopSettings: ShopSettings;
  smsEnabled: boolean;
  onRefresh: () => Promise<void>;
}

const DEFAULT_DUE_TEMPLATE =
  'সম্মানিত {customer}, {shop} থেকে আপনার বর্তমান বকেয়া {due} টাকা। অনুগ্রহ করে পরিশোধ করুন।';

type CustomerSubTab = 'all' | 'due_list';

export function CustomerDatabase({
  session,
  customers,
  sales,
  shopSettings,
  smsEnabled,
  onRefresh,
}: CustomerDatabaseProps) {
  const [subTab, setSubTab] = useState<CustomerSubTab>('all');
  const [search, setSearch] = useState('');
  const [dueOnly, setDueOnly] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [vehicleOrUse, setVehicleOrUse] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Individual SMS Modal
  const [smsTarget, setSmsTarget] = useState<Customer | null>(null);
  const [smsBody, setSmsBody] = useState('');
  const [sendingSms, setSendingSms] = useState(false);

  // Bulk Due SMS State
  const [bulkTemplate, setBulkTemplate] = useState(DEFAULT_DUE_TEMPLATE);
  const [selectedDueIds, setSelectedDueIds] = useState<string[]>([]);
  const [sendingBulk, setSendingBulk] = useState(false);

  // Transaction History Modal
  const [historyCust, setHistoryCust] = useState<Customer | null>(null);
  const [previewSale, setPreviewSale] = useState<SaleInvoice | null>(null);
  const [printingHistory, setPrintingHistory] = useState(false);
  const [printingDueList, setPrintingDueList] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const cur = shopSettings.currencySymbol || '৳';
  const isAdmin = session.user.role === 'admin' || session.user.permissions.includes('admin');
  const canManageCustomers = isAdmin || session.user.permissions.includes('customers');
  const canAddCustomer = canManageCustomers || session.user.permissions.includes('pos');
  const canSendSms = smsEnabled && canAddCustomer;

  const dueCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers
      .filter((c) => c.dueBalance > 0)
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.dueBalance - a.dueBalance);
  }, [customers, search]);

  // Keep selected due IDs synced by default with all due customers when due list changes
  useEffect(() => {
    setSelectedDueIds(dueCustomers.map((c) => c.id));
  }, [dueCustomers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (dueOnly && c.dueBalance <= 0) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.vehicleOrUse.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
      );
    });
  }, [customers, search, dueOnly]);

  const totalCustomerDue = useMemo(
    () => customers.reduce((s, c) => s + c.dueBalance, 0),
    [customers]
  );

  function openAdd() {
    setEditing(null);
    setName('');
    setPhone('');
    setAddress('');
    setVehicleOrUse('');
    setNotes('');
    setModalOpen(true);
  }

  function openEdit(c: Customer) {
    setEditing(c);
    setName(c.name);
    setPhone(c.phone);
    setAddress(c.address);
    setVehicleOrUse(c.vehicleOrUse);
    setNotes(c.notes);
    setModalOpen(true);
  }

  async function handleSaveCustomer(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = clampStr(name, LIMITS.NAME_MAX);
    const cleanPhone = clampStr(phone, LIMITS.PHONE_MAX);
    if (!cleanName || !validatePhone(cleanPhone)) {
      setNotice({ type: 'err', text: 'অনুগ্রহ করে সঠিক নাম ও মোবাইল নম্বর দিন।' });
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      const payload = {
        name: cleanName,
        phone: cleanPhone,
        address: clampStr(address, LIMITS.ADDRESS_MAX),
        vehicleOrUse: clampStr(vehicleOrUse, LIMITS.VEHICLE_MAX),
        notes: clampStr(notes, LIMITS.NOTES_MAX),
      };

      if (editing) {
        await apiRequest(`/api/pos/customers/${editing.id}`, {
          method: 'PATCH',
          token: session.token,
          body: payload,
        });
        setNotice({ type: 'ok', text: 'কাস্টমারের তথ্য আপডেট হয়েছে।' });
      } else {
        await apiRequest('/api/pos/customers', {
          method: 'POST',
          token: session.token,
          body: payload,
        });
        setNotice({ type: 'ok', text: 'নতুন কাস্টমার যোগ করা হয়েছে।' });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'কাস্টমার তথ্য সেভ করা যায়নি।',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(c: Customer) {
    if (!canManageCustomers) return;
    setNotice(null);
    try {
      await apiRequest(`/api/pos/customers/${c.id}`, {
        method: 'DELETE',
        token: session.token,
      });
      setNotice({ type: 'ok', text: `${c.name} ডিলিট করা হয়েছে।` });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'কাস্টমার ডিলিট করা যায়নি।',
      });
    }
  }

  function openSmsModal(c: Customer) {
    setSmsTarget(c);
    setSmsBody(
      renderSmsTemplate(DEFAULT_DUE_TEMPLATE, {
        customer: c.name,
        due: c.dueBalance,
        shop: shopSettings.shopName,
        total: c.totalSpent,
      })
    );
  }

  async function handleSendDirectSms(e: React.FormEvent) {
    e.preventDefault();
    if (!smsTarget) return;
    setSendingSms(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ ok: boolean; gatewayResponse: string }>('/api/sms/send', {
        method: 'POST',
        token: session.token,
        body: {
          recipientPhone: smsTarget.phone,
          customerName: smsTarget.name,
          message: clampStr(smsBody, LIMITS.SMS_MESSAGE_MAX),
        },
      });
      setNotice({
        type: res.ok ? 'ok' : 'err',
        text: res.ok
          ? `${smsTarget.name}-কে SMS পাঠানো হয়েছে।`
          : `SMS পাঠানো যায়নি: ${res.gatewayResponse}`,
      });
      setSmsTarget(null);
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'SMS পাঠানো যায়নি।',
      });
    } finally {
      setSendingSms(false);
    }
  }

  function toggleDueSelect(id: string) {
    setSelectedDueIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleSendBulkSms(targetIds?: string[]) {
    const ids = targetIds && targetIds.length > 0 ? targetIds : selectedDueIds;
    if (ids.length === 0) {
      setNotice({ type: 'err', text: 'কমপক্ষে ১জন বকেয়া কাস্টমার নির্বাচন করুন।' });
      return;
    }
    setSendingBulk(true);
    setNotice(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        total: number;
        sentCount: number;
        failedCount: number;
      }>('/api/sms/send-bulk', {
        method: 'POST',
        token: session.token,
        body: {
          customerIds: ids,
          template: clampStr(bulkTemplate, LIMITS.TEMPLATE_MAX),
        },
      });
      setNotice({
        type: res.sentCount > 0 ? 'ok' : 'err',
        text: `বকেয়া SMS সম্পন্ন · মোট ${res.total} জন (সফল: ${res.sentCount} জন, ব্যর্থ: ${res.failedCount} জন)।`,
      });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'একসাথে SMS পাঠানো যায়নি।',
      });
    } finally {
      setSendingBulk(false);
    }
  }

  const customerHistory = useMemo(() => {
    if (!historyCust) return [];
    return sales.filter(
      (s) => s.customerId === historyCust.id || s.customerPhone === historyCust.phone
    );
  }, [historyCust, sales]);

  const historyTotals = useMemo(() => {
    const billed = customerHistory.reduce((sum, s) => sum + s.total, 0);
    const paid = customerHistory.reduce((sum, s) => sum + s.paidAmount, 0);
    const due = customerHistory.reduce((sum, s) => sum + s.dueAmount, 0);
    return { billed, paid, due };
  }, [customerHistory]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">মোট নিবন্ধিত কাস্টমার</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {customers.length} জন
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">বাকি কাস্টমার সংখ্যা</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 mt-1">
            {customers.filter((c) => c.dueBalance > 0).length} জন
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">সর্বমোট কাস্টমার বাকি</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-red-600 mt-1">
            {formatCurrency(totalCustomerDue, cur)}
          </div>
        </div>
      </div>

      {/* Sub-tabs: All Customers vs Due List + Bulk SMS */}
      <div className="bg-white border border-slate-200 rounded-xl p-2.5 sm:p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 w-full lg:w-auto">
          <button
            type="button"
            onClick={() => setSubTab('all')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
              subTab === 'all'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span className="truncate">সকল কাস্টমার ({customers.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('due_list')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
              subTab === 'due_list'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            <span className="truncate">ডিউ ও SMS ({customers.filter((c) => c.dueBalance > 0).length})</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 flex-1 justify-end">
          <div className="relative flex-1 min-w-0 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="নাম, মোবাইল বা ঠিকানা খুঁজুন..."
              className="w-full pl-9 pr-3 py-2.5 sm:py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
          <div className="flex items-center gap-2">
            {subTab === 'all' && (
              <button
                type="button"
                onClick={() => setDueOnly((v) => !v)}
                className={`flex-1 sm:flex-none px-3 py-2.5 sm:py-2 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
                  dueOnly
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                শুধু বাকি কাস্টমার
              </button>
            )}
            {canAddCustomer && (
              <button
                type="button"
                onClick={openAdd}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>নতুন কাস্টমার</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {notice && (
        <div
          className={`text-xs px-4 py-2.5 rounded-lg border flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {notice.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* TAB 1: All Customers */}
      {subTab === 'all' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Mobile Customer Cards */}
          <div className="md:hidden divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                <Users className="w-6 h-6 text-slate-300 mx-auto mb-1" />
                কোনো কাস্টমার পাওয়া যায়নি
              </div>
            ) : (
              filtered.map((c) => (
                <div key={c.id} className="p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <button
                        type="button"
                        onClick={() => setHistoryCust(c)}
                        className="font-semibold text-sm text-slate-900 hover:underline text-left cursor-pointer"
                      >
                        {c.name}
                      </button>
                      <div className="font-mono text-slate-500">{c.phone}</div>
                      {(c.vehicleOrUse || c.address) && (
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {[c.vehicleOrUse, c.address].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    <ReceiptSeal isDue={c.dueBalance > 0} compact />
                  </div>

                  <div className="grid grid-cols-3 gap-2 font-mono tabular-nums bg-slate-50 border border-slate-100 rounded-lg p-2.5">
                    <div>
                      <div className="text-[10px] text-slate-500 font-sans">ক্রয়</div>
                      <div className="font-semibold text-slate-900">{c.totalPurchases} টি</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 font-sans">মোট কেনাকাটা</div>
                      <div className="font-semibold text-slate-900">
                        {formatCurrency(c.totalSpent, cur)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-500 font-sans">বাকি</div>
                      <div
                        className={`font-bold ${
                          c.dueBalance > 0 ? 'text-red-600' : 'text-slate-400'
                        }`}
                      >
                        {formatCurrency(c.dueBalance, cur)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setHistoryCust(c)}
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer min-h-[38px]"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>রিপোর্ট</span>
                    </button>
                    {canSendSms && (
                      <button
                        type="button"
                        onClick={() => openSmsModal(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 rounded-lg cursor-pointer min-h-[38px]"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>SMS</span>
                      </button>
                    )}
                    {canManageCustomers && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className="p-2 text-slate-600 border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
                          title="এডিট"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(c)}
                          className="p-2 text-red-500 border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
                          title="ডিলিট"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <th className="py-3 px-4 font-medium">নাম ও মোবাইল</th>
                  <th className="py-3 px-4 font-medium">ব্যবহার / গাড়ি ও ঠিকানা</th>
                  <th className="py-3 px-4 font-medium text-center">ক্রয় সংখ্যা</th>
                  <th className="py-3 px-4 font-medium text-right">মোট কেনাকাটা</th>
                  <th className="py-3 px-4 font-medium text-right">বর্তমান বাকি</th>
                  <th className="py-3 px-4 font-medium text-center">অবস্থা</th>
                  <th className="py-3 px-4 font-medium text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs text-slate-400">
                      <Users className="w-6 h-6 text-slate-300 mx-auto mb-1" />
                      কোনো কাস্টমার পাওয়া যায়নি
                    </td>
                  </tr>
                ) : (
                  filtered.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => setHistoryCust(c)}
                          className="font-semibold text-slate-900 hover:underline text-left cursor-pointer"
                        >
                          {c.name}
                        </button>
                        <div className="font-mono text-xs text-slate-500">{c.phone}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div>{c.vehicleOrUse || '—'}</div>
                        <div className="text-slate-400">{c.address || '—'}</div>
                      </td>
                      <td className="py-3 px-4 text-center font-mono tabular-nums">
                        {c.totalPurchases}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">
                        {formatCurrency(c.totalSpent, cur)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                          c.dueBalance > 0 ? 'text-red-600' : 'text-slate-400'
                        }`}
                      >
                        {formatCurrency(c.dueBalance, cur)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <ReceiptSeal isDue={c.dueBalance > 0} compact />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setHistoryCust(c)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                            title="ট্রান্সেকশন রিপোর্ট"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                          {canSendSms && (
                            <button
                              type="button"
                              onClick={() => openSmsModal(c)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                              title="SMS পাঠান"
                            >
                              <MessageSquare className="w-4 h-4" />
                            </button>
                          )}
                          {canManageCustomers && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(c)}
                                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                                title="এডিট"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(c)}
                                className="p-1.5 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                                title="ডিলিট"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Customer Due List & Individual / 1-Click Bulk SMS */}
      {subTab === 'due_list' && (
        <div className="space-y-5">
          {!smsEnabled && (
            <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                SMS গেটওয়ে বর্তমানে বন্ধ আছে। এক ক্লিকে বা ইন্ডিভিজুয়াল SMS পাঠাতে এডমিন প্যানেল &gt; SMS API কন্ট্রোল থেকে SMS চালু ও কনফিগার করুন।
              </span>
            </div>
          )}

          {/* 1-Click Bulk SMS Composer */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  সবাইকে এক ক্লিকে বকেয়া রিমাইন্ডার SMS
                </h3>
                <p className="text-xs text-slate-500">
                  প্রতিটি কাস্টমারের নাম ও নির্দিষ্ট বকেয়ার পরিমাণ স্বয়ংক্রিয়ভাবে{' '}
                  <span className="font-mono">({'{customer}, {due}, {shop}'})</span> দিয়ে পাঠানো হবে।
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => triggerReportPrint(setPrintingDueList)}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>ডিউ প্রিন্ট</span>
                </button>
                <button
                  type="button"
                  disabled={!canSendSms || sendingBulk || dueCustomers.length === 0}
                  onClick={() => handleSendBulkSms(dueCustomers.map((c) => c.id))}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap min-h-[42px]"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {sendingBulk
                      ? 'সবাইকে পাঠানো হচ্ছে...'
                      : `এক ক্লিকে সবাইকে SMS (${dueCustomers.length} জন)`}
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-9">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  বকেয়া SMS টেমপ্লেট
                </label>
                <input
                  type="text"
                  value={bulkTemplate}
                  onChange={(e) => setBulkTemplate(e.target.value)}
                  maxLength={LIMITS.TEMPLATE_MAX}
                  className="w-full px-3 py-2.5 sm:py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div className="lg:col-span-3">
                <button
                  type="button"
                  disabled={!canSendSms || sendingBulk || selectedDueIds.length === 0}
                  onClick={() => handleSendBulkSms()}
                  className="w-full py-2.5 sm:py-2 px-3 text-xs font-semibold border border-slate-300 bg-white text-slate-800 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer min-h-[42px]"
                >
                  নির্বাচিত {selectedDueIds.length} জনকে পাঠান
                </button>
              </div>
            </div>
          </div>

          {/* Due Customers Table */}
          <div
            className={`bg-white border border-slate-200 rounded-xl overflow-hidden ${
              printingDueList ? 'pos-print-report-active' : ''
            }`}
          >
            {printingDueList && (
              <div className="p-4 border-b border-slate-200 text-center">
                <h2 className="text-lg font-bold text-slate-900">{shopSettings.shopName}</h2>
                <p className="text-xs text-slate-600">
                  কাস্টমার ডিউ লিস্ট · মোট {dueCustomers.length} জন · মোট বাকি:{' '}
                  {formatCurrency(
                    dueCustomers.reduce((s, c) => s + c.dueBalance, 0),
                    cur
                  )}
                </p>
              </div>
            )}

            {/* Mobile Due Customer Cards (hidden on print & md+) */}
            <div className="md:hidden print:hidden">
              {dueCustomers.length > 0 && (
                <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={
                        dueCustomers.length > 0 &&
                        selectedDueIds.length === dueCustomers.length
                      }
                      onChange={(e) =>
                        setSelectedDueIds(
                          e.target.checked ? dueCustomers.map((c) => c.id) : []
                        )
                      }
                      className="w-4 h-4 rounded border-slate-300"
                    />
                    <span>সব নির্বাচন করুন ({selectedDueIds.length}/{dueCustomers.length})</span>
                  </label>
                </div>
              )}
              <div className="divide-y divide-slate-100">
                {dueCustomers.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    কোনো কাস্টমারের কাছে বকেয়া নেই
                  </div>
                ) : (
                  dueCustomers.map((c) => (
                    <div key={c.id} className="p-3.5 space-y-2.5 text-xs">
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={selectedDueIds.includes(c.id)}
                          onChange={() => toggleDueSelect(c.id)}
                          className="w-4 h-4 mt-1 rounded border-slate-300 shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <button
                                type="button"
                                onClick={() => setHistoryCust(c)}
                                className="font-semibold text-sm text-slate-900 hover:underline text-left cursor-pointer"
                              >
                                {c.name}
                              </button>
                              <div className="font-mono text-slate-500">{c.phone}</div>
                            </div>
                            <ReceiptSeal isDue compact />
                          </div>
                          {(c.vehicleOrUse || c.address) && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {[c.vehicleOrUse, c.address].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between bg-slate-50 border border-slate-100 rounded-lg px-3 py-2 font-mono tabular-nums">
                        <div>
                          <div className="text-[10px] text-slate-500 font-sans">মোট কেনাকাটা</div>
                          <div className="font-semibold text-slate-700">
                            {formatCurrency(c.totalSpent, cur)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-slate-500 font-sans">বাকি (DUE)</div>
                          <div className="text-sm font-bold text-red-600">
                            {formatCurrency(c.dueBalance, cur)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setHistoryCust(c)}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer min-h-[38px]"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>রিপোর্ট</span>
                        </button>
                        <button
                          type="button"
                          disabled={!canSendSms}
                          onClick={() => openSmsModal(c)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer min-h-[38px]"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>SMS পাঠান</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="hidden md:block print:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                    <th className="py-3 px-4 w-10 no-print">
                      <input
                        type="checkbox"
                        checked={
                          dueCustomers.length > 0 &&
                          selectedDueIds.length === dueCustomers.length
                        }
                        onChange={(e) =>
                          setSelectedDueIds(
                            e.target.checked ? dueCustomers.map((c) => c.id) : []
                          )
                        }
                        className="rounded border-slate-300"
                      />
                    </th>
                    <th className="py-3 px-4 font-medium">কাস্টমারের নাম ও মোবাইল</th>
                    <th className="py-3 px-4 font-medium">ঠিকানা / গাড়ি</th>
                    <th className="py-3 px-4 font-medium text-right">মোট কেনাকাটা</th>
                    <th className="py-3 px-4 font-medium text-right">বাকি (DUE)</th>
                    <th className="py-3 px-4 font-medium text-center">সীল</th>
                    <th className="py-3 px-4 font-medium text-right no-print">
                      ইন্ডিভিজুয়াল SMS ও রিপোর্ট
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {dueCustomers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-xs text-slate-400">
                        কোনো কাস্টমারের কাছে বকেয়া নেই
                      </td>
                    </tr>
                  ) : (
                    dueCustomers.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 no-print">
                          <input
                            type="checkbox"
                            checked={selectedDueIds.includes(c.id)}
                            onChange={() => toggleDueSelect(c.id)}
                            className="rounded border-slate-300"
                          />
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => setHistoryCust(c)}
                            className="font-semibold text-slate-900 hover:underline text-left cursor-pointer"
                          >
                            {c.name}
                          </button>
                          <div className="font-mono text-xs text-slate-500">{c.phone}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          <div>{c.vehicleOrUse || '—'}</div>
                          <div className="text-slate-400">{c.address || '—'}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {formatCurrency(c.totalSpent, cur)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-red-600">
                          {formatCurrency(c.dueBalance, cur)}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <ReceiptSeal isDue compact />
                        </td>
                        <td className="py-3 px-4 text-right no-print">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={!canSendSms}
                              onClick={() => openSmsModal(c)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                              title="এই কাস্টমারকে SMS পাঠান"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>SMS</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setHistoryCust(c)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded border border-slate-200 cursor-pointer"
                              title="ট্রান্সেকশন রিপোর্ট"
                            >
                              <FileText className="w-3.5 h-3.5" />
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
      )}

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCustomer}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">
              {editing ? 'কাস্টমার তথ্য আপডেট' : 'নতুন কাস্টমার যুক্ত করুন'}
            </h3>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">নাম *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={LIMITS.NAME_MAX}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">মোবাইল *</label>
                <input
                  type="text"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  maxLength={LIMITS.PHONE_MAX}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">গাড়ি / আইপিএস</label>
                <input
                  type="text"
                  value={vehicleOrUse}
                  onChange={(e) => setVehicleOrUse(e.target.value)}
                  maxLength={LIMITS.VEHICLE_MAX}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ঠিকানা</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  maxLength={LIMITS.ADDRESS_MAX}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">নোট</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={LIMITS.NOTES_MAX}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'সেভ হচ্ছে...' : 'সংরক্ষণ করুন'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Send Individual SMS Modal */}
      {smsTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSendDirectSms}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">
              SMS পাঠান · {smsTarget.name}
            </h3>
            <div className="text-xs font-mono text-slate-500">{smsTarget.phone}</div>
            <textarea
              rows={4}
              required
              maxLength={LIMITS.SMS_MESSAGE_MAX}
              value={smsBody}
              onChange={(e) => setSmsBody(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSmsTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={sendingSms}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {sendingSms ? 'পাঠানো হচ্ছে...' : 'SMS পাঠান'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Customer Transaction Report Modal */}
      {historyCust && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div
            className={`bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto ${
              printingHistory ? 'pos-print-report-active' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  কাস্টমার ট্রান্সেকশান রিপোর্ট · {historyCust.name}
                </h3>
                <p className="text-xs font-mono text-slate-500">
                  {historyCust.phone}
                  {historyCust.address ? ` · ${historyCust.address}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 no-print">
                <button
                  type="button"
                  onClick={() => triggerReportPrint(setPrintingHistory)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>রিপোর্ট প্রিন্ট</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryCust(null)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  বন্ধ করুন
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">মোট ইনভয়েস</div>
                <div className="font-mono font-bold text-slate-900 mt-0.5 text-sm">
                  {customerHistory.length} টি
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">মোট বিল</div>
                <div className="font-mono font-bold text-slate-900 mt-0.5 text-sm">
                  {formatCurrency(historyTotals.billed, cur)}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">মোট পরিশোধ</div>
                <div className="font-mono font-bold text-emerald-700 mt-0.5 text-sm">
                  {formatCurrency(historyTotals.paid, cur)}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">বর্তমান বাকি</div>
                <div className="font-mono font-bold text-red-600 mt-0.5 text-sm">
                  {formatCurrency(historyTotals.due, cur)}
                </div>
              </div>
            </div>

            {customerHistory.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                কোনো ক্রয়ের ইতিহাস পাওয়া যায়নি
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2 px-3 font-medium">ইনভয়েস ও তারিখ</th>
                      <th className="py-2 px-3 font-medium">পণ্য</th>
                      <th className="py-2 px-3 font-medium text-center">সীল</th>
                      <th className="py-2 px-3 font-medium text-right">মোট</th>
                      <th className="py-2 px-3 font-medium text-right">জমা</th>
                      <th className="py-2 px-3 font-medium text-right">বাকি</th>
                      <th className="py-2 px-3 font-medium text-right no-print">রিসিট</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {customerHistory.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-semibold text-slate-900">
                            {s.invoiceNo}
                          </div>
                          <div className="font-mono text-[10px] text-slate-500">{s.saleDate}</div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {s.items.map((it) => `${it.qty}× ${it.name}`).join(', ')}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <ReceiptSeal isDue={s.dueAmount > 0} compact />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                          {formatCurrency(s.total, cur)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatCurrency(s.paidAmount, cur)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                            s.dueAmount > 0 ? 'text-red-600' : 'text-slate-400'
                          }`}
                        >
                          {formatCurrency(s.dueAmount, cur)}
                        </td>
                        <td className="py-2.5 px-3 text-right no-print">
                          <button
                            type="button"
                            onClick={() => setPreviewSale(s)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                            title="রিসিট ও সীল দেখুন"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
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
