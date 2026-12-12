import type { BatteryCategory, BatteryImageKey } from './types';

export interface SampleBatterySeed {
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
}

export const SAMPLE_BATTERIES: SampleBatterySeed[] = [
  {
    name: 'Rahimafrooz Lucas Pro 12V 80Ah',
    brand: 'Rahimafrooz',
    category: 'automotive',
    sku: 'RAF-CAR-80AH',
    voltage: '12V',
    capacityAh: 80,
    purchasePrice: 9800,
    sellingPrice: 11800,
    stock: 12,
    minStockAlert: 3,
    warrantyMonths: 18,
    imageKey: 'car',
  },
  {
    name: 'Hamko Deep-Cycle Tubular IPS 150Ah',
    brand: 'Hamko',
    category: 'ips',
    sku: 'HMK-IPS-150T',
    voltage: '12V',
    capacityAh: 150,
    purchasePrice: 17500,
    sellingPrice: 20500,
    stock: 8,
    minStockAlert: 2,
    warrantyMonths: 30,
    imageKey: 'ips',
  },
  {
    name: 'PowerSafe Nexus Tubular 200Ah',
    brand: 'PowerSafe',
    category: 'ips',
    sku: 'PSF-IPS-200T',
    voltage: '12V',
    capacityAh: 200,
    purchasePrice: 22400,
    sellingPrice: 26000,
    stock: 5,
    minStockAlert: 2,
    warrantyMonths: 36,
    imageKey: 'ips',
  },
  {
    name: 'Motobatt AGM Bike Battery 12V 10Ah',
    brand: 'Motobatt',
    category: 'motorcycle',
    sku: 'MTB-BIKE-10AH',
    voltage: '12V',
    capacityAh: 10,
    purchasePrice: 1650,
    sellingPrice: 2200,
    stock: 20,
    minStockAlert: 5,
    warrantyMonths: 12,
    imageKey: 'bike',
  },
  {
    name: 'VoltGuard LiFePO4 Solar Pack 48V 100Ah',
    brand: 'VoltGuard',
    category: 'solar',
    sku: 'VGD-SOL-48V100',
    voltage: '48V',
    capacityAh: 100,
    purchasePrice: 68000,
    sellingPrice: 78500,
    stock: 3,
    minStockAlert: 1,
    warrantyMonths: 60,
    imageKey: 'solar',
  },
  {
    name: 'VoltForce Heavy Duty Start-Stop 12V 65Ah',
    brand: 'VoltForce',
    category: 'automotive',
    sku: 'VFC-CAR-65AH',
    voltage: '12V',
    capacityAh: 65,
    purchasePrice: 8200,
    sellingPrice: 9900,
    stock: 2,
    minStockAlert: 3,
    warrantyMonths: 18,
    imageKey: 'car',
  },
];

export const SAMPLE_CUSTOMERS = [
  {
    name: 'মোঃ রফিকুল ইসলাম',
    phone: '01711223344',
    address: 'মিরপুর-১০, ঢাকা',
    vehicleOrUse: 'Toyota Axio (Car)',
    notes: 'নিয়মিত ক্রেতা',
  },
  {
    name: 'তানভীর আহমেদ',
    phone: '01819887766',
    address: 'উত্তরা সেক্টর-৭, ঢাকা',
    vehicleOrUse: 'Home IPS 1200VA',
    notes: '২৪ মাসের ওয়ারেন্টি কার্ড ইস্যু করা',
  },
  {
    name: 'কামরুল হাসান',
    phone: '01912334455',
    address: 'সাভার বাসস্ট্যান্ড, ঢাকা',
    vehicleOrUse: 'Easybike / Auto',
    notes: 'পুরাতন ব্যাটারি এক্সচেঞ্জ কাস্টমার',
  },
];
