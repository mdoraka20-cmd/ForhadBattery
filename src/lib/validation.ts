export const SHOP_ID = 'main_shop';
export const BOOTSTRAPPED_ADMIN_EMAIL = 'md.oraka20@gmail.com';

export const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const PHONE_REGEX = /^[0-9+\- ]{6,24}$/;

export const LIMITS = {
  NAME_MAX: 120,
  PRODUCT_NAME_MAX: 140,
  BRAND_MAX: 60,
  SKU_MAX: 60,
  VOLTAGE_MAX: 20,
  PHONE_MAX: 24,
  ADDRESS_MAX: 250,
  VEHICLE_MAX: 100,
  NOTES_MAX: 300,
  INVOICE_MAX: 40,
  SALE_ITEMS_MAX: 30,
  URL_MAX: 300,
  API_KEY_MAX: 200,
  TEMPLATE_MAX: 400,
  SMS_MESSAGE_MAX: 500,
} as const;

export function clampStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function clampNum(value: number, min = 0, max = 10_000_000): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function validatePhone(phone: string): boolean {
  return PHONE_REGEX.test(phone.trim());
}

export function formatCurrency(amount: number, symbol = '৳'): string {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${symbol} ${num.toLocaleString('en-US')}`;
}

export function renderSmsTemplate(
  template: string,
  vars: Record<string, string | number>
): string {
  let out = template;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{${k}}`, String(v));
  }
  return out.trim().slice(0, LIMITS.SMS_MESSAGE_MAX);
}

export const CATEGORY_LABELS: Record<string, string> = {
  automotive: 'গাড়ি (Automotive)',
  ips: 'আইপিএস (IPS / Inverter)',
  motorcycle: 'বাইক (Motorcycle)',
  solar: 'সোলার ও লিথিয়াম (Solar)',
  ups: 'ইউপিএস (UPS / Other)',
};

export const IMAGE_MAP: Record<'car' | 'ips' | 'bike' | 'solar', string> = {
  car: './src/assets/images/battery_car_12v_1797084363074.jpg',
  ips: './src/assets/images/battery_ips_tubular_1797084364953.jpg',
  bike: './src/assets/images/battery_bike_agm_1797084364665.jpg',
  solar: './src/assets/images/battery_solar_lithium_1797084364309.jpg',
};

export function getProductImageSrc(product: {
  imageUrl?: string;
  imageKey: 'car' | 'ips' | 'bike' | 'solar';
}): string {
  const custom = product.imageUrl?.trim();
  if (custom) return custom;
  return IMAGE_MAP[product.imageKey] || IMAGE_MAP.car;
}

export async function compressImageFile(file: File, maxDim = 480): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('শুধুমাত্র ছবির ফাইল (JPG, PNG, WEBP) আপলোড করুন।');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('ছবির সাইজ ১০ MB-এর কম হতে হবে।');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ছবি পড়া যায়নি।'));
    reader.readAsDataURL(file);
  });

  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('ছবি প্রসেস করা যায়নি।'));
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      let out = canvas.toDataURL('image/jpeg', 0.8);
      if (out.length > 185000) {
        out = canvas.toDataURL('image/jpeg', 0.6);
      }
      if (out.length > 185000) {
        out = canvas.toDataURL('image/jpeg', 0.42);
      }
      resolve(out);
    };
    img.onerror = () => reject(new Error('বৈধ ছবি ফাইল নির্বাচন করুন।'));
    img.src = dataUrl;
  });
}
