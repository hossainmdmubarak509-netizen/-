import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, sanitizeForFirestore, testConnection } from './firebase';
import {
  INITIAL_USERS,
  INITIAL_OFFERS,
  INITIAL_DIGITAL_SERVICES,
  INITIAL_SETTINGS,
} from './data/initialData';
import {
  User,
  DriveOffer,
  AddMoneyRequest,
  RechargeRequest,
  NidOrderRequest,
  DigitalServiceItem,
  AppSettings,
  Operator,
  SimType,
  PaymentMethod,
  AdminNotification,
  NotificationSettings,
  UploadedFileAttachment,
} from './types/telecom';
import { generateTrxId, formatTaka, normalizeBdPhone } from './utils/telecomUtils';
import { playNotificationSound, registerNotificationServiceWorker, sendBrowserNotification } from './utils/soundHelper';
import { sendExternalAdminAlerts } from './utils/externalAlertHelper';
import { uploadCloudFile } from './utils/cloudFileService';
import { hashPassword } from './utils/passwordHelper';
import { Navbar } from './components/Navbar';
import { NoticeBanner } from './components/NoticeBanner';
import { AuthSection } from './components/AuthSection';
import { UserDashboard } from './components/UserDashboard';
import { AdminPanel } from './components/AdminPanel';
import { ReceiptModal } from './components/ReceiptModal';
import { NotificationModal } from './components/NotificationModal';
import { SideMenuDrawer } from './components/SideMenuDrawer';
import { CustomerNoticeModal } from './components/CustomerNoticeModal';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { runBackHandlers } from './utils/backButtonGuard';
import { CheckCircle2, AlertCircle, Info, BellRing, ArrowRight, X, Sparkles } from 'lucide-react';

const SESSION_USER_ID_KEY = 'bd_telecom_portal_current_user_id';

function isQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error || '');
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  return (
    code === 'resource-exhausted' ||
    msg.toLowerCase().includes('resource-exhausted') ||
    msg.toLowerCase().includes('quota')
  );
}

/**
 * Prepares a User record for Firestore storage without ever persisting plaintext passwords.
 */
async function toCloudUserDoc(user: User): Promise<User> {
  const passwordHash =
    user.passwordHash || (user.password ? await hashPassword(user.password) : await hashPassword('mnb229Am'));
  return sanitizeForFirestore({
    id: user.id,
    name: user.name,
    phone: user.phone,
    email: user.email || `${user.phone}@telecom.bd`,
    role: user.role,
    balance: Number(user.balance) || 0,
    isBlocked: Boolean(user.isBlocked),
    requiresFirstAddMoney: user.requiresFirstAddMoney,
    firstAddMoneyDeadline: user.firstAddMoneyDeadline,
    hasAddedMoney: user.hasAddedMoney,
    passwordHash,
    createdAt: user.createdAt || new Date().toISOString(),
  });
}

export default function App() {
  const [users, setUsers] = useState<User[]>(INITIAL_USERS);
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const savedId = localStorage.getItem(SESSION_USER_ID_KEY);
      if (savedId) {
        return INITIAL_USERS.find((u) => u.id === savedId) || null;
      }
    } catch {
      // Ignore storage error
    }
    return null;
  });
  const [restoringSessionId, setRestoringSessionId] = useState<string | null>(() => {
    try {
      const savedId = localStorage.getItem(SESSION_USER_ID_KEY);
      if (savedId && !INITIAL_USERS.some((u) => u.id === savedId)) {
        return savedId;
      }
    } catch {
      // Ignore storage error
    }
    return null;
  });

  const [offers, setOffers] = useState<DriveOffer[]>(INITIAL_OFFERS);
  const [addMoneyRequests, setAddMoneyRequests] = useState<AddMoneyRequest[]>([]);
  const [rechargeRequests, setRechargeRequests] = useState<RechargeRequest[]>([]);
  const [nidOrders, setNidOrders] = useState<NidOrderRequest[]>([]);
  const [digitalServices, setDigitalServices] = useState<DigitalServiceItem[]>(INITIAL_DIGITAL_SERVICES);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);

  const [currentView, setCurrentView] = useState<'user' | 'admin'>(() => {
    const isAdmin = currentUser?.role === 'admin' && currentUser?.phone === '01844868379';
    if (!isAdmin) return 'user';
    try {
      const savedView = sessionStorage.getItem('bd_telecom_current_view');
      if (savedView === 'user' || savedView === 'admin') return savedView;
    } catch {
      // Ignore storage error
    }
    return 'admin';
  });
  const [activeTab, setActiveTab] = useState<'recharge' | 'offers' | 'nid-services' | 'add-money' | 'history'>(() => {
    try {
      const savedTab = sessionStorage.getItem('bd_telecom_active_tab');
      if (
        savedTab === 'recharge' ||
        savedTab === 'offers' ||
        savedTab === 'nid-services' ||
        savedTab === 'add-money' ||
        savedTab === 'history'
      ) {
        return savedTab;
      }
    } catch {
      // Ignore storage error
    }
    return 'recharge';
  });
  const [selectedNidServiceId, setSelectedNidServiceId] = useState<string | undefined>(undefined);
  const [isSideMenuOpen, setIsSideMenuOpen] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<RechargeRequest | AddMoneyRequest | NidOrderRequest | null>(null);
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [dismissedPopupNoticeKey, setDismissedPopupNoticeKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [liveAdminAlert, setLiveAdminAlert] = useState<AdminNotification | null>(null);
  const [liveCustomerAlert, setLiveCustomerAlert] = useState<{
    id: string;
    status: 'completed' | 'approved' | 'rejected';
    title: string;
    message: string;
    receiptItem: RechargeRequest | AddMoneyRequest | NidOrderRequest;
    targetTab: 'nid-services' | 'add-money' | 'history';
  } | null>(null);
  const [adminTabTrigger, setAdminTabTrigger] = useState<{
    tab: 'nid-orders' | 'drive-orders' | 'add-money' | 'recharges' | 'notifications';
    nonce: number;
  } | null>(null);
  const [firestoreQuotaExceeded, setFirestoreQuotaExceeded] = useState(false);

  const handleSnapshotError = useCallback(
    (error: unknown, operationType: OperationType, path: string | null) => {
      if (isQuotaError(error)) {
        setFirestoreQuotaExceeded(true);
        console.warn(`Firestore daily quota exceeded on ${path || operationType}`);
        return;
      }
      handleFirestoreError(error, operationType, path);
    },
    []
  );

  const seededRef = useRef(false);
  const seenNotifIdsRef = useRef<Set<string> | null>(null);
  const seenCustomerOrderStatesRef = useRef<Map<string, string> | null>(null);
  const cleaningExpiredIdsRef = useRef<Set<string>>(new Set());
  const isAdminSession = Boolean(
    currentUser && currentUser.role === 'admin' && currentUser.phone === '01844868379'
  );
  const isAdminSessionRef = useRef(isAdminSession);
  const settingsRef = useRef(settings);

  useEffect(() => {
    isAdminSessionRef.current = isAdminSession;
  }, [isAdminSession]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const isUserExpiredUnfunded = useCallback((u: User, requests: AddMoneyRequest[]) => {
    if (u.role === 'admin' || u.phone === '01844868379') return false;
    if (!u.requiresFirstAddMoney || u.hasAddedMoney) return false;
    if ((u.balance || 0) > 0) return false;
    const deadline = u.firstAddMoneyDeadline
      ? Date.parse(u.firstAddMoneyDeadline)
      : Date.parse(u.createdAt) + 24 * 60 * 60 * 1000;
    if (!Number.isFinite(deadline) || Date.now() < deadline) return false;
    const hasPendingOrApproved = requests.some(
      (r) => r.userId === u.id && (r.status === 'pending' || r.status === 'approved')
    );
    return !hasPendingOrApproved;
  }, []);

  // Save only current session user ID locally so reload remembers who is signed in
  useEffect(() => {
    try {
      if (currentUser) {
        localStorage.setItem(SESSION_USER_ID_KEY, currentUser.id);
      } else if (!restoringSessionId) {
        localStorage.removeItem(SESSION_USER_ID_KEY);
      }
    } catch {
      // Ignore localStorage quota issues
    }
  }, [currentUser, restoringSessionId]);

  useEffect(() => {
    try {
      sessionStorage.setItem('bd_telecom_current_view', currentView);
      sessionStorage.setItem('bd_telecom_active_tab', activeTab);
    } catch {
      // Ignore storage error
    }
  }, [currentView, activeTab]);

  // Global Android / Browser Back-Button Guard (prevents accidental instant exit)
  const lastBackExitAttemptRef = useRef<number>(0);
  const previousActiveTabRef = useRef<typeof activeTab>('recharge');
  const prevTabTrackRef = useRef<typeof activeTab>(activeTab);
  const isExitingRef = useRef(false);
  const backStateRef = useRef({
    currentUser,
    isAdminSession,
    currentView,
    activeTab,
    selectedNidServiceId,
    isSideMenuOpen,
    selectedReceipt,
    showNotificationModal,
    showChangePasswordModal,
    liveAdminAlert,
    liveCustomerAlert,
  });

  useEffect(() => {
    if (prevTabTrackRef.current !== activeTab) {
      previousActiveTabRef.current = prevTabTrackRef.current;
      prevTabTrackRef.current = activeTab;
    }
  }, [activeTab]);

  useEffect(() => {
    backStateRef.current = {
      currentUser,
      isAdminSession,
      currentView,
      activeTab,
      selectedNidServiceId,
      isSideMenuOpen,
      selectedReceipt,
      showNotificationModal,
      showChangePasswordModal,
      liveAdminAlert,
      liveCustomerAlert,
    };
  }, [
    currentUser,
    isAdminSession,
    currentView,
    activeTab,
    selectedNidServiceId,
    isSideMenuOpen,
    selectedReceipt,
    showNotificationModal,
    showChangePasswordModal,
    liveAdminAlert,
    liveCustomerAlert,
  ]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Seed a base sentinel + active guard entry once so the very first Back tap fires popstate
    if (!window.history.state || !window.history.state.appGuard) {
      window.history.replaceState({ appGuard: 'base' }, '');
      window.history.pushState({ appGuard: 'active' }, '');
    } else if (window.history.state.appGuard === 'base') {
      window.history.pushState({ appGuard: 'active' }, '');
    }

    const rearmGuard = () => {
      try {
        window.history.pushState({ appGuard: 'active' }, '');
      } catch {
        // Ignore history restrictions in sandboxed environments
      }
    };

    const handlePopState = () => {
      if (isExitingRef.current) return;

      const s = backStateRef.current;

      // 1. Global overlays & modals (topmost first)
      if (s.showChangePasswordModal) {
        setShowChangePasswordModal(false);
        lastBackExitAttemptRef.current = 0;
        rearmGuard();
        return;
      }
      if (s.showNotificationModal) {
        setShowNotificationModal(false);
        lastBackExitAttemptRef.current = 0;
        rearmGuard();
        return;
      }
      if (s.selectedReceipt) {
        setSelectedReceipt(null);
        lastBackExitAttemptRef.current = 0;
        rearmGuard();
        return;
      }
      if (s.liveCustomerAlert) {
        setLiveCustomerAlert(null);
        lastBackExitAttemptRef.current = 0;
        rearmGuard();
        return;
      }
      if (s.liveAdminAlert) {
        setLiveAdminAlert(null);
        lastBackExitAttemptRef.current = 0;
        rearmGuard();
        return;
      }
      if (s.isSideMenuOpen) {
        setIsSideMenuOpen(false);
        lastBackExitAttemptRef.current = 0;
        rearmGuard();
        return;
      }

      // 2. Sub-component interceptors (Review step, Admin modals/tabs, PWA guide modal)
      if (runBackHandlers()) {
        lastBackExitAttemptRef.current = 0;
        rearmGuard();
        return;
      }

      // 3. Logged-in view/tab navigation stack
      if (s.currentUser) {
        if (s.currentView === 'user' && s.selectedNidServiceId) {
          setSelectedNidServiceId(undefined);
          lastBackExitAttemptRef.current = 0;
          rearmGuard();
          return;
        }
        if (s.currentView === 'user' && s.activeTab !== 'recharge') {
          const target =
            previousActiveTabRef.current && previousActiveTabRef.current !== s.activeTab
              ? previousActiveTabRef.current
              : 'recharge';
          setActiveTab(target);
          lastBackExitAttemptRef.current = 0;
          rearmGuard();
          return;
        }
        if (s.currentView === 'user' && s.isAdminSession) {
          setCurrentView('admin');
          lastBackExitAttemptRef.current = 0;
          rearmGuard();
          return;
        }
      }

      // 4. Already at Home / Login screen — require double-back within 2.5s to exit
      const now = Date.now();
      if (now - lastBackExitAttemptRef.current < 2500) {
        isExitingRef.current = true;
        window.history.back();
        return;
      }

      lastBackExitAttemptRef.current = now;
      rearmGuard();
      setToast({ message: 'সাইট থেকে বের হতে আবার ব্যাক বাটনে চাপুন', type: 'info' });
      setTimeout(() => {
        setToast((prev) =>
          prev?.message === 'সাইট থেকে বের হতে আবার ব্যাক বাটনে চাপুন' ? null : prev
        );
      }, 2400);
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  // Restore saved customer session on reload via single doc read (1 read)
  useEffect(() => {
    if (!restoringSessionId || currentUser) return;
    let cancelled = false;

    const restoreSavedSession = async () => {
      try {
        const snap = await getDoc(doc(db, 'portal_users', restoringSessionId));
        if (cancelled) return;
        if (snap.exists()) {
          const restored = snap.data() as User;
          if (!restored.isBlocked || restored.phone === '01844868379') {
            setUsers((prev) => {
              const idx = prev.findIndex((u) => u.id === restored.id);
              if (idx === -1) return [restored, ...prev];
              const copy = [...prev];
              copy[idx] = restored;
              return copy;
            });
            setCurrentUser(restored);
            setCurrentView(restored.role === 'admin' && restored.phone === '01844868379' ? 'admin' : 'user');
          }
        }
      } catch (error) {
        if (!cancelled && isQuotaError(error)) {
          setFirestoreQuotaExceeded(true);
        }
      } finally {
        if (!cancelled) {
          setRestoringSessionId(null);
        }
      }
    };

    void restoreSavedSession();
    return () => {
      cancelled = true;
    };
  }, [restoringSessionId, currentUser]);

  // Keep currentUser always synced live with Firestore users snapshot & enforce admin block live
  useEffect(() => {
    let savedId: string | null = null;
    try {
      savedId = localStorage.getItem(SESSION_USER_ID_KEY);
    } catch {
      savedId = null;
    }

    const activeId = currentUser?.id || savedId;
    if (!activeId) return;

    const liveMatch = users.find((u) => u.id === activeId);
    if (liveMatch) {
      if (liveMatch.isBlocked && liveMatch.phone !== '01844868379') {
        setCurrentUser(null);
        setCurrentView('user');
        setIsSideMenuOpen(false);
        setShowChangePasswordModal(false);
        setToast({
          message: 'আপনার অ্যাকাউন্টটি এডমিন কর্তৃক স্থগিত (ব্লক) করা হয়েছে।',
          type: 'error',
        });
        return;
      }

      if (liveMatch.balance > 0 && liveMatch.requiresFirstAddMoney && !liveMatch.hasAddedMoney) {
        void updateDoc(doc(db, 'portal_users', liveMatch.id), {
          hasAddedMoney: true,
          requiresFirstAddMoney: false,
        }).catch(() => {
          // Ignore silent sync error
        });
      }

      setCurrentUser((prev) => {
        if (
          prev &&
          prev.id === liveMatch.id &&
          prev.balance === liveMatch.balance &&
          prev.name === liveMatch.name &&
          prev.role === liveMatch.role &&
          prev.email === liveMatch.email &&
          prev.passwordHash === liveMatch.passwordHash &&
          Boolean(prev.isBlocked) === Boolean(liveMatch.isBlocked) &&
          Boolean(prev.requiresFirstAddMoney) === Boolean(liveMatch.requiresFirstAddMoney) &&
          prev.firstAddMoneyDeadline === liveMatch.firstAddMoneyDeadline &&
          Boolean(prev.hasAddedMoney) === Boolean(liveMatch.hasAddedMoney)
        ) {
          return prev;
        }
        return liveMatch;
      });
    }
  }, [users, currentUser?.id]);

  // Auto-delete logged-in new customer account if 24h passed without adding money
  useEffect(() => {
    if (!currentUser || isAdminSession) return;

    const checkCurrentUserExpiry = async () => {
      if (!isUserExpiredUnfunded(currentUser, addMoneyRequests)) return;

      // Double check server before deleting so stale snapshot never removes a funded/pending user
      try {
        const reqSnap = await getDocsFromServer(
          query(collection(db, 'add_money_requests'), where('userId', '==', currentUser.id), limit(25))
        );
        const freshReqs = reqSnap.docs.map((d) => d.data() as AddMoneyRequest);
        if (!isUserExpiredUnfunded(currentUser, freshReqs)) {
          if (freshReqs.some((r) => r.status === 'approved')) {
            void updateDoc(doc(db, 'portal_users', currentUser.id), {
              hasAddedMoney: true,
              requiresFirstAddMoney: false,
            }).catch(() => {});
          }
          return;
        }
      } catch {
        // Proceed using live snapshot state if server query fails
      }

      if (cleaningExpiredIdsRef.current.has(currentUser.id)) return;
      cleaningExpiredIdsRef.current.add(currentUser.id);
      try {
        await deleteDoc(doc(db, 'portal_users', currentUser.id));
      } catch {
        // Ignore if already deleted
      }
      setCurrentUser(null);
      setCurrentView('user');
      setIsSideMenuOpen(false);
      setShowChangePasswordModal(false);
      setToast({
        message: '২৪ ঘন্টার মধ্যে সর্বনিম্ন ১০০ টাকা অ্যাড মানি না করায় আপনার অ্যাকাউন্টটি স্বয়ংক্রিয়ভাবে ডিলিট হয়ে গেছে।',
        type: 'error',
      });
    };

    void checkCurrentUserExpiry();
    const timer = window.setInterval(() => {
      void checkCurrentUserExpiry();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [currentUser, isAdminSession, addMoneyRequests, isUserExpiredUnfunded]);

  // Admin session background cleanup: automatically remove expired unfunded new customer accounts
  useEffect(() => {
    if (!isAdminSession) return;

    const sweepExpiredAccounts = async () => {
      const candidates = users.filter(
        (u) => !cleaningExpiredIdsRef.current.has(u.id) && isUserExpiredUnfunded(u, addMoneyRequests)
      );
      if (candidates.length === 0) return;

      let deletedCount = 0;
      for (const candidate of candidates) {
        cleaningExpiredIdsRef.current.add(candidate.id);
        try {
          await deleteDoc(doc(db, 'portal_users', candidate.id));
          deletedCount += 1;
        } catch {
          cleaningExpiredIdsRef.current.delete(candidate.id);
        }
      }
      if (deletedCount > 0) {
        setToast({
          message: `২৪ ঘন্টার মধ্যে অ্যাড মানি না করায় ${deletedCount}টি মেয়াদোত্তীর্ণ অ্যাকাউন্ট অটো ডিলিট হয়েছে।`,
          type: 'info',
        });
      }
    };

    void sweepExpiredAccounts();
    const timer = window.setInterval(() => {
      void sweepExpiredAccounts();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [isAdminSession, users, addMoneyRequests, isUserExpiredUnfunded]);

  const legacyPaymentUpgradedRef = useRef(false);

  const normalizePaymentNumbers = useCallback((raw?: Partial<AppSettings['paymentNumbers']>) => {
    const LEGACY_PLACEHOLDERS: Record<string, string> = {
      '01700-112233 (Personal)': '01844868379 (Personal)',
      '01800-445566 (Personal)': '01844868379 (Personal)',
      '01600-334455 (Personal)': '01844868379 (Personal)',
    };
    const merged = {
      ...INITIAL_SETTINGS.paymentNumbers,
      ...(raw || {}),
    };
    const bKash = LEGACY_PLACEHOLDERS[merged.bKash] || merged.bKash || '01844868379 (Personal)';
    const Nagad = LEGACY_PLACEHOLDERS[merged.Nagad] || merged.Nagad || '01844868379 (Personal)';
    const Rocket = merged.Rocket || INITIAL_SETTINGS.paymentNumbers.Rocket;
    const Upay = LEGACY_PLACEHOLDERS[merged.Upay] || merged.Upay || '01844868379 (Personal)';
    return { bKash, Nagad, Rocket, Upay };
  }, []);

  const buildMergedSettings = useCallback(
    (data: Partial<AppSettings>): AppSettings => {
      return {
        noticeText: data.noticeText ?? INITIAL_SETTINGS.noticeText,
        noticeEnabled: data.noticeEnabled ?? INITIAL_SETTINGS.noticeEnabled,
        popupNoticeId: data.popupNoticeId ?? INITIAL_SETTINGS.popupNoticeId,
        popupNoticeTitle: data.popupNoticeTitle ?? INITIAL_SETTINGS.popupNoticeTitle,
        popupNoticeText: data.popupNoticeText ?? INITIAL_SETTINGS.popupNoticeText,
        popupNoticeEnabled: data.popupNoticeEnabled ?? INITIAL_SETTINGS.popupNoticeEnabled,
        popupNoticeSentAt: data.popupNoticeSentAt ?? INITIAL_SETTINGS.popupNoticeSentAt,
        whatsappNumber: data.whatsappNumber ?? INITIAL_SETTINGS.whatsappNumber,
        paymentNumbers: normalizePaymentNumbers(data.paymentNumbers),
        nidFees: {
          ...INITIAL_SETTINGS.nidFees,
          ...(data.nidFees || {}),
        },
        notifications: {
          ...INITIAL_SETTINGS.notifications,
          ...(data.notifications || {}),
        },
      };
    },
    [normalizePaymentNumbers]
  );

  // Boot lightweight connection check, SW registration, and global settings listener
  useEffect(() => {
    void testConnection();
    void registerNotificationServiceWorker();

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'app'),
      (snap) => {
        setFirestoreQuotaExceeded(false);
        if (snap.exists()) {
          const rawData = snap.data() as Partial<AppSettings>;
          const next = buildMergedSettings(rawData);
          setSettings((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));

          if (
            isAdminSessionRef.current &&
            !legacyPaymentUpgradedRef.current &&
            rawData.paymentNumbers &&
            (rawData.paymentNumbers.bKash === '01700-112233 (Personal)' ||
              rawData.paymentNumbers.Nagad === '01800-445566 (Personal)' ||
              rawData.paymentNumbers.Upay === '01600-334455 (Personal)')
          ) {
            legacyPaymentUpgradedRef.current = true;
            void updateDoc(doc(db, 'settings', 'app'), {
              paymentNumbers: next.paymentNumbers,
            }).catch(() => {
              legacyPaymentUpgradedRef.current = false;
            });
          }
        }
      },
      (error) => handleSnapshotError(error, OperationType.GET, 'settings/app')
    );

    return () => {
      unsubSettings();
    };
  }, [handleSnapshotError, buildMergedSettings]);

  // Role-scoped Firestore listeners (avoids burning daily reads on unauthenticated visits or cross-customer data)
  useEffect(() => {
    if (!currentUser) {
      return;
    }

    if (isAdminSession) {
      const seedCloudDatabaseIfEmpty = async () => {
        if (seededRef.current) return;
        seededRef.current = true;

        try {
          const settingsRef = doc(db, 'settings', 'app');
          const settingsSnap = await getDoc(settingsRef);
          if (!settingsSnap.exists()) {
            await setDoc(settingsRef, sanitizeForFirestore(INITIAL_SETTINGS));
          }

          const usersSnap = await getDocs(query(collection(db, 'portal_users'), limit(1)));
          if (usersSnap.empty) {
            for (const coreUser of INITIAL_USERS) {
              const docData = await toCloudUserDoc(coreUser);
              await setDoc(doc(db, 'portal_users', coreUser.id), docData);
            }
          }

          const offersSnap = await getDocs(query(collection(db, 'offers'), limit(1)));
          if (offersSnap.empty) {
            for (const off of INITIAL_OFFERS) {
              await setDoc(doc(db, 'offers', off.id), sanitizeForFirestore(off));
            }
          }

          const servicesSnap = await getDocs(query(collection(db, 'digital_services'), limit(1)));
          if (servicesSnap.empty) {
            for (const srv of INITIAL_DIGITAL_SERVICES) {
              await setDoc(doc(db, 'digital_services', srv.id), sanitizeForFirestore(srv));
            }
          }
        } catch (error) {
          if (isQuotaError(error)) {
            setFirestoreQuotaExceeded(true);
          } else {
            console.error('Initial Firestore seed error:', error);
          }
        }
      };

      void seedCloudDatabaseIfEmpty();

      const unsubUsers = onSnapshot(
        query(collection(db, 'portal_users'), limit(500)),
        (snap) => {
          setFirestoreQuotaExceeded(false);
          const list = snap.docs.map((d) => d.data() as User);
          if (list.length > 0) {
            list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
            setUsers(list);
          }
        },
        (error) => handleSnapshotError(error, OperationType.LIST, 'portal_users')
      );

      const unsubOffers = onSnapshot(
        query(collection(db, 'offers'), limit(500)),
        (snap) => {
          setFirestoreQuotaExceeded(false);
          const list = snap.docs.map((d) => d.data() as DriveOffer);
          list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          setOffers(list);
        },
        (error) => handleSnapshotError(error, OperationType.LIST, 'offers')
      );

      const unsubServices = onSnapshot(
        query(collection(db, 'digital_services'), limit(500)),
        (snap) => {
          setFirestoreQuotaExceeded(false);
          const list = snap.docs.map((d) => d.data() as DigitalServiceItem);
          setDigitalServices(list);
        },
        (error) => handleSnapshotError(error, OperationType.LIST, 'digital_services')
      );

      const unsubAddMoney = onSnapshot(
        query(collection(db, 'add_money_requests'), limit(500)),
        (snap) => {
          setFirestoreQuotaExceeded(false);
          const list = snap.docs
            .map((d) => d.data() as AddMoneyRequest)
            .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
          setAddMoneyRequests(list);
        },
        (error) => handleSnapshotError(error, OperationType.LIST, 'add_money_requests')
      );

      const unsubRecharges = onSnapshot(
        query(collection(db, 'recharge_requests'), limit(500)),
        (snap) => {
          setFirestoreQuotaExceeded(false);
          const list = snap.docs
            .map((d) => d.data() as RechargeRequest)
            .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
          setRechargeRequests(list);
        },
        (error) => handleSnapshotError(error, OperationType.LIST, 'recharge_requests')
      );

      const unsubNidOrders = onSnapshot(
        query(collection(db, 'nid_orders'), limit(500)),
        (snap) => {
          setFirestoreQuotaExceeded(false);
          const list = snap.docs
            .map((d) => d.data() as NidOrderRequest)
            .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
          setNidOrders(list);
        },
        (error) => handleSnapshotError(error, OperationType.LIST, 'nid_orders')
      );

      const unsubNotifs = onSnapshot(
        query(collection(db, 'admin_notifications'), limit(300)),
        (snap) => {
          setFirestoreQuotaExceeded(false);
          const list = snap.docs
            .map((d) => d.data() as AdminNotification)
            .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
          setNotifications(list);

          if (seenNotifIdsRef.current === null) {
            seenNotifIdsRef.current = new Set(list.map((n) => n.id));
          } else {
            const freshUnread = list.filter(
              (n) => !n.read && !seenNotifIdsRef.current!.has(n.id)
            );
            for (const n of list) {
              seenNotifIdsRef.current.add(n.id);
            }

            if (isAdminSessionRef.current && freshUnread.length > 0) {
              const latest = freshUnread[0];
              const cfg = settingsRef.current.notifications;
              if (cfg.soundEnabled) {
                playNotificationSound();
              }
              if (cfg.browserNotificationsEnabled) {
                void sendBrowserNotification(latest.title, latest.message, latest.id);
              }
              setLiveAdminAlert(latest);
            }
          }
        },
        (error) => handleSnapshotError(error, OperationType.LIST, 'admin_notifications')
      );

      return () => {
        unsubUsers();
        unsubOffers();
        unsubServices();
        unsubAddMoney();
        unsubRecharges();
        unsubNidOrders();
        unsubNotifs();
      };
    }

    // Customer session: subscribe ONLY to own user doc, catalog, and own orders/requests
    const unsubSelfUser = onSnapshot(
      doc(db, 'portal_users', currentUser.id),
      (snap) => {
        setFirestoreQuotaExceeded(false);
        if (snap.exists()) {
          const selfUser = snap.data() as User;
          setUsers((prev) => {
            const idx = prev.findIndex((u) => u.id === selfUser.id);
            if (idx === -1) return [selfUser, ...prev];
            const copy = [...prev];
            copy[idx] = selfUser;
            return copy;
          });
        }
      },
      (error) => handleSnapshotError(error, OperationType.GET, `portal_users/${currentUser.id}`)
    );

    const unsubOffers = onSnapshot(
      query(collection(db, 'offers'), limit(200)),
      (snap) => {
        setFirestoreQuotaExceeded(false);
        const list = snap.docs.map((d) => d.data() as DriveOffer);
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setOffers(list);
      },
      (error) => handleSnapshotError(error, OperationType.LIST, 'offers')
    );

    const unsubServices = onSnapshot(
      query(collection(db, 'digital_services'), limit(200)),
      (snap) => {
        setFirestoreQuotaExceeded(false);
        const list = snap.docs.map((d) => d.data() as DigitalServiceItem);
        setDigitalServices(list);
      },
      (error) => handleSnapshotError(error, OperationType.LIST, 'digital_services')
    );

    const unsubAddMoney = onSnapshot(
      query(collection(db, 'add_money_requests'), where('userId', '==', currentUser.id), limit(100)),
      (snap) => {
        setFirestoreQuotaExceeded(false);
        const list = snap.docs
          .map((d) => d.data() as AddMoneyRequest)
          .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
        setAddMoneyRequests(list);
      },
      (error) => handleSnapshotError(error, OperationType.LIST, 'add_money_requests')
    );

    const unsubRecharges = onSnapshot(
      query(collection(db, 'recharge_requests'), where('userId', '==', currentUser.id), limit(200)),
      (snap) => {
        setFirestoreQuotaExceeded(false);
        const list = snap.docs
          .map((d) => d.data() as RechargeRequest)
          .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
        setRechargeRequests(list);
      },
      (error) => handleSnapshotError(error, OperationType.LIST, 'recharge_requests')
    );

    const unsubNidOrders = onSnapshot(
      query(collection(db, 'nid_orders'), where('userId', '==', currentUser.id), limit(200)),
      (snap) => {
        setFirestoreQuotaExceeded(false);
        const list = snap.docs
          .map((d) => d.data() as NidOrderRequest)
          .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
        setNidOrders(list);
      },
      (error) => handleSnapshotError(error, OperationType.LIST, 'nid_orders')
    );

    return () => {
      unsubSelfUser();
      unsubOffers();
      unsubServices();
      unsubAddMoney();
      unsubRecharges();
      unsubNidOrders();
    };
  }, [currentUser?.id, isAdminSession, handleSnapshotError]);

  // Customer Real-Time Live Alert when their pending order/request changes to completed, approved, or rejected
  useEffect(() => {
    if (!currentUser || isAdminSession) {
      seenCustomerOrderStatesRef.current = null;
      setLiveCustomerAlert(null);
      return;
    }

    const userNids = nidOrders.filter((o) => o.userId === currentUser.id);
    const userRech = rechargeRequests.filter((r) => r.userId === currentUser.id);
    const userAm = addMoneyRequests.filter((a) => a.userId === currentUser.id);

    const nextMap = new Map<string, string>();
    userNids.forEach((o) => nextMap.set(`nid:${o.id}`, o.status));
    userRech.forEach((r) => nextMap.set(`rc:${r.id}`, r.status));
    userAm.forEach((a) => nextMap.set(`am:${a.id}`, a.status));

    if (seenCustomerOrderStatesRef.current === null) {
      seenCustomerOrderStatesRef.current = nextMap;
      return;
    }

    const prevMap = seenCustomerOrderStatesRef.current;

    const triggerCustomerPopup = (
      id: string,
      status: 'completed' | 'approved' | 'rejected',
      title: string,
      message: string,
      receiptItem: RechargeRequest | AddMoneyRequest | NidOrderRequest,
      targetTab: 'nid-services' | 'add-money' | 'history'
    ) => {
      try {
        playNotificationSound();
      } catch {
        // Ignore audio restrictions before gesture
      }
      setLiveCustomerAlert({
        id,
        status,
        title,
        message,
        receiptItem,
        targetTab,
      });
    };

    for (const o of userNids) {
      if (prevMap.get(`nid:${o.id}`) === 'pending' && o.status !== 'pending') {
        if (o.status === 'completed') {
          triggerCustomerPopup(
            o.id,
            'completed',
            `${o.serviceTitle} ডেলিভারি সম্পন্ন!`,
            o.deliveryNote || 'আপনার অর্ডারের ফাইল/পিডিএফ প্রস্তুত, এখনই ডাউনলোড করুন।',
            o,
            'nid-services'
          );
        } else if (o.status === 'rejected') {
          triggerCustomerPopup(
            o.id,
            'rejected',
            `${o.serviceTitle} অর্ডারটি বাতিল হয়েছে`,
            o.adminRemarks || o.deliveryNote || 'কারণ জানতে রসিদ বা বিস্তারিত দেখুন।',
            o,
            'nid-services'
          );
        }
      }
    }

    for (const r of userRech) {
      if (prevMap.get(`rc:${r.id}`) === 'pending' && r.status !== 'pending') {
        const label = r.type === 'drive_offer' ? r.offerTitle || 'ড্রাইভ অফার' : `${r.operator} রিচার্জ`;
        if (r.status === 'completed') {
          triggerCustomerPopup(
            r.id,
            'completed',
            `${label} সফল হয়েছে!`,
            `${r.targetPhone} নাম্বারে ${formatTaka(r.amount)} সফলভাবে পাঠানো হয়েছে।`,
            r,
            'history'
          );
        } else if (r.status === 'rejected') {
          triggerCustomerPopup(
            r.id,
            'rejected',
            `${label} বাতিল করা হয়েছে`,
            r.note || 'বাতিলের কারণ ও ফাইল দেখতে বিস্তারিত ক্লিক করুন।',
            r,
            'history'
          );
        }
      }
    }

    for (const a of userAm) {
      if (prevMap.get(`am:${a.id}`) === 'pending' && a.status !== 'pending') {
        if (a.status === 'approved') {
          triggerCustomerPopup(
            a.id,
            'approved',
            `অ্যাড মানি ${formatTaka(a.amount)} যুক্ত হয়েছে!`,
            `${a.method} (${a.trxId}) ভেরিফাই করে আপনার ওয়ালেটে টাকা যোগ করা হয়েছে।`,
            a,
            'add-money'
          );
        } else if (a.status === 'rejected') {
          triggerCustomerPopup(
            a.id,
            'rejected',
            'অ্যাড মানি রিকোয়েস্ট বাতিল হয়েছে',
            a.adminNote || 'বাতিলের কারণ জানতে বিস্তারিত দেখুন।',
            a,
            'add-money'
          );
        }
      }
    }

    seenCustomerOrderStatesRef.current = nextMap;
  }, [currentUser, isAdminSession, nidOrders, rechargeRequests, addMoneyRequests]);

  // Toast helper
  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 3500);
  };

  // Auth helpers: server phone lookup & atomic registration preventing duplicates
  const handleLookupUsersByPhone = async (phone: string): Promise<User[]> => {
    const cleanPhone = normalizeBdPhone(phone);
    try {
      const snap = await getDocsFromServer(
        query(collection(db, 'portal_users'), where('phone', '==', cleanPhone), limit(10))
      );
      setFirestoreQuotaExceeded(false);
      return snap.docs.map((d) => d.data() as User);
    } catch (error) {
      if (isQuotaError(error)) {
        setFirestoreQuotaExceeded(true);
        throw error;
      }
      return [];
    }
  };

  const handleCheckAndDeleteExpiredUser = useCallback(
    async (user: User): Promise<boolean> => {
      if (user.role === 'admin' || user.phone === '01844868379') return false;
      if (!user.requiresFirstAddMoney || user.hasAddedMoney) return false;
      if ((user.balance || 0) > 0) {
        void updateDoc(doc(db, 'portal_users', user.id), {
          hasAddedMoney: true,
          requiresFirstAddMoney: false,
        }).catch(() => {});
        return false;
      }

      let userRequests: AddMoneyRequest[] = addMoneyRequests.filter((r) => r.userId === user.id);
      try {
        const reqSnap = await getDocsFromServer(
          query(collection(db, 'add_money_requests'), where('userId', '==', user.id), limit(25))
        );
        userRequests = reqSnap.docs.map((d) => d.data() as AddMoneyRequest);
      } catch {
        // Fallback to snapshot requests
      }

      if (userRequests.some((r) => r.status === 'approved')) {
        void updateDoc(doc(db, 'portal_users', user.id), {
          hasAddedMoney: true,
          requiresFirstAddMoney: false,
        }).catch(() => {});
        return false;
      }

      if (isUserExpiredUnfunded(user, userRequests)) {
        try {
          await deleteDoc(doc(db, 'portal_users', user.id));
        } catch {
          // Ignore if already deleted
        }
        return true;
      }
      return false;
    },
    [addMoneyRequests, isUserExpiredUnfunded]
  );

  const handleRegisterUser = async (newUser: User): Promise<string | null> => {
    const cleanPhone = normalizeBdPhone(newUser.phone);
    const deterministicId = `user-${cleanPhone}`;
    const candidateUser: User = {
      ...newUser,
      id: deterministicId,
      phone: cleanPhone,
    };

    try {
      // 1. Query Firestore server directly so stale/cached state can never allow duplicates
      const existingByPhone = await getDocsFromServer(
        query(collection(db, 'portal_users'), where('phone', '==', cleanPhone), limit(5))
      );
      if (!existingByPhone.empty) {
        let hasActiveAccount = false;
        for (const docSnap of existingByPhone.docs) {
          const wasExpired = await handleCheckAndDeleteExpiredUser(docSnap.data() as User);
          if (!wasExpired) {
            hasActiveAccount = true;
          }
        }
        if (hasActiveAccount) {
          return 'এই মোবাইল নাম্বারে ইতোমধ্যে একাউন্ট খোলা আছে! অনুগ্রহ করে লগইন করুন।';
        }
      }

      const cloudDoc = await toCloudUserDoc(candidateUser);
      const userDocRef = doc(db, 'portal_users', deterministicId);

      // 2. Atomic transaction guarantees simultaneous clicks/devices cannot create duplicates
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(userDocRef);
        if (snap.exists()) {
          throw new Error('DUPLICATE_PHONE');
        }
        tx.set(userDocRef, cloudDoc);
      });

      setCurrentUser(cloudDoc);
      setCurrentView('user');
      showToast(`স্বাগতম, ${cloudDoc.name}! আপনার নতুন একাউন্ট তৈরি হয়েছে।`);
      return null;
    } catch (error: any) {
      if (error?.message === 'DUPLICATE_PHONE') {
        return 'এই মোবাইল নাম্বারে ইতোমধ্যে একাউন্ট খোলা আছে! অনুগ্রহ করে লগইন করুন।';
      }
      handleFirestoreError(error, OperationType.CREATE, `portal_users/${deterministicId}`);
      return 'অ্যাকাউন্ট তৈরি করতে সমস্যা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।';
    }
  };

  // Auth handlers
  const handleLogin = async (user: User, openAdmin: boolean = false) => {
    if (user.id === 'user-admin' && !users.some((u) => u.id === user.id && Boolean(u.passwordHash))) {
      try {
        const existingSnap = await getDoc(doc(db, 'portal_users', user.id));
        if (!existingSnap.exists()) {
          const cloudDoc = await toCloudUserDoc(user);
          await setDoc(doc(db, 'portal_users', user.id), cloudDoc);
        }
      } catch (error) {
        if (isQuotaError(error)) {
          setFirestoreQuotaExceeded(true);
        } else {
          handleFirestoreError(error, OperationType.CREATE, `portal_users/${user.id}`);
        }
      }
    }

    setCurrentUser(user);
    if (openAdmin || user.role === 'admin' || user.phone === '01844868379') {
      setCurrentView('admin');
      showToast(`এডমিন প্যানেলে স্বাগতম, ${user.name}!`);
    } else {
      setCurrentView('user');
      showToast(`স্বাগতম, ${user.name}!`);
    }
  };

  const handleLogout = () => {
    setIsSideMenuOpen(false);
    setSelectedNidServiceId(undefined);
    setDismissedPopupNoticeKey(null);
    setCurrentUser(null);
    setCurrentView('user');
    setActiveTab('recharge');
    try {
      sessionStorage.removeItem('bd_telecom_current_view');
      sessionStorage.removeItem('bd_telecom_active_tab');
      sessionStorage.removeItem('bd_telecom_admin_tab');
    } catch {
      // Ignore storage error
    }
    showToast('সফলভাবে লগআউট হয়েছে।', 'info');
  };

  // Secure View Toggle: Only verified logged-in admin can switch views
  const handleToggleView = (view: 'user' | 'admin') => {
    if (view === 'admin' && currentUser && currentUser.phone === '01844868379' && currentUser.role === 'admin') {
      setCurrentView('admin');
    } else {
      setCurrentView('user');
    }
  };

  // Central Admin Notification Dispatcher: Cloud Feed + Out-of-App Mobile Push (ntfy / Telegram)
  const triggerAdminNotification = async ({
    type,
    title,
    message,
    amount,
    customerName,
    customerPhone,
    targetRefId,
  }: {
    type: 'recharge' | 'drive_offer' | 'nid_order' | 'add_money';
    title: string;
    message: string;
    amount?: number;
    customerName: string;
    customerPhone: string;
    targetRefId?: string;
  }) => {
    const notifConfig = settings.notifications;

    if (type === 'recharge' && !notifConfig.notifyOnRecharge) return;
    if (type === 'drive_offer' && !notifConfig.notifyOnDriveOffer) return;
    if (type === 'nid_order' && !notifConfig.notifyOnNidOrder) return;
    if (type === 'add_money' && !notifConfig.notifyOnAddMoney) return;

    const newNotif: AdminNotification = sanitizeForFirestore({
      id: `notif-${Date.now()}`,
      type,
      title,
      message,
      amount,
      customerName,
      customerPhone,
      targetRefId,
      timestamp: new Date().toISOString(),
      read: false,
    });

    try {
      await setDoc(doc(db, 'admin_notifications', newNotif.id), newNotif);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `admin_notifications/${newNotif.id}`);
    }

    // Fire instant phone push alerts (ntfy / Telegram) so Admin knows even when site is closed
    void sendExternalAdminAlerts(notifConfig, {
      type,
      title,
      message,
      amount,
      customerName,
      customerPhone,
      targetRefId,
    });
  };

  const navigateToAdminOrderTab = (type: AdminNotification['type']) => {
    let tab: 'nid-orders' | 'drive-orders' | 'add-money' | 'recharges' | 'notifications' = 'notifications';
    if (type === 'nid_order') tab = 'nid-orders';
    else if (type === 'drive_offer') tab = 'drive-orders';
    else if (type === 'recharge') tab = 'recharges';
    else if (type === 'add_money') tab = 'add-money';
    setCurrentView('admin');
    setAdminTabTrigger({ tab, nonce: Date.now() });
  };

  // Recharge Submission
  const handleRechargeSubmit = async ({
    operator,
    targetPhone,
    simType,
    amount,
  }: {
    operator: Operator;
    targetPhone: string;
    simType: SimType;
    amount: number;
  }) => {
    if (!currentUser) return;

    if (currentUser.balance < amount) {
      showToast('অপর্যাপ্ত ব্যালেন্স! ওয়ালেটে টাকা যোগ করুন।', 'error');
      return;
    }

    const updatedBalance = currentUser.balance - amount;
    const newReq: RechargeRequest = sanitizeForFirestore({
      id: `rc-${Date.now()}`,
      userId: currentUser.id,
      userName: currentUser.name,
      userPhone: currentUser.phone,
      type: 'recharge',
      operator,
      targetPhone,
      simType,
      amount,
      status: 'pending',
      timestamp: new Date().toISOString(),
      trxId: generateTrxId(),
    });

    try {
      await updateDoc(doc(db, 'portal_users', currentUser.id), { balance: updatedBalance });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `portal_users/${currentUser.id}`);
    }

    try {
      await setDoc(doc(db, 'recharge_requests', newReq.id), newReq);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `recharge_requests/${newReq.id}`);
    }

    showToast(`${formatTaka(amount)} রিচার্জ রিকোয়েস্ট জমা হয়েছে!`, 'success');
    setSelectedReceipt(newReq);

    await triggerAdminNotification({
      type: 'recharge',
      title: 'নতুন মোবাইল রিচার্জ রিকোয়েস্ট!',
      message: `${currentUser.name} (${currentUser.phone}) - ${operator} (${simType}) নাম্বারে ৳${amount} রিচার্জ চেয়েছেন।`,
      amount,
      customerName: currentUser.name,
      customerPhone: currentUser.phone,
      targetRefId: newReq.id,
    });
  };

  // Drive Offer Purchase
  const handleBuyOffer = async (
    offer: DriveOffer,
    targetPhone: string,
    simType: SimType,
    customerNote?: string
  ) => {
    if (!currentUser) return;

    if (currentUser.balance < offer.offerPrice) {
      showToast('অফারটি কেনার জন্য ওয়ালেটে পর্যাপ্ত ব্যালেন্স নেই!', 'error');
      return;
    }

    const updatedBalance = currentUser.balance - offer.offerPrice;
    const newReq: RechargeRequest = sanitizeForFirestore({
      id: `dr-${Date.now()}`,
      userId: currentUser.id,
      userName: currentUser.name,
      userPhone: currentUser.phone,
      type: 'drive_offer',
      operator: offer.operator,
      targetPhone,
      simType,
      amount: offer.offerPrice,
      offerId: offer.id,
      offerTitle: offer.title,
      offerCategory: offer.category,
      customerNote: customerNote || undefined,
      status: 'pending',
      timestamp: new Date().toISOString(),
      trxId: generateTrxId(),
    });

    try {
      await updateDoc(doc(db, 'portal_users', currentUser.id), { balance: updatedBalance });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `portal_users/${currentUser.id}`);
    }

    try {
      await setDoc(doc(db, 'recharge_requests', newReq.id), newReq);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `recharge_requests/${newReq.id}`);
    }

    showToast('অফার অর্ডার সফল হয়েছে! এডমিন ম্যানুয়ালি ভেরিফাই করে চালু করে দেবেন।', 'success');
    setSelectedReceipt(newReq);

    await triggerAdminNotification({
      type: 'drive_offer',
      title: 'নতুন ড্রাইভ অফার অর্ডার!',
      message: `${currentUser.name} (${currentUser.phone}) - ${offer.title} (${formatTaka(offer.offerPrice)}) অর্ডার করেছেন।`,
      amount: offer.offerPrice,
      customerName: currentUser.name,
      customerPhone: currentUser.phone,
      targetRefId: newReq.id,
    });
  };

  // Digital & NID Services Order Submission (with cloud chunked file attachments)
  const handleOrderNidService = async (data: {
    serviceId: string;
    serviceTitle: string;
    fee: number;
    formData: Record<string, string>;
    name?: string;
    nidNumber: string;
    dateOfBirth: string;
    upazila?: string;
    district?: string;
    customerFiles?: UploadedFileAttachment[];
  }) => {
    if (!currentUser) return;

    if (currentUser.balance < data.fee) {
      showToast('অর্ডার করার জন্য ওয়ালেটে পর্যাপ্ত ব্যালেন্স নেই!', 'error');
      return;
    }

    const orderId = `nid-${Date.now()}`;
    const cloudCustomerFiles: UploadedFileAttachment[] | undefined = data.customerFiles?.length
      ? []
      : undefined;

    if (data.customerFiles?.length && cloudCustomerFiles) {
      for (const cf of data.customerFiles) {
        const fid = cf.fileId || cf.id;
        if (cf.dataUrl) {
          await uploadCloudFile({
            fileId: fid,
            fileName: cf.fileName,
            fileSize: cf.fileSize,
            fileType: cf.fileType,
            dataUrl: cf.dataUrl,
          });
        }
        cloudCustomerFiles.push({
          id: cf.id,
          fileId: fid,
          fileName: cf.fileName,
          fileSize: cf.fileSize,
          fileType: cf.fileType,
        });
      }
    }

    const updatedBalance = currentUser.balance - data.fee;

    const newOrder: NidOrderRequest = sanitizeForFirestore({
      id: orderId,
      userId: currentUser.id,
      userName: currentUser.name,
      userPhone: currentUser.phone,
      serviceId: data.serviceId,
      serviceType: (data.serviceId as any) || 'nid_pdf',
      serviceTitle: data.serviceTitle,
      fee: data.fee,
      formData: data.formData,
      name: data.name,
      nidNumber: data.nidNumber,
      dateOfBirth: data.dateOfBirth,
      upazila: data.upazila,
      district: data.district,
      customerFiles: cloudCustomerFiles,
      status: 'pending',
      timestamp: new Date().toISOString(),
      trxId: generateTrxId(),
    });

    try {
      await updateDoc(doc(db, 'portal_users', currentUser.id), { balance: updatedBalance });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `portal_users/${currentUser.id}`);
    }

    try {
      await setDoc(doc(db, 'nid_orders', newOrder.id), newOrder);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `nid_orders/${newOrder.id}`);
    }

    showToast(`${data.serviceTitle} সফলভাবে সাবমিট হয়েছে! ফি: ${formatTaka(data.fee)}`, 'success');
    setSelectedReceipt({
      ...newOrder,
      customerFiles: data.customerFiles || cloudCustomerFiles,
    });

    await triggerAdminNotification({
      type: 'nid_order',
      title: `নতুন ${data.serviceTitle} অর্ডার!`,
      message: `${currentUser.name} (${currentUser.phone}) - ${data.serviceTitle} সাবমিট করেছেন${data.customerFiles?.length ? ` (${data.customerFiles.length} টি ফাইলসহ)` : ''}।`,
      amount: data.fee,
      customerName: currentUser.name,
      customerPhone: currentUser.phone,
      targetRefId: newOrder.id,
    });
  };

  // Admin Complete NID / Digital Service Order with Cloud File Upload
  const handleCompleteNidOrder = async (
    orderId: string,
    deliveryNote?: string,
    fileUrl?: string,
    pdfDataUrl?: string,
    pdfFileName?: string,
    pdfFileSize?: string
  ) => {
    const existingOrder = nidOrders.find((o) => o.id === orderId);
    const pdfFileId = pdfDataUrl
      ? `delivery_${orderId}_${Date.now()}`
      : existingOrder?.pdfFileId;

    if (pdfDataUrl && pdfFileId) {
      await uploadCloudFile({
        fileId: pdfFileId,
        fileName: pdfFileName || existingOrder?.pdfFileName || 'document.pdf',
        fileSize: pdfFileSize || existingOrder?.pdfFileSize,
        dataUrl: pdfDataUrl,
      });
    }

    const updatePayload = sanitizeForFirestore({
      status: 'completed',
      completedAt: new Date().toISOString(),
      deliveryNote: deliveryNote || 'আপনার সার্ভিস ফাইল প্রস্তুত।',
      deliveryFileUrl: fileUrl || '#',
      pdfFileId,
      pdfFileName: pdfFileName || existingOrder?.pdfFileName,
      pdfFileSize: pdfFileSize || existingOrder?.pdfFileSize,
      pdfDataUrl: pdfDataUrl
        ? pdfDataUrl.length <= 50000
          ? pdfDataUrl
          : ''
        : existingOrder?.pdfDataUrl || '',
    });

    try {
      await updateDoc(doc(db, 'nid_orders', orderId), updatePayload);
      showToast('অর্ডার সফল ও ফাইল ডেলিভারি সম্পন্ন হয়েছে!', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `nid_orders/${orderId}`);
    }
  };

  // Admin Reject & Refund NID Order (with Reason & Optional PDF/File Attachment)
  const handleRejectNidOrder = async (
    orderId: string,
    refund: boolean,
    rejectionReason?: string,
    pdfDataUrl?: string,
    pdfFileName?: string,
    pdfFileSize?: string
  ) => {
    const order = nidOrders.find((o) => o.id === orderId);
    if (!order) return;

    const wasPending = order.status === 'pending';
    const pdfFileId = pdfDataUrl
      ? `reject_nid_${orderId}_${Date.now()}`
      : order.pdfFileId;

    if (pdfDataUrl && pdfFileId) {
      await uploadCloudFile({
        fileId: pdfFileId,
        fileName: pdfFileName || order.pdfFileName || 'rejection_document.pdf',
        fileSize: pdfFileSize || order.pdfFileSize,
        dataUrl: pdfDataUrl,
      });
    }

    const cleanReason =
      rejectionReason?.trim() ||
      order.adminRemarks ||
      order.deliveryNote ||
      'অর্ডারটি বাতিল করা হয়েছে।';

    const updatePayload = sanitizeForFirestore({
      status: 'rejected',
      completedAt: order.completedAt || new Date().toISOString(),
      adminRemarks: cleanReason,
      deliveryNote: cleanReason,
      pdfFileId,
      pdfFileName: pdfFileName || order.pdfFileName,
      pdfFileSize: pdfFileSize || order.pdfFileSize,
      pdfDataUrl: pdfDataUrl
        ? pdfDataUrl.length <= 50000
          ? pdfDataUrl
          : ''
        : order.pdfDataUrl || '',
    });

    try {
      await updateDoc(doc(db, 'nid_orders', orderId), updatePayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `nid_orders/${orderId}`);
    }

    if (refund && wasPending) {
      const targetUser = users.find((u) => u.id === order.userId);
      if (targetUser) {
        try {
          await updateDoc(doc(db, 'portal_users', targetUser.id), {
            balance: targetUser.balance + order.fee,
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `portal_users/${targetUser.id}`);
        }
      }
      showToast(`অর্ডার বাতিল ও ৳${order.fee} গ্রাহকের ওয়ালেটে ফেরত দেওয়া হয়েছে।`, 'info');
    } else if (!wasPending) {
      showToast('বাতিলের কারণ ও ফাইল সফলভাবে আপডেট হয়েছে!', 'success');
    } else {
      showToast('কারণসহ অর্ডারটি বাতিল করা হয়েছে।', 'info');
    }
  };

  // Add Money Submission
  const handleAddMoneySubmit = async ({
    method,
    senderNumber,
    amount,
    trxId,
  }: {
    method: PaymentMethod;
    senderNumber: string;
    amount: number;
    trxId: string;
  }) => {
    if (!currentUser) return;

    if (!Number.isFinite(amount) || amount < 100) {
      showToast('সর্বনিম্ন ১০০ টাকা অ্যাড মানি করা যাবে।', 'error');
      return;
    }

    const newReq: AddMoneyRequest = sanitizeForFirestore({
      id: `am-${Date.now()}`,
      userId: currentUser.id,
      userName: currentUser.name,
      userPhone: currentUser.phone,
      method,
      senderNumber,
      amount,
      trxId,
      status: 'pending',
      timestamp: new Date().toISOString(),
    });

    try {
      await setDoc(doc(db, 'add_money_requests', newReq.id), newReq);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `add_money_requests/${newReq.id}`);
    }

    showToast('অ্যাড মানি রিকোয়েস্ট সফল হয়েছে! এডমিন ভেরিফাই করে টাকা যোগ করবেন।', 'success');
    setSelectedReceipt(newReq);

    await triggerAdminNotification({
      type: 'add_money',
      title: 'নতুন অ্যাড মানি রিকোয়েস্ট!',
      message: `${currentUser.name} (${currentUser.phone}) - ${method} দিয়ে ৳${amount} যোগ করার রিকোয়েস্ট পাঠিয়েছেন (TrxID: ${trxId})।`,
      amount,
      customerName: currentUser.name,
      customerPhone: currentUser.phone,
      targetRefId: newReq.id,
    });
  };

  // Admin Actions: Approve Add Money
  const handleApproveAddMoney = async (requestId: string) => {
    const req = addMoneyRequests.find((r) => r.id === requestId);
    if (!req) return;

    try {
      await updateDoc(doc(db, 'add_money_requests', requestId), {
        status: 'approved',
        completedAt: new Date().toISOString(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `add_money_requests/${requestId}`);
    }

    const targetUser = users.find((u) => u.id === req.userId);
    if (targetUser) {
      try {
        await updateDoc(doc(db, 'portal_users', targetUser.id), {
          balance: targetUser.balance + req.amount,
          hasAddedMoney: true,
          requiresFirstAddMoney: false,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `portal_users/${targetUser.id}`);
      }
    }

    showToast(`৳${req.amount} ব্যালেন্স সফলভাবে যোগ করা হয়েছে!`, 'success');
  };

  // Admin Actions: Reject Add Money (with Reason & Optional PDF/File Attachment)
  const handleRejectAddMoney = async (
    requestId: string,
    reason?: string,
    pdfDataUrl?: string,
    pdfFileName?: string,
    pdfFileSize?: string
  ) => {
    const req = addMoneyRequests.find((r) => r.id === requestId);
    const pdfFileId = pdfDataUrl
      ? `reject_am_${requestId}_${Date.now()}`
      : req?.pdfFileId;

    if (pdfDataUrl && pdfFileId) {
      await uploadCloudFile({
        fileId: pdfFileId,
        fileName: pdfFileName || req?.pdfFileName || 'rejection_document.pdf',
        fileSize: pdfFileSize || req?.pdfFileSize,
        dataUrl: pdfDataUrl,
      });
    }

    const updatePayload = sanitizeForFirestore({
      status: 'rejected',
      completedAt: req?.completedAt || new Date().toISOString(),
      adminNote: reason?.trim() || req?.adminNote || 'অ্যাড মানি রিকোয়েস্ট বাতিল করা হয়েছে।',
      pdfFileId,
      pdfFileName: pdfFileName || req?.pdfFileName,
      pdfFileSize: pdfFileSize || req?.pdfFileSize,
      pdfDataUrl: pdfDataUrl
        ? pdfDataUrl.length <= 50000
          ? pdfDataUrl
          : ''
        : req?.pdfDataUrl || '',
    });

    try {
      await updateDoc(doc(db, 'add_money_requests', requestId), updatePayload);
      showToast('কারণসহ অ্যাড মানি রিকোয়েস্ট বাতিল করা হয়েছে।', 'info');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `add_money_requests/${requestId}`);
    }
  };

  // Admin Actions: Complete Recharge
  const handleCompleteRecharge = async (requestId: string) => {
    try {
      await updateDoc(doc(db, 'recharge_requests', requestId), {
        status: 'completed',
        completedAt: new Date().toISOString(),
      });
      showToast('রিচার্জ সফল হিসেবে চিহ্নিত হয়েছে!', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `recharge_requests/${requestId}`);
    }
  };

  // Admin Actions: Reject & Refund Recharge / Drive Offer (with Reason & Optional PDF/File)
  const handleRejectRecharge = async (
    requestId: string,
    refund: boolean,
    rejectionReason?: string,
    pdfDataUrl?: string,
    pdfFileName?: string,
    pdfFileSize?: string
  ) => {
    const req = rechargeRequests.find((r) => r.id === requestId);
    if (!req) return;

    const wasPending = req.status === 'pending';
    const pdfFileId = pdfDataUrl
      ? `reject_rc_${requestId}_${Date.now()}`
      : req.pdfFileId;

    if (pdfDataUrl && pdfFileId) {
      await uploadCloudFile({
        fileId: pdfFileId,
        fileName: pdfFileName || req.pdfFileName || 'rejection_document.pdf',
        fileSize: pdfFileSize || req.pdfFileSize,
        dataUrl: pdfDataUrl,
      });
    }

    const updatePayload = sanitizeForFirestore({
      status: 'rejected',
      completedAt: req.completedAt || new Date().toISOString(),
      note: rejectionReason?.trim() || req.note || 'অর্ডারটি বাতিল করা হয়েছে।',
      pdfFileId,
      pdfFileName: pdfFileName || req.pdfFileName,
      pdfFileSize: pdfFileSize || req.pdfFileSize,
      pdfDataUrl: pdfDataUrl
        ? pdfDataUrl.length <= 50000
          ? pdfDataUrl
          : ''
        : req.pdfDataUrl || '',
    });

    try {
      await updateDoc(doc(db, 'recharge_requests', requestId), updatePayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `recharge_requests/${requestId}`);
    }

    if (refund && wasPending) {
      const targetUser = users.find((u) => u.id === req.userId);
      if (targetUser) {
        try {
          await updateDoc(doc(db, 'portal_users', targetUser.id), {
            balance: targetUser.balance + req.amount,
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `portal_users/${targetUser.id}`);
        }
      }
      showToast(`অর্ডার বাতিল ও ৳${req.amount} গ্রাহকের ওয়ালেটে ফেরত দেওয়া হয়েছে।`, 'info');
    } else if (!wasPending) {
      showToast('বাতিলের কারণ ও ফাইল সফলভাবে আপডেট হয়েছে!', 'success');
    } else {
      showToast('কারণসহ অর্ডার বাতিল করা হয়েছে।', 'info');
    }
  };

  // Admin Actions: Add Offer
  const handleAddOffer = async (newOfferData: Omit<DriveOffer, 'id'>) => {
    const offer: DriveOffer = sanitizeForFirestore({
      ...newOfferData,
      id: `off-${Date.now()}`,
      createdAt: newOfferData.createdAt || new Date().toISOString(),
    });
    try {
      await setDoc(doc(db, 'offers', offer.id), offer);
      showToast('নতুন ড্রাইভ অফার সফলভাবে যুক্ত হয়েছে!');
    } catch (error) {
      showToast('অফার সেভ করতে সমস্যা হয়েছে! আবার চেষ্টা করুন।', 'error');
      handleFirestoreError(error, OperationType.CREATE, `offers/${offer.id}`);
    }
  };

  // Admin Actions: Update Offer
  const handleUpdateOffer = async (offerId: string, updated: Partial<DriveOffer>) => {
    const clean = sanitizeForFirestore(updated);
    try {
      await updateDoc(doc(db, 'offers', offerId), clean);
      showToast('অফার আপডেট হয়েছে!');
    } catch (error) {
      showToast('অফার আপডেট করতে সমস্যা হয়েছে!', 'error');
      handleFirestoreError(error, OperationType.UPDATE, `offers/${offerId}`);
    }
  };

  // Admin Actions: Delete Offer
  const handleDeleteOffer = async (offerId: string) => {
    try {
      await deleteDoc(doc(db, 'offers', offerId));
      showToast('অফার মুছে ফেলা হয়েছে।', 'info');
    } catch (error) {
      showToast('অফার মুছতে সমস্যা হয়েছে!', 'error');
      handleFirestoreError(error, OperationType.DELETE, `offers/${offerId}`);
    }
  };

  // Admin Actions: Digital Services Management
  const handleAddDigitalService = async (serviceData: Omit<DigitalServiceItem, 'id'>) => {
    const newService: DigitalServiceItem = sanitizeForFirestore({
      ...serviceData,
      id: `srv-${Date.now()}`,
      createdAt: serviceData.createdAt || new Date().toISOString(),
    });
    try {
      await setDoc(doc(db, 'digital_services', newService.id), newService);
      showToast(`নতুন সেবা "${newService.title}" সফলভাবে যোগ করা হয়েছে!`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `digital_services/${newService.id}`);
    }
  };

  const handleUpdateDigitalService = async (
    serviceId: string,
    updated: Partial<DigitalServiceItem>
  ) => {
    const clean = sanitizeForFirestore(updated);
    try {
      await updateDoc(doc(db, 'digital_services', serviceId), clean);
      showToast('ডিজিটাল সেবা সফলভাবে আপডেট হয়েছে!');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `digital_services/${serviceId}`);
    }
  };

  const handleDeleteDigitalService = async (serviceId: string) => {
    try {
      await deleteDoc(doc(db, 'digital_services', serviceId));
      showToast('ডিজিটাল সেবা মুছে ফেলা হয়েছে।', 'info');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `digital_services/${serviceId}`);
    }
  };

  // Admin Actions: Manual Balance Adjustment
  const handleAdjustUserBalance = async (userId: string, deltaAmount: number, _reason: string) => {
    const targetUser = users.find((u) => u.id === userId);
    if (!targetUser) return;
    const newBal = Math.max(0, targetUser.balance + deltaAmount);
    const updatePayload: Partial<User> = { balance: newBal };
    if (deltaAmount > 0 || newBal > 0) {
      updatePayload.hasAddedMoney = true;
      updatePayload.requiresFirstAddMoney = false;
    }

    try {
      await updateDoc(doc(db, 'portal_users', userId), updatePayload);
      showToast(`গ্রাহক ব্যালেন্স ${deltaAmount >= 0 ? '+' : ''}${formatTaka(deltaAmount)} সমন্বয় করা হয়েছে!`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `portal_users/${userId}`);
    }
  };

  // Admin Actions: Block / Unblock Customer
  const handleToggleBlockUser = async (userId: string, blocked: boolean) => {
    const targetUser = users.find((u) => u.id === userId);
    if (!targetUser || targetUser.role === 'admin' || targetUser.phone === '01844868379') return;

    try {
      await updateDoc(doc(db, 'portal_users', userId), { isBlocked: blocked });
      showToast(
        blocked
          ? `${targetUser.name}-এর অ্যাকাউন্ট ব্লক করা হয়েছে।`
          : `${targetUser.name}-এর অ্যাকাউন্ট পুনরায় সক্রিয় (আনব্লক) করা হয়েছে।`,
        blocked ? 'info' : 'success'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `portal_users/${userId}`);
    }
  };

  // Admin Actions: Delete Customer Account (e.g. cleanup duplicate 0-balance accounts)
  const handleDeleteUser = async (userId: string) => {
    const targetUser = users.find((u) => u.id === userId);
    if (!targetUser || targetUser.role === 'admin' || targetUser.phone === '01844868379') return;

    try {
      await deleteDoc(doc(db, 'portal_users', userId));
      showToast(`${targetUser.name} (${targetUser.phone}) অ্যাকাউন্টটি মুছে ফেলা হয়েছে।`, 'info');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `portal_users/${userId}`);
    }
  };

  // Admin Actions: Reset Any User's Password Hash
  const handleResetUserPassword = async (userId: string, newPasswordHash: string) => {
    try {
      await updateDoc(doc(db, 'portal_users', userId), { passwordHash: newPasswordHash });
      showToast('নতুন পাসওয়ার্ড সফলভাবে সেট করা হয়েছে!', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `portal_users/${userId}`);
    }
  };

  // Logged-in User / Admin Own Password Change
  const handleChangeOwnPassword = async (newPasswordHash: string) => {
    if (!currentUser) return;
    try {
      const existingCloud = users.some((u) => u.id === currentUser.id);
      if (existingCloud) {
        await updateDoc(doc(db, 'portal_users', currentUser.id), { passwordHash: newPasswordHash });
      } else {
        const cloudDoc = await toCloudUserDoc({ ...currentUser, passwordHash: newPasswordHash });
        await setDoc(doc(db, 'portal_users', currentUser.id), cloudDoc);
      }
      setCurrentUser((prev) => (prev ? { ...prev, passwordHash: newPasswordHash } : null));
      showToast('আপনার পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে!', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `portal_users/${currentUser.id}`);
    }
  };

  // Admin Actions: Update Settings (partial updateDoc so unrelated fields like paymentNumbers are never overwritten by stale defaults)
  const handleUpdateSettings = async (newSettings: Partial<AppSettings>): Promise<boolean> => {
    const base = settingsRef.current;
    const cleanPaymentNumbers = newSettings.paymentNumbers
      ? {
          bKash: String(newSettings.paymentNumbers.bKash ?? base.paymentNumbers.bKash ?? '').trim().slice(0, 60),
          Nagad: String(newSettings.paymentNumbers.Nagad ?? base.paymentNumbers.Nagad ?? '').trim().slice(0, 60),
          Rocket: String(newSettings.paymentNumbers.Rocket ?? base.paymentNumbers.Rocket ?? '').trim().slice(0, 60),
          Upay: String(newSettings.paymentNumbers.Upay ?? base.paymentNumbers.Upay ?? '').trim().slice(0, 60),
        }
      : undefined;

    const merged: AppSettings = sanitizeForFirestore({
      noticeText:
        newSettings.noticeText !== undefined
          ? String(newSettings.noticeText).slice(0, 2000)
          : base.noticeText,
      noticeEnabled: newSettings.noticeEnabled ?? base.noticeEnabled,
      popupNoticeId: newSettings.popupNoticeId ?? base.popupNoticeId,
      popupNoticeTitle:
        newSettings.popupNoticeTitle !== undefined
          ? String(newSettings.popupNoticeTitle).slice(0, 200)
          : base.popupNoticeTitle,
      popupNoticeText:
        newSettings.popupNoticeText !== undefined
          ? String(newSettings.popupNoticeText).slice(0, 4000)
          : base.popupNoticeText,
      popupNoticeEnabled: newSettings.popupNoticeEnabled ?? base.popupNoticeEnabled,
      popupNoticeSentAt: newSettings.popupNoticeSentAt ?? base.popupNoticeSentAt,
      whatsappNumber:
        newSettings.whatsappNumber !== undefined
          ? String(newSettings.whatsappNumber).trim().slice(0, 40)
          : base.whatsappNumber,
      paymentNumbers: cleanPaymentNumbers ?? base.paymentNumbers,
      nidFees: {
        ...base.nidFees,
        ...(newSettings.nidFees || {}),
      },
      notifications: {
        ...base.notifications,
        ...(newSettings.notifications || {}),
      },
    });

    const partialPayload: Record<string, unknown> = {};
    if (newSettings.noticeText !== undefined) partialPayload.noticeText = merged.noticeText;
    if (newSettings.noticeEnabled !== undefined) partialPayload.noticeEnabled = merged.noticeEnabled;
    if (newSettings.popupNoticeId !== undefined) partialPayload.popupNoticeId = merged.popupNoticeId;
    if (newSettings.popupNoticeTitle !== undefined) partialPayload.popupNoticeTitle = merged.popupNoticeTitle;
    if (newSettings.popupNoticeText !== undefined) partialPayload.popupNoticeText = merged.popupNoticeText;
    if (newSettings.popupNoticeEnabled !== undefined) partialPayload.popupNoticeEnabled = merged.popupNoticeEnabled;
    if (newSettings.popupNoticeSentAt !== undefined) partialPayload.popupNoticeSentAt = merged.popupNoticeSentAt;
    if (newSettings.whatsappNumber !== undefined) partialPayload.whatsappNumber = merged.whatsappNumber;
    if (cleanPaymentNumbers !== undefined) partialPayload.paymentNumbers = cleanPaymentNumbers;
    if (newSettings.nidFees !== undefined) partialPayload.nidFees = merged.nidFees;
    if (newSettings.notifications !== undefined) partialPayload.notifications = merged.notifications;

    try {
      const settingsDocRef = doc(db, 'settings', 'app');
      try {
        await updateDoc(settingsDocRef, sanitizeForFirestore(partialPayload));
      } catch (err: unknown) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (code === 'not-found') {
          await setDoc(settingsDocRef, merged);
        } else {
          throw err;
        }
      }
      settingsRef.current = merged;
      setSettings(merged);
      setFirestoreQuotaExceeded(false);
      showToast('সিস্টেম সেটিংস সফলভাবে সংরক্ষিত হয়েছে!');
      return true;
    } catch (error) {
      if (isQuotaError(error)) {
        setFirestoreQuotaExceeded(true);
        showToast('ডাটাবেসের আজকের ফ্রি কোটা শেষ! তাই সেটিংস সেভ করা যায়নি।', 'error');
      } else {
        showToast('সেটিংস সেভ করতে সমস্যা হয়েছে! ইন্টারনেট চেক করে আবার চেষ্টা করুন।', 'error');
        console.error('Failed to update settings/app:', error);
      }
      return false;
    }
  };

  // Notification Management Actions
  const handleMarkAllNotificationsAsRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    try {
      await Promise.all(
        unread.map((n) => updateDoc(doc(db, 'admin_notifications', n.id), { read: true }))
      );
      showToast('সব নোটিফিকেশন পড়া হয়েছে হিসেবে চিহ্নিত করা হয়েছে।');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'admin_notifications');
    }
  };

  const handleMarkNotificationAsRead = async (id: string) => {
    try {
      await updateDoc(doc(db, 'admin_notifications', id), { read: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `admin_notifications/${id}`);
    }
  };

  const handleDeleteNotification = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'admin_notifications', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `admin_notifications/${id}`);
    }
  };

  const handleClearAllNotifications = async () => {
    try {
      await Promise.all(
        notifications.map((n) => deleteDoc(doc(db, 'admin_notifications', n.id)))
      );
      showToast('সকল নোটিফিকেশন মুছে ফেলা হয়েছে।', 'info');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'admin_notifications');
    }
  };

  const handleUpdateNotificationSettings = (newNotifSettings: Partial<NotificationSettings>) => {
    const baseNotifs = settingsRef.current.notifications;
    void handleUpdateSettings({
      notifications: {
        ...baseNotifs,
        ...newNotifSettings,
      },
    });
  };

  // Force re-fetch all dashboard tables & settings directly from Firestore server (bypassing cache)
  const handleForceRefreshAdminData = useCallback(async () => {
    const fetchCollection = async <T,>(
      colName: string,
      sortKey?: keyof T
    ): Promise<T[] | null> => {
      try {
        const snap = await getDocsFromServer(query(collection(db, colName), limit(500)));
        const list = snap.docs.map((d) => d.data() as T);
        if (sortKey) {
          list.sort((a, b) =>
            String(b[sortKey] || '').localeCompare(String(a[sortKey] || ''))
          );
        }
        return list;
      } catch (error) {
        if (isQuotaError(error)) {
          setFirestoreQuotaExceeded(true);
          return null;
        }
        handleFirestoreError(error, OperationType.LIST, colName);
        return null;
      }
    };

    const [
      settingsRes,
      usersList,
      offersList,
      servicesList,
      addMoneyList,
      rechargeList,
      nidList,
      notifList,
    ] = await Promise.all([
      getDocFromServer(doc(db, 'settings', 'app')).catch((error) => {
        if (isQuotaError(error)) {
          setFirestoreQuotaExceeded(true);
          return null;
        }
        handleFirestoreError(error, OperationType.GET, 'settings/app');
        return null;
      }),
      fetchCollection<User>('portal_users', 'createdAt'),
      fetchCollection<DriveOffer>('offers', 'createdAt'),
      fetchCollection<DigitalServiceItem>('digital_services'),
      fetchCollection<AddMoneyRequest>('add_money_requests', 'timestamp'),
      fetchCollection<RechargeRequest>('recharge_requests', 'timestamp'),
      fetchCollection<NidOrderRequest>('nid_orders', 'timestamp'),
      fetchCollection<AdminNotification>('admin_notifications', 'timestamp'),
    ]);

    if (
      settingsRes ||
      usersList ||
      offersList ||
      servicesList ||
      addMoneyList ||
      rechargeList ||
      nidList ||
      notifList
    ) {
      setFirestoreQuotaExceeded(false);
    }

    if (settingsRes && settingsRes.exists()) {
      const next = buildMergedSettings(settingsRes.data() as Partial<AppSettings>);
      setSettings((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    }

    if (usersList && usersList.length > 0) setUsers(usersList);
    if (offersList) setOffers(offersList);
    if (servicesList) setDigitalServices(servicesList);
    if (addMoneyList) setAddMoneyRequests(addMoneyList);
    if (rechargeList) setRechargeRequests(rechargeList);
    if (nidList) setNidOrders(nidList);
    if (notifList) setNotifications(notifList);
  }, []);

  // Filter requests for currently logged-in user
  const currentUserRecharges = currentUser
    ? rechargeRequests.filter((r) => r.userId === currentUser.id)
    : [];
  const currentUserAddMoney = currentUser
    ? addMoneyRequests.filter((a) => a.userId === currentUser.id)
    : [];
  const currentUserNidOrders = currentUser
    ? nidOrders.filter((o) => o.userId === currentUser.id)
    : [];

  const unreadNotificationsCount = notifications.filter((n) => !n.read).length;

  if (!currentUser) {
    return (
      <div className="min-h-screen text-slate-800 selection:bg-indigo-500 selection:text-white">
        {firestoreQuotaExceeded && (
          <div className="bg-amber-50 border-b-2 border-amber-300 px-4 py-3 text-amber-950">
            <div className="max-w-4xl mx-auto flex items-start gap-2.5 text-xs sm:text-sm">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed font-semibold">
                ডাটাবেসের আজকের ফ্রি ডেইলি রিড কোটা শেষ হয়ে গেছে! আপনার সব গ্রাহক, ডিজিটাল সেবা ও লেনদেন ডাটাবেসে নিরাপদ আছে—আগামীকাল কোটা রিসেট হলেই সব তথ্য আবার স্বাভাবিকভাবে দেখা যাবে।
              </p>
            </div>
          </div>
        )}
        <AuthSection
          onLogin={handleLogin}
          onRegister={handleRegisterUser}
          onLookupUsersByPhone={handleLookupUsersByPhone}
          onCheckAndDeleteExpiredUser={handleCheckAndDeleteExpiredUser}
          availableUsers={users}
          whatsappNumber={settings.whatsappNumber || '+8801844868379'}
        />

        {toast && (
          <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-2xl shadow-xl border text-xs sm:text-sm font-semibold transition-all animate-in slide-in-from-bottom-5 duration-200 bg-slate-900 text-white border-slate-800">
            {toast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
            {toast.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
            {toast.type === 'info' && <Info className="w-4 h-4 text-sky-400 shrink-0" />}
            <span>{toast.message}</span>
          </div>
        )}
        <OfflineIndicator />
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-slate-100/90 text-slate-800 flex flex-col selection:bg-indigo-500 selection:text-white">
      
      {/* 1. Global Navbar */}
      <Navbar
        currentUser={currentUser}
        currentView={currentView}
        unreadNotificationsCount={unreadNotificationsCount}
        onToggleView={handleToggleView}
        onOpenAddMoney={() => {
          setCurrentView('user');
          setActiveTab('add-money');
        }}
        onOpenNotifications={() => setShowNotificationModal(true)}
        onOpenSideMenu={() => setIsSideMenuOpen(true)}
      />

      {/* 2. Announcement Notice Banner */}
      <NoticeBanner noticeText={settings.noticeText} enabled={settings.noticeEnabled} />

      {/* 3. Main Content Container */}
      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 lg:p-8">
        {firestoreQuotaExceeded && (
          <div className="mb-5 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-xs">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs sm:text-sm">
                <p className="font-extrabold">
                  ডাটাবেসের আজকের ফ্রি ডেইলি রিড কোটা শেষ হয়ে যাওয়ায় লাইভ তালিকা লোড করা যাচ্ছে না!
                </p>
                <p className="text-amber-900 leading-relaxed">
                  চিন্তার কোনো কারণ নেই—আপনার আগের সকল গ্রাহক ও ২৫টি ডিজিটাল সেবা ডাটাবেসে সম্পূর্ণ নিরাপদ আছে (কিছুই ডিলিট হয়নি)। আগামীকাল ফ্রি কোটা রিসেট হলেই সব ডাটা আবার দেখা যাবে।
                </p>
              </div>
            </div>
          </div>
        )}
        {currentUser.role === 'admin' && currentUser.phone === '01844868379' && currentView === 'admin' ? (
          <AdminPanel
            users={users}
            offers={offers}
            addMoneyRequests={addMoneyRequests}
            rechargeRequests={rechargeRequests}
            nidOrders={nidOrders}
            digitalServices={digitalServices}
            notifications={notifications}
            settings={settings}
            onApproveAddMoney={handleApproveAddMoney}
            onRejectAddMoney={handleRejectAddMoney}
            onCompleteRecharge={handleCompleteRecharge}
            onRejectRecharge={handleRejectRecharge}
            onCompleteNidOrder={handleCompleteNidOrder}
            onRejectNidOrder={handleRejectNidOrder}
            onAddDigitalService={handleAddDigitalService}
            onUpdateDigitalService={handleUpdateDigitalService}
            onDeleteDigitalService={handleDeleteDigitalService}
            onAddOffer={handleAddOffer}
            onUpdateOffer={handleUpdateOffer}
            onDeleteOffer={handleDeleteOffer}
            onAdjustUserBalance={handleAdjustUserBalance}
            onToggleBlockUser={handleToggleBlockUser}
            onDeleteUser={handleDeleteUser}
            onResetUserPassword={handleResetUserPassword}
            onOpenChangePassword={() => setShowChangePasswordModal(true)}
            onUpdateSettings={handleUpdateSettings}
            onMarkAllNotificationsAsRead={handleMarkAllNotificationsAsRead}
            onMarkNotificationAsRead={handleMarkNotificationAsRead}
            onDeleteNotification={handleDeleteNotification}
            onClearAllNotifications={handleClearAllNotifications}
            onUpdateNotificationSettings={handleUpdateNotificationSettings}
            onBackToUserView={() => setCurrentView('user')}
            onLogout={handleLogout}
            externalTabTrigger={adminTabTrigger}
            onRefreshDashboardData={handleForceRefreshAdminData}
          />
        ) : (
          <UserDashboard
            currentUser={currentUser}
            offers={offers}
            userRecharges={currentUserRecharges}
            userAddMoney={currentUserAddMoney}
            userNidOrders={currentUserNidOrders}
            digitalServices={digitalServices}
            settings={settings}
            activeTab={activeTab}
            selectedNidServiceId={selectedNidServiceId}
            onSelectNidService={(id) => setSelectedNidServiceId(id)}
            onTabChange={(tab) => setActiveTab(tab)}
            onRechargeSubmit={handleRechargeSubmit}
            onBuyOffer={handleBuyOffer}
            onOrderNidService={handleOrderNidService}
            onAddMoneySubmit={handleAddMoneySubmit}
            onViewReceipt={(item) => setSelectedReceipt(item)}
            onOpenChangePassword={() => setShowChangePasswordModal(true)}
            onLogout={handleLogout}
          />
        )}
      </main>

      {/* Left Side Three-Dot Menu Drawer */}
      {currentView === 'user' && (
        <SideMenuDrawer
          isOpen={isSideMenuOpen}
          onClose={() => setIsSideMenuOpen(false)}
          currentUser={currentUser}
          activeTab={activeTab}
          selectedServiceId={selectedNidServiceId}
          digitalServices={digitalServices}
          whatsappNumber={settings.whatsappNumber || '+8801844868379'}
          onSelectTab={(tab) => {
            setCurrentView('user');
            setSelectedNidServiceId(undefined);
            setActiveTab(tab);
          }}
          onSelectDigitalService={(serviceId) => {
            setCurrentView('user');
            setSelectedNidServiceId(serviceId);
            setActiveTab('nid-services');
          }}
          onOpenChangePassword={() => setShowChangePasswordModal(true)}
          onLogout={handleLogout}
        />
      )}

      {/* 4. Digital Voucher / Receipt Modal */}
      <ReceiptModal
        receipt={selectedReceipt}
        onClose={() => setSelectedReceipt(null)}
      />

      {/* 4.5 Change Password Modal (Customer & Admin) */}
      <ChangePasswordModal
        isOpen={showChangePasswordModal}
        currentUser={currentUser}
        onClose={() => setShowChangePasswordModal(false)}
        onChangePassword={handleChangeOwnPassword}
      />

      {/* 5. Admin Notification Drawer Modal (Admin Only) */}
      {currentUser.role === 'admin' && currentUser.phone === '01844868379' && (
        <NotificationModal
          isOpen={showNotificationModal}
          onClose={() => setShowNotificationModal(false)}
          notifications={notifications}
          settings={settings.notifications}
          onMarkAllAsRead={handleMarkAllNotificationsAsRead}
          onMarkAsRead={handleMarkNotificationAsRead}
          onDeleteNotification={handleDeleteNotification}
          onClearAll={handleClearAllNotifications}
          onToggleSound={(soundEnabled) => handleUpdateNotificationSettings({ soundEnabled })}
          onNavigateToOrder={(type) => {
            navigateToAdminOrderTab(type);
          }}
        />
      )}

      {/* 5.5 Live Incoming Order Floating Alert (WhatsApp-style on Admin Device) */}
      {isAdminSession && liveAdminAlert && (
        <div className="fixed top-16 right-3 left-3 sm:left-auto sm:w-96 z-50 bg-slate-900 text-white rounded-2xl shadow-2xl border-2 border-amber-400/90 p-4 animate-in slide-in-from-top-5 duration-200">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 animate-bounce">
              <BellRing className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  নতুন অর্ডার এসেছে!
                </span>
                <button
                  type="button"
                  onClick={() => setLiveAdminAlert(null)}
                  className="text-slate-400 hover:text-white p-0.5 rounded"
                  aria-label="বন্ধ করুন"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <h4 className="font-bold text-sm text-white mt-1 leading-snug">
                {liveAdminAlert.title}
              </h4>
              <p className="text-xs text-slate-300 mt-1 line-clamp-2">
                {liveAdminAlert.message}
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void handleMarkNotificationAsRead(liveAdminAlert.id);
                    navigateToAdminOrderTab(liveAdminAlert.type);
                    setLiveAdminAlert(null);
                  }}
                  className="flex-1 py-2 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>এখনই অর্ডার দেখুন</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5.6 Live Customer Order Update Floating Alert (Delivery / Approval / Rejection) */}
      {!isAdminSession && liveCustomerAlert && (
        <div
          className={`fixed top-16 right-3 left-3 sm:left-auto sm:w-96 z-50 rounded-2xl shadow-2xl border-2 p-4 animate-in slide-in-from-top-5 duration-200 ${
            liveCustomerAlert.status === 'rejected'
              ? 'bg-rose-950 text-white border-rose-400/90'
              : 'bg-emerald-950 text-white border-emerald-400/90'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                liveCustomerAlert.status === 'rejected'
                  ? 'bg-rose-500 text-white'
                  : 'bg-emerald-400 text-slate-950'
              }`}
            >
              {liveCustomerAlert.status === 'rejected' ? (
                <AlertCircle className="w-5 h-5" />
              ) : (
                <Sparkles className="w-5 h-5" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                    liveCustomerAlert.status === 'rejected'
                      ? 'bg-rose-500/20 text-rose-200 border-rose-400/30'
                      : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30'
                  }`}
                >
                  {liveCustomerAlert.status === 'rejected' ? 'অর্ডার আপডেট' : 'সফল আপডেট!'}
                </span>
                <button
                  type="button"
                  onClick={() => setLiveCustomerAlert(null)}
                  className="text-white/70 hover:text-white p-0.5 rounded"
                  aria-label="বন্ধ করুন"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <h4 className="font-bold text-sm text-white mt-1 leading-snug">
                {liveCustomerAlert.title}
              </h4>
              <p className="text-xs text-white/80 mt-1 line-clamp-2">
                {liveCustomerAlert.message}
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCurrentView('user');
                    setSelectedNidServiceId(undefined);
                    setActiveTab(liveCustomerAlert.targetTab);
                    setSelectedReceipt(liveCustomerAlert.receiptItem);
                    setLiveCustomerAlert(null);
                  }}
                  className={`flex-1 py-2 px-3 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors ${
                    liveCustomerAlert.status === 'rejected'
                      ? 'bg-rose-400 hover:bg-rose-300 text-rose-950'
                      : 'bg-emerald-400 hover:bg-emerald-300 text-emerald-950'
                  }`}
                >
                  <span>বিস্তারিত ও ফাইল দেখুন</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Customer Entrance Notice Popup (Shown once per website entry / new notice) */}
      {(() => {
        const isCustomer = !(currentUser.role === 'admin' && currentUser.phone === '01844868379');
        const activePopupNoticeId = settings.popupNoticeId || 'notice-default';
        const activePopupNoticeMessage = settings.popupNoticeText ?? settings.noticeText ?? '';
        const activePopupNoticeTitle = settings.popupNoticeTitle || 'গুরুত্বপূর্ণ নোটিশ ও আপডেট';
        const currentPopupKey = `${currentUser.id}_${activePopupNoticeId}`;
        const shouldShow =
          isCustomer &&
          currentView === 'user' &&
          settings.popupNoticeEnabled !== false &&
          Boolean(activePopupNoticeMessage.trim()) &&
          dismissedPopupNoticeKey !== currentPopupKey;

        return (
          <CustomerNoticeModal
            isOpen={shouldShow}
            title={activePopupNoticeTitle}
            message={activePopupNoticeMessage}
            sentAt={settings.popupNoticeSentAt}
            onClose={() => setDismissedPopupNoticeKey(currentPopupKey)}
          />
        );
      })()}

      {/* 6. Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-2xl shadow-xl border text-xs sm:text-sm font-semibold transition-all animate-in slide-in-from-bottom-5 duration-200 bg-slate-900 text-white border-slate-800">
          {toast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
          {toast.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
          {toast.type === 'info' && <Info className="w-4 h-4 text-sky-400 shrink-0" />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* 7. Footer */}
      <footer className="bg-slate-900 text-slate-400 py-5 px-4 border-t border-slate-800 text-xs text-center">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>© {new Date().getFullYear()} টেলিকম ও ডিজিটাল সেবা পোর্টাল BD. সর্বস্বত্ব সংরক্ষিত।</p>
          <span>সকাল ৮টা - রাত ১১টা</span>
        </div>
      </footer>

      <OfflineIndicator />
    </div>
  );
}
