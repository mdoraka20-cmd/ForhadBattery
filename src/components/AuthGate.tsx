import { useEffect, useState } from 'react';
import {
  BatteryCharging,
  Check,
  Cloud,
  Lock,
  User as UserIcon,
} from 'lucide-react';
import {
  apiRequest,
  clearPosSession,
  ensureAdminCloudBootstrap,
  getActorId,
  getSessionUser,
  restoreSavedPosSession,
  setSessionUser,
} from '../lib/apiClient';
import type { AppUser, AuthSession } from '../lib/types';

interface AuthGateProps {
  children: (session: AuthSession, handleSignOut: () => void) => React.ReactNode;
}

export function AuthGate({ children }: AuthGateProps) {
  const [authReady, setAuthReady] = useState(false);

  const [session, setSession] = useState<AuthSession | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [infoNotice, setInfoNotice] = useState('');

  useEffect(() => {
    let active = true;

    async function initSession() {
      const saved = getSessionUser();
      if (saved && saved.active) {
        const restored = await restoreSavedPosSession(saved);
        if (!active) return;
        if (restored) {
          setSession({ token: `fb-${getActorId()}:${restored.id}`, user: restored });
        } else {
          setSession(null);
        }
      } else {
        setSession(null);
      }
      if (active) {
        setAuthReady(true);
      }
    }

    void initSession();

    return () => {
      active = false;
    };
  }, []);

  async function handlePosLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoNotice('');
    if (!username.trim() || !password) {
      setError('ইউজারনেম এবং পাসওয়ার্ড দিন।');
      return;
    }
    setSubmitting(true);
    try {
      await ensureAdminCloudBootstrap();
      const res = await apiRequest<{ ok: boolean; token: string; user: AppUser }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: { username: username.trim(), password },
        }
      );
      if (rememberMe) {
        setSessionUser(res.user);
      } else {
        setSessionUser(null);
      }
      setSession({ token: res.token, user: res.user });
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লগিন ব্যর্থ হয়েছে।');
    } finally {
      setSubmitting(false);
    }
  }

  function handlePosSignOut() {
    void clearPosSession();
    setSessionUser(null);
    setSession(null);
    setUsername('');
    setPassword('');
    setError('');
    setInfoNotice('');
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#2b0f4a] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl px-8 py-7 text-center max-w-sm w-full shadow-2xl">
          <div className="w-11 h-11 rounded-full bg-gradient-to-r from-[#65389c] to-[#471872] text-white flex items-center justify-center mx-auto mb-4">
            <BatteryCharging className="w-5 h-5" />
          </div>
          <p className="text-sm font-medium text-slate-900">VoltGrid POS লোড হচ্ছে...</p>
          <p className="text-xs text-slate-500 mt-1">অনুগ্রহ করে অপেক্ষা করুন</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen relative overflow-hidden bg-[#2b0f4a] flex items-center justify-center p-4 sm:p-6">
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-35"
        >
          <path
            d="M-120,260 C220,110 420,460 760,290 C1080,130 1240,340 1560,190"
            fill="none"
            stroke="#5a2c91"
            strokeWidth="2"
          />
          <path
            d="M-80,690 C280,520 510,820 870,620 C1180,450 1320,720 1580,540"
            fill="none"
            stroke="#5a2c91"
            strokeWidth="2"
          />
          <circle cx="150" cy="460" r="140" fill="none" stroke="#472078" strokeWidth="1.5" />
          <circle cx="1310" cy="410" r="180" fill="none" stroke="#472078" strokeWidth="1.5" />
        </svg>

        <div className="relative z-10 w-full max-w-[440px] rounded-2xl overflow-hidden shadow-2xl bg-white my-2">
          {/* Header */}
          <div className="relative h-44 sm:h-56 bg-gradient-to-b from-[#4f2282] via-[#471d76] to-[#3c1567] px-5 sm:px-6 pt-5 sm:pt-6 pb-4 flex flex-col justify-between overflow-hidden select-none">
            <div className="absolute -top-10 -left-8 w-44 h-44 rounded-full bg-white/[0.06]" />
            <div className="absolute top-12 right-6 w-36 h-36 rounded-full bg-white/[0.06]" />
            <div className="absolute -bottom-10 left-20 w-40 h-40 rounded-full bg-white/[0.05]" />

            <div className="relative z-10 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300 bg-white/10 px-2.5 py-1 rounded-full">
                <Cloud className="w-3.5 h-3.5" />
                <span>Firebase Real-time Sync</span>
              </span>
              <span className="text-[11px] font-mono text-purple-200/75">VoltGrid POS</span>
            </div>

            <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-3">
              <h1 className="font-display text-[21px] font-semibold text-white tracking-tight">
                Welcome to VoltGrid POS
              </h1>
              <p className="text-[11px] text-purple-200/90 mt-1.5 max-w-[270px] leading-relaxed">
                আধুনিক ব্যাটারি শপ ইনভেন্টরি, POS বিলিং, চালান ও কাস্টমার ডাটাবেজ।
              </p>
            </div>

            <div className="relative z-10 flex items-center justify-between text-[11px] text-purple-100/90">
              <span>স্টাফ ও এডমিন লগইন</span>
              <span className="text-purple-200/75">Live Sync</span>
            </div>
          </div>

          <div className="bg-white px-5 py-6 sm:px-8 sm:py-7">
            {error && (
              <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                {error}
              </div>
            )}

            {infoNotice && (
              <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-purple-50 border border-purple-200 text-xs text-[#4a1873] leading-relaxed">
                {infoNotice}
              </div>
            )}

            <h2 className="font-display text-xl sm:text-[22px] font-normal tracking-wider text-[#5b2a8e] text-center mb-4 sm:mb-5 uppercase">
              USER LOGIN
            </h2>

            <form onSubmit={handlePosLogin} className="space-y-3.5">
              <div className="relative flex items-center min-h-[44px] rounded-full bg-gradient-to-r from-[#65449f] to-[#4e1d78] px-4 py-2.5 shadow-sm">
                <UserIcon className="w-4 h-4 text-white/90 shrink-0 mr-3" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ইউজারনেম লিখুন (Username)"
                  autoComplete="username"
                  className="w-full bg-transparent text-sm text-white placeholder:text-white/75 focus:outline-none"
                />
              </div>

              <div className="relative flex items-center min-h-[44px] rounded-full bg-gradient-to-r from-[#65449f] to-[#4e1d78] px-4 py-2.5 shadow-sm">
                <Lock className="w-4 h-4 text-white/90 shrink-0 mr-3" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="পাসওয়ার্ড লিখুন (Password)"
                  autoComplete="current-password"
                  className="w-full bg-transparent text-sm text-white placeholder:text-white/75 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between text-xs pt-0.5 px-1">
                <button
                  type="button"
                  onClick={() => setRememberMe((v) => !v)}
                  className="inline-flex items-center gap-2 min-h-[36px] text-slate-500 hover:text-slate-700 cursor-pointer"
                >
                  <span
                    className={`w-4 h-4 rounded-full flex items-center justify-center transition-colors ${
                      rememberMe
                        ? 'bg-[#5b2a8e] text-white'
                        : 'border border-slate-300 bg-white'
                    }`}
                  >
                    {rememberMe && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </span>
                  <span>Remember</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setInfoNotice(
                      'পাসওয়ার্ড ভুলে গেলে অ্যাডমিন প্যানেল থেকে নতুন পাসওয়ার্ড সেট করুন (ডিফল্ট এডমিন: admin / admin)।'
                    )
                  }
                  className="min-h-[36px] text-slate-400 hover:text-[#5b2a8e] transition-colors cursor-pointer"
                >
                  Forgot password ?
                </button>
              </div>

              <div className="pt-2 flex justify-center">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full sm:w-auto min-h-[44px] px-11 py-2.5 rounded-full bg-gradient-to-r from-[#6b3fa0] to-[#4a1873] text-white text-xs font-semibold tracking-widest uppercase shadow-md hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
                >
                  {submitting ? 'SIGNING IN...' : 'LOGIN'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return <>{children(session, handlePosSignOut)}</>;
}
