import { useMemo, useState } from 'react';
import {
  Barcode,
  BatteryCharging,
  CheckCircle2,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/apiClient';
import type {
  AuthSession,
  BatteryCategory,
  BatteryProduct,
  Customer,
  PaymentMethod,
  SaleInvoice,
  ShopSettings,
} from '../lib/types';
import {
  CATEGORY_LABELS,
  clampNum,
  clampStr,
  formatCurrency,
  getProductImageSrc,
  LIMITS,
  validatePhone,
} from '../lib/validation';
import { ReceiptModal } from './ReceiptModal';

interface CartEntry {
  product: BatteryProduct;
  qty: number;
  serialNo: string;
}

interface PosTerminalProps {
  session: AuthSession;
  products: BatteryProduct[];
  customers: Customer[];
  shopSettings: ShopSettings;
  smsEnabled: boolean;
  onRefresh: () => Promise<void>;
}

function ProductThumb({
  imageKey,
  imageUrl,
  alt,
  className = 'w-full h-28 object-cover bg-slate-100',
}: {
  imageKey: BatteryProduct['imageKey'];
  imageUrl?: string;
  alt: string;
  className?: string;
}) {
  const src = getProductImageSrc({ imageKey, imageUrl });
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = failedSrc === src;

  if (failed) {
    return (
      <div className={`${className} flex items-center justify-center text-slate-400 bg-slate-100`}>
        <BatteryCharging className="w-6 h-6" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={className}
    />
  );
}

export function PosTerminal({
  session,
  products,
  customers,
  shopSettings,
  smsEnabled,
  onRefresh,
}: PosTerminalProps) {
  // Top cart code/product quick-search & customer search
  const [codeQuery, setCodeQuery] = useState('');
  const [codeFocused, setCodeFocused] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');

  // Bottom "All Batteries" catalog filters
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | BatteryCategory>('all');

  const [cart, setCart] = useState<CartEntry[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('walkin');
  const [walkInName, setWalkInName] = useState('সাধারণ ক্রেতা (Walk-in)');
  const [walkInPhone, setWalkInPhone] = useState('');

  const [tradeInDiscount, setTradeInDiscount] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [paidInput, setPaidInput] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [sendSms, setSendSms] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [completedSale, setCompletedSale] = useState<SaleInvoice | null>(null);

  const [showQuickCust, setShowQuickCust] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [newCustVehicle, setNewCustVehicle] = useState('');
  const [creatingCust, setCreatingCust] = useState(false);

  const cur = shopSettings.currencySymbol || '৳';

  // Quick code / SKU search matches inside Billing Cart
  const codeMatches = useMemo(() => {
    const q = codeQuery.trim().toLowerCase();
    const list = q
      ? products.filter(
          (p) =>
            p.sku.toLowerCase().includes(q) ||
            p.name.toLowerCase().includes(q) ||
            p.brand.toLowerCase().includes(q) ||
            p.voltage.toLowerCase().includes(q) ||
            `${p.capacityAh}ah`.includes(q) ||
            String(p.capacityAh).includes(q)
        )
      : products.filter((p) => p.stock > 0);
    // Prioritize exact SKU or prefix SKU matches first
    return [...list]
      .sort((a, b) => {
        if (!q) return 0;
        const aExact = a.sku.toLowerCase() === q ? 0 : a.sku.toLowerCase().startsWith(q) ? 1 : 2;
        const bExact = b.sku.toLowerCase() === q ? 0 : b.sku.toLowerCase().startsWith(q) ? 1 : 2;
        return aExact - bExact;
      })
      .slice(0, 8);
  }, [products, codeQuery]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.vehicleOrUse.toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        `${p.capacityAh}ah`.includes(q)
      );
    });
  }, [products, search, category]);

  const subtotal = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.product.sellingPrice * entry.qty, 0),
    [cart]
  );

  const safeTradeIn = clampNum(tradeInDiscount, 0, subtotal);
  const safeDiscount = clampNum(discount, 0, Math.max(0, subtotal - safeTradeIn));
  const netTotal = Math.max(0, subtotal - safeTradeIn - safeDiscount);

  const effectivePaid = useMemo(() => {
    if (paymentMethod === 'due') return 0;
    if (paidInput === '') return netTotal;
    return clampNum(Number(paidInput), 0, netTotal);
  }, [paymentMethod, paidInput, netTotal]);

  const dueAmount = Math.max(0, netTotal - effectivePaid);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  function addToCart(product: BatteryProduct): boolean {
    setFeedback(null);
    if (product.stock <= 0) {
      setFeedback({ type: 'err', text: `${product.name} স্টকে নেই।` });
      return false;
    }
    let added = true;
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        if (existing.qty >= product.stock) {
          setFeedback({ type: 'err', text: `সর্বোচ্চ স্টক ${product.stock} পিস।` });
          added = false;
          return prev;
        }
        return prev.map((c) =>
          c.product.id === product.id ? { ...c, qty: c.qty + 1 } : c
        );
      }
      if (prev.length >= LIMITS.SALE_ITEMS_MAX) {
        setFeedback({
          type: 'err',
          text: `এক ইনভয়েসে সর্বোচ্চ ${LIMITS.SALE_ITEMS_MAX}টি আইটেম যোগ করা যায়।`,
        });
        added = false;
        return prev;
      }
      return [...prev, { product, qty: 1, serialNo: '' }];
    });
    return added;
  }

  function handleCodeKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = codeQuery.trim().toLowerCase();
    if (!q) return;
    const exactSku = products.find((p) => p.sku.toLowerCase() === q);
    const target = exactSku || (codeMatches.length === 1 ? codeMatches[0] : codeMatches.find((p) => p.stock > 0));
    if (target) {
      if (addToCart(target)) {
        setCodeQuery('');
        setCodeFocused(false);
      }
    } else {
      setFeedback({ type: 'err', text: `"${codeQuery}" কোড বা নামে কোনো ব্যাটারি পাওয়া যায়নি।` });
    }
  }

  function updateCartQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((entry) => {
          if (entry.product.id !== productId) return entry;
          const nextQty = entry.qty + delta;
          if (nextQty <= 0) return null;
          if (nextQty > entry.product.stock) return entry;
          return { ...entry, qty: nextQty };
        })
        .filter((x): x is CartEntry => x !== null)
    );
  }

  function updateSerial(productId: string, serialNo: string) {
    setCart((prev) =>
      prev.map((entry) =>
        entry.product.id === productId
          ? { ...entry, serialNo: serialNo.slice(0, 80) }
          : entry
      )
    );
  }

  function removeFromCart(productId: string) {
    setCart((prev) => prev.filter((c) => c.product.id !== productId));
  }

  async function handleQuickCreateCustomer(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = clampStr(newCustName, LIMITS.NAME_MAX);
    const cleanPhone = clampStr(newCustPhone, LIMITS.PHONE_MAX);
    if (!cleanName || !validatePhone(cleanPhone)) {
      setFeedback({ type: 'err', text: 'সঠিক নাম এবং ৬-২৪ অঙ্কের মোবাইল নম্বর দিন।' });
      return;
    }

    setCreatingCust(true);
    try {
      const res = await apiRequest<{ ok: boolean; customer: Customer }>('/api/pos/customers', {
        method: 'POST',
        token: session.token,
        body: {
          name: cleanName,
          phone: cleanPhone,
          address: clampStr(newCustAddress, LIMITS.ADDRESS_MAX),
          vehicleOrUse: clampStr(newCustVehicle, LIMITS.VEHICLE_MAX),
        },
      });
      await onRefresh();
      setSelectedCustomerId(res.customer.id);
      setCustomerSearch('');
      setShowQuickCust(false);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustAddress('');
      setNewCustVehicle('');
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'কাস্টমার যোগ করা যায়নি।',
      });
    } finally {
      setCreatingCust(false);
    }
  }

  async function handleCheckout() {
    setFeedback(null);
    if (cart.length === 0) {
      setFeedback({ type: 'err', text: 'কার্টে অন্তত একটি ব্যাটারি যোগ করুন।' });
      return;
    }
    if (dueAmount > 0 && !selectedCustomer) {
      setFeedback({
        type: 'err',
        text: 'বাকিতে বিক্রির জন্য কাস্টমার তালিকা থেকে কাস্টমার নির্বাচন করুন বা নতুন কাস্টমার যোগ করুন।',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; sale: SaleInvoice }>('/api/pos/checkout', {
        method: 'POST',
        token: session.token,
        body: {
          customerId: selectedCustomer ? selectedCustomer.id : '',
          customerName: selectedCustomer
            ? selectedCustomer.name
            : clampStr(walkInName || 'সাধারণ ক্রেতা', LIMITS.NAME_MAX),
          customerPhone: selectedCustomer
            ? selectedCustomer.phone
            : clampStr(walkInPhone, LIMITS.PHONE_MAX),
          items: cart.map((c) => ({
            productId: c.product.id,
            qty: c.qty,
            serialNo: c.serialNo,
          })),
          tradeInDiscount: safeTradeIn,
          discount: safeDiscount,
          paidAmount: effectivePaid,
          paymentMethod,
          notes: clampStr(notes, LIMITS.NOTES_MAX),
          sendSms,
        },
      });

      setCompletedSale(res.sale);
      setCart([]);
      setTradeInDiscount(0);
      setDiscount(0);
      setPaidInput('');
      setNotes('');
      setFeedback({
        type: 'ok',
        text: `বিক্রি সম্পন্ন হয়েছে (${res.sale.invoiceNo}) · চালান পেন্ডিং ঘরে পাঠানো হয়েছে।`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'চেকআউট সম্পন্ন করা যায়নি।',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* TOP: Large Full-Width Billing Cart starting from the Left */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-blue-600 via-cyan-500 to-pink-500" />
        <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 sm:space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <ShoppingCart className="w-5 h-5 text-blue-600" />
              <h2 className="text-base sm:text-lg font-bold text-slate-900">বিলিং কার্ট</h2>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-gradient-to-r from-blue-600 to-cyan-500 text-white text-xs font-mono tabular-nums font-bold shadow-xs">
                {cart.reduce((s, c) => s + c.qty, 0)} আইটেম
              </span>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCart([]);
                  setFeedback(null);
                }}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
              >
                <X className="w-3.5 h-3.5" />
                <span>কার্ট খালি করুন</span>
              </button>
            )}
          </div>

          {/* Row 1: Customer Add/Select + Code Search Product Selector */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
            {/* Customer Selection & Add */}
            <div className="lg:col-span-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800">
                  কাস্টমার নির্বাচন ও এড
                </label>
                <button
                  type="button"
                  onClick={() => setShowQuickCust(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer whitespace-nowrap shrink-0 min-h-[36px] shadow-xs transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>নতুন কাস্টমার এড</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <div className="sm:col-span-5 relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="নাম / মোবাইল খুঁজুন..."
                    className="w-full pl-8 pr-2.5 py-2.5 sm:py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="sm:col-span-7 w-full px-3 py-2.5 sm:py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="walkin">নগদ / সাধারণ ক্রেতা (Walk-in)</option>
                  {filteredCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone}){c.dueBalance > 0 ? ` — বাকি: ${c.dueBalance}` : ''}
                    </option>
                  ))}
                </select>
              </div>

            {selectedCustomerId === 'walkin' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={walkInName}
                  onChange={(e) => setWalkInName(e.target.value)}
                  maxLength={LIMITS.NAME_MAX}
                  placeholder="ক্রেতার নাম"
                  className="w-full px-3 py-2.5 sm:py-2 text-xs border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  value={walkInPhone}
                  onChange={(e) => setWalkInPhone(e.target.value)}
                  maxLength={LIMITS.PHONE_MAX}
                  placeholder="মোবাইল (ঐচ্ছিক)"
                  className="w-full px-3 py-2.5 sm:py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
            )}
          </div>

          {/* Code / SKU Search to Add Product */}
          <div className="lg:col-span-7 space-y-2 relative">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <label className="text-xs font-semibold text-slate-800">
                প্রোডাক্ট কোড (SKU) সার্চ করে বিলে যোগ করুন
              </label>
              <span className="hidden sm:inline text-[11px] text-slate-500">
                কোড লিখে Enter চাপুন অথবা তালিকা থেকে সিলেক্ট করুন
              </span>
            </div>

            <div className="relative">
              <Barcode className="w-4 h-4 text-blue-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={codeQuery}
                onFocus={() => setCodeFocused(true)}
                onBlur={() => setTimeout(() => setCodeFocused(false), 180)}
                onChange={(e) => {
                  setCodeQuery(e.target.value);
                  setCodeFocused(true);
                }}
                onKeyDown={handleCodeKeyDown}
                placeholder="প্রোডাক্ট কোড (যেমন: RAF-CAR-80), নাম, ব্র্যান্ড বা Ah লিখে খুঁজুন..."
                className="w-full pl-10 pr-9 py-2.5 text-sm font-mono border-2 border-blue-500 rounded-xl bg-blue-50/20 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              {codeQuery && (
                <button
                  type="button"
                  onClick={() => setCodeQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {(codeFocused || codeQuery.trim().length > 0) && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-lg max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {codeMatches.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500">
                      কোনো ব্যাটারি পাওয়া যায়নি
                    </div>
                  ) : (
                    codeMatches.map((p) => {
                      const out = p.stock <= 0;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={out}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            if (addToCart(p)) {
                              setCodeQuery('');
                              setCodeFocused(false);
                            }
                          }}
                          className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                            out
                              ? 'opacity-50 cursor-not-allowed bg-slate-50'
                              : 'hover:bg-slate-50 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <ProductThumb
                              imageKey={p.imageKey}
                              imageUrl={p.imageUrl}
                              alt={p.name}
                              className="w-11 h-9 rounded object-cover border border-slate-200 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate">
                                {p.name}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 truncate">
                                কোড: {p.sku} · {p.brand} · {p.voltage} {p.capacityAh}Ah
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-right">
                              <div className="text-xs font-mono tabular-nums font-bold text-slate-900">
                                {formatCurrency(p.sellingPrice, cur)}
                              </div>
                              <div
                                className={`text-[11px] font-mono tabular-nums ${
                                  out ? 'text-red-600' : 'text-emerald-700'
                                }`}
                              >
                                {out ? 'স্টক শেষ' : `স্টক: ${p.stock}`}
                              </div>
                            </div>
                            <span className="px-2.5 py-1 text-[11px] font-semibold bg-blue-600 text-white rounded-md whitespace-nowrap">
                              + যোগ
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Wide Billing Cart Items (Mobile Cards + Desktop Table) */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          {cart.length === 0 ? (
            <div className="py-8 px-4 text-center text-xs font-medium text-amber-800 bg-amber-50/80 border border-amber-200/80 rounded-xl">
              উপরের কোড সার্চ বক্সে কোড লিখে অথবা নিচের &ldquo;সকল ব্যাটারি&rdquo; তালিকা থেকে প্রোডাক্ট ক্লিক করে বিলে যোগ করুন
            </div>
          ) : (
            <>
              {/* Mobile Cart Item Cards */}
              <div className="md:hidden divide-y divide-slate-100">
                {cart.map((entry) => (
                  <div key={entry.product.id} className="p-3 space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <ProductThumb
                        imageKey={entry.product.imageKey}
                        imageUrl={entry.product.imageUrl}
                        alt={entry.product.name}
                        className="w-12 h-10 rounded object-cover border border-slate-200 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900 text-xs leading-snug">
                          {entry.product.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {entry.product.sku} · {formatCurrency(entry.product.sellingPrice, cur)}/পিস
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFromCart(entry.product.id)}
                        className="p-2 text-red-500 hover:bg-red-50 rounded-lg cursor-pointer shrink-0"
                        aria-label="Remove"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateCartQty(entry.product.id, -1)}
                          className="w-10 h-10 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                          aria-label="Decrease"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-9 text-center text-sm font-mono tabular-nums font-bold">
                          {entry.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(entry.product.id, 1)}
                          className="w-10 h-10 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                          aria-label="Increase"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-slate-500">লাইন মোট</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-slate-900">
                          {formatCurrency(entry.product.sellingPrice * entry.qty, cur)}
                        </div>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={entry.serialNo}
                      onChange={(e) => updateSerial(entry.product.id, e.target.value)}
                      maxLength={80}
                      placeholder="সিরিয়াল / ওয়ারেন্টি নং (ঐচ্ছিক)"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                    />
                  </div>
                ))}
              </div>

              {/* Desktop Cart Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2.5 px-4 font-medium">ব্যাটারি ও কোড (SKU)</th>
                      <th className="py-2.5 px-3 font-medium text-right">দর</th>
                      <th className="py-2.5 px-3 font-medium text-center">পরিমাণ</th>
                      <th className="py-2.5 px-3 font-medium">সিরিয়াল / ওয়ারেন্টি নং (ঐচ্ছিক)</th>
                      <th className="py-2.5 px-4 font-medium text-right">মোট</th>
                      <th className="py-2.5 px-3 font-medium text-center">মুছুন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {cart.map((entry) => (
                      <tr key={entry.product.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-3">
                            <ProductThumb
                              imageKey={entry.product.imageKey}
                              imageUrl={entry.product.imageUrl}
                              alt={entry.product.name}
                              className="w-10 h-8 rounded object-cover border border-slate-200 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 text-xs sm:text-sm truncate max-w-xs">
                                {entry.product.name}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                {entry.product.sku} · {entry.product.voltage}{' '}
                                {entry.product.capacityAh}Ah · {entry.product.warrantyMonths}M
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                          {formatCurrency(entry.product.sellingPrice, cur)}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => updateCartQty(entry.product.id, -1)}
                              className="p-1.5 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                              aria-label="Decrease"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-8 text-center text-xs font-mono tabular-nums font-semibold">
                              {entry.qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(entry.product.id, 1)}
                              className="p-1.5 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                              aria-label="Increase"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 min-w-[200px]">
                          <input
                            type="text"
                            value={entry.serialNo}
                            onChange={(e) => updateSerial(entry.product.id, e.target.value)}
                            maxLength={80}
                            placeholder="সিরিয়াল / ওয়ারেন্টি নং"
                            className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                          />
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                          {formatCurrency(entry.product.sellingPrice * entry.qty, cur)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => removeFromCart(entry.product.id)}
                            className="p-1.5 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                            aria-label="Remove"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Row 3: Subtotal, Old Battery Trade-In Discount, Discount, Net Total & Payment Method */}
        <div className="pt-4 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-end">
          <div className="lg:col-span-8 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3">
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  মোট মূল্য (Subtotal)
                </label>
                <div className="px-3 py-2.5 sm:py-2 text-sm font-mono tabular-nums font-bold text-slate-900 bg-slate-100 border border-slate-200 rounded-lg">
                  {formatCurrency(subtotal, cur)}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-amber-800 mb-1">
                  পুরাতন ব্যাটারি ছাড় (৳)
                </label>
                <input
                  type="number"
                  min={0}
                  value={tradeInDiscount || ''}
                  onChange={(e) => setTradeInDiscount(Number(e.target.value) || 0)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-sm font-mono font-bold text-amber-950 bg-amber-50 border border-amber-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-emerald-800 mb-1">
                  ডিসকাউন্ট (৳)
                </label>
                <input
                  type="number"
                  min={0}
                  value={discount || ''}
                  onChange={(e) => setDiscount(Number(e.target.value) || 0)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-sm font-mono font-bold text-emerald-950 bg-emerald-50 border border-emerald-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  পেমেন্ট মাধ্যম
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 h-[38px]"
                >
                  <option value="cash">নগদ (Cash)</option>
                  <option value="bkash">বিকাশ (bKash)</option>
                  <option value="nagad">নগদ (Nagad)</option>
                  <option value="bank">ব্যাংক / কার্ড</option>
                  <option value="due">সম্পূর্ণ বাকি (Due)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-sky-800 mb-1">
                  জমা টাকা (Paid)
                </label>
                <input
                  type="number"
                  min={0}
                  max={netTotal}
                  disabled={paymentMethod === 'due'}
                  value={paymentMethod === 'due' ? 0 : paidInput}
                  onChange={(e) => setPaidInput(e.target.value)}
                  placeholder={String(netTotal)}
                  className="w-full px-3 py-2 text-sm font-mono font-bold text-sky-950 bg-sky-50 border border-sky-200 rounded-lg disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
              <div className="sm:col-span-7">
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={LIMITS.NOTES_MAX}
                  placeholder="ইনভয়েস নোট (ঐচ্ছিক)"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              {smsEnabled && (
                <label className="sm:col-span-5 flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendSms}
                    onChange={(e) => setSendSms(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>কাস্টমারকে ইনভয়েস SMS পাঠান</span>
                </label>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-3 bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 text-white rounded-2xl p-4 shadow-md">
            <div className="flex justify-between items-center text-sm font-bold">
              <span className="text-blue-50">সর্বমোট বিল</span>
              <span className="font-mono tabular-nums text-xl font-extrabold text-amber-300">
                {formatCurrency(netTotal, cur)}
              </span>
            </div>
            {dueAmount > 0 && (
              <div className="flex justify-between items-center text-xs font-semibold text-amber-200 bg-white/10 px-2.5 py-1 rounded-lg">
                <span>বাকি থাকবে (Due)</span>
                <span className="font-mono tabular-nums">{formatCurrency(dueAmount, cur)}</span>
              </div>
            )}
            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={handleCheckout}
              className="w-full py-3 px-4 bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-bold rounded-xl disabled:opacity-60 transition-colors cursor-pointer shadow-sm"
            >
              {submitting
                ? 'প্রসেস হচ্ছে...'
                : `বিক্রি সম্পন্ন করুন · ${formatCurrency(netTotal, cur)}`}
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-xl text-xs border flex items-center gap-2 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {feedback.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{feedback.text}</span>
          </div>
        )}
        </div>
      </section>

      {/* BOTTOM: All Batteries Visual Catalog */}
      <section className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
            <h3 className="text-sm font-bold text-slate-900">
              সকল ব্যাটারি <span className="font-mono text-blue-600">({filteredProducts.length} টি মডেল)</span>
            </h3>
            <div className="relative w-full sm:flex-1 sm:max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ব্যাটারির নাম, ব্র্যান্ড, SKU বা Ah দিয়ে খুঁজুন..."
                className="w-full pl-10 pr-4 py-2.5 sm:py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {(['all', 'automotive', 'ips', 'motorcycle', 'solar', 'ups'] as const).map((cat) => {
              const isSelected = category === cat;
              const styleMap: Record<typeof cat, { active: string; idle: string }> = {
                all: {
                  active: 'bg-slate-900 text-white border-slate-900 shadow-xs',
                  idle: 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200',
                },
                automotive: {
                  active: 'bg-sky-600 text-white border-sky-600 shadow-xs',
                  idle: 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100',
                },
                ips: {
                  active: 'bg-amber-600 text-white border-amber-600 shadow-xs',
                  idle: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100',
                },
                motorcycle: {
                  active: 'bg-rose-600 text-white border-rose-600 shadow-xs',
                  idle: 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100',
                },
                solar: {
                  active: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
                  idle: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100',
                },
                ups: {
                  active: 'bg-violet-600 text-white border-violet-600 shadow-xs',
                  idle: 'bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100',
                },
              };
              const classes = isSelected ? styleMap[cat].active : styleMap[cat].idle;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3.5 py-2 sm:py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${classes}`}
                >
                  {cat === 'all' ? 'সকল ব্যাটারি' : CATEGORY_LABELS[cat]}
                </button>
              );
            })}
          </div>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center shadow-xs">
            <BatteryCharging className="w-8 h-8 text-blue-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-700">কোনো ব্যাটারি পাওয়া যায়নি</p>
            <p className="text-xs text-slate-500 mt-1">
              স্টক ম্যানেজমেন্ট থেকে নতুন ব্যাটারি যোগ করুন বা নমুনা ডাটা লোড করুন।
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-4">
            {filteredProducts.map((p) => {
              const outOfStock = p.stock <= 0;
              const lowStock = p.stock > 0 && p.stock <= p.minStockAlert;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => addToCart(p)}
                  className={`text-left bg-white border border-slate-200 rounded-2xl overflow-hidden transition-all flex flex-col shadow-xs ${
                    outOfStock
                      ? 'opacity-55 cursor-not-allowed'
                      : 'hover:border-blue-500 hover:shadow-md active:scale-[0.99] cursor-pointer'
                  }`}
                >
                  <ProductThumb
                    imageKey={p.imageKey}
                    imageUrl={p.imageUrl}
                    alt={p.name}
                    className="w-full h-24 sm:h-28 object-cover bg-slate-100"
                  />
                  <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <div className="text-[10px] sm:text-[11px] text-slate-500 flex flex-wrap items-center gap-1">
                        <span className="font-mono font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                          {p.sku}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{p.brand}</span>
                        <span className="hidden sm:inline" aria-hidden="true">·</span>
                        <span className="font-mono">{p.voltage} {p.capacityAh}Ah</span>
                      </div>
                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 mt-1.5 line-clamp-2">
                        {p.name}
                      </h3>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 gap-1">
                      <span className="font-mono tabular-nums text-xs sm:text-sm font-extrabold text-blue-700">
                        {formatCurrency(p.sellingPrice, cur)}
                      </span>
                      <span
                        className={`text-[10px] sm:text-xs font-mono tabular-nums font-semibold px-1.5 py-0.5 rounded ${
                          outOfStock
                            ? 'bg-rose-50 text-rose-700'
                            : lowStock
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {outOfStock ? 'স্টক শেষ' : `স্টক: ${p.stock}`}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {showQuickCust && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleQuickCreateCustomer}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">নতুন কাস্টমার যোগ করুন</h3>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">নাম *</label>
                <input
                  type="text"
                  required
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  maxLength={LIMITS.NAME_MAX}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">মোবাইল *</label>
                <input
                  type="text"
                  required
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  maxLength={LIMITS.PHONE_MAX}
                  placeholder="017XXXXXXXX"
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">গাড়ি / ব্যবহার</label>
                <input
                  type="text"
                  value={newCustVehicle}
                  onChange={(e) => setNewCustVehicle(e.target.value)}
                  maxLength={LIMITS.VEHICLE_MAX}
                  placeholder="যেমন: Home IPS / Toyota Car"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ঠিকানা</label>
                <input
                  type="text"
                  value={newCustAddress}
                  onChange={(e) => setNewCustAddress(e.target.value)}
                  maxLength={LIMITS.ADDRESS_MAX}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowQuickCust(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={creatingCust}
                className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                {creatingCust ? 'সেভ হচ্ছে...' : 'সেভ করুন'}
              </button>
            </div>
          </form>
        </div>
      )}

      {completedSale && (
        <ReceiptModal
          sale={completedSale}
          shop={shopSettings}
          onClose={() => setCompletedSale(null)}
        />
      )}
    </div>
  );
}
