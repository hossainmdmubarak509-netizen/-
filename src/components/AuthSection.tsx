import React, { useState } from 'react';
import {
  User as UserIcon,
  Phone,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  Sparkles,
  LogIn,
  UserPlus,
  HelpCircle,
  MessageCircle,
} from 'lucide-react';
import { User } from '../types/telecom';
import { isValidBdPhone, normalizeBdPhone } from '../utils/telecomUtils';
import { hashPassword, verifyUserPassword } from '../utils/passwordHelper';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthSectionProps {
  onLogin: (user: User, openAdmin?: boolean) => void;
  onRegister: (newUser: User) => Promise<string | null>;
  onLookupUsersByPhone?: (phone: string) => Promise<User[]>;
  onCheckAndDeleteExpiredUser?: (user: User) => Promise<boolean>;
  availableUsers: User[];
  whatsappNumber?: string;
}

export const AuthSection: React.FC<AuthSectionProps> = ({
  onLogin,
  onRegister,
  onLookupUsersByPhone,
  onCheckAndDeleteExpiredUser,
  availableUsers,
  whatsappNumber = '+8801844868379',
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('register');

  // Login form state
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [forgotPhone, setForgotPhone] = useState('');

  // Register form state
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regEmail, setRegEmail] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Handle Login
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    const cleanPhone = normalizeBdPhone(loginPhone.trim());
    const cleanPassword = loginPassword.trim();

    if (!cleanPhone) {
      setError('অনুগ্রহ করে মোবাইল নাম্বার দিন।');
      return;
    }

    if (!cleanPassword) {
      setError('অনুগ্রহ করে পাসওয়ার্ড দিন।');
      return;
    }

    setIsSubmitting(true);
    try {
      let candidates = availableUsers.filter((u) => normalizeBdPhone(u.phone) === cleanPhone);
      const needsServerLookup =
        candidates.length === 0 ||
        (cleanPhone === '01844868379' && !candidates.some((u) => Boolean(u.passwordHash)));

      if (needsServerLookup && onLookupUsersByPhone) {
        try {
          const remote = await onLookupUsersByPhone(cleanPhone);
          if (remote.length > 0) {
            candidates = remote;
          }
        } catch (lookupErr: unknown) {
          const msg = lookupErr instanceof Error ? lookupErr.message : String(lookupErr || '');
          if (msg.toLowerCase().includes('quota') || msg.toLowerCase().includes('resource-exhausted')) {
            setError(
              'ডাটাবেসের আজকের ফ্রি রিড কোটা শেষ হয়ে গেছে! আপনার সব তথ্য নিরাপদ আছে—আগামীকাল আবার চেষ্টা করুন বা প্ল্যান আপগ্রেড করুন।'
            );
            return;
          }
        }
      }

      // 1. Check Admin Credentials: verify persisted passwordHash if set, otherwise bootstrap once
      if (cleanPhone === '01844868379') {
        const existingAdmin = candidates.find((u) => normalizeBdPhone(u.phone) === '01844868379');
        if (existingAdmin?.passwordHash) {
          const ok = await verifyUserPassword(cleanPassword, existingAdmin);
          if (!ok) {
            setError('এডমিন পাসওয়ার্ড সঠিক নয়!');
            return;
          }
          onLogin({ ...existingAdmin, role: 'admin' }, true);
          return;
        }

        if (cleanPassword === 'mnb229Am') {
          const passwordHash = await hashPassword(cleanPassword);
          const adminUser: User = existingAdmin
            ? { ...existingAdmin, role: 'admin', passwordHash }
            : {
                id: 'user-admin',
                name: 'টেলিকম সুপার এডমিন',
                phone: '01844868379',
                email: 'admin@telecomportal.bd',
                role: 'admin',
                balance: 50000.0,
                passwordHash,
                createdAt: new Date().toISOString(),
              };
          onLogin(adminUser, true);
          return;
        } else {
          setError('এডমিন পাসওয়ার্ড সঠিক নয়!');
          return;
        }
      }

      // 2. Check existing customer/user accounts registered in Firestore
      if (candidates.length > 0) {
        const verifiedMatches: User[] = [];
        let hadBlockedMatch = false;

        for (const candidate of candidates) {
          const ok = await verifyUserPassword(cleanPassword, candidate);
          if (ok) {
            if (candidate.isBlocked) {
              hadBlockedMatch = true;
            } else {
              verifiedMatches.push(candidate);
            }
          }
        }

        if (verifiedMatches.length > 0) {
          // If legacy duplicates exist, prefer highest balance account
          verifiedMatches.sort((a, b) => (b.balance || 0) - (a.balance || 0));
          const chosen = verifiedMatches[0];
          if (onCheckAndDeleteExpiredUser) {
            const isExpired = await onCheckAndDeleteExpiredUser(chosen);
            if (isExpired) {
              setError(
                '২৪ ঘন্টার মধ্যে সর্বনিম্ন ১০০ টাকা অ্যাড মানি না করায় আপনার অ্যাকাউন্টটি স্বয়ংক্রিয়ভাবে ডিলিট হয়ে গেছে। অনুগ্রহ করে নতুন অ্যাকাউন্ট খুলুন।'
              );
              return;
            }
          }
          onLogin(chosen, chosen.role === 'admin');
          return;
        }

        if (hadBlockedMatch || candidates.every((u) => u.isBlocked)) {
          setError(
            'আপনার অ্যাকাউন্টটি সাময়িকভাবে ব্লক করা হয়েছে। বিস্তারিত জানতে এডমিনের সাথে যোগাযোগ করুন।'
          );
          return;
        }

        setError('পাসওয়ার্ড ভুল হয়েছে! পুনরায় চেষ্টা করুন।');
        return;
      }

      setError('এই নাম্বারে কোনো একাউন্ট পাওয়া যায়নি! অনুগ্রহ করে নতুন একাউন্ট খুলুন।');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Register
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    if (!regName.trim()) {
      setError('অনুগ্রহ করে আপনার নাম প্রদান করুন।');
      return;
    }

    const cleanPhone = normalizeBdPhone(regPhone.trim());

    if (!isValidBdPhone(cleanPhone)) {
      setError('সঠিক ১১ ডিজিটের বাংলাদেশী মোবাইল নাম্বার দিন (যেমন: 017XXXXXXXX)।');
      return;
    }

    if (cleanPhone === '01844868379') {
      setError('এই নাম্বারটি সংরক্ষিত! অনুগ্রহ করে আপনার নিজস্ব মোবাইল নাম্বার দিন।');
      return;
    }

    // Fast in-memory duplicate check
    const existing = availableUsers.find((u) => normalizeBdPhone(u.phone) === cleanPhone);
    if (existing) {
      setError('এই মোবাইল নাম্বারে ইতোমধ্যে একাউন্ট খোলা আছে! অনুগ্রহ করে লগইন করুন।');
      return;
    }

    if (!regPassword.trim() || regPassword.trim().length < 4) {
      setError('কমপক্ষে ৪ ডিজিটের পাসওয়ার্ড দিন।');
      return;
    }

    setIsSubmitting(true);
    try {
      const passwordHash = await hashPassword(regPassword.trim());

      const nowMs = Date.now();
      const createdIso = new Date(nowMs).toISOString();
      const deadlineIso = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString();

      // Deterministic user-{phone} ID prevents duplicate registrations for the same mobile number
      const newUser: User = {
        id: `user-${cleanPhone}`,
        name: regName.trim(),
        phone: cleanPhone,
        email: regEmail.trim() || `${cleanPhone}@telecom.bd`,
        passwordHash,
        role: 'user',
        balance: 0.0,
        isBlocked: false,
        requiresFirstAddMoney: true,
        firstAddMoneyDeadline: deadlineIso,
        hasAddedMoney: false,
        createdAt: createdIso,
      };

      const registerError = await onRegister(newUser);
      if (registerError) {
        setError(registerError);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const cleanWhatsapp = whatsappNumber.replace(/[^0-9]/g, '') || '8801844868379';
  const forgotTargetPhone = (forgotPhone || loginPhone).trim();
  const forgotWhatsappUrl = `https://wa.me/${cleanWhatsapp}?text=${encodeURIComponent(
    `আসসালামু আলাইকুম এডমিন, আমি আমার একাউন্টের পাসওয়ার্ড ভুলে গেছি। আমার মোবাইল নাম্বার: ${
      forgotTargetPhone || '(নাম্বার লিখুন)'
    }। অনুগ্রহ করে পাসওয়ার্ড রিসেট করে দিন।`
  )}`;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-indigo-50/60 to-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Welcome Card */}
        <div className="bg-white rounded-3xl shadow-xl border border-slate-200/80 p-6 md:p-8">
          
          {/* Brand Header */}
          <div className="text-center mb-6">
            <div className="w-12 h-12 bg-gradient-to-br from-indigo-600 to-purple-600 text-white rounded-2xl mx-auto flex items-center justify-center mb-3 shadow-md">
              <Sparkles className="w-6 h-6" />
            </div>
            <h1 className="text-xl md:text-2xl font-extrabold text-slate-900 tracking-tight">
              টেলিকম ও ডিজিটাল সেবা পোর্টাল
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              সেবা ব্যবহার করতে আপনার নতুন একাউন্ট খুলুন অথবা লগইন করুন
            </p>
          </div>

          {/* Tab Switcher: Register (Create Account) vs Login */}
          <div className="bg-slate-100 p-1 rounded-xl flex gap-1 mb-5">
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setError(null);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-bold transition-all ${
                authMode === 'register'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>নতুন একাউন্ট খুলুন</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setError(null);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-bold transition-all ${
                authMode === 'login'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>লগইন করুন</span>
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <span>{error}</span>
            </div>
          )}

        {/* MODE 1: LOGIN FORM */}
        {authMode === 'login' ? (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ইউজার / মোবাইল নাম্বার
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="tel"
                  required
                  value={loginPhone}
                  onChange={(e) => setLoginPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none text-sm font-mono-nums transition-all"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  পাসওয়ার্ড
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotHelp((prev) => !prev);
                    if (!forgotPhone && loginPhone) setForgotPhone(loginPhone);
                  }}
                  className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
                >
                  <HelpCircle className="w-3 h-3" />
                  <span>পাসওয়ার্ড ভুলে গেছেন?</span>
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type={showLoginPassword ? 'text' : 'password'}
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="পাসওয়ার্ড দিন"
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none text-sm transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword(!showLoginPassword)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {showForgotHelp && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200/80 space-y-2.5 text-xs">
                <p className="text-amber-900 font-semibold leading-relaxed">
                  আপনার নিবন্ধিত মোবাইল নাম্বার দিয়ে সরাসরি এডমিনের হোয়াটসঅ্যাপে মেসেজ করুন — এডমিন যাচাই করে নতুন পাসওয়ার্ড সেট করে দেবেন।
                </p>
                <input
                  type="tel"
                  value={forgotPhone}
                  onChange={(e) => setForgotPhone(e.target.value)}
                  placeholder="আপনার নিবন্ধিত মোবাইল নাম্বার (যেমন: 017...)"
                  className="w-full px-3 py-2 rounded-lg border border-amber-200 bg-white text-xs font-mono-nums outline-none focus:border-indigo-500"
                />
                <a
                  href={forgotWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#25D366] hover:bg-[#20ba59] text-white font-bold text-xs transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>হোয়াটসঅ্যাপে পাসওয়ার্ড রিসেট চান</span>
                </a>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold py-3 rounded-xl transition-all shadow-md hover:shadow-lg text-sm"
            >
              <span>{isSubmitting ? 'যাচাই করা হচ্ছে...' : 'লগইন করুন'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          /* MODE 2: REGISTER FORM */
          <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                আপনার পূর্ণ নাম
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="উদাঃ মোঃ রহিম"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none text-sm transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                মোবাইল নাম্বার
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="tel"
                  required
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  maxLength={11}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none text-sm font-mono-nums transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                নতুন পাসওয়ার্ড সেট করুন
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type={showRegPassword ? 'text' : 'password'}
                  required
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="কমপক্ষে ৪ সংখ্যার পাসওয়ার্ড"
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none text-sm transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowRegPassword(!showRegPassword)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ইমেইল এড্রেস (ঐচ্ছিক)
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none text-sm transition-all"
                />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px] leading-relaxed font-medium">
              <b>জরুরী নিয়ম:</b> নতুন একাউন্ট খোলার <b>২৪ ঘন্টার মধ্যে সর্বনিম্ন ৳১০০</b> অ্যাড মানি করতে হবে, অন্যথায় একাউন্টটি স্বয়ংক্রিয়ভাবে ডিলিট হয়ে যাবে।
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold py-3 rounded-xl transition-all shadow-md hover:shadow-lg text-sm"
            >
              <span>{isSubmitting ? 'অ্যাকাউন্ট তৈরি হচ্ছে...' : 'নতুন একাউন্ট খুলুন'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}

        <div className="mt-4">
          <PWAInstallButton variant="card" />
        </div>

        </div>
      </div>
    </div>
  );
};
