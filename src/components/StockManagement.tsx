import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  Database,
  Edit3,
  Minus,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/apiClient';
import { triggerReportPrint } from '../lib/printHelper';
import { SAMPLE_BATTERIES, SAMPLE_CUSTOMERS } from '../lib/sampleData';
import type {
  AuthSession,
  BatteryCategory,
  BatteryImageKey,
  BatteryProduct,
} from '../lib/types';
import {
  CATEGORY_LABELS,
  clampNum,
  clampStr,
  compressImageFile,
  formatCurrency,
  getProductImageSrc,
  IMAGE_MAP,
  LIMITS,
} from '../lib/validation';

interface StockManagementProps {
  session: AuthSession;
  products: BatteryProduct[];
  currencySymbol: string;
  onRefresh: () => Promise<void>;
}

interface ProductFormState {
  name: string;
  brand: string;
  category: BatteryCategory;
  sku: string;
  voltage: string;
  capacityAh: string;
  purchasePrice: string;
  sellingPrice: string;
  stock: string;
  minStockAlert: string;
  warrantyMonths: string;
  imageKey: BatteryImageKey;
  imageUrl: string;
}

const EMPTY_FORM: ProductFormState = {
  name: '',
  brand: '',
  category: 'automotive',
  sku: '',
  voltage: '12V',
  capacityAh: '80',
  purchasePrice: '0',
  sellingPrice: '0',
  stock: '0',
  minStockAlert: '3',
  warrantyMonths: '18',
  imageKey: 'car',
  imageUrl: '',
};

const PRESET_OPTIONS: Array<{ key: BatteryImageKey; label: string }> = [
  { key: 'car', label: 'গাড়ি (Car)' },
  { key: 'ips', label: 'আইপিএস (IPS)' },
  { key: 'bike', label: 'বাইক (Bike)' },
  { key: 'solar', label: 'সোলার (Solar)' },
];

function StockThumb({
  src,
  alt,
  className = 'w-12 h-10 rounded-lg object-cover bg-slate-100 border border-slate-200 shrink-0',
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) {
    return (
      <div
        className={`${className} flex items-center justify-center text-slate-400`}
        aria-label={alt}
      >
        <BatteryCharging className="w-5 h-5" />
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

export function StockManagement({
  session,
  products,
  currencySymbol,
  onRefresh,
}: StockManagementProps) {
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'low' | 'out'>('all');
  const [catFilter, setCatFilter] = useState<'all' | BatteryCategory>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<BatteryProduct | null>(null);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [imgError, setImgError] = useState('');
  const [previewProduct, setPreviewProduct] = useState<BatteryProduct | null>(null);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [printingStock, setPrintingStock] = useState(false);
  const [notice, setNotice] = useState('');

  const stats = useMemo(() => {
    const totalUnits = products.reduce((s, p) => s + p.stock, 0);
    const totalValue = products.reduce((s, p) => s + p.stock * p.purchasePrice, 0);
    const lowCount = products.filter((p) => p.stock <= p.minStockAlert).length;
    return { skuCount: products.length, totalUnits, totalValue, lowCount };
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== 'all' && p.category !== catFilter) return false;
      if (stockFilter === 'in_stock' && p.stock <= 0) return false;
      if (stockFilter === 'low' && (p.stock === 0 || p.stock > p.minStockAlert)) return false;
      if (stockFilter === 'out' && p.stock !== 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.voltage.toLowerCase().includes(q) ||
        `${p.capacityAh}ah`.includes(q)
      );
    });
  }, [products, search, stockFilter, catFilter]);

  function openAdd() {
    setEditingProduct(null);
    setForm(EMPTY_FORM);
    setImgError('');
    setModalOpen(true);
  }

  function openEdit(p: BatteryProduct) {
    setEditingProduct(p);
    setImgError('');
    setForm({
      name: p.name,
      brand: p.brand,
      category: p.category,
      sku: p.sku,
      voltage: p.voltage,
      capacityAh: String(p.capacityAh),
      purchasePrice: String(p.purchasePrice),
      sellingPrice: String(p.sellingPrice),
      stock: String(p.stock),
      minStockAlert: String(p.minStockAlert),
      warrantyMonths: String(p.warrantyMonths),
      imageKey: p.imageKey,
      imageUrl: p.imageUrl || '',
    });
    setModalOpen(true);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImgError('');
    setUploadingImg(true);
    try {
      const compressed = await compressImageFile(file, 480);
      setForm((prev) => ({ ...prev, imageUrl: compressed }));
    } catch (err) {
      setImgError(err instanceof Error ? err.message : 'ছবি আপলোড করা যায়নি।');
    } finally {
      setUploadingImg(false);
    }
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice('');

    const payload = {
      name: clampStr(form.name, LIMITS.PRODUCT_NAME_MAX),
      brand: clampStr(form.brand, LIMITS.BRAND_MAX),
      category: form.category,
      sku: clampStr(form.sku, LIMITS.SKU_MAX),
      voltage: clampStr(form.voltage || '12V', LIMITS.VOLTAGE_MAX),
      capacityAh: clampNum(Number(form.capacityAh), 0, 5000),
      purchasePrice: clampNum(Number(form.purchasePrice), 0, 10_000_000),
      sellingPrice: clampNum(Number(form.sellingPrice), 0, 10_000_000),
      stock: clampNum(Math.floor(Number(form.stock)), 0, 100_000),
      minStockAlert: clampNum(Math.floor(Number(form.minStockAlert)), 0, 10_000),
      warrantyMonths: clampNum(Math.floor(Number(form.warrantyMonths)), 0, 240),
      imageKey: form.imageKey,
      imageUrl: form.imageUrl.trim(),
    };

    try {
      if (editingProduct) {
        await apiRequest(`/api/pos/products/${editingProduct.id}`, {
          method: 'PATCH',
          token: session.token,
          body: payload,
        });
        setNotice('ব্যাটারির তথ্য আপডেট হয়েছে।');
      } else {
        await apiRequest('/api/pos/products', {
          method: 'POST',
          token: session.token,
          body: payload,
        });
        setNotice('নতুন ব্যাটারি স্টকে যুক্ত হয়েছে।');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickStock(product: BatteryProduct, delta: number) {
    const nextStock = Math.max(0, product.stock + delta);
    try {
      await apiRequest(`/api/pos/products/${product.id}`, {
        method: 'PATCH',
        token: session.token,
        body: { stock: nextStock },
      });
      await onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'স্টক আপডেট করা যায়নি।');
    }
  }

  async function handleDeleteProduct(product: BatteryProduct) {
    try {
      await apiRequest(`/api/pos/products/${product.id}`, {
        method: 'DELETE',
        token: session.token,
      });
      setNotice(`${product.name} ডিলিট করা হয়েছে।`);
      await onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'ডিলিট করা যায়নি।');
    }
  }

  async function handleSeedSampleCatalog() {
    if (seeding) return;
    setSeeding(true);
    setNotice('');
    try {
      await apiRequest('/api/pos/seed-sample', {
        method: 'POST',
        token: session.token,
        body: { batteries: SAMPLE_BATTERIES, customers: SAMPLE_CUSTOMERS },
      });
      setNotice('নমুনা ৬টি ব্যাটারি ও ৩টি কাস্টমার সফলভাবে লোড হয়েছে।');
      await onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'নমুনা ডাটা লোড করা যায়নি।');
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1 bg-gradient-to-r from-blue-600 to-cyan-500" />
          <div className="p-4">
            <div className="text-xs font-medium text-slate-500">মোট প্রোডাক্ট মডেল (SKU)</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
              {stats.skuCount}
            </div>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1 bg-gradient-to-r from-indigo-500 to-violet-500" />
          <div className="p-4">
            <div className="text-xs font-medium text-slate-500">মোট স্টক সংখ্যা</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-indigo-700 mt-1">
              {stats.totalUnits} পিস
            </div>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1 bg-gradient-to-r from-emerald-500 to-teal-500" />
          <div className="p-4">
            <div className="text-xs font-medium text-slate-500">মোট স্টক মূল্য (ক্রয়)</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {formatCurrency(stats.totalValue, currencySymbol)}
            </div>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div
            className={`h-1 ${
              stats.lowCount > 0
                ? 'bg-gradient-to-r from-amber-400 to-orange-500'
                : 'bg-gradient-to-r from-emerald-500 to-cyan-500'
            }`}
          />
          <div className="p-4">
            <div className="text-xs font-medium text-slate-500">লো-স্টক এলার্ট</div>
            <div
              className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                stats.lowCount > 0 ? 'text-amber-600' : 'text-emerald-700'
              }`}
            >
              {stats.lowCount} মডেল
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-0 sm:max-w-sm">
            <Search className="w-4 h-4 text-blue-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="প্রোডাক্ট নাম, ব্র্যান্ড, SKU বা Ah খুঁজুন..."
              className="w-full pl-9 pr-3 py-2.5 sm:py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as 'all' | BatteryCategory)}
              className="w-full sm:w-auto px-3 py-2.5 sm:py-2 text-xs font-semibold border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">সকল ক্যাটাগরি</option>
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value as typeof stockFilter)}
              className="w-full sm:w-auto px-3 py-2.5 sm:py-2 text-xs font-semibold border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">সকল স্টক অবস্থা</option>
              <option value="in_stock">স্টক আছে</option>
              <option value="low">লো-স্টক</option>
              <option value="out">স্টক শেষ (0)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => triggerReportPrint(setPrintingStock)}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs font-semibold border border-sky-200 bg-sky-50 text-sky-800 rounded-xl hover:bg-sky-100 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>স্টক প্রিন্ট</span>
          </button>
          {products.length === 0 && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedSampleCatalog}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 text-xs font-semibold border border-emerald-200 bg-emerald-50 text-emerald-800 rounded-xl hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{seeding ? 'লোড হচ্ছে...' : 'নমুনা ডাটা'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={openAdd}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 text-xs font-bold bg-gradient-to-r from-blue-600 to-cyan-500 text-white rounded-xl hover:from-blue-700 hover:to-cyan-600 cursor-pointer whitespace-nowrap shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন ব্যাটারি যোগ করুন</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-2.5 rounded-xl">
          {notice}
        </div>
      )}

      <div
        className={`bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs ${
          printingStock ? 'pos-print-report-active' : ''
        }`}
      >
        <div className="h-1 bg-gradient-to-r from-blue-600 via-cyan-500 to-violet-500 no-print" />
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-900">
            প্রোডাক্ট লিস্ট ও স্টক <span className="font-mono text-blue-700">({filtered.length} টি মডেল · মোট{' '}
            {filtered.reduce((s, p) => s + p.stock, 0)} পিস)</span>
          </h3>
          {stats.lowCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{stats.lowCount} টি মডেল লো-স্টক</span>
            </span>
          )}
        </div>

        {/* Mobile Card View (hidden on print & md+) */}
        <div className="md:hidden print:hidden divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">তালিকায় কোনো ব্যাটারি নেই</div>
          ) : (
            filtered.map((p) => {
              const isOut = p.stock === 0;
              const isLow = p.stock > 0 && p.stock <= p.minStockAlert;
              return (
                <div key={p.id} className="p-3.5 space-y-3">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => setPreviewProduct(p)}
                      className="shrink-0 rounded-lg overflow-hidden hover:opacity-90 cursor-pointer"
                      title="ছবি বড় করে দেখুন"
                    >
                      <StockThumb src={getProductImageSrc(p)} alt={p.name} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-sm text-slate-900 leading-snug">
                        {p.name}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {p.sku} · {p.voltage} {p.capacityAh}Ah · {p.warrantyMonths}M
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {CATEGORY_LABELS[p.category]}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 border border-slate-100 rounded-lg p-2.5">
                    <div>
                      <div className="text-[10px] text-slate-500">ক্রয়</div>
                      <div className="font-mono tabular-nums text-slate-700">
                        {formatCurrency(p.purchasePrice, currencySymbol)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">বিক্রয়</div>
                      <div className="font-mono tabular-nums font-bold text-slate-900">
                        {formatCurrency(p.sellingPrice, currencySymbol)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-500">অবস্থা</div>
                      <div
                        className={`font-semibold ${
                          isOut ? 'text-red-600' : isLow ? 'text-amber-600' : 'text-emerald-700'
                        }`}
                      >
                        {isOut ? 'স্টক শেষ' : isLow ? 'লো-স্টক' : 'স্টক আছে'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleQuickStock(p, -1)}
                        className="w-10 h-10 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                        aria-label="Stock minus"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span
                        className={`w-10 text-center font-mono tabular-nums text-sm font-bold ${
                          isOut ? 'text-red-600' : isLow ? 'text-amber-600' : 'text-slate-900'
                        }`}
                      >
                        {p.stock}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleQuickStock(p, 1)}
                        className="w-10 h-10 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                        aria-label="Stock plus"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer min-h-[40px]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>এডিট</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(p)}
                        className="p-2.5 text-red-500 border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
                        title="ডিলিট"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop & Print Table */}
        <div className="hidden md:block print:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <th className="py-3 px-4 font-medium">ব্যাটারি মডেল ও বিবরণ</th>
                <th className="py-3 px-4 font-medium">ক্যাটাগরি</th>
                <th className="py-3 px-4 font-medium text-right">ক্রয় মূল্য</th>
                <th className="py-3 px-4 font-medium text-right">বিক্রয় মূল্য</th>
                <th className="py-3 px-4 font-medium text-center">স্টক</th>
                <th className="py-3 px-4 font-medium text-right">স্টক মূল্য</th>
                <th className="py-3 px-4 font-medium text-center">অবস্থা</th>
                <th className="py-3 px-4 font-medium text-right no-print">অ্যাকশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-slate-400">
                    তালিকায় কোনো ব্যাটারি নেই
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const isOut = p.stock === 0;
                  const isLow = p.stock > 0 && p.stock <= p.minStockAlert;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setPreviewProduct(p)}
                            className="no-print shrink-0 rounded-lg overflow-hidden hover:opacity-90 cursor-pointer"
                            title="ছবি বড় করে দেখুন"
                          >
                            <StockThumb src={getProductImageSrc(p)} alt={p.name} />
                          </button>
                          <div>
                            <div className="font-semibold text-slate-900">{p.name}</div>
                            <div className="text-xs text-slate-500 font-mono">
                              {p.sku} · {p.voltage} {p.capacityAh}Ah · {p.warrantyMonths}M
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {CATEGORY_LABELS[p.category]}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                        {formatCurrency(p.purchasePrice, currencySymbol)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-blue-700">
                        {formatCurrency(p.sellingPrice, currencySymbol)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleQuickStock(p, -1)}
                            className="p-1 border border-slate-200 rounded hover:bg-slate-100 no-print cursor-pointer"
                            aria-label="Stock minus"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span
                            className={`w-10 text-center font-mono tabular-nums font-bold ${
                              isOut
                                ? 'text-red-600'
                                : isLow
                                  ? 'text-amber-600'
                                  : 'text-slate-900'
                            }`}
                          >
                            {p.stock}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleQuickStock(p, 1)}
                            className="p-1 border border-slate-200 rounded hover:bg-slate-100 no-print cursor-pointer"
                            aria-label="Stock plus"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 text-xs">
                        {formatCurrency(p.stock * p.purchasePrice, currencySymbol)}
                      </td>
                      <td className="py-3 px-4 text-center text-xs font-medium">
                        {isOut ? (
                          <span className="inline-flex px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 font-bold">
                            স্টক শেষ
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 font-bold">
                            লো-স্টক
                          </span>
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-semibold">
                            স্টক আছে
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right no-print">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                            title="এডিট"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(p)}
                            className="p-1.5 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                            title="ডিলিট"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProduct}
            className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-base font-bold text-slate-900">
              {editingProduct ? 'ব্যাটারি আপডেট করুন' : 'নতুন ব্যাটারি যোগ করুন'}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ব্যাটারির নাম ও মডেল *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  maxLength={LIMITS.PRODUCT_NAME_MAX}
                  placeholder="যেমন: Rahimafrooz Lucas Pro 12V 80Ah"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ব্র্যান্ড *</label>
                <input
                  type="text"
                  required
                  value={form.brand}
                  onChange={(e) => setForm({ ...form, brand: e.target.value })}
                  maxLength={LIMITS.BRAND_MAX}
                  placeholder="Rahimafrooz / Hamko"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">SKU / কোড *</label>
                <input
                  type="text"
                  required
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  maxLength={LIMITS.SKU_MAX}
                  placeholder="RAF-CAR-80"
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">ক্যাটাগরি</label>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value as BatteryCategory })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              {/* Product Battery Image Upload + Visual Presets */}
              <div className="sm:col-span-2 border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    ব্যাটারির ছবি (প্রোডাক্ট লিস্ট ও POS-এ দেখাবে)
                  </span>
                  {form.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, imageUrl: '' }))}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 hover:underline cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      <span>কাস্টম ছবি মুছুন</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <StockThumb
                    src={getProductImageSrc({ imageKey: form.imageKey, imageUrl: form.imageUrl })}
                    alt={form.name || 'Battery Preview'}
                    className="w-24 h-20 rounded-lg object-cover bg-white border border-slate-200 shrink-0"
                  />

                  <div className="flex-1 min-w-[200px] space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer whitespace-nowrap">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingImg ? 'আপলোড হচ্ছে...' : 'ছবি আপলোড করুন'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          onChange={handleImageUpload}
                          className="hidden"
                        />
                      </label>
                      <span className="text-[11px] text-slate-500">
                        অথবা নিচের ৪টি ছবি থেকে বেছে নিন
                      </span>
                    </div>

                    <input
                      type="url"
                      value={form.imageUrl.startsWith('data:') ? '' : form.imageUrl}
                      onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                      placeholder={
                        form.imageUrl.startsWith('data:')
                          ? 'আপলোড করা ছবি সেট করা আছে (বদলাতে নতুন ছবি দিন বা URL লিখুন)'
                          : 'অথবা ছবির লিংক দিন (https://...)'
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PRESET_OPTIONS.map((opt) => {
                    const active = !form.imageUrl && form.imageKey === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setForm({ ...form, imageKey: opt.key, imageUrl: '' })}
                        className={`p-1.5 rounded-lg border text-center cursor-pointer transition-colors ${
                          active
                            ? 'border-slate-900 bg-white ring-1 ring-slate-900'
                            : 'border-slate-200 bg-white/80 hover:border-slate-400'
                        }`}
                      >
                        <img
                          src={IMAGE_MAP[opt.key]}
                          alt={opt.label}
                          className="w-full h-11 object-cover rounded"
                        />
                        <div className="text-[10px] font-medium text-slate-700 mt-1 truncate">
                          {opt.label}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {imgError && <div className="text-xs text-red-600">{imgError}</div>}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ভোল্টেজ *</label>
                <input
                  type="text"
                  required
                  value={form.voltage}
                  onChange={(e) => setForm({ ...form, voltage: e.target.value })}
                  maxLength={LIMITS.VOLTAGE_MAX}
                  placeholder="12V"
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ক্ষমতা (Ah) *</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={form.capacityAh}
                  onChange={(e) => setForm({ ...form, capacityAh: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ক্রয় মূল্য (৳) *</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={form.purchasePrice}
                  onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">বিক্রয় মূল্য (৳) *</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={form.sellingPrice}
                  onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">স্টক পরিমাণ *</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  লো-স্টক এলার্ট সীমা
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={form.minStockAlert}
                  onChange={(e) => setForm({ ...form, minStockAlert: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ওয়ারেন্টি (মাস)
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={form.warrantyMonths}
                  onChange={(e) => setForm({ ...form, warrantyMonths: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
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
                className="px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'সেভ হচ্ছে...' : 'সংরক্ষণ করুন'}
              </button>
            </div>
          </form>
        </div>
      )}

      {previewProduct && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          onClick={() => setPreviewProduct(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{previewProduct.name}</h3>
                <p className="text-xs text-slate-500 font-mono">
                  {previewProduct.brand} · {previewProduct.sku} · {previewProduct.voltage}{' '}
                  {previewProduct.capacityAh}Ah
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewProduct(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <StockThumb
              src={getProductImageSrc(previewProduct)}
              alt={previewProduct.name}
              className="w-full max-h-80 object-contain rounded-lg bg-slate-50 border border-slate-200"
            />
          </div>
        </div>
      )}
    </div>
  );
}
