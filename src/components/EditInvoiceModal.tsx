import { useMemo, useState } from 'react';
import { Minus, Plus, Trash2, Unlock, X } from 'lucide-react';
import { apiRequest } from '../lib/apiClient';
import type {
  AuthSession,
  BatteryProduct,
  PaymentMethod,
  SaleInvoice,
  ShopSettings,
} from '../lib/types';
import { clampNum, clampStr, formatCurrency, LIMITS } from '../lib/validation';

interface EditInvoiceModalProps {
  session: AuthSession;
  sale: SaleInvoice;
  products: BatteryProduct[];
  shopSettings: ShopSettings;
  onClose: () => void;
  onSaved: (updatedSale: SaleInvoice) => Promise<void> | void;
}

interface EditableItem {
  productId: string;
  name: string;
  sku: string;
  qty: number;
  deliveredQty: number;
  unitPrice: number;
  serialNo: string;
  maxAvailable: number;
}

export function EditInvoiceModal({
  session,
  sale,
  products,
  shopSettings,
  onClose,
  onSaved,
}: EditInvoiceModalProps) {
  const cur = shopSettings.currencySymbol || '৳';

  const [items, setItems] = useState<EditableItem[]>(() =>
    sale.items.map((it) => {
      const prod = products.find((p) => p.id === it.productId);
      const stockNow = prod ? prod.stock : 0;
      return {
        productId: it.productId,
        name: it.name,
        sku: it.sku,
        qty: it.qty,
        deliveredQty: Math.max(0, Number(it.deliveredQty) || 0),
        unitPrice: it.unitPrice,
        serialNo: it.serialNo || '',
        maxAvailable: stockNow + it.qty,
      };
    })
  );

  const [addProductId, setAddProductId] = useState('');
  const [tradeInDiscount, setTradeInDiscount] = useState(sale.tradeInDiscount);
  const [discount, setDiscount] = useState(sale.discount);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(sale.paymentMethod);
  const [paidAmount, setPaidAmount] = useState(String(sale.paidAmount));
  const [notes, setNotes] = useState(sale.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const subtotal = useMemo(
    () => items.reduce((sum, it) => sum + it.unitPrice * it.qty, 0),
    [items]
  );
  const safeTradeIn = clampNum(tradeInDiscount, 0, subtotal);
  const safeDiscount = clampNum(discount, 0, Math.max(0, subtotal - safeTradeIn));
  const netTotal = Math.max(0, subtotal - safeTradeIn - safeDiscount);
  const effectivePaid =
    paymentMethod === 'due' ? 0 : clampNum(Number(paidAmount || 0), 0, netTotal);
  const dueAmount = Math.max(0, netTotal - effectivePaid);

  const availableToAdd = useMemo(
    () =>
      products.filter(
        (p) => p.stock > 0 && !items.some((it) => it.productId === p.id)
      ),
    [products, items]
  );

  function updateQty(productId: string, nextQty: number) {
    setItems((prev) =>
      prev.map((it) => {
        if (it.productId !== productId) return it;
        const clamped = Math.max(1, Math.min(it.maxAvailable, Math.floor(nextQty) || 1));
        return { ...it, qty: clamped };
      })
    );
  }

  function updateSerial(productId: string, val: string) {
    setItems((prev) =>
      prev.map((it) =>
        it.productId === productId ? { ...it, serialNo: val.slice(0, 80) } : it
      )
    );
  }

  function removeItem(productId: string) {
    if (items.length <= 1) {
      setError('ইনভয়েসে অন্তত ১টি পণ্য থাকতে হবে।');
      return;
    }
    setItems((prev) => prev.filter((it) => it.productId !== productId));
  }

  function handleAddProduct() {
    if (!addProductId) return;
    const prod = products.find((p) => p.id === addProductId);
    if (!prod || prod.stock <= 0) return;
    setItems((prev) => [
      ...prev,
      {
        productId: prod.id,
        name: prod.name,
        sku: prod.sku,
        qty: 1,
        deliveredQty: 0,
        unitPrice: prod.sellingPrice,
        serialNo: '',
        maxAvailable: prod.stock,
      },
    ]);
    setAddProductId('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (dueAmount > 0 && !sale.customerId) {
      setError('সাধারণ ক্রেতার (Walk-in) ইনভয়েসে বকেয়া রাখা যাবে না।');
      return;
    }

    setSaving(true);
    try {
      const res = await apiRequest<{ ok: boolean; sale: SaleInvoice }>(
        `/api/pos/sales/${sale.id}`,
        {
          method: 'PATCH',
          token: session.token,
          body: {
            items: items.map((it) => ({
              productId: it.productId,
              qty: it.qty,
              serialNo: clampStr(it.serialNo, 80),
            })),
            tradeInDiscount: safeTradeIn,
            discount: safeDiscount,
            paidAmount: effectivePaid,
            paymentMethod,
            notes: clampStr(notes, LIMITS.NOTES_MAX),
          },
        }
      );
      await onSaved(res.sale);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ইনভয়েস আপডেট করা যায়নি।');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-xl"
      >
        <div className="h-1.5 bg-gradient-to-r from-blue-600 via-cyan-500 to-pink-500 shrink-0" />
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              ইনভয়েস এডিট · {sale.invoiceNo}
            </h3>
            <p className="text-xs text-slate-500">
              {sale.customerName} {sale.customerPhone ? `· ${sale.customerPhone}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          <div className="bg-amber-50 border border-amber-200 text-amber-900 px-3.5 py-2.5 rounded-lg flex items-start gap-2">
            <Unlock className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              ইনভয়েস নতুন করে এডিট ও সেভ করলে পণ্যের স্টক ও কাস্টমারের হিসাব সমন্বয় হবে এবং এই ইনভয়েসের চালান সেন্ড বাটনটি আনলক হবে।
            </span>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 rounded-lg">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <div className="font-semibold text-slate-800">পণ্যের তালিকা</div>
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
              {items.map((it) => (
                <div key={it.productId} className="p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-900 text-sm">{it.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {formatCurrency(it.unitPrice, cur)} · সর্বোচ্চ: {it.maxAvailable} ·
                        ডেলিভারি হয়েছে: {it.deliveredQty}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateQty(it.productId, it.qty - 1)}
                          className="p-1 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={it.maxAvailable}
                          value={it.qty}
                          onChange={(e) => updateQty(it.productId, Number(e.target.value))}
                          className="w-14 text-center py-1 font-mono font-semibold border border-slate-200 rounded"
                        />
                        <button
                          type="button"
                          onClick={() => updateQty(it.productId, it.qty + 1)}
                          className="p-1 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="w-24 text-right font-mono font-bold text-slate-900">
                        {formatCurrency(it.unitPrice * it.qty, cur)}
                      </div>

                      <button
                        type="button"
                        onClick={() => removeItem(it.productId)}
                        className="p-1.5 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                        title="বাদ দিন"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={it.serialNo}
                    onChange={(e) => updateSerial(it.productId, e.target.value)}
                    placeholder="ব্যাটারি সিরিয়াল নম্বর"
                    className="w-full px-2.5 py-1.5 font-mono text-[11px] border border-slate-200 rounded"
                  />
                </div>
              ))}
            </div>

            {availableToAdd.length > 0 && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                <select
                  value={addProductId}
                  onChange={(e) => setAddProductId(e.target.value)}
                  className="flex-1 min-w-0 px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">আরও পণ্য যোগ করতে সিলেক্ট করুন...</option>
                  {availableToAdd.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatCurrency(p.sellingPrice, cur)} · স্টক {p.stock})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!addProductId}
                  onClick={handleAddProduct}
                  className="px-3 py-2 bg-slate-900 text-white font-semibold rounded-lg disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  যোগ করুন
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div>
              <label className="block text-slate-600 mb-1">পুরাতন ব্যাটারি ছাড়</label>
              <input
                type="number"
                min={0}
                value={tradeInDiscount}
                onChange={(e) => setTradeInDiscount(Number(e.target.value) || 0)}
                className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">অতিরিক্ত ডিসকাউন্ট</label>
              <input
                type="number"
                min={0}
                value={discount}
                onChange={(e) => setDiscount(Number(e.target.value) || 0)}
                className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">পেমেন্ট মাধ্যম</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
              >
                <option value="cash">নগদ</option>
                <option value="bkash">bKash</option>
                <option value="nagad">Nagad</option>
                <option value="bank">Bank</option>
                <option value="due">বাকি</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">জমা টাকা (৳)</label>
              <input
                type="number"
                min={0}
                max={netTotal}
                disabled={paymentMethod === 'due'}
                value={paymentMethod === 'due' ? '0' : paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg disabled:bg-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-600 mb-1">ইনভয়েস নোট</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={LIMITS.NOTES_MAX}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 font-mono">
            <div>
              মোট বিল: <span className="font-bold text-slate-900">{formatCurrency(netTotal, cur)}</span>
            </div>
            <div>
              জমা: <span className="font-bold text-emerald-700">{formatCurrency(effectivePaid, cur)}</span>
            </div>
            <div>
              বাকি: <span className="font-bold text-red-600">{formatCurrency(dueAmount, cur)}</span>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-200/60 rounded-lg cursor-pointer"
          >
            বাতিল
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-60 cursor-pointer shadow-xs"
          >
            {saving ? 'আপডেট হচ্ছে...' : 'ইনভয়েস সেভ ও আনলক করুন'}
          </button>
        </div>
      </form>
    </div>
  );
}
