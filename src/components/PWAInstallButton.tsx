import React, { useEffect, useState } from 'react';
import { Download, Smartphone, Share2, PlusSquare, MoreVertical, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { registerBackHandler } from '../utils/backButtonGuard';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'drawer' | 'card';
  onAfterClick?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'drawer',
  onAfterClick,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    return registerBackHandler('pwa-install-guide', () => {
      setShowGuide(false);
      return true;
    });
  }, [showGuide]);

  // Hide completely when already running inside the installed standalone app
  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      await install();
      onAfterClick?.();
      return;
    }
    setShowGuide(true);
  };

  const renderModal = () => {
    if (!showGuide) return null;

    return (
      <div
        className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
        onClick={() => setShowGuide(false)}
      >
        <div
          className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl border border-slate-200 text-slate-800 space-y-4"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-indigo-900 flex items-center justify-center shrink-0">
                <img
                  src="/pwa-192x192.png"
                  alt="টেলিকম সেবা"
                  className="w-10 h-10 rounded-xl object-cover"
                />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  {isIOS ? 'iPhone / iPad-এ অ্যাপ ইনস্টল' : 'মোবাইলে অ্যাপ ইনস্টল করুন'}
                </h3>
                <p className="text-[11px] text-slate-500">টেলিকম সেবা — ফ্রি হোমস্ক্রিন অ্যাপ</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              aria-label="বন্ধ করুন"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {isIOS ? (
            <ol className="space-y-2.5 text-xs text-slate-700 leading-relaxed">
              <li className="flex items-start gap-2.5 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <Share2 className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <span>
                  ১. Safari ব্রাউজারের নিচে <strong>Share (শেয়ার)</strong> আইকনে ট্যাপ করুন।
                </span>
              </li>
              <li className="flex items-start gap-2.5 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <PlusSquare className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <span>
                  ২. নিচে স্ক্রল করে <strong>Add to Home Screen</strong> নির্বাচন করুন।
                </span>
              </li>
              <li className="flex items-start gap-2.5 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <Download className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  ৩. উপরের ডানে <strong>Add</strong> বাটনে চাপলেই অ্যাপটি হোমস্ক্রিনে চলে আসবে।
                </span>
              </li>
            </ol>
          ) : (
            <ol className="space-y-2.5 text-xs text-slate-700 leading-relaxed">
              <li className="flex items-start gap-2.5 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <MoreVertical className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <span>
                  ১. Chrome ব্রাউজারের উপরের ডানে <strong>তিন-ডট (⋮)</strong> মেনুতে ট্যাপ করুন।
                </span>
              </li>
              <li className="flex items-start gap-2.5 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <Download className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <span>
                  ২. <strong>Install app</strong> অথবা <strong>Add to Home screen</strong> অপশনে চাপুন।
                </span>
              </li>
              <li className="flex items-start gap-2.5 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <Smartphone className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  ৩. এরপর আপনার ফোনের হোমস্ক্রিনে <strong>টেলিকম সেবা</strong> আসল অ্যাপের মতো ইনস্টল হয়ে যাবে!
                </span>
              </li>
            </ol>
          )}

          <button
            type="button"
            onClick={() => setShowGuide(false)}
            className="w-full py-2.5 rounded-xl bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-bold transition-colors"
          >
            বুঝেছি, বন্ধ করুন
          </button>
        </div>
      </div>
    );
  };

  // Compact navbar button — only render when Chromium prompt is ready or on iOS
  if (variant === 'compact') {
    if (!isInstallable && !isIOS) {
      return null;
    }

    return (
      <>
        <button
          type="button"
          onClick={handleInstallClick}
          className="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] sm:text-xs font-bold shadow-xs transition-all active:scale-95 shrink-0"
          title="মোবাইলে অ্যাপ হিসেবে ইনস্টল করুন"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">অ্যাপ ইনস্টল</span>
          <span className="sm:hidden">অ্যাপ</span>
        </button>
        {renderModal()}
      </>
    );
  }

  // Side menu drawer button
  if (variant === 'drawer') {
    return (
      <>
        <button
          type="button"
          onClick={handleInstallClick}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-bold transition-colors shadow-2xs"
        >
          <Download className="w-3.5 h-3.5" />
          <span>অ্যাপ হিসেবে ইনস্টল করুন</span>
        </button>
        {renderModal()}
      </>
    );
  }

  // Auth screen card
  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-indigo-900 hover:bg-indigo-800 text-white shadow-md transition-all active:scale-[0.99] text-left"
      >
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/pwa-192x192.png"
            alt="টেলিকম সেবা"
            className="w-10 h-10 rounded-xl shadow-xs shrink-0"
          />
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-extrabold leading-tight truncate">
              টেলিকম সেবা অ্যাপ ইনস্টল করুন
            </p>
            <p className="text-[11px] text-indigo-200 truncate">
              হোমস্ক্রিনে যোগ করে দ্রুত ব্যবহার করুন (ফ্রি)
            </p>
          </div>
        </div>
        <span className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-400 text-slate-950 text-[11px] font-extrabold shrink-0">
          <Download className="w-3.5 h-3.5" />
          <span>ইনস্টল</span>
        </span>
      </button>
      {renderModal()}
    </>
  );
};
