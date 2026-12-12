import { useEffect, useState } from 'react';
import { BatteryCharging, Check, Lock, ShieldCheck, User as UserIcon } from 'lucide-react';
import { apiRequest, getSessionUser, setSessionUser } from '../lib/apiClient';
import type { AppUser, AuthSession } from '../lib/types';

interface AuthGateProps {
  children: (session: AuthSession, handleSignOut: () => void) => React.ReactNode;
}

export function AuthGate({ children }: AuthGateProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [needsInitialSetup, setNeedsInitialSetup] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(() => {
    const saved = getSessionUser();
    if (saved && saved.active) {
      return { token: 'mock-static-token-' + saved.id, user: saved };
    }
    return null;
  });

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [infoNotice, setInfoNotice] = useState('');

  useEffect(() => {
    let active = true;
    async function checkStatus() {
      try {
        const res = await apiRequest<{
          ok: boolean;
          needsInitialSetup: boolean;
          defaultUsername: string;
        }>('/api/auth/status');
        if (active) {
          setNeedsInitialSetup(res.needsInitialSetup);
          if (res.needsInitialSetup && res.defaultUsername) {
            setUsername(res.defaultUsername);
          } else {
            setUsername('');
          }
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'সার্ভারের সাথে সংযোগ পাওয়া যায়নি।');
        }
      } finally {
        if (active) setStatusLoading(false);
      }
    }
    void checkStatus();
    return () => {
      active = false;
    };
  }, []);

  async function handleInitialSetup(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 4) {
      setError('পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের দিন।');
      return;
    }
    if (password !== confirmPassword) {
      setError('পাসওয়ার্ড দুটি মিলছে না।');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; token: string; user: AppUser }>(
        '/api/auth/setup',
        {
          method: 'POST',
          body: { username: username.trim() || 'admin', password, name: 'Shop Admin' },
        }
      );
      setNeedsInitialSetup(false);
      setSessionUser(res.user);
      setSession({ token: res.token, user: res.user });
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সেটআপ সম্পন্ন করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoNotice('');
    if (!username.trim() || !password) {
      setError('ইউজারনেম এবং পাসওয়ার্ড দিন।');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; token: string; user: AppUser }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: { username: username.trim(), password },
        }
      );
      setSessionUser(res.user);
      setSession({ token: res.token, user: res.user });
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লগিন ব্যর্থ হয়েছে।');
    } finally {
      setSubmitting(false);
    }
  }

  function handleSignOut() {
    setSessionUser(null);
    setSession(null);
    setUsername('');
    setPassword('');
    setError('');
    setInfoNotice('');
  }

  if (statusLoading) {
    return (
      <div className="min-h-screen bg-[#2b0f4a] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl px-8 py-7 text-center max-w-sm w-full shadow-2xl">
          <div className="w-11 h-11 rounded-full bg-gradient-to-r from-[#65389c] to-[#471872] text-white flex items-center justify-center mx-auto mb-4">
            <BatteryCharging className="w-5 h-5" />
          </div>
          <p className="text-sm font-medium text-slate-900">সিস্টেম লোড হচ্ছে...</p>
          <p className="text-xs text-slate-500 mt-1">অনুগ্রহ করে অপেক্ষা করুন</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen relative overflow-hidden bg-[#2b0f4a] flex items-center justify-center p-4 sm:p-6">
        {/* Subtle dark purple curved lines backdrop matching reference */}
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

        {/* Centered Vertical Card */}
        <div className="relative z-10 w-full max-w-[420px] rounded-2xl overflow-hidden shadow-2xl bg-white my-2">
          {/* Top Purple Geometric Header */}
          <div className="relative h-44 sm:h-64 bg-gradient-to-b from-[#4f2282] via-[#471d76] to-[#3c1567] px-5 sm:px-6 pt-5 sm:pt-6 pb-4 flex flex-col justify-between overflow-hidden select-none">
            <div className="absolute -top-10 -left-8 w-44 h-44 rounded-full bg-white/[0.06]" />
            <div className="absolute top-12 right-6 w-36 h-36 rounded-full bg-white/[0.06]" />
            <div className="absolute -bottom-10 left-20 w-40 h-40 rounded-full bg-white/[0.05]" />

            <svg
              aria-hidden="true"
              viewBox="0 0 420 256"
              className="absolute inset-0 w-full h-full pointer-events-none"
            >
              <circle
                cx="210"
                cy="118"
                r="88"
                fill="none"
                stroke="rgba(255,255,255,0.65)"
                strokeWidth="1.2"
              />
              <circle cx="52" cy="102" r="7" fill="none" stroke="#a78bfa" strokeWidth="2.5" />
              <circle cx="122" cy="176" r="10" fill="none" stroke="#ffffff" strokeWidth="3" />
              <circle cx="294" cy="44" r="9" fill="none" stroke="#a78bfa" strokeWidth="2.5" />
              <circle cx="348" cy="148" r="7" fill="none" stroke="#9f7aea" strokeWidth="2" />
              <circle cx="288" cy="192" r="13" fill="none" stroke="#2c0e4e" strokeWidth="4" />
              <circle cx="136" cy="36" r="4" fill="#ffffff" />
              <circle cx="38" cy="164" r="4" fill="#e11d64" />
              <circle cx="222" cy="212" r="5" fill="#e11d64" />
              <circle cx="342" cy="196" r="3.5" fill="#ffffff" />
              <line x1="94" y1="22" x2="106" y2="12" stroke="#e11d64" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="256" y1="88" x2="270" y2="75" stroke="#e11d64" strokeWidth="3" strokeLinecap="round" />
              <line x1="224" y1="184" x2="240" y2="168" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
              <line x1="336" y1="136" x2="352" y2="120" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
              <polyline
                points="100,58 114,58 114,72 128,72 128,86 142,86"
                fill="none"
                stroke="#d81b60"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points="302,64 316,64 316,52 330,52 330,40 344,40"
                fill="none"
                stroke="#ffffff"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points="286,92 300,92 300,80 314,80 314,68"
                fill="none"
                stroke="#250c44"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path d="M92,148 L95,154 L101,157 L95,160 L92,166 L89,160 L83,157 L89,154 Z" fill="#ffffff" />
              <path d="M168,208 L171,214 L177,217 L171,220 L168,226 L165,220 L159,217 L165,214 Z" fill="#ffffff" />
            </svg>

            <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-4">
              <h1 className="font-display text-[21px] font-medium text-white tracking-tight">
                Welcome to VoltGrid POS
              </h1>
              <p className="text-[11px] text-purple-200/90 mt-1.5 max-w-[240px] leading-relaxed">
                ব্যাটারির দোকানের স্মার্ট POS, স্টক, বিক্রির হিসাব এবং কাস্টমার ডাটাবেজ।
              </p>
            </div>

            <div className="relative z-10 flex items-center justify-between">
              <span className="text-xs font-medium text-purple-100">
                {needsInitialSetup ? 'First-Run Setup' : 'Staff & Admin Portal'}
              </span>
              <span className="text-[11px] font-mono text-purple-200/70">
                VoltGrid POS
              </span>
            </div>
          </div>

          {/* Bottom White Form Area */}
          <div className="bg-white px-5 py-6 sm:px-8 sm:py-7">
            <h2 className="font-display text-xl sm:text-[22px] font-normal tracking-wider text-[#5b2a8e] text-center mb-4 sm:mb-5 uppercase">
              {needsInitialSetup ? 'ADMIN SETUP' : 'USER LOGIN'}
            </h2>

            {needsInitialSetup && (
              <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-purple-50 border border-purple-200 text-xs text-[#4a1873] flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  প্রথমবার ব্যবহারের জন্য <span className="font-mono font-bold">{username}</span> অ্যাকাউন্টের পাসওয়ার্ড সেট করুন। এরপর এই ইউজারনেম ও পাসওয়ার্ড দিয়ে লগিন করতে পারবেন।
                </span>
              </div>
            )}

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

            {needsInitialSetup ? (
              <form onSubmit={handleInitialSetup} className="space-y-3.5">
                <div className="relative flex items-center rounded-full bg-gradient-to-r from-[#65449f] to-[#4e1d78] px-4 py-2.5 shadow-sm">
                  <UserIcon className="w-4 h-4 text-white/90 shrink-0 mr-3" />
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Admin Username (admin)"
                    className="w-full bg-transparent text-sm text-white placeholder:text-white/75 focus:outline-none"
                  />
                </div>

                <div className="relative flex items-center rounded-full bg-gradient-to-r from-[#65449f] to-[#4e1d78] px-4 py-2.5 shadow-sm">
                  <Lock className="w-4 h-4 text-white/90 shrink-0 mr-3" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="New Admin Password"
                    className="w-full bg-transparent text-sm text-white placeholder:text-white/75 focus:outline-none"
                  />
                </div>

                <div className="relative flex items-center rounded-full bg-gradient-to-r from-[#65449f] to-[#4e1d78] px-4 py-2.5 shadow-sm">
                  <Lock className="w-4 h-4 text-white/90 shrink-0 mr-3" />
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm Password"
                    className="w-full bg-transparent text-sm text-white placeholder:text-white/75 focus:outline-none"
                  />
                </div>

                <div className="pt-2 flex justify-center">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full sm:w-auto min-h-[44px] px-10 py-2.5 rounded-full bg-gradient-to-r from-[#6b3fa0] to-[#4a1873] text-white text-xs font-semibold tracking-widest uppercase shadow-md hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
                  >
                    {submitting ? 'SAVING...' : 'CREATE ADMIN'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-3.5">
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
                        'পাসওয়ার্ড ভুলে গেলে অ্যাডমিন প্যানেল থেকে পাসওয়ার্ড রিসেট করুন অথবা Settings > Secrets থেকে ADMIN_PASSWORD পরিবর্তন করুন।'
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
            )}
          </div>
        </div>
      </div>
    );
  }

  return <>{children(session, handleSignOut)}</>;
}
