import { Printer, X } from 'lucide-react';
import type { SaleInvoice, ShopSettings } from '../lib/types';
import { formatCurrency } from '../lib/validation';
import { ShopLogo } from './ShopLogo';

interface ReceiptModalProps {
  sale: SaleInvoice;
  shop: ShopSettings;
  onClose: () => void;
}

export function ReceiptSeal({
  isDue,
  dueLabel,
  compact = false,
}: {
  isDue: boolean;
  dueLabel?: string;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <span
        className={`inline-flex items-center justify-center px-2 py-0.5 border-2 rounded-sm font-display font-extrabold tracking-widest uppercase text-[10px] leading-none select-none ${
          isDue
            ? 'border-red-600 text-red-600 bg-red-50/70'
            : 'border-emerald-700 text-emerald-700 bg-emerald-50/70'
        }`}
      >
        {isDue ? 'DUE' : 'PAID'}
      </span>
    );
  }

  return (
    <div
      className={`inline-block p-1 border-2 rounded-md -rotate-6 select-none ${
        isDue
          ? 'border-red-600 text-red-600 bg-red-50/40'
          : 'border-emerald-700 text-emerald-700 bg-emerald-50/40'
      }`}
    >
      <div
        className={`px-4 py-1.5 border text-center rounded-xs ${
          isDue ? 'border-red-600' : 'border-emerald-700'
        }`}
      >
        <div className="font-display text-xl font-extrabold tracking-[0.25em] leading-none">
          {isDue ? 'DUE' : 'PAID'}
        </div>
        <div className="text-[10px] font-semibold tracking-wider mt-1">
          {isDue ? dueLabel || 'বকেয়া আছে' : 'পরিশোধিত'}
        </div>
      </div>
    </div>
  );
}

export function ReceiptModal({ sale, shop, onClose }: ReceiptModalProps) {
  const cur = shop.currencySymbol || '৳';
  const isDue = sale.dueAmount > 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50 no-print">
          <h3 className="text-base font-semibold text-slate-900">
            ইনভয়েস রিসিট · {sale.invoiceNo}
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>প্রিন্ট করুন</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/70 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-6">
          <div id="pos-print-receipt" className="text-slate-900 space-y-4">
            <div className="relative border-b border-dashed border-slate-300 pb-4 flex flex-col items-center text-center">
              <ShopLogo shop={shop} size="md" className="mb-2.5 shadow-xs" />
              <div className="text-[10px] font-mono uppercase tracking-[0.22em] text-slate-500 font-semibold">
                SALES INVOICE
              </div>
              <h2 className="text-xl font-bold tracking-tight mt-0.5">{shop.shopName}</h2>
              {shop.address && (
                <p className="text-xs text-slate-600 mt-1">{shop.address}</p>
              )}
              {shop.phone && (
                <p className="text-xs font-mono text-slate-700 mt-0.5">
                  মোবাইল: {shop.phone}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs border-b border-dashed border-slate-300 pb-3">
              <div>
                <div className="text-slate-500">ইনভয়েস নং</div>
                <div className="font-mono font-semibold">{sale.invoiceNo}</div>
              </div>
              <div className="text-right">
                <div className="text-slate-500">তারিখ</div>
                <div className="font-mono">{sale.saleDate}</div>
              </div>
              <div>
                <div className="text-slate-500">কাস্টমার</div>
                <div className="font-semibold">{sale.customerName}</div>
              </div>
              <div className="text-right">
                <div className="text-slate-500">ফোন</div>
                <div className="font-mono">{sale.customerPhone || '—'}</div>
              </div>
            </div>

            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 text-left font-medium">ব্যাটারি ও সিরিয়াল</th>
                  <th className="py-2 text-center font-medium">পরিমাণ</th>
                  <th className="py-2 text-right font-medium">মূল্য</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sale.items.map((item, idx) => (
                  <tr key={`${item.productId}-${idx}`}>
                    <td className="py-2 pr-2">
                      <div className="font-medium text-slate-900">{item.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        ওয়ারেন্টি: {item.warrantyMonths} মাস
                        {item.serialNo ? ` · S/N: ${item.serialNo}` : ''}
                      </div>
                    </td>
                    <td className="py-2 text-center font-mono tabular-nums">
                      {item.qty} x {formatCurrency(item.unitPrice, cur)}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums font-medium">
                      {formatCurrency(item.lineTotal, cur)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="border-t border-dashed border-slate-300 pt-3 flex items-center justify-between gap-4">
              <div className="shrink-0 pl-1">
                <ReceiptSeal
                  isDue={isDue}
                  dueLabel={isDue ? `বাকি: ${formatCurrency(sale.dueAmount, cur)}` : 'পরিশোধিত'}
                />
              </div>

              <div className="flex-1 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">মোট বিল (Subtotal)</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(sale.subtotal, cur)}
                  </span>
                </div>
                {sale.tradeInDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>পুরাতন ব্যাটারি জমা ছাড়</span>
                    <span className="font-mono tabular-nums">
                      - {formatCurrency(sale.tradeInDiscount, cur)}
                    </span>
                  </div>
                )}
                {sale.discount > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>অতিরিক্ত ডিসকাউন্ট</span>
                    <span className="font-mono tabular-nums">
                      - {formatCurrency(sale.discount, cur)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold border-t border-slate-200 pt-2">
                  <span>সর্বমোট প্রদেয়</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(sale.total, cur)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">জমা ({sale.paymentMethod.toUpperCase()})</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {formatCurrency(sale.paidAmount, cur)}
                  </span>
                </div>
                {sale.dueAmount > 0 && (
                  <div className="flex justify-between text-red-600 font-semibold">
                    <span>বাকি (Due)</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(sale.dueAmount, cur)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {sale.notes && (
              <div className="text-[11px] text-slate-600 bg-slate-50 p-2 rounded border border-slate-200">
                নোট: {sale.notes}
              </div>
            )}

            <div className="text-center border-t border-dashed border-slate-300 pt-3 text-[11px] text-slate-500 space-y-1">
              <p>{shop.receiptFooter}</p>
              <p className="font-mono">বিক্রয় প্রতিনিধি: {sale.soldByName}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
