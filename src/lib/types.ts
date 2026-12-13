export type BatteryCategory = 'automotive' | 'ips' | 'motorcycle' | 'solar' | 'ups';
export type BatteryImageKey = 'car' | 'ips' | 'bike' | 'solar';
export type PaymentMethod = 'cash' | 'bkash' | 'nagad' | 'bank' | 'due';
export type SaleStatus = 'paid' | 'partial' | 'due';
export type ChallanStatus = 'pending' | 'partial' | 'delivered';
export type SmsProviderPreset = 'bulksmsbd' | 'greenweb' | 'mimsms' | 'custom';
export type UserRole = 'admin' | 'staff';

export type AppPermission = 'dashboard' | 'pos' | 'challan' | 'stock' | 'sales' | 'customers' | 'admin';

export const ALL_PERMISSIONS: Array<{ id: AppPermission; label: string; desc: string }> = [
  { id: 'dashboard', label: 'ড্যাশবোর্ড', desc: 'বিক্রি, লাভ, বকেয়া ও স্টকের লাইভ সারাংশ' },
  { id: 'pos', label: 'POS বিলিং', desc: 'পণ্য বিক্রি ও ইনভয়েস তৈরি' },
  { id: 'challan', label: 'চালান ও ডেলিভারি', desc: 'পেন্ডিং চালান, ফুল/আংশিক ডেলিভারি ও তালিকা' },
  { id: 'stock', label: 'স্টক ম্যানেজমেন্ট', desc: 'ব্যাটারি যোগ, স্টক আপডেট ও এডিট' },
  { id: 'sales', label: 'বিক্রির হিসাব', desc: 'ইনভয়েস, এডিট, লাভ ও বাকি আদায়' },
  { id: 'customers', label: 'কাস্টমার ডাটাবেজ', desc: 'কাস্টমার, ডিউ লিস্ট ও SMS পাঠানো' },
  { id: 'admin', label: 'এডমিন প্যানেল', desc: 'ইউজার, ব্যাকআপ, রিসেট ও SMS API' },
];

export interface AppUser {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  permissions: AppPermission[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSession {
  token: string;
  user: AppUser;
}

export interface BatteryProduct {
  id: string;
  shopId: string;
  name: string;
  brand: string;
  category: BatteryCategory;
  sku: string;
  voltage: string;
  capacityAh: number;
  purchasePrice: number;
  sellingPrice: number;
  stock: number;
  minStockAlert: number;
  warrantyMonths: number;
  imageKey: BatteryImageKey;
  imageUrl?: string;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Customer {
  id: string;
  shopId: string;
  name: string;
  phone: string;
  address: string;
  vehicleOrUse: string;
  totalPurchases: number;
  totalSpent: number;
  dueBalance: number;
  notes: string;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SaleLineItem {
  productId: string;
  name: string;
  sku: string;
  qty: number;
  deliveredQty?: number;
  unitPrice: number;
  purchasePrice: number;
  serialNo: string;
  warrantyMonths: number;
  lineTotal: number;
}

export interface SaleInvoice {
  id: string;
  shopId: string;
  invoiceNo: string;
  saleDate: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  items: SaleLineItem[];
  subtotal: number;
  tradeInDiscount: number;
  discount: number;
  total: number;
  paidAmount: number;
  dueAmount: number;
  profit: number;
  paymentMethod: PaymentMethod;
  status: SaleStatus;
  challanStatus?: ChallanStatus;
  sendLocked?: boolean;
  lastEditedAt?: string;
  notes: string;
  soldByUid: string;
  soldByName: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DeliveryChallanItem {
  productId: string;
  name: string;
  sku: string;
  qty: number;
  serialNo: string;
}

export interface DeliveryChallan {
  id: string;
  shopId: string;
  challanNo: string;
  saleId: string;
  invoiceNo: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  deliveryType: 'full' | 'partial' | 'reconfirm';
  items: DeliveryChallanItem[];
  note: string;
  deliveredByUid: string;
  deliveredByName: string;
  deliveredAt: string;
}

export interface ShopSettings {
  id: string;
  shopId: string;
  shopName: string;
  phone: string;
  address: string;
  receiptFooter: string;
  currencySymbol: string;
  logoUrl?: string;
  updatedBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SmsSettings {
  id: string;
  shopId: string;
  enabled: boolean;
  autoSendOnSale: boolean;
  providerPreset: SmsProviderPreset;
  apiUrl: string;
  httpMethod: 'GET' | 'POST';
  apiKey: string;
  senderId: string;
  phoneParam: string;
  messageParam: string;
  apiKeyParam: string;
  senderParam: string;
  saleTemplate: string;
  dueTemplate: string;
  updatedBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SmsLog {
  id: string;
  shopId: string;
  recipientPhone: string;
  customerName: string;
  message: string;
  provider: string;
  status: 'sent' | 'failed';
  gatewayResponse: string;
  sentByUid: string;
  createdAt?: string;
}

export interface AdminAuditLog {
  id: string;
  shopId: string;
  action:
    | 'backup_export'
    | 'backup_restore'
    | 'reset_sales'
    | 'reset_customers'
    | 'reset_products'
    | 'factory_reset'
    | 'sample_seed'
    | 'sms_config_update'
    | 'staff_update';
  details: string;
  actorUid: string;
  actorEmail: string;
  createdAt?: string;
}

export type ActiveTab = AppPermission;
