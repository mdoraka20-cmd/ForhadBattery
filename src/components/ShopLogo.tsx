import { useState } from 'react';
import type { ShopSettings } from '../lib/types';

interface ShopLogoProps {
  shop?: Partial<ShopSettings> | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ShopLogoProps['size']>, string> = {
  xs: 'w-8 h-8 rounded-lg',
  sm: 'w-11 h-11 rounded-xl',
  md: 'w-14 h-14 rounded-2xl',
  lg: 'w-18 h-18 rounded-2xl',
};

export function DefaultInvoiceLogoSvg({ className = 'w-full h-full' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="vgLogoBg" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="55%" stopColor="#1e3a8a" />
          <stop offset="100%" stopColor="#0e7490" />
        </linearGradient>
        <linearGradient id="vgBolt" x1="25" y1="18" x2="39" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>

      {/* Outer crisp dark navy-blue emblem */}
      <rect x="3" y="3" width="58" height="58" rx="14" fill="url(#vgLogoBg)" />
      <rect x="4" y="4" width="56" height="56" rx="13" stroke="#38bdf8" strokeOpacity="0.35" strokeWidth="1.5" />

      {/* Battery terminal caps */}
      <rect x="20" y="12" width="8" height="4" rx="1.5" fill="#cbd5e1" />
      <rect x="36" y="12" width="8" height="4" rx="1.5" fill="#cbd5e1" />

      {/* Battery body silhouette */}
      <rect
        x="15"
        y="16"
        width="34"
        height="34"
        rx="6"
        fill="#0f172a"
        fillOpacity="0.55"
        stroke="#e2e8f0"
        strokeWidth="2.2"
      />

      {/* Polarity marks */}
      <path d="M21.5 22.5H26.5M24 20V25" stroke="#38bdf8" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M37.5 22.5H42.5" stroke="#94a3b8" strokeWidth="1.8" strokeLinecap="round" />

      {/* High-voltage lightning bolt */}
      <path
        d="M34.5 22L25.5 34.5H32L29.5 45L39.5 31.5H33L34.5 22Z"
        fill="url(#vgBolt)"
        stroke="#fef08a"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ShopLogo({ shop, size = 'md', className = '' }: ShopLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const customUrl = shop?.logoUrl?.trim();
  const dimClass = SIZE_CLASSES[size];

  if (customUrl && !imgFailed) {
    return (
      <div
        className={`${dimClass} overflow-hidden bg-white border border-slate-200 flex items-center justify-center shrink-0 ${className}`}
      >
        <img
          src={customUrl}
          alt={shop?.shopName || 'Shop Logo'}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain p-0.5"
        />
      </div>
    );
  }

  return (
    <div className={`${dimClass} overflow-hidden shrink-0 ${className}`}>
      <DefaultInvoiceLogoSvg className="w-full h-full" />
    </div>
  );
}
