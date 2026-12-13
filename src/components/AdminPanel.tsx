import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Edit3,
  FileArchive,
  KeyRound,
  MessageSquare,
  RotateCcw,
  Send,
  Shield,
  Store,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import { apiRequest } from '../lib/apiClient';
import { SAMPLE_BATTERIES, SAMPLE_CUSTOMERS } from '../lib/sampleData';
import {
  ALL_PERMISSIONS,
  type AdminAuditLog,
  type AppPermission,
  type AppUser,
  type AuthSession,
  type BatteryProduct,
  type Customer,
  type SaleInvoice,
  type ShopSettings,
  type SmsLog,
  type SmsProviderPreset,
  type SmsSettings,
  type UserRole,
} from '../lib/types';
import { clampStr, compressImageFile, LIMITS, validatePhone } from '../lib/validation';
import { ShopLogo } from './ShopLogo';

interface AdminPanelProps {
  session: AuthSession;
  products: BatteryProduct[];
  customers: Customer[];
  sales: SaleInvoice[];
  shopSettings: ShopSettings;
  smsSettings: SmsSettings | null;
  smsLogs: SmsLog[];
  auditLogs: AdminAuditLog[];
  users: AppUser[];
  onRefresh: () => Promise<void>;
}

type AdminSubTab = 'users' | 'sms' | 'backup' | 'reset';

interface BackupPayload {
  exportedAt?: string;
  shopSettings?: Partial<ShopSettings>;
  products?: Array<Record<string, unknown>>;
  customers?: Array<Record<string, unknown>>;
  sales?: Array<Record<string, unknown>>;
}

const SMS_PRESETS: Record<
  SmsProviderPreset,
  {
    apiUrl: string;
    httpMethod: 'GET' | 'POST';
    phoneParam: string;
    messageParam: string;
    apiKeyParam: string;
    senderParam: string;
  }
> = {
  bulksmsbd: {
    apiUrl: 'https://bulksmsbd.net/api/smsapi',
    httpMethod: 'POST',
    phoneParam: 'number',
    messageParam: 'message',
    apiKeyParam: 'api_key',
    senderParam: 'senderid',
  },
  greenweb: {
    apiUrl: 'https://api.greenweb.com.bd/api.php',
    httpMethod: 'POST',
    phoneParam: 'to',
    messageParam: 'message',
    apiKeyParam: 'token',
    senderParam: 'senderid',
  },
  mimsms: {
    apiUrl: 'https://api.mimsms.com/api/SmsSending/SMS',
    httpMethod: 'POST',
    phoneParam: 'MobileNumber',
    messageParam: 'Message',
    apiKeyParam: 'ApiKey',
    senderParam: 'SenderName',
  },
  custom: {
    apiUrl: '',
    httpMethod: 'POST',
    phoneParam: 'phone',
    messageParam: 'message',
    apiKeyParam: 'api_key',
    senderParam: 'sender_id',
  },
};

export function AdminPanel({
  session,
  products,
  customers,
  sales,
  shopSettings,
  smsSettings,
  smsLogs,
  auditLogs,
  users,
  onRefresh,
}: AdminPanelProps) {
  const [subTab, setSubTab] = useState<AdminSubTab>('users');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Create User & Permissions state
  const [newUsername, setNewUsername] = useState('');
  const [newName, setNewName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('staff');
  const [newPermissions, setNewPermissions] = useState<AppPermission[]>(['pos', 'customers']);
  const [creatingUser, setCreatingUser] = useState(false);

  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [resetPwdTarget, setResetPwdTarget] = useState<AppUser | null>(null);
  const [resetPwdValue, setResetPwdValue] = useState('');

  // Admin own profile edit & user name/username edit modal
  const [profileName, setProfileName] = useState(session.user.name);
  const [profileUsername, setProfileUsername] = useState(session.user.username);
  const [savingProfile, setSavingProfile] = useState(false);
  const [editUserTarget, setEditUserTarget] = useState<AppUser | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserUsername, setEditUserUsername] = useState('');

  // SMS Settings form
  const [smsEnabled, setSmsEnabled] = useState(smsSettings?.enabled ?? false);
  const [autoSendOnSale, setAutoSendOnSale] = useState(smsSettings?.autoSendOnSale ?? true);
  const [providerPreset, setProviderPreset] = useState<SmsProviderPreset>(
    smsSettings?.providerPreset ?? 'bulksmsbd'
  );
  const [apiUrl, setApiUrl] = useState(smsSettings?.apiUrl ?? SMS_PRESETS.bulksmsbd.apiUrl);
  const [httpMethod, setHttpMethod] = useState<'GET' | 'POST'>(
    smsSettings?.httpMethod ?? 'POST'
  );
  const [apiKey, setApiKey] = useState(smsSettings?.apiKey ?? '');
  const [senderId, setSenderId] = useState(smsSettings?.senderId ?? '');
  const [phoneParam, setPhoneParam] = useState(smsSettings?.phoneParam ?? 'number');
  const [messageParam, setMessageParam] = useState(smsSettings?.messageParam ?? 'message');
  const [apiKeyParam, setApiKeyParam] = useState(smsSettings?.apiKeyParam ?? 'api_key');
  const [senderParam, setSenderParam] = useState(smsSettings?.senderParam ?? 'senderid');
  const [saleTemplate, setSaleTemplate] = useState(
    smsSettings?.saleTemplate ??
      'ধন্যবাদ {customer}, {shop} থেকে বিল {invoice}: মোট {total}৳, জমা {paid}৳, বাকি {due}৳।'
  );
  const [dueTemplate, setDueTemplate] = useState(
    smsSettings?.dueTemplate ??
      'সম্মানিত {customer}, {shop}-এ আপনার বর্তমান বকেয়া {due}৳। অনুগ্রহ করে পরিশোধ করুন।'
  );
  const [hasServerSmsKey, setHasServerSmsKey] = useState(false);
  const [savingSms, setSavingSms] = useState(false);

  // Test SMS
  const [testPhone, setTestPhone] = useState('');
  const [testMsg, setTestMsg] = useState('VoltGrid Battery POS টেস্ট SMS সফল হয়েছে।');
  const [sendingTest, setSendingTest] = useState(false);

  // Shop Settings form
  const [shopName, setShopName] = useState(shopSettings.shopName);
  const [shopPhone, setShopPhone] = useState(shopSettings.phone);
  const [shopAddress, setShopAddress] = useState(shopSettings.address);
  const [receiptFooter, setReceiptFooter] = useState(shopSettings.receiptFooter);
  const [shopLogoUrl, setShopLogoUrl] = useState(shopSettings.logoUrl || '');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [savingShop, setSavingShop] = useState(false);

  // Backup & Restore state
  const [restoreData, setRestoreData] = useState<BackupPayload | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Reset state
  const [confirmResetText, setConfirmResetText] = useState('');
  const [resetting, setResetting] = useState(false);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    if (!smsSettings) return;
    setSmsEnabled(smsSettings.enabled);
    setAutoSendOnSale(smsSettings.autoSendOnSale);
    setProviderPreset(smsSettings.providerPreset);
    setApiUrl(smsSettings.apiUrl);
    setHttpMethod(smsSettings.httpMethod);
    setApiKey(smsSettings.apiKey);
    setSenderId(smsSettings.senderId);
    setPhoneParam(smsSettings.phoneParam);
    setMessageParam(smsSettings.messageParam);
    setApiKeyParam(smsSettings.apiKeyParam);
    setSenderParam(smsSettings.senderParam);
    setSaleTemplate(smsSettings.saleTemplate);
    setDueTemplate(smsSettings.dueTemplate);
  }, [smsSettings]);

  useEffect(() => {
    setShopName(shopSettings.shopName);
    setShopPhone(shopSettings.phone);
    setShopAddress(shopSettings.address);
    setReceiptFooter(shopSettings.receiptFooter);
    setShopLogoUrl(shopSettings.logoUrl || '');
  }, [shopSettings]);

  useEffect(() => {
    setProfileName(session.user.name);
    setProfileUsername(session.user.username);
  }, [session.user.name, session.user.username]);

  useEffect(() => {
    let active = true;
    async function checkServerKey() {
      try {
        const data = await apiRequest<{ ok: boolean; hasServerSmsKey?: boolean }>(
          '/api/sms/env-status',
          { token: session.token }
        );
        if (active) setHasServerSmsKey(Boolean(data.hasServerSmsKey));
      } catch {
        // ignore
      }
    }
    void checkServerKey();
    return () => {
      active = false;
    };
  }, [session.token]);

  function toggleNewPermission(perm: AppPermission) {
    setNewPermissions((prev) => {
      if (prev.includes(perm)) {
        const next = prev.filter((p) => p !== perm);
        return next.length > 0 ? next : prev;
      }
      return [...prev, perm];
    });
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setCreatingUser(true);
    try {
      const perms =
        newRole === 'admin' ? ALL_PERMISSIONS.map((p) => p.id) : newPermissions;
      await apiRequest('/api/users', {
        method: 'POST',
        token: session.token,
        body: {
          username: newUsername.trim().toLowerCase(),
          name: clampStr(newName, LIMITS.NAME_MAX),
          password: newPassword,
          role: newRole,
          permissions: perms,
        },
      });
      setNewUsername('');
      setNewName('');
      setNewPassword('');
      setNewRole('staff');
      setNewPermissions(['pos', 'customers']);
      setNotice({ type: 'ok', text: 'নতুন ইউজার ও পারমিশন সফলভাবে তৈরি হয়েছে।' });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'ইউজার তৈরি করা যায়নি।',
      });
    } finally {
      setCreatingUser(false);
    }
  }

  async function handleToggleUserPermission(user: AppUser, perm: AppPermission) {
    if (user.role === 'admin') return;
    const has = user.permissions.includes(perm);
    const next = has ? user.permissions.filter((p) => p !== perm) : [...user.permissions, perm];
    if (next.length === 0) {
      setNotice({ type: 'err', text: 'প্রত্যেক ইউজারের কমপক্ষে ১টি পারমিশন থাকতে হবে।' });
      return;
    }

    setUpdatingUserId(user.id);
    setNotice(null);
    try {
      await apiRequest(`/api/users/${user.id}`, {
        method: 'PATCH',
        token: session.token,
        body: { permissions: next },
      });
      setNotice({ type: 'ok', text: `${user.name}-এর পারমিশন আপডেট হয়েছে।` });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'পারমিশন আপডেট ব্যর্থ হয়েছে।',
      });
    } finally {
      setUpdatingUserId(null);
    }
  }

  async function handleToggleUserActive(user: AppUser) {
    setUpdatingUserId(user.id);
    setNotice(null);
    try {
      await apiRequest(`/api/users/${user.id}`, {
        method: 'PATCH',
        token: session.token,
        body: { active: !user.active },
      });
      setNotice({
        type: 'ok',
        text: `${user.name}-কে ${!user.active ? 'সক্রিয়' : 'নিষ্ক্রিয়'} করা হয়েছে।`,
      });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'স্ট্যাটাস পরিবর্তন করা যায়নি।',
      });
    } finally {
      setUpdatingUserId(null);
    }
  }

  async function handleResetUserPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetPwdTarget) return;
    setUpdatingUserId(resetPwdTarget.id);
    setNotice(null);
    try {
      await apiRequest(`/api/users/${resetPwdTarget.id}`, {
        method: 'PATCH',
        token: session.token,
        body: { password: resetPwdValue },
      });
      setNotice({
        type: 'ok',
        text: `${resetPwdTarget.username}-এর পাসওয়ার্ড পরিবর্তন হয়েছে।`,
      });
      setResetPwdTarget(null);
      setResetPwdValue('');
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'পাসওয়ার্ড পরিবর্তন করা যায়নি।',
      });
    } finally {
      setUpdatingUserId(null);
    }
  }

  async function handleSaveOwnProfile(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = clampStr(profileName, LIMITS.NAME_MAX);
    if (!cleanName) {
      setNotice({ type: 'err', text: 'সঠিক নাম লিখুন।' });
      return;
    }
    setSavingProfile(true);
    setNotice(null);
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        token: session.token,
        body: {
          name: cleanName,
          ...(session.user.id !== 'env-admin'
            ? { username: profileUsername.trim().toLowerCase() }
            : {}),
        },
      });
      setNotice({ type: 'ok', text: 'অ্যাডমিনের নাম সফলভাবে আপডেট হয়েছে।' });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'নাম আপডেট করা যায়নি।',
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSaveEditUser(e: React.FormEvent) {
    e.preventDefault();
    if (!editUserTarget) return;
    const cleanName = clampStr(editUserName, LIMITS.NAME_MAX);
    if (!cleanName) {
      setNotice({ type: 'err', text: 'সঠিক নাম লিখুন।' });
      return;
    }
    setUpdatingUserId(editUserTarget.id);
    setNotice(null);
    try {
      await apiRequest(`/api/users/${editUserTarget.id}`, {
        method: 'PATCH',
        token: session.token,
        body: {
          name: cleanName,
          username: editUserUsername.trim().toLowerCase(),
        },
      });
      setNotice({ type: 'ok', text: `${cleanName}-এর তথ্য আপডেট হয়েছে।` });
      setEditUserTarget(null);
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'ইউজারের তথ্য আপডেট করা যায়নি।',
      });
    } finally {
      setUpdatingUserId(null);
    }
  }

  async function handleDeleteUser(user: AppUser) {
    setUpdatingUserId(user.id);
    setNotice(null);
    try {
      await apiRequest(`/api/users/${user.id}`, {
        method: 'DELETE',
        token: session.token,
      });
      setNotice({ type: 'ok', text: `${user.name} (${user.username}) ডিলিট করা হয়েছে।` });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'ইউজার ডিলিট করা যায়নি।',
      });
    } finally {
      setUpdatingUserId(null);
    }
  }

  function applyPreset(preset: SmsProviderPreset) {
    setProviderPreset(preset);
    const p = SMS_PRESETS[preset];
    if (p.apiUrl) setApiUrl(p.apiUrl);
    setHttpMethod(p.httpMethod);
    setPhoneParam(p.phoneParam);
    setMessageParam(p.messageParam);
    setApiKeyParam(p.apiKeyParam);
    setSenderParam(p.senderParam);
  }

  async function handleSaveSmsSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSms(true);
    setNotice(null);
    try {
      await apiRequest('/api/sms/config', {
        method: 'PUT',
        token: session.token,
        body: {
          enabled: smsEnabled,
          autoSendOnSale,
          providerPreset,
          apiUrl: clampStr(apiUrl, LIMITS.URL_MAX),
          httpMethod,
          apiKey: clampStr(apiKey, LIMITS.API_KEY_MAX),
          senderId: clampStr(senderId, 40),
          phoneParam: clampStr(phoneParam || 'number', 40),
          messageParam: clampStr(messageParam || 'message', 40),
          apiKeyParam: clampStr(apiKeyParam || 'api_key', 40),
          senderParam: clampStr(senderParam || 'senderid', 40),
          saleTemplate: clampStr(saleTemplate, LIMITS.TEMPLATE_MAX),
          dueTemplate: clampStr(dueTemplate, LIMITS.TEMPLATE_MAX),
        },
      });
      setNotice({ type: 'ok', text: 'SMS API সেটিংস সংরক্ষণ করা হয়েছে।' });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'SMS সেটিংস সেভ করা যায়নি।',
      });
    } finally {
      setSavingSms(false);
    }
  }

  async function handleSendTestSms(e: React.FormEvent) {
    e.preventDefault();
    if (!validatePhone(testPhone)) {
      setNotice({ type: 'err', text: 'সঠিক মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।' });
      return;
    }
    setSendingTest(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ ok: boolean; gatewayResponse: string }>('/api/sms/send', {
        method: 'POST',
        token: session.token,
        body: {
          recipientPhone: testPhone,
          customerName: 'Admin Test',
          message: testMsg,
          config: {
            providerPreset,
            apiUrl: clampStr(apiUrl, LIMITS.URL_MAX),
            httpMethod,
            apiKey: clampStr(apiKey, LIMITS.API_KEY_MAX),
            senderId: clampStr(senderId, 40),
            phoneParam: clampStr(phoneParam || 'number', 40),
            messageParam: clampStr(messageParam || 'message', 40),
            apiKeyParam: clampStr(apiKeyParam || 'api_key', 40),
            senderParam: clampStr(senderParam || 'senderid', 40),
          },
        },
      });
      setNotice({
        type: res.ok ? 'ok' : 'err',
        text: res.ok
          ? `টেস্ট SMS পাঠানো হয়েছে: ${res.gatewayResponse}`
          : `SMS ব্যর্থ হয়েছে: ${res.gatewayResponse}`,
      });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'টেস্ট SMS পাঠানো যায়নি।',
      });
    } finally {
      setSendingTest(false);
    }
  }

  async function handleSaveShopSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingShop(true);
    setNotice(null);
    try {
      await apiRequest('/api/pos/shop-settings', {
        method: 'PUT',
        token: session.token,
        body: {
          shopName: clampStr(shopName || 'VoltGrid Battery House', LIMITS.NAME_MAX),
          phone: clampStr(shopPhone, 30),
          address: clampStr(shopAddress, LIMITS.ADDRESS_MAX),
          receiptFooter: clampStr(receiptFooter, LIMITS.ADDRESS_MAX),
          currencySymbol: shopSettings.currencySymbol || '৳',
          logoUrl: shopLogoUrl,
        },
      });
      setNotice({ type: 'ok', text: 'দোকানের তথ্য আপডেট করা হয়েছে।' });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'দোকানের তথ্য সেভ করা যায়নি।',
      });
    } finally {
      setSavingShop(false);
    }
  }

  async function handleExportBackup() {
    setExporting(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ ok: boolean; backup: BackupPayload }>('/api/pos/backup', {
        method: 'GET',
        token: session.token,
      });
      const blob = new Blob([JSON.stringify(res.backup, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `battery_pos_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice({ type: 'ok', text: 'সম্পূর্ণ ডাটাবেজ JSON ব্যাকআপ ডাউনলোড হয়েছে।' });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'ব্যাকআপ ডাউনলোড ব্যর্থ হয়েছে।',
      });
    } finally {
      setExporting(false);
    }
  }

  function handleUploadBackupFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as BackupPayload;
        if (!parsed || typeof parsed !== 'object') {
          throw new Error('অবৈধ ফাইল');
        }
        setRestoreData(parsed);
        setNotice({ type: 'ok', text: 'ব্যাকআপ ফাইল পড়া হয়েছে। রিস্টোর করতে নিচে ক্লিক করুন।' });
      } catch {
        setNotice({ type: 'err', text: 'সঠিক JSON ব্যাকআপ ফাইল নির্বাচন করুন।' });
      }
    };
    reader.readAsText(file);
  }

  async function handleRestoreBackup() {
    if (!restoreData) return;
    setRestoring(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ ok: boolean; count: number }>('/api/pos/restore', {
        method: 'POST',
        token: session.token,
        body: restoreData,
      });
      setRestoreData(null);
      setNotice({ type: 'ok', text: `${res.count}টি রেকর্ড সফলভাবে রিস্টোর করা হয়েছে।` });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'ব্যাকআপ রিস্টোর ব্যর্থ হয়েছে।',
      });
    } finally {
      setRestoring(false);
    }
  }

  async function handleResetAction(
    mode: 'reset_sales' | 'reset_customers' | 'reset_products' | 'factory_reset'
  ) {
    if (confirmResetText.trim().toUpperCase() !== 'RESET') {
      setNotice({ type: 'err', text: 'নিশ্চিত করতে বক্সে ইংরেজিতে RESET লিখুন।' });
      return;
    }
    setResetting(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ ok: boolean; deleted: number }>('/api/pos/reset', {
        method: 'POST',
        token: session.token,
        body: { mode },
      });
      setConfirmResetText('');
      setNotice({
        type: 'ok',
        text: `রিসেট সম্পন্ন হয়েছে (${res.deleted}টি রেকর্ড মুছে ফেলা হয়েছে)।`,
      });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'ডাটাবেজ রিসেট করা যায়নি।',
      });
    } finally {
      setResetting(false);
    }
  }

  async function handleSeedSampleData() {
    setSeeding(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ ok: boolean; count: number }>('/api/pos/seed-sample', {
        method: 'POST',
        token: session.token,
        body: { batteries: SAMPLE_BATTERIES, customers: SAMPLE_CUSTOMERS },
      });
      setNotice({
        type: 'ok',
        text: `${res.count}টি নমুনা ব্যাটারি ও কাস্টমার ডাটা লোড করা হয়েছে।`,
      });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'নমুনা ডাটা লোড করা যায়নি।',
      });
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="bg-white border border-slate-200 rounded-xl p-2 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'users', label: 'ইউজার ও পারমিশন', icon: Shield },
            { id: 'sms', label: 'SMS API কন্ট্রোল', icon: MessageSquare },
            { id: 'backup', label: 'ব্যাকআপ ও রিস্টোর', icon: Download },
            { id: 'reset', label: 'রিসেট ও দোকান', icon: RotateCcw },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 sm:py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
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

      {/* TAB 1: Users & Granular Permissions */}
      {subTab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Create New User Form */}
          <form
            onSubmit={handleCreateUser}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <UserPlus className="w-4 h-4 text-slate-900" />
              <div>
                <h3 className="text-base font-bold text-slate-900">নতুন ইউজার তৈরি করুন</h3>
                <p className="text-xs text-slate-500">
                  স্টাফ তৈরি করে শুধু নির্দিষ্ট অপশনের পারমিশন দিন
                </p>
              </div>
            </div>

            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ইউজারনেম *
                  </label>
                  <input
                    type="text"
                    required
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder="যেমন: rahim"
                    maxLength={40}
                    className="w-full px-3 py-2 font-mono text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    পূর্ণ নাম *
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="যেমন: রহিম উদ্দিন"
                    maxLength={LIMITS.NAME_MAX}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    পাসওয়ার্ড * (কমপক্ষে ৪ অক্ষর)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    maxLength={128}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 font-mono text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">রোল</label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="staff">Staff (নির্বাচিত পারমিশন)</option>
                    <option value="admin">Admin (সকল পারমিশন)</option>
                  </select>
                </div>
              </div>

              <div className="pt-1">
                <div className="text-xs font-semibold text-slate-800 mb-2">
                  ব্যবহার পারমিশন সিলেক্ট করুন
                </div>
                <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-lg p-3">
                  {ALL_PERMISSIONS.map((perm) => {
                    const checked =
                      newRole === 'admin' || newPermissions.includes(perm.id);
                    return (
                      <label
                        key={perm.id}
                        className={`flex items-start gap-2.5 text-xs ${
                          newRole === 'admin' ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={newRole === 'admin'}
                          onChange={() => toggleNewPermission(perm.id)}
                          className="mt-0.5 rounded border-slate-300"
                        />
                        <div>
                          <div className="font-semibold text-slate-900">{perm.label}</div>
                          <div className="text-[11px] text-slate-500">{perm.desc}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingUser}
              className="w-full py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {creatingUser ? 'তৈরি হচ্ছে...' : 'ইউজার তৈরি ও সেভ করুন'}
            </button>
          </form>

          {/* Users List & Live Permission Editor */}
          <div className="lg:col-span-7 space-y-6">
            {/* Logged-in Admin Name Edit Card */}
            <form
              onSubmit={handleSaveOwnProfile}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    অ্যাডমিন প্রোফাইল ও নাম পরিবর্তন
                  </h3>
                  <p className="text-xs text-slate-500">
                    আপনার নিজের নাম পরিবর্তন করলে হেডার, ইনভয়েস ও চালানে নতুন নাম দেখাবে
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-500">
                  @{session.user.username}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className={session.user.id === 'env-admin' ? 'sm:col-span-9' : 'sm:col-span-5'}>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    এডমিনের নাম *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.NAME_MAX}
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
                {session.user.id !== 'env-admin' && (
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ইউজারনেম *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={40}
                      value={profileUsername}
                      onChange={(e) => setProfileUsername(e.target.value)}
                      className="w-full px-3 py-2 font-mono text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                )}
                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="w-full px-3 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    {savingProfile ? 'সেভ হচ্ছে...' : 'নাম সেভ করুন'}
                  </button>
                </div>
              </div>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    সকল ইউজার ও পারমিশন তালিকা ({users.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    যেকোনো স্টাফের টিকচিহ্ন পরিবর্তন করলে সাথে সাথে তার মেনু আপডেট হবে
                  </p>
                </div>
              </div>

              {users.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  এখনও কোনো ডাটাবেজ ইউজার তৈরি করা হয়নি।
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {users.map((u) => {
                    const isSelf = u.id === session.user.id;
                    const busy = updatingUserId === u.id;
                    return (
                      <div key={u.id} className="py-4 first:pt-1 last:pb-1 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-slate-900">{u.name}</span>
                              <span className="font-mono text-xs text-slate-500">
                                @{u.username}
                              </span>
                              <span className="text-[11px] font-mono uppercase text-slate-600">
                                · {u.role}
                              </span>
                              {isSelf && (
                                <span className="text-[11px] font-medium text-indigo-700">
                                  · আপনি
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setEditUserTarget(u);
                                setEditUserName(u.name);
                                setEditUserUsername(u.username);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-2 sm:py-1 text-xs rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                              title="নাম ও ইউজারনেম এডিট"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>নাম এডিট</span>
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setResetPwdTarget(u);
                                setResetPwdValue('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-2 sm:py-1 text-xs rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                              title="পাসওয়ার্ড পরিবর্তন"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>পাসওয়ার্ড</span>
                            </button>

                            <button
                              type="button"
                              disabled={busy || isSelf}
                              onClick={() => handleToggleUserActive(u)}
                              className={`inline-flex items-center gap-1 px-2.5 py-2 sm:py-1 text-xs rounded-lg border cursor-pointer disabled:opacity-50 ${
                                u.active
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  : 'bg-slate-100 border-slate-200 text-slate-600'
                              }`}
                            >
                              {u.active ? (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" />
                                  <span>সক্রিয়</span>
                                </>
                              ) : (
                                <>
                                  <UserX className="w-3.5 h-3.5" />
                                  <span>নিষ্ক্রিয়</span>
                                </>
                              )}
                            </button>

                            {!isSelf && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeleteUser(u)}
                                className="p-2 sm:p-1.5 text-red-500 border border-red-200 sm:border-transparent hover:bg-red-50 rounded-lg cursor-pointer disabled:opacity-50"
                                title="ইউজার ডিলিট"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Granular permission toggles */}
                        <div className="flex flex-wrap gap-2">
                          {ALL_PERMISSIONS.map((perm) => {
                            const hasPerm = u.role === 'admin' || u.permissions.includes(perm.id);
                            return (
                              <label
                                key={perm.id}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-colors ${
                                  u.role === 'admin'
                                    ? 'bg-slate-50 border-slate-200 text-slate-600 cursor-not-allowed'
                                    : hasPerm
                                      ? 'bg-slate-900 border-slate-900 text-white cursor-pointer'
                                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={hasPerm}
                                  disabled={u.role === 'admin' || busy}
                                  onChange={() => handleToggleUserPermission(u, perm.id)}
                                  className="rounded border-slate-300"
                                />
                                <span>{perm.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Real-time Sync Info */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-600" />
                <h4 className="text-sm font-bold text-slate-900">
                  Firebase রিয়েল-টাইম ক্লাউড সিংক চালু আছে
                </h4>
              </div>
              <p className="text-xs text-slate-600">
                যেকোনো ডিভাইস (কম্পিউটার, মোবাইল বা cPanel ওয়েবসাইট) থেকে বিক্রি, স্টক, চালান বা পারমিশন পরিবর্তন করলে সাথে সাথে সকল সক্রিয় ডিভাইসে লাইভ ডাটা আপডেট হয়ে যাবে।
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SMS API Control */}
      {subTab === 'sms' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveSmsSettings}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">SMS API গেটওয়ে সেটিংস</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  বিক্রির পর অটোমেটিক ইনভয়েস ও বকেয়া রিমাইন্ডার SMS নিয়ন্ত্রণ করুন
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={smsEnabled}
                  onChange={(e) => setSmsEnabled(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>SMS সিস্টেম চালু</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  গেটওয়ে প্রিসেট
                </label>
                <select
                  value={providerPreset}
                  onChange={(e) => applyPreset(e.target.value as SmsProviderPreset)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="bulksmsbd">BulkSMSBD</option>
                  <option value="greenweb">GreenWeb BD</option>
                  <option value="mimsms">MiMSMS</option>
                  <option value="custom">Custom HTTP API</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  HTTP মেথড
                </label>
                <select
                  value={httpMethod}
                  onChange={(e) => setHttpMethod(e.target.value as 'GET' | 'POST')}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white font-mono"
                >
                  <option value="POST">POST (Form)</option>
                  <option value="GET">GET (Query)</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  API Endpoint URL (HTTPS)
                </label>
                <input
                  type="url"
                  value={apiUrl}
                  onChange={(e) => setApiUrl(e.target.value)}
                  maxLength={LIMITS.URL_MAX}
                  placeholder="https://bulksmsbd.net/api/smsapi"
                  className="w-full px-3 py-2 font-mono text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  API Key / Token {hasServerSmsKey && '(Server .env active)'}
                </label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  maxLength={LIMITS.API_KEY_MAX}
                  placeholder="আপনার SMS API Key"
                  className="w-full px-3 py-2 font-mono text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Sender ID / Masking
                </label>
                <input
                  type="text"
                  value={senderId}
                  onChange={(e) => setSenderId(e.target.value)}
                  maxLength={40}
                  placeholder="880961761XXXX"
                  className="w-full px-3 py-2 font-mono text-xs border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Phone Param</label>
                <input
                  type="text"
                  value={phoneParam}
                  onChange={(e) => setPhoneParam(e.target.value)}
                  maxLength={40}
                  className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Message Param</label>
                <input
                  type="text"
                  value={messageParam}
                  onChange={(e) => setMessageParam(e.target.value)}
                  maxLength={40}
                  className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">API Key Param</label>
                <input
                  type="text"
                  value={apiKeyParam}
                  onChange={(e) => setApiKeyParam(e.target.value)}
                  maxLength={40}
                  className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Sender Param</label>
                <input
                  type="text"
                  value={senderParam}
                  onChange={(e) => setSenderParam(e.target.value)}
                  maxLength={40}
                  className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSendOnSale}
                  onChange={(e) => setAutoSendOnSale(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>বিক্রির সাথে সাথে অটোমেটিক ইনভয়েস SMS পাঠান</span>
              </label>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  বিক্রয় ইনভয়েস SMS টেমপ্লেট{' '}
                  <span className="font-mono text-slate-400">
                    ({'{customer}, {invoice}, {total}, {paid}, {due}, {shop}'})
                  </span>
                </label>
                <textarea
                  rows={2}
                  value={saleTemplate}
                  onChange={(e) => setSaleTemplate(e.target.value)}
                  maxLength={LIMITS.TEMPLATE_MAX}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  বকেয়া রিমাইন্ডার SMS টেমপ্লেট
                </label>
                <textarea
                  rows={2}
                  value={dueTemplate}
                  onChange={(e) => setDueTemplate(e.target.value)}
                  maxLength={LIMITS.TEMPLATE_MAX}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSms}
              className="px-5 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {savingSms ? 'সংরক্ষণ হচ্ছে...' : 'SMS API সেটিংস সেভ করুন'}
            </button>
          </form>

          {/* Test SMS & Logs */}
          <div className="lg:col-span-5 space-y-5">
            <form
              onSubmit={handleSendTestSms}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
            >
              <h4 className="text-sm font-bold text-slate-900">টেস্ট SMS পাঠান</h4>
              <input
                type="text"
                required
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="প্রাপকের মোবাইল (017XXXXXXXX)"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
              <textarea
                rows={2}
                required
                value={testMsg}
                onChange={(e) => setTestMsg(e.target.value)}
                maxLength={LIMITS.SMS_MESSAGE_MAX}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
              <button
                type="submit"
                disabled={sendingTest}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingTest ? 'পাঠানো হচ্ছে...' : 'টেস্ট পাঠান'}</span>
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h4 className="text-sm font-bold text-slate-900">সাম্প্রতিক SMS লগ</h4>
              {smsLogs.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">
                  এখনও কোনো SMS পাঠানো হয়নি
                </p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto text-xs">
                  {smsLogs.map((log) => (
                    <div key={log.id} className="py-2.5 space-y-1">
                      <div className="flex justify-between items-center">
                        <span className="font-mono font-semibold text-slate-900">
                          {log.recipientPhone} · {log.customerName}
                        </span>
                        <span
                          className={`font-mono text-[11px] font-semibold ${
                            log.status === 'sent' ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {log.status.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-slate-600 line-clamp-2">{log.message}</p>
                      <p className="font-mono text-[10px] text-slate-400 truncate">
                        {log.gatewayResponse}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Backup & Restore */}
      {subTab === 'backup' && (
        <div className="space-y-6">
          {/* Direct cPanel Deploy Card */}
          <div className="bg-gradient-to-br from-amber-50 to-orange-50 border-2 border-amber-300 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-amber-500 text-white flex items-center justify-center font-bold">
                  <FileArchive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    cPanel হোস্টিং ডেপ্লয়মেন্ট প্যাকেজ (forhadbattery.orsit.xyz)
                  </h3>
                  <p className="text-xs text-slate-600">
                    সরাসরি cPanel File Manager-এ এক্সট্র্যাক্ট করার জন্য প্রস্তুত জিপ ফাইল (Node.js ছাড়া সরাসরি রান হবে)
                  </p>
                </div>
              </div>
              <a
                href="./forhadbattery_cpanel_deploy.zip"
                download="forhadbattery_cpanel_deploy.zip"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-lg transition-colors shadow-sm cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>cPanel Deploy ZIP ডাউনলোড করুন</span>
              </a>
            </div>

            <div className="bg-white/80 border border-amber-200 rounded-lg p-4 text-xs space-y-2 text-slate-700">
              <div className="font-semibold text-slate-900">কিভাবে cPanel-এ ডেপ্লয় করবেন:</div>
              <ol className="list-decimal list-inside space-y-1 text-slate-600">
                <li>উপরের বাটনে ক্লিক করে <span className="font-mono font-bold text-slate-800">forhadbattery_cpanel_deploy.zip</span> ডাউনলোড করুন।</li>
                <li>cPanel-এ লগইন করে <span className="font-semibold text-slate-800">File Manager</span> ওপেন করুন।</li>
                <li><span className="font-mono font-bold text-slate-800">forhadbattery.orsit.xyz</span> ফোল্ডারে প্রবেশ করে জিপ ফাইলটি আপলোড করুন।</li>
                <li>জিপ ফাইলের ওপর মাউস রাইট ক্লিক করে <span className="font-semibold text-slate-800">"Extract"</span> নির্বাচন করুন।</li>
                <li>ফাইলগুলো এক্সট্র্যাক্ট হয়ে <span className="font-mono text-slate-800">.htaccess, index.html, manifest.webmanifest, sw.js, icon.svg, assets/</span> সরাসরি ফোল্ডারে বসে যাবে।</li>
                <li>ব্রাউজারে <span className="font-mono font-bold text-blue-600">https://forhadbattery.orsit.xyz</span> ওপেন করলেই সাইট লাইভ! (লগইন: <span className="font-mono font-semibold">admin</span> / <span className="font-mono font-semibold">admin</span>)</li>
              </ol>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <Download className="w-5 h-5 text-slate-900" />
              <h3 className="text-base font-bold text-slate-900">সম্পূর্ণ ডাটাবেজ ব্যাকআপ</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              আপনার দোকানের সকল ব্যাটারি স্টক, কাস্টমার ডাটাবেজ, বিক্রির ইনভয়েস ও সেটিংস একটি JSON ফাইলে ডাউনলোড করে নিরাপদে সংরক্ষণ করুন।
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs font-mono space-y-1 text-slate-700">
              <div>পণ্য (Products): {products.length} টি</div>
              <div>কাস্টমার (Customers): {customers.length} জন</div>
              <div>বিক্রয় ইনভয়েস (Sales): {sales.length} টি</div>
            </div>
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportBackup}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{exporting ? 'তৈরি হচ্ছে...' : 'JSON ব্যাকআপ ডাউনলোড করুন'}</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <Upload className="w-5 h-5 text-slate-900" />
              <h3 className="text-base font-bold text-slate-900">ব্যাকআপ থেকে রিস্টোর করুন</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              আগে ডাউনলোড করা <span className="font-mono">.json</span> ব্যাকআপ ফাইল নির্বাচন করে ডাটাবেজে পুনরায় আপলোড করুন।
            </p>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleUploadBackupFile}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-slate-200 file:text-xs file:font-semibold file:bg-slate-50 hover:file:bg-slate-100"
            />
            {restoreData && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs space-y-1 font-mono text-slate-700">
                <div>Exported: {restoreData.exportedAt || '—'}</div>
                <div>Products: {restoreData.products?.length || 0}</div>
                <div>Customers: {restoreData.customers?.length || 0}</div>
                <div>Sales: {restoreData.sales?.length || 0}</div>
              </div>
            )}
            <button
              type="button"
              disabled={!restoreData || restoring}
              onClick={handleRestoreBackup}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>{restoring ? 'রিস্টোর হচ্ছে...' : 'রিস্টোর শুরু করুন'}</span>
            </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Database Reset, Shop Info & Audit Logs */}
      {subTab === 'reset' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              ডাটাবেজ রিসেট কন্ট্রোল (সতর্কতা)
            </h3>
            <p className="text-xs text-slate-600">
              যেকোনো রিসেট করার আগে ব্যাকআপ ডাউনলোড করে নিন। নিচের যেকোনো রিসেট অপশন চালু করতে বক্সে{' '}
              <span className="font-mono font-bold text-red-600">RESET</span> লিখুন।
            </p>

            <input
              type="text"
              value={confirmResetText}
              onChange={(e) => setConfirmResetText(e.target.value)}
              placeholder="নিশ্চিত করতে RESET লিখুন"
              className="max-w-xs w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
              <button
                type="button"
                disabled={resetting}
                onClick={() => handleResetAction('reset_sales')}
                className="p-4 text-left border border-slate-200 rounded-xl hover:border-red-300 hover:bg-red-50/40 transition-colors cursor-pointer"
              >
                <div className="text-xs font-bold text-slate-900">বিক্রির হিসাব রিসেট</div>
                <div className="text-[11px] text-slate-500 mt-1">
                  শুধু সকল ইনভয়েস ({sales.length}) মুছে ফেলবে
                </div>
              </button>

              <button
                type="button"
                disabled={resetting}
                onClick={() => handleResetAction('reset_customers')}
                className="p-4 text-left border border-slate-200 rounded-xl hover:border-red-300 hover:bg-red-50/40 transition-colors cursor-pointer"
              >
                <div className="text-xs font-bold text-slate-900">কাস্টমার রিসেট</div>
                <div className="text-[11px] text-slate-500 mt-1">
                  সকল কাস্টমার ({customers.length}) মুছে ফেলবে
                </div>
              </button>

              <button
                type="button"
                disabled={resetting}
                onClick={() => handleResetAction('reset_products')}
                className="p-4 text-left border border-slate-200 rounded-xl hover:border-red-300 hover:bg-red-50/40 transition-colors cursor-pointer"
              >
                <div className="text-xs font-bold text-slate-900">ব্যাটারি স্টক রিসেট</div>
                <div className="text-[11px] text-slate-500 mt-1">
                  সকল স্টক আইটেম ({products.length}) মুছে ফেলবে
                </div>
              </button>

              <button
                type="button"
                disabled={resetting}
                onClick={() => handleResetAction('factory_reset')}
                className="p-4 text-left border border-red-200 bg-red-50 rounded-xl hover:bg-red-100 transition-colors cursor-pointer"
              >
                <div className="text-xs font-bold text-red-700">ফ্যাক্টরি রিসেট (সব মুছুন)</div>
                <div className="text-[11px] text-red-600 mt-1">
                  স্টক, বিক্রি, কাস্টমার ও SMS লগ সব রিসেট
                </div>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                ডেমো / নমুনা ব্যাটারি ও কাস্টমার ডাটা লোড
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                দ্রুত পরীক্ষার জন্য ৬টি ব্যাটারি (গাড়ি, আইপিএস, বাইক, সোলার) ও ৩জন কাস্টমার যোগ করুন।
              </p>
            </div>
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedSampleData}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Database className="w-4 h-4" />
              <span>{seeding ? 'লোড হচ্ছে...' : 'নমুনা ডাটা লোড করুন'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleSaveShopSettings}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-slate-900" />
                <h3 className="text-base font-bold text-slate-900">দোকানের তথ্য ও রিসিট</h3>
              </div>
              <div className="space-y-3 text-sm">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    দোকানের নাম
                  </label>
                  <input
                    type="text"
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    maxLength={LIMITS.NAME_MAX}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    মোবাইল নম্বর
                  </label>
                  <input
                    type="text"
                    value={shopPhone}
                    onChange={(e) => setShopPhone(e.target.value)}
                    maxLength={30}
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ঠিকানা</label>
                  <input
                    type="text"
                    value={shopAddress}
                    onChange={(e) => setShopAddress(e.target.value)}
                    maxLength={LIMITS.ADDRESS_MAX}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    রিসিট ফুটার নোট
                  </label>
                  <input
                    type="text"
                    value={receiptFooter}
                    onChange={(e) => setReceiptFooter(e.target.value)}
                    maxLength={LIMITS.ADDRESS_MAX}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="pt-1">
                  <label className="block text-xs font-medium text-slate-700 mb-2">
                    ইনভয়েস ও দোকানের লগো (Invoice Logo)
                  </label>
                  <div className="flex flex-wrap items-center gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                    <ShopLogo
                      shop={{ ...shopSettings, shopName, logoUrl: shopLogoUrl }}
                      size="md"
                    />
                    <div className="flex-1 min-w-[160px] space-y-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingLogo ? 'প্রসেস হচ্ছে...' : 'লগো ছবি আপলোড করুন'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingLogo}
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            setUploadingLogo(true);
                            setNotice(null);
                            try {
                              const dataUrl = await compressImageFile(file, 320);
                              setShopLogoUrl(dataUrl);
                              setNotice({
                                type: 'ok',
                                text: 'নতুন লগো নির্বাচন হয়েছে। স্থায়ী করতে "দোকানের তথ্য সেভ করুন" বাটনে ক্লিক করুন।',
                              });
                            } catch (err) {
                              setNotice({
                                type: 'err',
                                text: err instanceof Error ? err.message : 'লগো আপলোড করা যায়নি।',
                              });
                            } finally {
                              setUploadingLogo(false);
                              e.target.value = '';
                            }
                          }}
                        />
                      </label>
                      {shopLogoUrl && (
                        <div>
                          <button
                            type="button"
                            onClick={() => setShopLogoUrl('')}
                            className="text-[11px] font-medium text-rose-600 hover:underline cursor-pointer"
                          >
                            ডিফল্ট লগোতে ফিরে যান
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              <button
                type="submit"
                disabled={savingShop}
                className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {savingShop ? 'সেভ হচ্ছে...' : 'দোকানের তথ্য সেভ করুন'}
              </button>
            </form>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h4 className="text-sm font-bold text-slate-900">অ্যাডমিন অ্যাক্টিভিটি লগ</h4>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-400">কোনো অডিট লগ নেই</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto text-xs">
                  {auditLogs.map((a) => (
                    <div key={a.id} className="py-2 flex justify-between gap-3">
                      <div>
                        <span className="font-mono font-semibold text-slate-900">{a.action}</span>
                        <span className="text-slate-500"> · {a.details}</span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-400 shrink-0">
                        {a.actorEmail}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {resetPwdTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleResetUserPassword}
            className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">
              পাসওয়ার্ড পরিবর্তন · @{resetPwdTarget.username}
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                নতুন পাসওয়ার্ড * (কমপক্ষে ৪ অক্ষর)
              </label>
              <input
                type="password"
                required
                minLength={4}
                maxLength={128}
                value={resetPwdValue}
                onChange={(e) => setResetPwdValue(e.target.value)}
                className="w-full px-3 py-2 font-mono text-sm border border-slate-200 rounded-lg"
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetPwdTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={updatingUserId === resetPwdTarget.id}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                পাসওয়ার্ড আপডেট করুন
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit User Name / Username Modal */}
      {editUserTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditUser}
            className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">
              নাম ও ইউজারনেম এডিট · @{editUserTarget.username}
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  পূর্ণ নাম *
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.NAME_MAX}
                  value={editUserName}
                  onChange={(e) => setEditUserName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ইউজারনেম * (লগইন আইডি)
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={editUserUsername}
                  onChange={(e) => setEditUserUsername(e.target.value)}
                  className="w-full px-3 py-2 font-mono text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditUserTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={updatingUserId === editUserTarget.id}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                আপডেট করুন
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
