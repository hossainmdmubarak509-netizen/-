import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  Plus,
  Trash2,
  Edit,
  Users,
  Settings,
  Sparkles,
  ArrowRight,
  RefreshCw,
  Phone,
  Save,
  Tag,
  Wallet,
  Smartphone,
  Copy,
  Check,
  Search,
  Zap,
  FileText,
  Server,
  KeyRound,
  Download,
  UploadCloud,
  FileCheck,
  FileSpreadsheet,
  Globe,
  Sliders,
  FileUp,
  Bell,
  Volume2,
  VolumeX,
  ExternalLink,
  LogOut,
  Megaphone,
  Send,
  Paperclip,
  AlertCircle,
  BellRing,
  MessageCircle,
  Ban,
  Eye,
  EyeOff,
  Lock,
  ShieldAlert,
} from 'lucide-react';
import {
  User,
  DriveOffer,
  AddMoneyRequest,
  RechargeRequest,
  NidOrderRequest,
  DigitalServiceItem,
  CustomServiceField,
  AppSettings,
  Operator,
  OfferCategory,
  AdminNotification,
  NotificationSettings,
} from '../types/telecom';
import { formatTaka, formatDateTime, normalizeBdPhone, OPERATORS } from '../utils/telecomUtils';
import { getOrderedOrderFields, buildOrderCopyText } from '../utils/orderFieldHelper';
import { registerBackHandler } from '../utils/backButtonGuard';
import { generateSampleNidPdf, readFileAsDataUrl } from '../utils/pdfHelper';
import { downloadOrderFile } from '../utils/cloudFileService';
import { hashPassword } from '../utils/passwordHelper';
import {
  playNotificationSound,
  requestBrowserNotificationPermission,
  sendBrowserNotification,
} from '../utils/soundHelper';
import {
  generateSecretNtfyTopic,
  testNtfyAlert,
  testTelegramAlert,
} from '../utils/externalAlertHelper';
import { AdminGlobalSearchBar } from './AdminGlobalSearchBar';
import { LiveClockWidget } from './LiveClockWidget';

interface AdminPanelProps {
  users: User[];
  offers: DriveOffer[];
  addMoneyRequests: AddMoneyRequest[];
  rechargeRequests: RechargeRequest[];
  nidOrders: NidOrderRequest[];
  digitalServices: DigitalServiceItem[];
  notifications: AdminNotification[];
  settings: AppSettings;
  onApproveAddMoney: (requestId: string) => void;
  onRejectAddMoney: (
    requestId: string,
    reason?: string,
    pdfDataUrl?: string,
    pdfFileName?: string,
    pdfFileSize?: string
  ) => void;
  onCompleteRecharge: (requestId: string) => void;
  onRejectRecharge: (
    requestId: string,
    refund: boolean,
    rejectionReason?: string,
    pdfDataUrl?: string,
    pdfFileName?: string,
    pdfFileSize?: string
  ) => void;
  onCompleteNidOrder: (
    orderId: string,
    deliveryNote?: string,
    fileUrl?: string,
    pdfDataUrl?: string,
    pdfFileName?: string,
    pdfFileSize?: string
  ) => void;
  onRejectNidOrder: (
    orderId: string,
    refund: boolean,
    rejectionReason?: string,
    pdfDataUrl?: string,
    pdfFileName?: string,
    pdfFileSize?: string
  ) => void;
  onAddDigitalService: (newService: Omit<DigitalServiceItem, 'id'>) => void;
  onUpdateDigitalService: (serviceId: string, updated: Partial<DigitalServiceItem>) => void;
  onDeleteDigitalService: (serviceId: string) => void;
  onAddOffer: (newOffer: Omit<DriveOffer, 'id'>) => void;
  onUpdateOffer: (offerId: string, updated: Partial<DriveOffer>) => void;
  onDeleteOffer: (offerId: string) => void;
  onAdjustUserBalance: (userId: string, deltaAmount: number, reason: string) => void;
  onToggleBlockUser: (userId: string, blocked: boolean) => void;
  onDeleteUser: (userId: string) => Promise<void> | void;
  onResetUserPassword: (userId: string, newPasswordHash: string) => Promise<void> | void;
  onOpenChangePassword: () => void;
  onUpdateSettings: (newSettings: Partial<AppSettings>) => Promise<boolean> | boolean | void;
  onMarkAllNotificationsAsRead: () => void;
  onMarkNotificationAsRead: (id: string) => void;
  onDeleteNotification: (id: string) => void;
  onClearAllNotifications: () => void;
  onUpdateNotificationSettings: (newNotifSettings: Partial<NotificationSettings>) => void;
  onBackToUserView: () => void;
  onLogout: () => void;
  externalTabTrigger?: {
    tab: 'nid-orders' | 'drive-orders' | 'add-money' | 'recharges' | 'notifications';
    nonce: number;
  } | null;
  onRefreshDashboardData?: () => Promise<void>;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  users,
  offers,
  addMoneyRequests,
  rechargeRequests,
  nidOrders,
  digitalServices,
  notifications,
  settings,
  onApproveAddMoney,
  onRejectAddMoney,
  onCompleteRecharge,
  onRejectRecharge,
  onCompleteNidOrder,
  onRejectNidOrder,
  onAddDigitalService,
  onUpdateDigitalService,
  onDeleteDigitalService,
  onAddOffer,
  onUpdateOffer,
  onDeleteOffer,
  onAdjustUserBalance,
  onToggleBlockUser,
  onDeleteUser,
  onResetUserPassword,
  onOpenChangePassword,
  onUpdateSettings,
  onMarkAllNotificationsAsRead,
  onMarkNotificationAsRead,
  onDeleteNotification,
  onClearAllNotifications,
  onUpdateNotificationSettings,
  onBackToUserView,
  onLogout,
  externalTabTrigger,
  onRefreshDashboardData,
}) => {
  const [adminTab, setAdminTab] = useState<
    'nid-orders' | 'services-builder' | 'drive-orders' | 'offers' | 'add-money' | 'recharges' | 'users' | 'notice-broadcast' | 'settings' | 'notifications'
  >(() => {
    try {
      const saved = sessionStorage.getItem('bd_telecom_admin_tab');
      if (
        saved === 'nid-orders' ||
        saved === 'services-builder' ||
        saved === 'drive-orders' ||
        saved === 'offers' ||
        saved === 'add-money' ||
        saved === 'recharges' ||
        saved === 'users' ||
        saved === 'notice-broadcast' ||
        saved === 'settings' ||
        saved === 'notifications'
      ) {
        return saved;
      }
    } catch {
      // Ignore storage error
    }
    return 'nid-orders';
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('bd_telecom_admin_tab', adminTab);
    } catch {
      // Ignore storage error
    }
  }, [adminTab]);

  useEffect(() => {
    if (externalTabTrigger?.tab) {
      setAdminTab(externalTabTrigger.tab);
    }
  }, [externalTabTrigger]);

  const [notifFilter, setNotifFilter] = useState<'all' | 'unread' | 'recharge' | 'drive_offer' | 'nid_order' | 'add_money'>('all');

  // Copy feedback
  const [copiedText, setCopiedText] = useState<string | null>(null);

  // Delivery Modal for NID Orders with Real File Upload (PDF, Images, Docs, Any File)
  const [deliveringNidOrder, setDeliveringNidOrder] = useState<NidOrderRequest | null>(null);
  const [deliveryNoteInput, setDeliveryNoteInput] = useState('আপনার অফিসিয়াল কপি প্রস্তুত। ডাউনলোড করে নিন।');
  const [uploadedPdfDataUrl, setUploadedPdfDataUrl] = useState<string | null>(null);
  const [uploadedPdfFileName, setUploadedPdfFileName] = useState<string | null>(null);
  const [uploadedPdfFileSize, setUploadedPdfFileSize] = useState<string | null>(null);
  const [uploadFileError, setUploadFileError] = useState<string | null>(null);
  const [isReadingAdminFile, setIsReadingAdminFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Unified Rejection Modal (Write Reason + Upload PDF/File + Refund Option)
  type RejectTarget =
    | { kind: 'nid'; order: NidOrderRequest }
    | { kind: 'recharge'; req: RechargeRequest }
    | { kind: 'add_money'; req: AddMoneyRequest };
  const [rejectingTarget, setRejectingTarget] = useState<RejectTarget | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');
  const [rejectRefundEnabled, setRejectRefundEnabled] = useState(true);
  const [rejectPdfDataUrl, setRejectPdfDataUrl] = useState<string | null>(null);
  const [rejectPdfFileName, setRejectPdfFileName] = useState<string | null>(null);
  const [rejectPdfFileSize, setRejectPdfFileSize] = useState<string | null>(null);
  const [rejectFileError, setRejectFileError] = useState<string | null>(null);
  const [isReadingRejectFile, setIsReadingRejectFile] = useState(false);

  // New Service Modal State (Custom Digital Service Builder)
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [serviceModalMode, setServiceModalMode] = useState<'create' | 'edit'>('create');
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [serviceForm, setServiceForm] = useState<{
    title: string;
    description: string;
    fee: number;
    category: 'nid' | 'certificate' | 'gov' | 'other';
    icon: string;
    active: boolean;
    fields: CustomServiceField[];
  }>({
    title: '',
    description: '',
    fee: 100,
    category: 'nid',
    icon: 'FileText',
    active: true,
    fields: [
      { id: 'nidNumber', label: 'NID নাম্বার', placeholder: '১০, ১৩ বা ১৭ ডিজিট', required: true, type: 'number' },
      { id: 'dateOfBirth', label: 'জন্ম তারিখ', placeholder: 'YYYY-MM-DD', required: true, type: 'date' },
    ],
  });

  // Offer Modal State
  const [showOfferModal, setShowOfferModal] = useState(false);
  const [offerModalMode, setOfferModalMode] = useState<'create' | 'edit'>('create');
  const [editingOfferId, setEditingOfferId] = useState<string | null>(null);
  const [offerForm, setOfferForm] = useState<{
    operator: Operator;
    title: string;
    category: OfferCategory;
    description: string;
    regularPrice: number;
    offerPrice: number;
    validity: string;
    division: string;
    commission: number;
    tag: string;
    active: boolean;
  }>({
    operator: 'GP',
    title: '',
    category: 'combo',
    description: '',
    regularPrice: 799,
    offerPrice: 649,
    validity: '৩০ দিন',
    division: 'সারাদেশে চলবে',
    commission: 150,
    tag: 'হট ডিল 🔥',
    active: true,
  });

  // Search & Filters
  const [nidStatusFilter, setNidStatusFilter] = useState<'all' | 'pending' | 'completed' | 'rejected'>('all');
  const [nidSearchQuery, setNidSearchQuery] = useState('');

  // User balance adjustment, filtering & password reset
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [adjustingUser, setAdjustingUser] = useState<User | null>(null);
  const [adjustAmount, setAdjustAmount] = useState<string>('100');
  const [adjustType, setAdjustType] = useState<'add' | 'deduct'>('add');
  const [adjustReason, setAdjustReason] = useState('সরাসরি এডমিন রিচার্জ');
  const [resetPasswordUser, setResetPasswordUser] = useState<User | null>(null);
  const [newCustomerPass, setNewCustomerPass] = useState('');
  const [showResetPass, setShowResetPass] = useState(false);
  const [resetPassError, setResetPassError] = useState<string | null>(null);
  const [isResettingPass, setIsResettingPass] = useState(false);
  const [deletingUser, setDeletingUser] = useState<User | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  // Register tab handler first so LIFO order closes open modals before switching tabs
  useEffect(() => {
    if (adminTab === 'nid-orders') return;
    return registerBackHandler('admin-panel-tab', () => {
      setAdminTab('nid-orders');
      return true;
    });
  }, [adminTab]);

  useEffect(() => {
    const hasOpenModal = Boolean(
      deliveringNidOrder ||
        rejectingTarget ||
        showServiceModal ||
        showOfferModal ||
        adjustingUser ||
        resetPasswordUser ||
        deletingUser
    );
    if (!hasOpenModal) return;
    return registerBackHandler('admin-panel-modal', () => {
      if (deletingUser) {
        setDeletingUser(null);
        return true;
      }
      if (resetPasswordUser) {
        setResetPasswordUser(null);
        return true;
      }
      if (adjustingUser) {
        setAdjustingUser(null);
        return true;
      }
      if (showOfferModal) {
        setShowOfferModal(false);
        return true;
      }
      if (showServiceModal) {
        setShowServiceModal(false);
        return true;
      }
      if (rejectingTarget) {
        setRejectingTarget(null);
        return true;
      }
      if (deliveringNidOrder) {
        setDeliveringNidOrder(null);
        return true;
      }
      return false;
    });
  }, [
    deliveringNidOrder,
    rejectingTarget,
    showServiceModal,
    showOfferModal,
    adjustingUser,
    resetPasswordUser,
    deletingUser,
  ]);

  // Settings form state
  const [noticeInput, setNoticeInput] = useState(settings.noticeText);
  const [noticeActive, setNoticeActive] = useState(settings.noticeEnabled);
  const [popupTitleInput, setPopupTitleInput] = useState(settings.popupNoticeTitle || 'গুরুত্বপূর্ণ নোটিশ ও আপডেট');
  const [popupTextInput, setPopupTextInput] = useState(settings.popupNoticeText || settings.noticeText);
  const [popupEnabledInput, setPopupEnabledInput] = useState(settings.popupNoticeEnabled ?? true);
  const [syncMarqueeBanner, setSyncMarqueeBanner] = useState(true);
  const [paymentNumbers, setPaymentNumbers] = useState(settings.paymentNumbers);
  const [isPaymentNumbersDirty, setIsPaymentNumbersDirty] = useState(false);
  const [isSavingPaymentNumbers, setIsSavingPaymentNumbers] = useState(false);
  const [paymentSaveFeedback, setPaymentSaveFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [whatsappInput, setWhatsappInput] = useState(settings.whatsappNumber || '+8801844868379');
  const [isGeneralSettingsDirty, setIsGeneralSettingsDirty] = useState(false);
  const [isSavingAllSettings, setIsSavingAllSettings] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);

  // External Mobile Push Alert setup (ntfy & Telegram)
  const [ntfyEnabled, setNtfyEnabled] = useState(Boolean(settings.notifications.ntfyEnabled));
  const [ntfyTopic, setNtfyTopic] = useState(settings.notifications.ntfyTopic || '');
  const [telegramEnabled, setTelegramEnabled] = useState(Boolean(settings.notifications.telegramEnabled));
  const [telegramBotToken, setTelegramBotToken] = useState(settings.notifications.telegramBotToken || '');
  const [telegramChatId, setTelegramChatId] = useState(settings.notifications.telegramChatId || '');
  const [alertTestStatus, setAlertTestStatus] = useState<{
    channel: 'ntfy' | 'telegram' | 'browser';
    ok: boolean;
    msg: string;
  } | null>(null);
  const [isTestingAlert, setIsTestingAlert] = useState<'ntfy' | 'telegram' | null>(null);

  // Keep individual settings form fields synced only when user does NOT have unsaved edits
  useEffect(() => {
    if (!isPaymentNumbersDirty) {
      setPaymentNumbers(settings.paymentNumbers);
    }
  }, [settings.paymentNumbers, isPaymentNumbersDirty]);

  useEffect(() => {
    if (!isGeneralSettingsDirty) {
      setNoticeInput(settings.noticeText);
      setNoticeActive(settings.noticeEnabled);
    }
  }, [settings.noticeText, settings.noticeEnabled, isGeneralSettingsDirty]);

  useEffect(() => {
    setPopupTitleInput(settings.popupNoticeTitle || 'গুরুত্বপূর্ণ নোটিশ ও আপডেট');
    setPopupTextInput(settings.popupNoticeText || settings.noticeText);
    setPopupEnabledInput(settings.popupNoticeEnabled ?? true);
  }, [settings.popupNoticeTitle, settings.popupNoticeText, settings.popupNoticeEnabled, settings.noticeText]);

  useEffect(() => {
    if (!isGeneralSettingsDirty) {
      setWhatsappInput(settings.whatsappNumber || '+8801844868379');
    }
  }, [settings.whatsappNumber, isGeneralSettingsDirty]);

  useEffect(() => {
    setNtfyEnabled(Boolean(settings.notifications.ntfyEnabled));
    setNtfyTopic(settings.notifications.ntfyTopic || '');
    setTelegramEnabled(Boolean(settings.notifications.telegramEnabled));
    setTelegramBotToken(settings.notifications.telegramBotToken || '');
    setTelegramChatId(settings.notifications.telegramChatId || '');
  }, [
    settings.notifications.ntfyEnabled,
    settings.notifications.ntfyTopic,
    settings.notifications.telegramEnabled,
    settings.notifications.telegramBotToken,
    settings.notifications.telegramChatId,
  ]);

  // Computed metrics
  const pendingNidOrders = nidOrders.filter((o) => o.status === 'pending');
  const pendingNidOrdersTotal = pendingNidOrders.reduce((sum, o) => sum + o.fee, 0);

  const driveOrders = rechargeRequests.filter((r) => r.type === 'drive_offer');
  const pendingDriveOrders = driveOrders.filter((r) => r.status === 'pending');

  const pendingAddMoney = addMoneyRequests.filter((r) => r.status === 'pending');
  const totalUserBalance = users.reduce((sum, u) => sum + u.balance, 0);

  const unreadNotifications = notifications.filter((n) => !n.read);
  const unreadNotificationsCount = unreadNotifications.length;

  const filteredNotifications = notifications.filter((n) => {
    if (notifFilter === 'unread') return !n.read;
    if (notifFilter === 'all') return true;
    return n.type === notifFilter;
  });

  const copyToClipboard = (text: string, copyKey?: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(copyKey ?? text);
    setTimeout(() => setCopiedText(null), 2000);
  };

  const handleApplyUserAdjust = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingUser) return;
    const num = parseFloat(adjustAmount) || 0;
    if (num <= 0) return;
    const delta = adjustType === 'deduct' ? -num : num;
    onAdjustUserBalance(adjustingUser.id, delta, adjustReason);
    setAdjustingUser(null);
  };

  const handleResetCustomerPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPasswordUser) return;
    const cleanPass = newCustomerPass.trim();
    if (cleanPass.length < 4) {
      setResetPassError('নতুন পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।');
      return;
    }
    setResetPassError(null);
    setIsResettingPass(true);
    try {
      const newHash = await hashPassword(cleanPass);
      await onResetUserPassword(resetPasswordUser.id, newHash);
      setResetPasswordUser(null);
      setNewCustomerPass('');
    } catch {
      setResetPassError('পাসওয়ার্ড রিসেট করতে সমস্যা হয়েছে! আবার চেষ্টা করুন।');
    } finally {
      setIsResettingPass(false);
    }
  };

  // Handle any file selection (PDF, images, docs, etc.) from admin device
  const handlePdfFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadFileError(null);
    setIsReadingAdminFile(true);
    try {
      const res = await readFileAsDataUrl(file);
      setUploadedPdfDataUrl(res.dataUrl);
      setUploadedPdfFileName(res.fileName);
      setUploadedPdfFileSize(res.fileSize);
    } catch (err: any) {
      setUploadFileError(err?.message || 'ফাইল আপলোড করতে সমস্যা হয়েছে।');
    } finally {
      setIsReadingAdminFile(false);
    }
  };

  // Generate Sample PDF instantly
  const handleGenerateSamplePdf = () => {
    if (!deliveringNidOrder) return;
    setUploadFileError(null);
    const sample = generateSampleNidPdf({
      serviceTitle: deliveringNidOrder.serviceTitle,
      name: deliveringNidOrder.name,
      nidNumber: deliveringNidOrder.nidNumber,
      dateOfBirth: deliveringNidOrder.dateOfBirth,
      upazila: deliveringNidOrder.upazila,
      district: deliveringNidOrder.district,
      trxId: deliveringNidOrder.trxId,
      deliveryDate: new Date().toLocaleString('bn-BD'),
    });
    setUploadedPdfDataUrl(sample.dataUrl);
    setUploadedPdfFileName(sample.fileName);
    setUploadedPdfFileSize(sample.fileSize);
  };

  // Confirm NID delivery with uploaded file (PDF, image, doc, etc.)
  const handleConfirmNidDelivery = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliveringNidOrder) return;

    const finalDataUrl = uploadedPdfDataUrl || deliveringNidOrder.pdfDataUrl || undefined;
    const finalFileName =
      uploadedPdfFileName ||
      deliveringNidOrder.pdfFileName ||
      (finalDataUrl ? `${deliveringNidOrder.serviceTitle}_${deliveringNidOrder.nidNumber}.pdf` : undefined);
    const finalFileSize = uploadedPdfFileSize || deliveringNidOrder.pdfFileSize || (finalDataUrl ? 'File' : undefined);

    onCompleteNidOrder(
      deliveringNidOrder.id,
      deliveryNoteInput,
      '#',
      finalDataUrl,
      finalFileName,
      finalFileSize
    );
    setDeliveringNidOrder(null);
    setUploadedPdfDataUrl(null);
    setUploadedPdfFileName(null);
    setUploadedPdfFileSize(null);
    setUploadFileError(null);
  };

  // Unified Reject / Cancel Modal Helpers
  const openRejectModal = (target: RejectTarget) => {
    setRejectingTarget(target);
    setRejectFileError(null);
    setRejectRefundEnabled(true);
    if (target.kind === 'nid') {
      setRejectReasonInput(
        target.order.adminRemarks ||
          target.order.deliveryNote ||
          'তথ্য সঠিক নয় / সার্ভার সমস্যার কারণে অর্ডারটি বাতিল করা হলো।'
      );
      setRejectPdfDataUrl(target.order.pdfDataUrl || null);
      setRejectPdfFileName(target.order.pdfFileName || null);
      setRejectPdfFileSize(target.order.pdfFileSize || null);
    } else if (target.kind === 'recharge') {
      setRejectReasonInput(
        target.req.note || 'নাম্বার বা প্যাকটি কার্যকর না হওয়ায় অর্ডার বাতিল করা হলো।'
      );
      setRejectPdfDataUrl(target.req.pdfDataUrl || null);
      setRejectPdfFileName(target.req.pdfFileName || null);
      setRejectPdfFileSize(target.req.pdfFileSize || null);
    } else {
      setRejectReasonInput(
        target.req.adminNote || 'TrxID বা পাঠানো টাকা যাচাই না হওয়ায় রিকোয়েস্ট বাতিল করা হলো।'
      );
      setRejectPdfDataUrl(target.req.pdfDataUrl || null);
      setRejectPdfFileName(target.req.pdfFileName || null);
      setRejectPdfFileSize(target.req.pdfFileSize || null);
    }
  };

  const handleRejectFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setRejectFileError(null);
    setIsReadingRejectFile(true);
    try {
      const res = await readFileAsDataUrl(file);
      setRejectPdfDataUrl(res.dataUrl);
      setRejectPdfFileName(res.fileName);
      setRejectPdfFileSize(res.fileSize);
    } catch (err: any) {
      setRejectFileError(err?.message || 'ফাইল আপলোড করতে সমস্যা হয়েছে।');
    } finally {
      setIsReadingRejectFile(false);
    }
  };

  const handleConfirmReject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingTarget) return;

    const reason = rejectReasonInput.trim() || 'অর্ডারটি বাতিল করা হয়েছে।';
    const fileDataUrl = rejectPdfDataUrl || undefined;
    const fileName = rejectPdfFileName || undefined;
    const fileSize = rejectPdfFileSize || undefined;

    if (rejectingTarget.kind === 'nid') {
      onRejectNidOrder(
        rejectingTarget.order.id,
        rejectRefundEnabled,
        reason,
        fileDataUrl,
        fileName,
        fileSize
      );
    } else if (rejectingTarget.kind === 'recharge') {
      onRejectRecharge(
        rejectingTarget.req.id,
        rejectRefundEnabled,
        reason,
        fileDataUrl,
        fileName,
        fileSize
      );
    } else {
      onRejectAddMoney(
        rejectingTarget.req.id,
        reason,
        fileDataUrl,
        fileName,
        fileSize
      );
    }

    setRejectingTarget(null);
    setRejectPdfDataUrl(null);
    setRejectPdfFileName(null);
    setRejectPdfFileSize(null);
    setRejectFileError(null);
  };

  // Service builder handlers
  const handleOpenCreateService = () => {
    setServiceModalMode('create');
    setEditingServiceId(null);
    setServiceForm({
      title: '',
      description: '',
      fee: 100,
      category: 'nid',
      icon: 'FileText',
      active: true,
      fields: [
        { id: 'nidNumber', label: 'NID নাম্বার', placeholder: '১০ বা ১৭ ডিজিট', required: true, type: 'number' },
        { id: 'dateOfBirth', label: 'জন্ম তারিখ', placeholder: 'YYYY-MM-DD', required: true, type: 'date' },
      ],
    });
    setShowServiceModal(true);
  };

  const handleOpenEditService = (service: DigitalServiceItem) => {
    setServiceModalMode('edit');
    setEditingServiceId(service.id);
    setServiceForm({
      title: service.title,
      description: service.description,
      fee: service.fee,
      category: service.category,
      icon: service.icon,
      active: service.active,
      fields: [...service.fields],
    });
    setShowServiceModal(true);
  };

  const handleSaveService = (e: React.FormEvent) => {
    e.preventDefault();
    if (!serviceForm.title.trim()) return;

    if (serviceModalMode === 'create') {
      onAddDigitalService(serviceForm);
    } else if (editingServiceId) {
      onUpdateDigitalService(editingServiceId, serviceForm);
    }
    setShowServiceModal(false);
  };

  // Offer create / edit handlers
  const handleOpenCreateOffer = () => {
    setOfferModalMode('create');
    setEditingOfferId(null);
    setOfferForm({
      operator: 'GP',
      title: '',
      category: 'combo',
      description: '',
      regularPrice: 799,
      offerPrice: 649,
      validity: '৩০ দিন',
      division: 'সারাদেশে চলবে',
      commission: 150,
      tag: 'হট ডিল 🔥',
      active: true,
    });
    setShowOfferModal(true);
  };

  const handleOpenEditOffer = (offer: DriveOffer) => {
    setOfferModalMode('edit');
    setEditingOfferId(offer.id);
    setOfferForm({
      operator: offer.operator,
      title: offer.title,
      category: offer.category,
      description: offer.description || '',
      regularPrice: offer.regularPrice,
      offerPrice: offer.offerPrice,
      validity: offer.validity,
      division: offer.division,
      commission: offer.commission ?? Math.max(0, offer.regularPrice - offer.offerPrice),
      tag: offer.tag || '',
      active: offer.active,
    });
    setShowOfferModal(true);
  };

  const handleSaveOffer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerForm.title.trim()) return;

    const payload: Omit<DriveOffer, 'id'> = {
      operator: offerForm.operator,
      title: offerForm.title.trim(),
      category: offerForm.category,
      description: offerForm.description.trim(),
      regularPrice: Number(offerForm.regularPrice) || 0,
      offerPrice: Number(offerForm.offerPrice) || 0,
      validity: offerForm.validity.trim() || '৩০ দিন',
      division: offerForm.division.trim() || 'সারাদেশে চলবে',
      commission: Math.max(0, (Number(offerForm.regularPrice) || 0) - (Number(offerForm.offerPrice) || 0)),
      tag: offerForm.tag.trim(),
      active: offerForm.active,
      ...(offerModalMode === 'create' ? { createdAt: new Date().toISOString() } : {}),
    };

    if (offerModalMode === 'create') {
      onAddOffer(payload);
    } else if (editingOfferId) {
      onUpdateOffer(editingOfferId, payload);
    }
    setShowOfferModal(false);
  };

  // Field helpers for Service Builder
  const handleAddField = () => {
    const newFieldId = `field_${Date.now()}`;
    setServiceForm((prev) => ({
      ...prev,
      fields: [
        ...prev.fields,
        {
          id: newFieldId,
          label: 'নতুন তথ্যের নাম',
          placeholder: 'এখানে লিখুন...',
          required: true,
          type: 'text',
        },
      ],
    }));
  };

  const handleAddOptionalFileField = () => {
    const newFieldId = `doc_${Date.now()}`;
    setServiceForm((prev) => ({
      ...prev,
      fields: [
        ...prev.fields,
        {
          id: newFieldId,
          label: 'সংযুক্ত ডকুমেন্ট / ছবি',
          placeholder: 'ফাইল না দিলেও অর্ডার করতে পারবেন',
          required: false,
          type: 'file',
        },
      ],
    }));
  };

  const handleRemoveField = (index: number) => {
    setServiceForm((prev) => ({
      ...prev,
      fields: prev.fields.filter((_, i) => i !== index),
    }));
  };

  const handleFieldPropChange = (
    index: number,
    key: keyof CustomServiceField,
    val: any
  ) => {
    setServiceForm((prev) => ({
      ...prev,
      fields: prev.fields.map((f, i) => (i === index ? { ...f, [key]: val } : f)),
    }));
  };

  // Filtered NID orders
  const filteredNidOrders = nidOrders.filter((order) => {
    if (nidStatusFilter !== 'all' && order.status !== nidStatusFilter) return false;
    if (nidSearchQuery.trim()) {
      const q = nidSearchQuery.toLowerCase();
      return (
        order.nidNumber.includes(q) ||
        order.trxId.toLowerCase().includes(q) ||
        order.userName.toLowerCase().includes(q) ||
        (order.name && order.name.toLowerCase().includes(q)) ||
        (order.upazila && order.upazila.toLowerCase().includes(q)) ||
        (order.district && order.district.toLowerCase().includes(q))
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      
      {/* Admin Header */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-md border border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold tracking-tight">এডমিন কন্ট্রোল প্যানেল</h2>
                <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-md font-semibold">
                  SUPER ADMIN
                </span>
              </div>
              <p className="text-xs text-slate-400">
                নতুন সেবা যুক্ত/বন্ধকরণ, পিডিএফ আপলোড ও ডেলিভারি এবং ওয়ালেট নিয়ন্ত্রণ
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">

            <button
              onClick={() => {
                if (!ntfyTopic.trim()) {
                  const generated = generateSecretNtfyTopic();
                  setNtfyTopic(generated);
                  setNtfyEnabled(true);
                  onUpdateNotificationSettings({
                    ntfyEnabled: true,
                    ntfyTopic: generated,
                  });
                }
                setAdminTab('notifications');
              }}
              className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center gap-1.5 transition-colors shadow-xs"
              title="ফোনে ntfy ও টেলিগ্রাম অ্যালার্ট সেটআপ করুন"
            >
              <BellRing className="w-4 h-4" />
              <span>ফোনে অ্যালার্ট (ntfy)</span>
            </button>
            <button
              onClick={handleOpenCreateService}
              className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center gap-1.5 transition-colors shadow-xs"
              title="নতুন ডিজিটাল সেবা যোগ করুন"
            >
              <Plus className="w-4 h-4" />
              <span>+ নতুন সেবা তৈরি</span>
            </button>
            <button
              onClick={onBackToUserView}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <Users className="w-3.5 h-3.5" />
              <span>গ্রাহক মোড</span>
            </button>
            <button
              onClick={onLogout}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-600/90 hover:bg-rose-600 text-white flex items-center gap-1.5 transition-colors shadow-xs"
              title="এডমিন প্যানেল থেকে লগআউট করুন"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>লগআউট</span>
            </button>
          </div>
        </div>

        {/* Real-Time Digital Clock & Date */}
        <LiveClockWidget variant="admin" />

        {/* 4 Key Performance Metric Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-5 pt-5 border-t border-slate-800">
          <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700/80">
            <span className="text-[11px] text-slate-400 font-medium">পেন্ডিং এনআইডি ও পিডিএফ</span>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-lg font-bold font-mono-nums text-amber-400">
                {pendingNidOrders.length} টি
              </span>
              <span className="text-xs font-mono-nums text-slate-300">
                {formatTaka(pendingNidOrdersTotal)}
              </span>
            </div>
          </div>

          <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700/80">
            <span className="text-[11px] text-slate-400 font-medium">ডিজিটাল সেবা তালিকা</span>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-lg font-bold font-mono-nums text-emerald-400">
                {digitalServices.length} টি
              </span>
              <span className="text-xs text-slate-400">
                {digitalServices.filter((s) => s.active).length} টি চালু
              </span>
            </div>
          </div>

          <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700/80">
            <span className="text-[11px] text-slate-400 font-medium">পেন্ডিং ড্রাইভ অর্ডার</span>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-lg font-bold font-mono-nums text-sky-400">
                {pendingDriveOrders.length} টি
              </span>
              <span className="text-xs text-slate-400">{offers.length} টি অফার</span>
            </div>
          </div>

          <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700/80">
            <span className="text-[11px] text-slate-400 font-medium">গ্রাহক মোট ওয়ালেট</span>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-lg font-bold font-mono-nums text-indigo-300">
                {formatTaka(totalUserBalance)}
              </span>
              <span className="text-xs text-slate-400">{users.length} গ্রাহক</span>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Alert Setup Banner if neither ntfy nor Telegram is configured yet */}
      {!(settings.notifications.ntfyEnabled && settings.notifications.ntfyTopic) &&
        !(settings.notifications.telegramEnabled && settings.notifications.telegramBotToken) &&
        adminTab !== 'notifications' && (
          <div className="bg-emerald-50 border-2 border-emerald-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <BellRing className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-xs sm:text-sm text-emerald-950">
                  ntfy অ্যাপ ইন্সটল করেছেন? ১ ক্লিকেই ফোনে অর্ডার অ্যালার্ট চালু করুন!
                </h3>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  টপিক নাম তৈরি করে ntfy অ্যাপে যুক্ত করলেই সাইট বন্ধ থাকলেও হোয়াটসঅ্যাপের মতো নোটিফিকেশন পাবেন।
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const topicToUse = ntfyTopic.trim() || generateSecretNtfyTopic();
                setNtfyTopic(topicToUse);
                setNtfyEnabled(true);
                onUpdateNotificationSettings({
                  ntfyEnabled: true,
                  ntfyTopic: topicToUse,
                });
                setAdminTab('notifications');
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs whitespace-nowrap shadow-xs"
            >
              টপিক নাম দেখুন ও চালু করুন →
            </button>
          </div>
        )}

      {/* Global Order Search Bar (TrxID, Customer Phone, or Customer Name) */}
      <AdminGlobalSearchBar
        nidOrders={nidOrders}
        rechargeRequests={rechargeRequests}
        addMoneyRequests={addMoneyRequests}
        onNavigateToOrder={(tab, trxQuery) => {
          setAdminTab(tab);
          if (tab === 'nid-orders' && trxQuery) {
            setNidStatusFilter('all');
            setNidSearchQuery(trxQuery);
          }
        }}
        onCompleteRecharge={onCompleteRecharge}
        onApproveAddMoney={onApproveAddMoney}
      />

      {/* Admin Tab Switcher */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200/80 p-1.5 flex gap-1 overflow-x-auto scrollbar-none">
        
        {/* 1. NID & PDF Delivery Orders */}
        <button
          onClick={() => setAdminTab('nid-orders')}
          className={`flex-1 min-w-[170px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            adminTab === 'nid-orders'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <FileText className="w-4 h-4 text-amber-300" />
          <span>NID অর্ডার ও PDF আপলোড</span>
          {pendingNidOrders.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 font-extrabold text-[10px]">
              {pendingNidOrders.length}
            </span>
          )}
        </button>

        {/* 1.5 Notifications & Phone Alerts (Moved right to #2 so it's immediately visible on mobile!) */}
        <button
          onClick={() => setAdminTab('notifications')}
          className={`flex-1 min-w-[155px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            adminTab === 'notifications'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100'
          }`}
        >
          <BellRing className="w-4 h-4" />
          <span>নোটিফিকেশন ও অ্যালার্ট</span>
          {unreadNotificationsCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white font-extrabold text-[10px] animate-pulse font-mono-nums">
              {unreadNotificationsCount}
            </span>
          )}
        </button>

        {/* 2. Services Builder (NEW) */}
        <button
          onClick={() => setAdminTab('services-builder')}
          className={`flex-1 min-w-[160px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            adminTab === 'services-builder'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Sliders className="w-4 h-4 text-emerald-300" />
          <span>ডিজিটাল সেবা নিয়ন্ত্রণ ({digitalServices.length})</span>
        </button>

        {/* 3. Drive Orders */}
        <button
          onClick={() => setAdminTab('drive-orders')}
          className={`flex-1 min-w-[140px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            adminTab === 'drive-orders'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Zap className="w-4 h-4 text-amber-300" />
          <span>ড্রাইভ অর্ডার ({pendingDriveOrders.length})</span>
        </button>

        {/* 4. Drive Offers */}
        <button
          onClick={() => setAdminTab('offers')}
          className={`flex-1 min-w-[130px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            adminTab === 'offers'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Tag className="w-4 h-4" />
          <span>অফার প্রকাশ ({offers.length})</span>
        </button>

        {/* 5. Add Money */}
        <button
          onClick={() => setAdminTab('add-money')}
          className={`flex-1 min-w-[130px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            adminTab === 'add-money'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Wallet className="w-4 h-4" />
          <span>অ্যাড মানি ({pendingAddMoney.length})</span>
        </button>

        {/* 5.5 Recharges */}
        <button
          onClick={() => setAdminTab('recharges')}
          className={`flex-1 min-w-[130px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            adminTab === 'recharges'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Smartphone className="w-4 h-4" />
          <span>রিচার্জ ({rechargeRequests.filter((r) => r.type === 'recharge' && r.status === 'pending').length})</span>
        </button>

        {/* 6. Users */}
        <button
          onClick={() => setAdminTab('users')}
          className={`flex-1 min-w-[110px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            adminTab === 'users'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>গ্রাহক</span>
        </button>

        {/* 7. Send Notice Popup */}
        <button
          onClick={() => setAdminTab('notice-broadcast')}
          className={`flex-1 min-w-[130px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            adminTab === 'notice-broadcast'
              ? 'bg-amber-500 text-slate-950 shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Megaphone className="w-4 h-4" />
          <span>নোটিশ পাঠান</span>
        </button>

        {/* 8. Settings */}
        <button
          onClick={() => setAdminTab('settings')}
          className={`flex-1 min-w-[100px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            adminTab === 'settings'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Settings className="w-4 h-4" />
          <span>সেটিংস</span>
        </button>
      </div>

      {/* TAB 1: NID & DIGITAL SERVICE ORDERS (PDF UPLOAD & COMPLETION) */}
      {adminTab === 'nid-orders' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5 md:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 mb-4 border-b border-slate-100 gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-slate-900">
                  এনআইডি ও ডিজিটাল সেবা অর্ডার (PDF আপলোড ও ডেলিভারি)
                </h3>
                <span className="text-xs px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 font-bold border border-amber-200">
                  {pendingNidOrders.length} টি পেন্ডিং
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                গ্রাহকদের আবেদনের তথ্য দেখে সার্ভার থেকে প্রস্তুতকৃত <b>PDF ফাইল আপলোড করে</b> সফল করুন।
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={nidSearchQuery}
                  onChange={(e) => setNidSearchQuery(e.target.value)}
                  placeholder="NID, নাম বা TrxID খুঁজুন..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs outline-none focus:border-indigo-600 w-48"
                />
              </div>

              <select
                value={nidStatusFilter}
                onChange={(e) => setNidStatusFilter(e.target.value as any)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 outline-none"
              >
                <option value="all">সকল অর্ডার</option>
                <option value="pending">পেন্ডিং ({pendingNidOrders.length})</option>
                <option value="completed">ডেলিভারি সম্পন্ন</option>
                <option value="rejected">বাতিল ও রিফান্ডেড</option>
              </select>
            </div>
          </div>

          {filteredNidOrders.length === 0 ? (
            <div className="py-12 text-center text-slate-500">
              <p className="text-sm">কোন অর্ডার পাওয়া যায়নি।</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="p-3">সেবার ধরণ</th>
                    <th className="p-3">গ্রাহকের প্রদত্ত তথ্য (Data)</th>
                    <th className="p-3">গ্রাহক</th>
                    <th className="p-3">ফি</th>
                    <th className="p-3">TrxID ও সময়</th>
                    <th className="p-3">পিডিএফ ডেলিভারি স্ট্যাটাস</th>
                    <th className="p-3 text-right">এডমিন ম্যানুয়াল অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredNidOrders.map((order) => {
                    const isPending = order.status === 'pending';
                    const isCompleted = order.status === 'completed';
                    const isRejected = order.status === 'rejected';
                    const { orderedFields, usedStandardKeys } = getOrderedOrderFields(
                      order,
                      digitalServices
                    );
                    const fullCopyKey = `all-${order.id}`;
                    const fullCopyText = buildOrderCopyText(
                      order,
                      orderedFields,
                      usedStandardKeys
                    );
                    const hasStandardTopData =
                      (order.nidNumber &&
                        order.nidNumber !== 'N/A' &&
                        !usedStandardKeys.has('nidNumber')) ||
                      (order.name && !usedStandardKeys.has('name')) ||
                      (order.dateOfBirth &&
                        order.dateOfBirth !== 'N/A' &&
                        !usedStandardKeys.has('dateOfBirth')) ||
                      (order.district &&
                        !usedStandardKeys.has('district') &&
                        !usedStandardKeys.has('upazila'));

                    return (
                      <tr key={order.id} className="hover:bg-slate-50/80 transition-colors">
                        
                        <td className="p-3 align-top min-w-[145px] max-w-[190px]">
                          <span className="font-bold px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 inline-block leading-snug break-words">
                            {order.serviceTitle}
                          </span>
                        </td>

                        <td className="p-3 align-top min-w-[270px] max-w-[400px]">
                          <div className="space-y-1.5">
                            {(hasStandardTopData || orderedFields.length > 0) && (
                              <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100">
                                <span className="text-[10px] font-bold text-slate-500">
                                  সিরিয়াল অনুযায়ী তথ্য ({orderedFields.length > 0 ? `${orderedFields.length} টি` : 'সারাংশ'})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => copyToClipboard(fullCopyText, fullCopyKey)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10px] font-bold transition-colors shrink-0"
                                  title="সব তথ্য সিরিয়ালসহ কপি করুন"
                                >
                                  {copiedText === fullCopyKey ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-600" />
                                      <span className="text-emerald-700">কপি হয়েছে</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>সব কপি</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            )}

                            {order.nidNumber &&
                              order.nidNumber !== 'N/A' &&
                              !usedStandardKeys.has('nidNumber') && (
                                <div className="flex items-center justify-between gap-1.5 font-mono-nums font-bold text-slate-900 text-sm">
                                  <span className="break-words">NID: {order.nidNumber}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      copyToClipboard(order.nidNumber, `${order.id}-nid`)
                                    }
                                    className="p-1 hover:bg-slate-200 rounded text-slate-400 hover:text-slate-800 shrink-0"
                                    title="কপি করুন"
                                  >
                                    {copiedText === `${order.id}-nid` ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              )}

                            {order.name && !usedStandardKeys.has('name') && (
                              <div className="flex items-center justify-between gap-1 text-slate-700 font-semibold">
                                <span className="break-words">নাম: {order.name}</span>
                                <button
                                  type="button"
                                  onClick={() => copyToClipboard(order.name!, `${order.id}-name`)}
                                  className="p-0.5 hover:bg-slate-200 rounded text-slate-400 shrink-0"
                                  title="নাম কপি করুন"
                                >
                                  {copiedText === `${order.id}-name` ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                            )}

                            {order.dateOfBirth &&
                              order.dateOfBirth !== 'N/A' &&
                              !usedStandardKeys.has('dateOfBirth') && (
                                <div className="text-slate-600 font-mono-nums">
                                  জন্ম তারিখ: <b>{order.dateOfBirth}</b>
                                </div>
                              )}

                            {order.district &&
                              !usedStandardKeys.has('district') &&
                              !usedStandardKeys.has('upazila') && (
                                <div className="text-slate-500 text-[11px] break-words">
                                  এলাকা: <b>{order.upazila}</b>, <b>{order.district}</b>
                                </div>
                              )}

                            {/* Serial-ordered custom formData fields with real labels */}
                            {orderedFields.length > 0 && (
                              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200/80 bg-white overflow-hidden">
                                {orderedFields.map((field) => {
                                  const fieldCopyKey = `${order.id}-${field.key}`;
                                  const isFileField = field.type === 'file';
                                  return (
                                    <div
                                      key={field.key}
                                      className="flex items-start justify-between gap-2 px-2 py-1.5 text-[11px] hover:bg-slate-50/90"
                                    >
                                      <div className="min-w-0 flex-1 leading-snug break-words">
                                        {field.serial !== undefined && (
                                          <span className="inline-flex items-center justify-center font-mono-nums font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 rounded px-1 mr-1.5 text-[10px]">
                                            {field.serial}
                                          </span>
                                        )}
                                        <span className="text-slate-600 font-medium">
                                          {field.label}:
                                        </span>{' '}
                                        <b className="text-slate-900">
                                          {isFileField && (
                                            <Paperclip className="w-3 h-3 inline mr-0.5 text-indigo-500 -mt-0.5" />
                                          )}
                                          {field.value}
                                        </b>
                                        {field.isOptional && (
                                          <span className="ml-1 text-[9px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1 py-0.5">
                                            ঐচ্ছিক
                                          </span>
                                        )}
                                      </div>
                                      {!isFileField && (
                                        <button
                                          type="button"
                                          onClick={() => copyToClipboard(field.value, fieldCopyKey)}
                                          className="p-1 hover:bg-indigo-50 rounded text-slate-400 hover:text-indigo-700 shrink-0"
                                          title={`"${field.label}" কপি করুন`}
                                        >
                                          {copiedText === fieldCopyKey ? (
                                            <Check className="w-3 h-3 text-emerald-600" />
                                          ) : (
                                            <Copy className="w-3 h-3" />
                                          )}
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* Customer Uploaded Files */}
                            {order.customerFiles && order.customerFiles.length > 0 && (
                              <div className="pt-1.5 mt-1 border-t border-slate-100 space-y-1">
                                <span className="text-[10px] font-bold text-indigo-700 block">
                                  গ্রাহকের আপলোড করা ফাইল ({order.customerFiles.length} টি):
                                </span>
                                <div className="flex flex-wrap gap-1">
                                  {order.customerFiles.map((cf) => (
                                    <button
                                      key={cf.id}
                                      type="button"
                                      onClick={() =>
                                        void downloadOrderFile({
                                          fileId: cf.fileId || cf.id,
                                          fileName: cf.fileName,
                                          dataUrl: cf.dataUrl,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10px] font-bold transition-colors"
                                      title="কাস্টমারের ফাইল ডাউনলোড/দেখুন"
                                    >
                                      <Paperclip className="w-3 h-3 shrink-0" />
                                      <span className="max-w-[160px] truncate">{cf.fileName}</span>
                                      <Download className="w-3 h-3 shrink-0" />
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="p-3">
                          <div className="font-semibold text-slate-900">{order.userName}</div>
                          <div className="font-mono-nums text-[11px] text-slate-400">{order.userPhone}</div>
                        </td>

                        <td className="p-3 font-mono-nums font-bold text-slate-900 text-sm">
                          {formatTaka(order.fee)}
                        </td>

                        <td className="p-3">
                          <div className="font-mono-nums font-bold text-indigo-700">{order.trxId}</div>
                          <div className="text-slate-500 text-[11px] mt-0.5">
                            অর্ডার: {formatDateTime(order.timestamp)}
                          </div>
                          {order.completedAt && (isCompleted || isRejected) && (
                            <div
                              className={`text-[11px] mt-0.5 font-semibold ${
                                isRejected ? 'text-rose-600' : 'text-emerald-700'
                              }`}
                            >
                              {isRejected ? 'বাতিল:' : 'ডেলিভারি:'} {formatDateTime(order.completedAt)}
                            </div>
                          )}
                        </td>

                        <td className="p-3">
                          {isPending && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                              <Clock className="w-3 h-3" />
                              পেন্ডিং (ফাইল প্রয়োজন)
                            </span>
                          )}
                          {isCompleted && (
                            <div>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 className="w-3 h-3" />
                                ডেলিভারি সম্পন্ন
                              </span>
                              {order.pdfFileName && (
                                <div className="text-[10px] text-slate-500 font-mono-nums mt-0.5">
                                  {order.pdfFileName}
                                </div>
                              )}
                            </div>
                          )}
                          {isRejected && (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                                <XCircle className="w-3 h-3" />
                                বাতিল ও রিফান্ডেড
                              </span>
                              {(order.adminRemarks || order.deliveryNote) && (
                                <div className="text-[10px] text-rose-700 max-w-[200px] leading-snug">
                                  কারণ: {order.adminRemarks || order.deliveryNote}
                                </div>
                              )}
                              {order.pdfFileName && (
                                <div className="text-[10px] text-slate-500 font-mono-nums">
                                  {order.pdfFileName}
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="p-3 text-right">
                          {isPending ? (
                            <div className="flex items-center justify-end gap-1.5">
                              {/* Open File/PDF Delivery Modal */}
                              <button
                                onClick={() => {
                                  setDeliveringNidOrder(order);
                                  setDeliveryNoteInput(
                                    `আপনার ${order.serviceTitle} প্রস্তুত। ডাউনলোড করে নিন।`
                                  );
                                  setUploadedPdfDataUrl(null);
                                  setUploadedPdfFileName(null);
                                  setUploadedPdfFileSize(null);
                                  setUploadFileError(null);
                                }}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs transition-colors flex items-center gap-1 shadow-2xs"
                                title="ফাইল বা PDF আপলোড করে সফল করুন"
                              >
                                <UploadCloud className="w-3.5 h-3.5" />
                                <span>ফাইল আপলোড ও সফল</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => openRejectModal({ kind: 'nid', order })}
                                className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg text-xs border border-rose-200 transition-colors flex items-center gap-1"
                                title="কারণ ও PDF সহ অর্ডার বাতিল ও রিফান্ড করুন"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>বাতিল / রিফান্ড</span>
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-end gap-1.5">
                              {(order.pdfDataUrl || order.pdfFileId) && (
                                <button
                                  onClick={() =>
                                    void downloadOrderFile({
                                      fileId: order.pdfFileId || `delivery_${order.id}`,
                                      fileName: order.pdfFileName || `${order.serviceTitle}.pdf`,
                                      dataUrl: order.pdfDataUrl,
                                    })
                                  }
                                  className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg border border-emerald-200"
                                  title="আপলোডকৃত ফাইল দেখুন/ডাউনলোড করুন"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {isCompleted && (
                                <button
                                  onClick={() => {
                                    setDeliveringNidOrder(order);
                                    setDeliveryNoteInput(
                                      order.deliveryNote || `আপনার ${order.serviceTitle} প্রস্তুত। ডাউনলোড করে নিন।`
                                    );
                                    setUploadedPdfDataUrl(order.pdfDataUrl || null);
                                    setUploadedPdfFileName(order.pdfFileName || null);
                                    setUploadedPdfFileSize(order.pdfFileSize || null);
                                    setUploadFileError(null);
                                  }}
                                  className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-lg text-[11px] border border-indigo-200 flex items-center gap-1"
                                  title="ডেলিভারি ফাইল আপলোড বা পরিবর্তন করুন"
                                >
                                  <UploadCloud className="w-3 h-3" />
                                  <span>{order.pdfDataUrl || order.pdfFileId ? 'ফাইল বদলান' : 'ফাইল আপলোড'}</span>
                                </button>
                              )}
                              {isRejected && (
                                <button
                                  type="button"
                                  onClick={() => openRejectModal({ kind: 'nid', order })}
                                  className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg text-[11px] border border-rose-200 flex items-center gap-1"
                                  title="বাতিলের কারণ বা PDF পরিবর্তন/যোগ করুন"
                                >
                                  <UploadCloud className="w-3 h-3" />
                                  <span>{order.pdfDataUrl || order.pdfFileId ? 'কারণ/ফাইল বদলান' : 'কারণ ও PDF দিন'}</span>
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DIGITAL SERVICES BUILDER (CREATE, TOGGLE ON/OFF, EDIT, DELETE) */}
      {adminTab === 'services-builder' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5 md:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 mb-5 border-b border-slate-100 gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-slate-900">
                  ডিজিটাল সেবা নিয়ন্ত্রণ ও নতুন সেবা বিল্ডার
                </h3>
                <span className="text-xs px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-bold border border-indigo-200">
                  মোট {digitalServices.length} টি সেবা
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                এখানে ইচ্ছামতো নতুন যে কোনো ডিজিটাল সেবা যুক্ত করতে পারবেন এবং যে কোনো সময় অন/অফ করতে পারবেন।
              </p>
            </div>

            <button
              onClick={handleOpenCreateService}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>+ নতুন ডিজিটাল সেবা যোগ করুন</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {digitalServices.map((service) => (
              <div
                key={service.id}
                className={`p-4 rounded-xl border transition-all flex flex-col justify-between ${
                  service.active
                    ? 'border-slate-200 bg-white shadow-2xs hover:border-indigo-400'
                    : 'border-slate-200 bg-slate-50 opacity-60'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-mono-nums font-extrabold text-sm text-indigo-700">
                      চার্জ: {formatTaka(service.fee)}
                    </span>

                    {/* Active / Inactive switch (অন বা অফ করার অপশন) */}
                    <button
                      onClick={() =>
                        onUpdateDigitalService(service.id, { active: !service.active })
                      }
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-md transition-colors ${
                        service.active
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                      title="কাস্টমারদের জন্য চালু বা বন্ধ করুন"
                    >
                      {service.active ? 'চালু (Active)' : 'বন্ধ (Off)'}
                    </button>
                  </div>

                  <h4 className="font-bold text-sm text-slate-900 mb-1">{service.title}</h4>
                  <p className="text-[11px] text-slate-500 mb-3 leading-relaxed">
                    {service.description}
                  </p>

                  <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/80 mb-3 text-[11px] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700">
                        ফর্ম ফিল্ডসমূহ ({service.fields.length} টি):
                      </span>
                      {service.fields.some((f) => !f.required) && (
                        <span className="text-[10px] font-bold text-emerald-700">
                          {service.fields.filter((f) => !f.required).length}টি ঐচ্ছিক
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {service.fields.map((f) => (
                        <span
                          key={f.id}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] ${
                            f.required
                              ? 'bg-white text-slate-700 border-slate-200'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold'
                          }`}
                        >
                          <span>{f.label}</span>
                          {f.required ? (
                            <span className="text-rose-500 font-bold">*</span>
                          ) : (
                            <span className="text-[9px] text-emerald-700">(ঐচ্ছিক)</span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-[10px] text-slate-400">
                    {service.active ? 'কাস্টমারদের দৃশ্যমান' : 'কাস্টমারদের জন্য লুকানো'}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleOpenEditService(service)}
                      className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                      title="সেবা এডিট করুন"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    {!service.isSystemDefault && (
                      <button
                        onClick={() => onDeleteDigitalService(service.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                        title="সেবা মুছে ফেলুন"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: DRIVE ORDERS */}
      {adminTab === 'drive-orders' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5 md:p-6">
          <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-100">
            <div>
              <h3 className="font-bold text-base text-slate-900">ড্রাইভ অফার অর্ডার প্রসেসিং</h3>
              <p className="text-xs text-slate-500">সিমে ড্রাইভ পুশ করে সফল করুন</p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-amber-50 text-amber-700">
              {pendingDriveOrders.length} টি পেন্ডিং
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="p-3">অপারেটর</th>
                  <th className="p-3">প্যাকেজ</th>
                  <th className="p-3">প্রাপক নাম্বার</th>
                  <th className="p-3">গ্রাহক</th>
                  <th className="p-3">মূল্য</th>
                  <th className="p-3">স্ট্যাটাস</th>
                  <th className="p-3 text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {driveOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/80">
                    <td className="p-3 font-bold">{order.operator}</td>
                    <td className="p-3 font-semibold">{order.offerTitle}</td>
                    <td className="p-3 font-mono-nums font-bold">{order.targetPhone}</td>
                    <td className="p-3">{order.userName}</td>
                    <td className="p-3 font-bold">{formatTaka(order.amount)}</td>
                    <td className="p-3">
                      <div>
                        {order.status === 'pending' && <span className="text-amber-600 font-bold">পেন্ডিং</span>}
                        {order.status === 'completed' && <span className="text-emerald-600 font-bold">সফল</span>}
                        {order.status === 'rejected' && (
                          <div>
                            <span className="text-rose-600 font-bold">বাতিল</span>
                            {order.note && (
                              <div className="text-[10px] text-rose-700 max-w-[180px] leading-snug">
                                {order.note}
                              </div>
                            )}
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          অর্ডার: {formatDateTime(order.timestamp)}
                        </div>
                        {order.completedAt && order.status !== 'pending' && (
                          <div
                            className={`text-[10px] font-semibold mt-0.5 ${
                              order.status === 'rejected' ? 'text-rose-600' : 'text-emerald-700'
                            }`}
                          >
                            {order.status === 'rejected' ? 'বাতিল:' : 'ডেলিভারি:'}{' '}
                            {formatDateTime(order.completedAt)}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="p-3 text-right">
                      {order.status === 'pending' ? (
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => onCompleteRecharge(order.id)}
                            className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg text-xs font-bold"
                          >
                            সফল
                          </button>
                          <button
                            type="button"
                            onClick={() => openRejectModal({ kind: 'recharge', req: order })}
                            className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold"
                          >
                            বাতিল / রিফান্ড
                          </button>
                        </div>
                      ) : order.status === 'rejected' ? (
                        <div className="flex items-center justify-end gap-1.5">
                          {(order.pdfDataUrl || order.pdfFileId) && (
                            <button
                              type="button"
                              onClick={() =>
                                void downloadOrderFile({
                                  fileId: order.pdfFileId || `reject_rc_${order.id}`,
                                  fileName: order.pdfFileName || `${order.trxId}.pdf`,
                                  dataUrl: order.pdfDataUrl,
                                })
                              }
                              className="p-1.5 bg-rose-50 text-rose-700 rounded-lg border border-rose-200"
                              title="সংযুক্ত ফাইল ডাউনলোড করুন"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openRejectModal({ kind: 'recharge', req: order })}
                            className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg text-[11px] border border-rose-200"
                          >
                            কারণ/ফাইল
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-400">সম্পন্ন</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: OFFERS */}
      {adminTab === 'offers' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5 md:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 mb-4 border-b border-slate-100 gap-3">
            <div>
              <h3 className="font-bold text-base text-slate-900">ডিসকাউন্ট ড্রাইভ অফার তালিকা</h3>
              <p className="text-xs text-slate-500">নতুন ড্রাইভ অফার যোগ করুন, দাম এডিট করুন অথবা চালু/বন্ধ রাখুন</p>
            </div>
            <button
              type="button"
              onClick={handleOpenCreateOffer}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              <span>+ নতুন অফার যোগ করুন</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {offers.map((o) => (
              <div
                key={o.id}
                className={`p-4 rounded-xl border text-xs flex flex-col justify-between transition-all ${
                  o.active ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-70'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-extrabold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                        {o.operator}
                      </span>
                      {o.tag && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                          {o.tag}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdateOffer(o.id, { active: !o.active })}
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                        o.active
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {o.active ? 'চালু' : 'বন্ধ'}
                    </button>
                  </div>

                  <p className="font-bold text-sm text-slate-900 mb-1">{o.title}</p>
                  {o.description && (
                    <p className="text-[11px] text-slate-500 mb-2 line-clamp-2">{o.description}</p>
                  )}

                  <div className="flex items-baseline gap-2 mb-2">
                    <span className="text-base font-extrabold font-mono-nums text-emerald-600">
                      {formatTaka(o.offerPrice)}
                    </span>
                    <span className="text-[11px] line-through text-slate-400 font-mono-nums">
                      {formatTaka(o.regularPrice)}
                    </span>
                    <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded">
                      ছাড় ৳{Math.max(0, o.regularPrice - o.offerPrice)}
                    </span>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-slate-500 text-[11px]">
                    {o.validity} · {o.division}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleOpenEditOffer(o)}
                      className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg"
                      title="অফার এডিট করুন"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteOffer(o.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                      title="অফার মুছুন"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: ADD MONEY */}
      {adminTab === 'add-money' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5 md:p-6">
          <h3 className="font-bold text-base text-slate-900 mb-4">পেন্ডিং অ্যাড মানি রিকোয়েস্ট</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="p-3">মেথড</th>
                  <th className="p-3">গ্রাহক</th>
                  <th className="p-3">প্রেরক নাম্বার</th>
                  <th className="p-3">পরিমাণ</th>
                  <th className="p-3">TrxID</th>
                  <th className="p-3 text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {addMoneyRequests.map((req) => (
                  <tr key={req.id}>
                    <td className="p-3 font-bold">{req.method}</td>
                    <td className="p-3">{req.userName}</td>
                    <td className="p-3 font-mono-nums font-bold">{req.senderNumber}</td>
                    <td className="p-3 font-bold">{formatTaka(req.amount)}</td>
                    <td className="p-3">
                      <div className="font-mono-nums font-bold text-indigo-700">{req.trxId}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        রিকোয়েস্ট: {formatDateTime(req.timestamp)}
                      </div>
                      {req.completedAt && req.status !== 'pending' && (
                        <div
                          className={`text-[10px] font-semibold mt-0.5 ${
                            req.status === 'rejected' ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {req.status === 'rejected' ? 'বাতিল:' : 'অনুমোদন:'}{' '}
                          {formatDateTime(req.completedAt)}
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      {req.status === 'pending' ? (
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => onApproveAddMoney(req.id)}
                            className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg font-bold"
                          >
                            অনুমোদন
                          </button>
                          <button
                            type="button"
                            onClick={() => openRejectModal({ kind: 'add_money', req })}
                            className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg font-bold"
                          >
                            বাতিল
                          </button>
                        </div>
                      ) : req.status === 'rejected' ? (
                        <div className="flex items-center justify-end gap-1.5">
                          {(req.pdfDataUrl || req.pdfFileId) && (
                            <button
                              type="button"
                              onClick={() =>
                                void downloadOrderFile({
                                  fileId: req.pdfFileId || `reject_am_${req.id}`,
                                  fileName: req.pdfFileName || `${req.trxId}.pdf`,
                                  dataUrl: req.pdfDataUrl,
                                })
                              }
                              className="p-1.5 bg-rose-50 text-rose-700 rounded-lg border border-rose-200"
                              title="সংযুক্ত ফাইল ডাউনলোড করুন"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openRejectModal({ kind: 'add_money', req })}
                            className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg text-[11px] border border-rose-200"
                          >
                            কারণ/ফাইল
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-400">সম্পন্ন</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: RECHARGES */}
      {adminTab === 'recharges' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5 md:p-6">
          <h3 className="font-bold text-base text-slate-900 mb-4">ফ্লেক্সিলোড রিকোয়েস্ট</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b">
                  <th className="p-3">অপারেটর</th>
                  <th className="p-3">নাম্বার</th>
                  <th className="p-3">পরিমাণ</th>
                  <th className="p-3">স্ট্যাটাস</th>
                  <th className="p-3 text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody>
                {rechargeRequests.filter((r) => r.type === 'recharge').map((r) => (
                  <tr key={r.id} className="border-b">
                    <td className="p-3 font-bold">{r.operator}</td>
                    <td className="p-3 font-mono-nums font-bold">{r.targetPhone}</td>
                    <td className="p-3 font-bold">{formatTaka(r.amount)}</td>
                    <td className="p-3">
                      <div>
                        {r.status === 'pending' && <span className="text-amber-600 font-bold">পেন্ডিং</span>}
                        {r.status === 'completed' && <span className="text-emerald-600 font-bold">সফল</span>}
                        {r.status === 'rejected' && (
                          <div>
                            <span className="text-rose-600 font-bold">বাতিল</span>
                            {r.note && (
                              <div className="text-[10px] text-rose-700 max-w-[180px] leading-snug">
                                {r.note}
                              </div>
                            )}
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          অর্ডার: {formatDateTime(r.timestamp)}
                        </div>
                        {r.completedAt && r.status !== 'pending' && (
                          <div
                            className={`text-[10px] font-semibold mt-0.5 ${
                              r.status === 'rejected' ? 'text-rose-600' : 'text-emerald-700'
                            }`}
                          >
                            {r.status === 'rejected' ? 'বাতিল:' : 'ডেলিভারি:'}{' '}
                            {formatDateTime(r.completedAt)}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="p-3 text-right">
                      {r.status === 'pending' ? (
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => onCompleteRecharge(r.id)}
                            className="px-2.5 py-1 bg-indigo-600 text-white rounded-lg font-bold"
                          >
                            সফল
                          </button>
                          <button
                            type="button"
                            onClick={() => openRejectModal({ kind: 'recharge', req: r })}
                            className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg font-bold"
                          >
                            বাতিল / রিফান্ড
                          </button>
                        </div>
                      ) : r.status === 'rejected' ? (
                        <div className="flex items-center justify-end gap-1.5">
                          {(r.pdfDataUrl || r.pdfFileId) && (
                            <button
                              type="button"
                              onClick={() =>
                                void downloadOrderFile({
                                  fileId: r.pdfFileId || `reject_rc_${r.id}`,
                                  fileName: r.pdfFileName || `${r.trxId}.pdf`,
                                  dataUrl: r.pdfDataUrl,
                                })
                              }
                              className="p-1.5 bg-rose-50 text-rose-700 rounded-lg border border-rose-200"
                              title="সংযুক্ত ফাইল ডাউনলোড করুন"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openRejectModal({ kind: 'recharge', req: r })}
                            className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg text-[11px] border border-rose-200"
                          >
                            কারণ/ফাইল
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-400">সম্পন্ন</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 7: USERS */}
      {adminTab === 'users' && (() => {
        const q = userSearchQuery.trim().toLowerCase();
        const phoneCounts = new Map<string, number>();
        for (const usr of users) {
          const norm = normalizeBdPhone(usr.phone);
          phoneCounts.set(norm, (phoneCounts.get(norm) || 0) + 1);
        }
        const duplicatePhoneCount = Array.from(phoneCounts.values()).filter((c) => c > 1).length;

        const filteredUsers = users.filter((u) => {
          if (userStatusFilter === 'active' && u.isBlocked) return false;
          if (userStatusFilter === 'blocked' && !u.isBlocked) return false;
          if (!q) return true;
          return (
            u.name.toLowerCase().includes(q) ||
            u.phone.toLowerCase().includes(q) ||
            (u.email || '').toLowerCase().includes(q)
          );
        });
        const blockedCount = users.filter((u) => u.isBlocked).length;

        return (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5 md:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-bold text-base text-slate-900">গ্রাহক তালিকা, পাসওয়ার্ড ও ওয়ালেট নিয়ন্ত্রণ</h3>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                    মোট {users.length} জন
                  </span>
                  {blockedCount > 0 && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                      ব্লকড: {blockedCount}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  গ্রাহক খুঁজুন, ব্যালেন্স সমন্বয় করুন, পাসওয়ার্ড রিসেট করুন বা ডুপ্লিকেট/অপ্রয়োজনীয় অ্যাকাউন্ট মুছে দিন
                </p>
              </div>
            </div>

            {duplicatePhoneCount > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">ডুপ্লিকেট নাম্বার শনাক্ত হয়েছে ({duplicatePhoneCount}টি নাম্বার):</span>{' '}
                  আগে একসাথে ডাবল ক্লিক বা ক্যাশের কারণে একই নাম্বারে একাধিক একাউন্ট তৈরি হয়েছিল (নতুন রেজিস্ট্রেশনে এটি স্থায়ীভাবে বন্ধ করা হয়েছে)। নিচে "ডুপ্লিকেট" চিহ্নিত ০ টাকা ব্যালেন্সের অতিরিক্ত অ্যাকাউন্টটি চাইলে মুছে ফেলতে পারেন।
                </div>
              </div>
            )}

            {/* Search & Status Filter Bar */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={userSearchQuery}
                  onChange={(e) => setUserSearchQuery(e.target.value)}
                  placeholder="গ্রাহকের নাম, মোবাইল নাম্বার বা ইমেইল দিয়ে খুঁজুন..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:border-indigo-500 outline-none text-xs"
                />
              </div>

              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl shrink-0">
                <button
                  type="button"
                  onClick={() => setUserStatusFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    userStatusFilter === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  সবাই ({users.length})
                </button>
                <button
                  type="button"
                  onClick={() => setUserStatusFilter('active')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    userStatusFilter === 'active' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  সক্রিয় ({users.length - blockedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setUserStatusFilter('blocked')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    userStatusFilter === 'blocked' ? 'bg-white text-rose-700 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  ব্লক করা ({blockedCount})
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="p-3 font-bold">নাম ও পরিচয়</th>
                    <th className="p-3 font-bold">মোবাইল</th>
                    <th className="p-3 font-bold">অবস্থা</th>
                    <th className="p-3 font-bold">ব্যালেন্স</th>
                    <th className="p-3 font-bold text-right">নিয়ন্ত্রণ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-400">
                        কোনো গ্রাহক পাওয়া যায়নি।
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const isPrimaryAdmin = u.role === 'admin' || u.phone === '01844868379';
                      const isDuplicatePhone = (phoneCounts.get(normalizeBdPhone(u.phone)) || 0) > 1;
                      return (
                        <tr
                          key={u.id}
                          className={`transition-colors ${
                            u.isBlocked ? 'bg-rose-50/40' : isDuplicatePhone ? 'bg-amber-50/40' : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <td className="p-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-900">{u.name}</span>
                              {isPrimaryAdmin && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold border border-amber-200">
                                  ADMIN
                                </span>
                              )}
                              {isDuplicatePhone && !isPrimaryAdmin && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold border border-amber-300">
                                  ডুপ্লিকেট
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-500 block">{u.email}</span>
                          </td>
                          <td className="p-3 font-mono-nums font-semibold text-slate-700">
                            {u.phone}
                          </td>
                          <td className="p-3">
                            {u.isBlocked ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                                <Ban className="w-3 h-3" />
                                <span>ব্লকড</span>
                              </span>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>সক্রিয়</span>
                                </span>
                                {!isPrimaryAdmin &&
                                  u.requiresFirstAddMoney &&
                                  !u.hasAddedMoney &&
                                  (u.balance || 0) <= 0 &&
                                  !addMoneyRequests.some((r) => r.userId === u.id && r.status === 'approved') && (
                                    <span
                                      title="নতুন অ্যাকাউন্ট — ২৪ ঘন্টার মধ্যে ৳১০০+ অ্যাড মানি না করলে অটো ডিলিট হবে"
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200"
                                    >
                                      <Clock className="w-3 h-3" />
                                      <span>রেড অ্যালার্ট</span>
                                    </span>
                                  )}
                              </div>
                            )}
                          </td>
                          <td className="p-3 font-bold font-mono-nums text-indigo-700">
                            {formatTaka(u.balance)}
                          </td>
                          <td className="p-3">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setAdjustingUser(u)}
                                className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold transition-colors"
                              >
                                ব্যালেন্স
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetPasswordUser(u);
                                  setNewCustomerPass('');
                                  setShowResetPass(false);
                                  setResetPassError(null);
                                }}
                                className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                                title="নতুন পাসওয়ার্ড সেট করে দিন"
                              >
                                <KeyRound className="w-3 h-3" />
                                <span>পাসওয়ার্ড</span>
                              </button>
                              {!isPrimaryAdmin && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onToggleBlockUser(u.id, !u.isBlocked)}
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 border transition-colors ${
                                      u.isBlocked
                                        ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                                        : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                                    }`}
                                  >
                                    <Ban className="w-3 h-3" />
                                    <span>{u.isBlocked ? 'আনব্লক' : 'ব্লক'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeletingUser(u)}
                                    className="px-2 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 border border-slate-200 bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 hover:border-rose-200 transition-colors"
                                    title="অ্যাকাউন্ট মুছে ফেলুন"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* TAB 8: SETTINGS */}
      {adminTab === 'settings' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5 md:p-6 space-y-5 text-xs">
          <div>
            <h3 className="font-bold text-base text-slate-900">সিস্টেম, পেমেন্ট নাম্বার ও নোটিফিকেশন সেটিংস</h3>
            <p className="text-slate-500 text-xs">বিকাশ, নগদ, রকেট, উপায় নাম্বার, অর্ডার অ্যালার্ট ও নোটিশ নিয়ন্ত্রণ করুন</p>
          </div>

          {/* Payment Numbers (bKash, Nagad, Rocket, Upay) */}
          <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-amber-200/80">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-amber-700" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900 text-xs sm:text-sm">
                      পেমেন্ট একাউন্ট নাম্বার পরিবর্তন (অ্যাড মানি)
                    </span>
                    {isPaymentNumbersDirty && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-200 text-amber-950">
                        সেভ করা বাকি
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-600 block">
                    কাস্টমাররা অ্যাড মানি পেইজে এই বিকাশ, নগদ, রকেট ও উপায় নাম্বার দেখতে পাবেন
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={isSavingPaymentNumbers}
                onClick={async () => {
                  const cleaned = {
                    bKash: paymentNumbers.bKash.trim().slice(0, 60),
                    Nagad: paymentNumbers.Nagad.trim().slice(0, 60),
                    Rocket: paymentNumbers.Rocket.trim().slice(0, 60),
                    Upay: paymentNumbers.Upay.trim().slice(0, 60),
                  };
                  setIsSavingPaymentNumbers(true);
                  setPaymentSaveFeedback(null);
                  const res = await onUpdateSettings({ paymentNumbers: cleaned });
                  setIsSavingPaymentNumbers(false);
                  if (res !== false) {
                    setPaymentNumbers(cleaned);
                    setIsPaymentNumbersDirty(false);
                    setSettingsSaved(true);
                    setPaymentSaveFeedback({
                      ok: true,
                      msg: 'নাম্বারগুলো ডাটাবেসে স্থায়ীভাবে সেভ হয়েছে! এখন সব গ্রাহক এগুলো দেখবে।',
                    });
                    setTimeout(() => setSettingsSaved(false), 3000);
                  } else {
                    setPaymentSaveFeedback({
                      ok: false,
                      msg: 'নাম্বার ডাটাবেসে সেভ হয়নি! ইন্টারনেট বা কোটা সমস্যা হতে পারে—আবার চেষ্টা করুন।',
                    });
                  }
                }}
                className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-bold rounded-xl flex items-center gap-1.5 shadow-2xs self-start sm:self-auto"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {isSavingPaymentNumbers
                    ? 'সেভ হচ্ছে...'
                    : settingsSaved
                    ? 'নাম্বার সেভ হয়েছে!'
                    : 'নাম্বার সেভ করুন'}
                </span>
              </button>
            </div>

            {paymentSaveFeedback && (
              <div
                className={`p-2.5 rounded-xl text-[11px] font-bold flex items-center gap-2 border ${
                  paymentSaveFeedback.ok
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}
              >
                {paymentSaveFeedback.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                )}
                <span>{paymentSaveFeedback.msg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block font-bold text-[#e2136e] mb-1">
                  বিকাশ (bKash) নাম্বার
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={paymentNumbers.bKash}
                  onChange={(e) => {
                    setIsPaymentNumbersDirty(true);
                    setPaymentSaveFeedback(null);
                    setPaymentNumbers((prev) => ({ ...prev, bKash: e.target.value }));
                  }}
                  placeholder="01XXXXXXXXX (Personal)"
                  className="w-full p-2.5 border border-amber-200 focus:border-[#e2136e] rounded-xl font-mono-nums font-bold text-slate-900 bg-white outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-[#d97706] mb-1">
                  নগদ (Nagad) নাম্বার
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={paymentNumbers.Nagad}
                  onChange={(e) => {
                    setIsPaymentNumbersDirty(true);
                    setPaymentSaveFeedback(null);
                    setPaymentNumbers((prev) => ({ ...prev, Nagad: e.target.value }));
                  }}
                  placeholder="01XXXXXXXXX (Personal)"
                  className="w-full p-2.5 border border-amber-200 focus:border-[#f7941d] rounded-xl font-mono-nums font-bold text-slate-900 bg-white outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-[#8c3494] mb-1">
                  রকেট (Rocket) নাম্বার
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={paymentNumbers.Rocket}
                  onChange={(e) => {
                    setIsPaymentNumbersDirty(true);
                    setPaymentSaveFeedback(null);
                    setPaymentNumbers((prev) => ({ ...prev, Rocket: e.target.value }));
                  }}
                  placeholder="01XXXXXXXXX (Personal)"
                  className="w-full p-2.5 border border-amber-200 focus:border-[#8c3494] rounded-xl font-mono-nums font-bold text-slate-900 bg-white outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-[#0083ca] mb-1">
                  উপায় (Upay) নাম্বার
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={paymentNumbers.Upay}
                  onChange={(e) => {
                    setIsPaymentNumbersDirty(true);
                    setPaymentSaveFeedback(null);
                    setPaymentNumbers((prev) => ({ ...prev, Upay: e.target.value }));
                  }}
                  placeholder="01XXXXXXXXX (Personal)"
                  className="w-full p-2.5 border border-amber-200 focus:border-[#0083ca] rounded-xl font-mono-nums font-bold text-slate-900 bg-white outline-none"
                />
              </div>
            </div>
          </div>

          {/* Notification Controls in Settings */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-indigo-600" />
                <span className="font-bold text-slate-900 text-xs">অর্ডার নোটিফিকেশন অপশন</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAdminTab('notifications')}
                  className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-[11px] flex items-center gap-1"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>ফোনে সরাসরি পুশ অ্যালার্ট সেটআপ →</span>
                </button>
                <button
                  type="button"
                  onClick={() => playNotificationSound()}
                  className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold rounded-lg flex items-center gap-1.5"
                >
                  <Volume2 className="w-3.5 h-3.5 text-indigo-600" />
                  <span>সাউন্ড টেস্ট</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {/* Sound on/off */}
              <div className="flex items-center justify-between p-2.5 bg-white rounded-xl border border-slate-200">
                <div>
                  <span className="font-bold text-slate-800 block">সাউন্ড অ্যালার্ট</span>
                  <span className="text-[11px] text-slate-500">অর্ডার আসলে সাউন্ড বাজবে</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNotificationSettings({
                      soundEnabled: !settings.notifications.soundEnabled,
                    })
                  }
                  className={`px-3 py-1 rounded-lg font-bold text-xs transition-colors ${
                    settings.notifications.soundEnabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {settings.notifications.soundEnabled ? 'চালু' : 'বন্ধ'}
                </button>
              </div>

              {/* Browser push */}
              <div className="flex items-center justify-between p-2.5 bg-white rounded-xl border border-slate-200">
                <div>
                  <span className="font-bold text-slate-800 block">ব্রাউজার নোটিফিকেশন</span>
                  <span className="text-[11px] text-slate-500">স্ক্রিন অফ/মিনিমাইজ থাকলেও পপআপ</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (!settings.notifications.browserNotificationsEnabled) {
                      const granted = await requestBrowserNotificationPermission();
                      onUpdateNotificationSettings({
                        browserNotificationsEnabled: granted,
                      });
                    } else {
                      onUpdateNotificationSettings({
                        browserNotificationsEnabled: false,
                      });
                    }
                  }}
                  className={`px-3 py-1 rounded-lg font-bold text-xs transition-colors ${
                    settings.notifications.browserNotificationsEnabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {settings.notifications.browserNotificationsEnabled ? 'চালু' : 'অনুমতি দিন'}
                </button>
              </div>

              {/* Recharge orders */}
              <div className="flex items-center justify-between p-2.5 bg-white rounded-xl border border-slate-200">
                <span className="text-slate-800 font-medium">মোবাইল রিচার্জে অ্যালার্ট</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNotificationSettings({
                      notifyOnRecharge: !settings.notifications.notifyOnRecharge,
                    })
                  }
                  className={`px-2.5 py-0.5 rounded text-[11px] font-bold ${
                    settings.notifications.notifyOnRecharge
                      ? 'bg-indigo-100 text-indigo-700'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {settings.notifications.notifyOnRecharge ? 'অন' : 'অফ'}
                </button>
              </div>

              {/* Drive packages */}
              <div className="flex items-center justify-between p-2.5 bg-white rounded-xl border border-slate-200">
                <span className="text-slate-800 font-medium">ড্রাইভ অফার অর্ডারে অ্যালার্ট</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNotificationSettings({
                      notifyOnDriveOffer: !settings.notifications.notifyOnDriveOffer,
                    })
                  }
                  className={`px-2.5 py-0.5 rounded text-[11px] font-bold ${
                    settings.notifications.notifyOnDriveOffer
                      ? 'bg-indigo-100 text-indigo-700'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {settings.notifications.notifyOnDriveOffer ? 'অন' : 'অফ'}
                </button>
              </div>

              {/* NID orders */}
              <div className="flex items-center justify-between p-2.5 bg-white rounded-xl border border-slate-200">
                <span className="text-slate-800 font-medium">NID ও ডিজিটাল সেবায় অ্যালার্ট</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNotificationSettings({
                      notifyOnNidOrder: !settings.notifications.notifyOnNidOrder,
                    })
                  }
                  className={`px-2.5 py-0.5 rounded text-[11px] font-bold ${
                    settings.notifications.notifyOnNidOrder
                      ? 'bg-indigo-100 text-indigo-700'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {settings.notifications.notifyOnNidOrder ? 'অন' : 'অফ'}
                </button>
              </div>

              {/* Add money */}
              <div className="flex items-center justify-between p-2.5 bg-white rounded-xl border border-slate-200">
                <span className="text-slate-800 font-medium">অ্যাড মানি রিকোয়েস্টে অ্যালার্ট</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNotificationSettings({
                      notifyOnAddMoney: !settings.notifications.notifyOnAddMoney,
                    })
                  }
                  className={`px-2.5 py-0.5 rounded text-[11px] font-bold ${
                    settings.notifications.notifyOnAddMoney
                      ? 'bg-indigo-100 text-indigo-700'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {settings.notifications.notifyOnAddMoney ? 'অন' : 'অফ'}
                </button>
              </div>
            </div>
          </div>

          {/* WhatsApp Admin Helpline Setting */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
            <label className="block font-bold text-slate-800 mb-1">
              এডমিন হোয়াটসঅ্যাপ হেল্পলাইন নাম্বার
            </label>
            <p className="text-slate-500 text-[11px] mb-2">
              কাস্টমাররা এই নাম্বারে সরাসরি হোয়াটসঅ্যাপে যোগাযোগ ও সাহায্য চাইতে পারবেন
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={40}
                value={whatsappInput}
                onChange={(e) => {
                  setIsGeneralSettingsDirty(true);
                  setWhatsappInput(e.target.value);
                }}
                placeholder="+8801844868379"
                className="w-full max-w-sm p-2.5 border rounded-xl font-mono-nums font-bold text-slate-900 bg-white"
              />
              <a
                href={`https://wa.me/${whatsappInput.replace(/[^0-9]/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl whitespace-nowrap"
              >
                টেস্ট চ্যাট
              </a>
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1 text-slate-700">ঘোষণা বার্তা (Marquee Notice)</label>
            <textarea
              rows={2}
              value={noticeInput}
              onChange={(e) => {
                setIsGeneralSettingsDirty(true);
                setNoticeInput(e.target.value);
              }}
              className="w-full p-2.5 border rounded-xl bg-white"
            />
          </div>

          <button
            type="button"
            disabled={isSavingAllSettings}
            onClick={async () => {
              const cleanedNumbers = {
                bKash: paymentNumbers.bKash.trim().slice(0, 60),
                Nagad: paymentNumbers.Nagad.trim().slice(0, 60),
                Rocket: paymentNumbers.Rocket.trim().slice(0, 60),
                Upay: paymentNumbers.Upay.trim().slice(0, 60),
              };
              setIsSavingAllSettings(true);
              const res = await onUpdateSettings({
                noticeText: noticeInput,
                noticeEnabled: noticeActive,
                whatsappNumber: whatsappInput.trim().slice(0, 40),
                paymentNumbers: cleanedNumbers,
              });
              setIsSavingAllSettings(false);
              if (res !== false) {
                setPaymentNumbers(cleanedNumbers);
                setIsPaymentNumbersDirty(false);
                setIsGeneralSettingsDirty(false);
                setPaymentSaveFeedback({
                  ok: true,
                  msg: 'পেমেন্ট নাম্বার ও সব সেটিংস ডাটাবেসে সফলভাবে সংরক্ষণ হয়েছে!',
                });
              }
            }}
            className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold rounded-xl transition-colors shadow-xs flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>{isSavingAllSettings ? 'সংরক্ষণ হচ্ছে...' : 'সব সেটিংস সংরক্ষণ করুন'}</span>
          </button>

          {/* Admin Account Security & Password Change */}
          <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 text-xs sm:text-sm">
                  এডমিন অ্যাকাউন্ট নিরাপত্তা ও পাসওয়ার্ড
                </h4>
                <p className="text-[11px] text-slate-600">
                  আপনার এডমিন লগইন পাসওয়ার্ড নিরাপদ রাখতে যেকোনো সময় পরিবর্তন করতে পারবেন
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenChangePassword}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1.5 shrink-0 shadow-xs"
            >
              <KeyRound className="w-4 h-4" />
              <span>এডমিন পাসওয়ার্ড পরিবর্তন</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 7.5: NOTICE BROADCAST (POPUP NOTICE SENDER) */}
      {adminTab === 'notice-broadcast' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Notice Composer Card */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5 md:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Megaphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base text-slate-900">
                    কাস্টমারদের জন্য নোটিশ পাঠান
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    কাস্টমার সাইটে প্রবেশ করলেই এই নোটিশ পপআপ আকারে একবার ভেসে উঠবে
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = !popupEnabledInput;
                  setPopupEnabledInput(next);
                  onUpdateSettings({ popupNoticeEnabled: next });
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  popupEnabledInput
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}
              >
                {popupEnabledInput ? 'পপআপ চালু' : 'পপআপ বন্ধ'}
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  নোটিশের শিরোনাম (Title)
                </label>
                <input
                  type="text"
                  value={popupTitleInput}
                  onChange={(e) => setPopupTitleInput(e.target.value)}
                  placeholder="যেমন: জরুরী ঘোষণা ও আজকের বিশেষ অফার!"
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none text-sm font-semibold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  নোটিশ মেসেজ / বিস্তারিত
                </label>
                <textarea
                  rows={5}
                  value={popupTextInput}
                  onChange={(e) => setPopupTextInput(e.target.value)}
                  placeholder="কাস্টমারদের উদ্দেশ্যে আপনার নোটিশ লিখুন..."
                  className="w-full p-3 rounded-xl border border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none text-xs sm:text-sm leading-relaxed"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncMarqueeBanner}
                  onChange={(e) => setSyncMarqueeBanner(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>উপরের নোটিশ ব্যানারেও একসাথে আপডেট করুন</span>
              </label>

              <button
                type="button"
                onClick={() => {
                  if (!popupTextInput.trim()) return;
                  const nowIso = new Date().toISOString();
                  setPopupEnabledInput(true);
                  const singleLineNotice = popupTextInput.trim().replace(/\n+/g, ' · ');
                  if (syncMarqueeBanner) {
                    setNoticeInput(singleLineNotice);
                    setNoticeActive(true);
                  }
                  onUpdateSettings({
                    popupNoticeId: `notice-${Date.now()}`,
                    popupNoticeTitle: popupTitleInput.trim() || 'গুরুত্বপূর্ণ ঘোষণা',
                    popupNoticeText: popupTextInput.trim(),
                    popupNoticeEnabled: true,
                    popupNoticeSentAt: nowIso,
                    ...(syncMarqueeBanner
                      ? { noticeText: singleLineNotice, noticeEnabled: true }
                      : {}),
                  });
                }}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-bold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2 transition-all"
              >
                <Send className="w-4 h-4" />
                <span>সব কাস্টমারের জন্য নোটিশ পাঠান</span>
              </button>
            </div>
          </div>

          {/* Live Customer Popup Preview Card */}
          <div className="bg-slate-100 rounded-2xl border border-slate-200 p-5 flex flex-col justify-center">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3 text-center">
              কাস্টমার স্ক্রিনে যেমন দেখাবে (লাইভ প্রিভিউ)
            </p>
            <div className="bg-white rounded-3xl shadow-lg border border-slate-200/80 overflow-hidden max-w-sm mx-auto w-full">
              <div className="bg-gradient-to-br from-indigo-950 via-indigo-800 to-purple-800 p-4 text-white flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                  <Megaphone className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/15 text-amber-300">
                    এডমিন নোটিশ
                  </span>
                  <h4 className="font-extrabold text-sm leading-snug mt-0.5">
                    {popupTitleInput || 'গুরুত্বপূর্ণ ঘোষণা'}
                  </h4>
                </div>
              </div>
              <div className="p-4 space-y-3">
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/70 text-slate-800 text-xs leading-relaxed whitespace-pre-line">
                  {popupTextInput || 'এখানে আপনার পাঠানো নোটিশ দেখা যাবে...'}
                </div>
                <div className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-center text-xs font-bold">
                  বুঝেছি, ঠিক আছে
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 9: NOTIFICATIONS & ALERTS CENTER */}
      {adminTab === 'notifications' && (
        <div className="space-y-5">
          {/* Top Hero Card for Notifications */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5 md:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 mb-5 border-b border-slate-100 gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-base md:text-lg text-slate-900">
                      অর্ডার নোটিফিকেশন ও অ্যালার্ট কন্ট্রোল
                    </h3>
                    {unreadNotificationsCount > 0 && (
                      <span className="text-xs bg-rose-500 text-white font-extrabold px-2 py-0.5 rounded-full font-mono-nums">
                        {unreadNotificationsCount} অপঠিত
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    কাস্টমার অর্ডার করার সাথে সাথে এখানে রিয়েল-টাইম নোটিফিকেশন ও সাউন্ড অ্যালার্ট পাবেন
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => playNotificationSound()}
                  className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors border border-indigo-200"
                >
                  <Volume2 className="w-3.5 h-3.5 text-indigo-600" />
                  <span>সাউন্ড টেস্ট করুন</span>
                </button>
                {unreadNotificationsCount > 0 && (
                  <button
                    onClick={onMarkAllNotificationsAsRead}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl flex items-center gap-1 transition-colors"
                  >
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>সব পড়া হয়েছে</span>
                  </button>
                )}
                {notifications.length > 0 && (
                  <button
                    onClick={onClearAllNotifications}
                    className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-xl flex items-center gap-1 transition-colors border border-rose-200"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>সব মুছুন</span>
                  </button>
                )}
              </div>
            </div>

            {/* Notification Options Toggles Panel */}
            <div className="p-4 bg-slate-50/70 rounded-2xl border border-slate-200/80 mb-6">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200/60">
                <span className="font-bold text-xs text-slate-800">
                  অ্যালার্ট ও নোটিফিকেশন কনফিগারেশন:
                </span>
                <span className="text-[11px] text-slate-500">
                  প্রয়োজনমতো অ্যালার্ট চালু বা বন্ধ রাখুন
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {/* 1. Sound Alert */}
                <div className="p-3 bg-white rounded-xl border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-xs text-slate-800 block">সাউন্ড অ্যালার্ট</span>
                    <span className="text-[11px] text-slate-500">নতুন অর্ডারে রিংটোন বাজবে</span>
                  </div>
                  <button
                    onClick={() =>
                      onUpdateNotificationSettings({
                        soundEnabled: !settings.notifications.soundEnabled,
                      })
                    }
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                      settings.notifications.soundEnabled
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {settings.notifications.soundEnabled ? 'চালু আছে' : 'বন্ধ'}
                  </button>
                </div>

                {/* 2. Browser Push Notification */}
                <div className="p-3 bg-white rounded-xl border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-xs text-slate-800 block">ব্রাউজার নোটিফিকেশন</span>
                    <span className="text-[11px] text-slate-500">মিনিমাইজ থাকলেও নোটিফিকেশন</span>
                  </div>
                  <button
                    onClick={async () => {
                      if (!settings.notifications.browserNotificationsEnabled) {
                        const granted = await requestBrowserNotificationPermission();
                        onUpdateNotificationSettings({
                          browserNotificationsEnabled: granted,
                        });
                      } else {
                        onUpdateNotificationSettings({
                          browserNotificationsEnabled: false,
                        });
                      }
                    }}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                      settings.notifications.browserNotificationsEnabled
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {settings.notifications.browserNotificationsEnabled ? 'অনুমোদিত' : 'অনুমতি দিন'}
                  </button>
                </div>

                {/* 3. Recharge notification */}
                <div className="p-3 bg-white rounded-xl border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-xs text-slate-800 block">মোবাইল রিচার্জ</span>
                    <span className="text-[11px] text-slate-500">ফ্লেক্সিলোড অর্ডারে অ্যালার্ট</span>
                  </div>
                  <button
                    onClick={() =>
                      onUpdateNotificationSettings({
                        notifyOnRecharge: !settings.notifications.notifyOnRecharge,
                      })
                    }
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                      settings.notifications.notifyOnRecharge
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {settings.notifications.notifyOnRecharge ? 'চালু' : 'বন্ধ'}
                  </button>
                </div>

                {/* 4. Drive offer notification */}
                <div className="p-3 bg-white rounded-xl border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-xs text-slate-800 block">ড্রাইভ অফার</span>
                    <span className="text-[11px] text-slate-500">ডিসকাউন্ট প্যাকেজ অর্ডারে</span>
                  </div>
                  <button
                    onClick={() =>
                      onUpdateNotificationSettings({
                        notifyOnDriveOffer: !settings.notifications.notifyOnDriveOffer,
                      })
                    }
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                      settings.notifications.notifyOnDriveOffer
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {settings.notifications.notifyOnDriveOffer ? 'চালু' : 'বন্ধ'}
                  </button>
                </div>

                {/* 5. NID order notification */}
                <div className="p-3 bg-white rounded-xl border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-xs text-slate-800 block">NID ও ডিজিটাল সেবা</span>
                    <span className="text-[11px] text-slate-500">PDF বা সার্ভার কপি অর্ডারে</span>
                  </div>
                  <button
                    onClick={() =>
                      onUpdateNotificationSettings({
                        notifyOnNidOrder: !settings.notifications.notifyOnNidOrder,
                      })
                    }
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                      settings.notifications.notifyOnNidOrder
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {settings.notifications.notifyOnNidOrder ? 'চালু' : 'বন্ধ'}
                  </button>
                </div>

                {/* 6. Add money notification */}
                <div className="p-3 bg-white rounded-xl border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-xs text-slate-800 block">অ্যাড মানি রিকোয়েস্ট</span>
                    <span className="text-[11px] text-slate-500">বিকাশ/নগদ ব্যালেন্স রিকোয়েস্টে</span>
                  </div>
                  <button
                    onClick={() =>
                      onUpdateNotificationSettings({
                        notifyOnAddMoney: !settings.notifications.notifyOnAddMoney,
                      })
                    }
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                      settings.notifications.notifyOnAddMoney
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {settings.notifications.notifyOnAddMoney ? 'চালু' : 'বন্ধ'}
                  </button>
                </div>
              </div>
            </div>

            {/* Out-of-App WhatsApp-Style Mobile Push Setup (Works even when website is closed!) */}
            <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-emerald-50 via-teal-50/60 to-sky-50 border border-emerald-200/90 mb-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-emerald-200/70">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <BellRing className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-sm text-slate-900">
                      সাইট বন্ধ থাকলেও ফোনে সাথে সাথে নোটিফিকেশন পান (হোয়াটসঅ্যাপের মতো)
                    </h4>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      নিচের যেকোনো ১টি পদ্ধতি চালু করলে কাস্টমার অর্ডার করার সাথে সাথেই আপনার ফোনের নোটিফিকেশন বারে মেসেজ ও রিংটোন চলে আসবে—ওয়েবসাইট খোলার দরকার হবে না।
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    playNotificationSound();
                    const granted = await requestBrowserNotificationPermission();
                    onUpdateNotificationSettings({ browserNotificationsEnabled: granted });
                    if (granted) {
                      await sendBrowserNotification(
                        'টেলিকম সেবা - টেস্ট অর্ডার অ্যালার্ট',
                        'ব্রাউজার পুশ ও সাউন্ড ঠিকমতো কাজ করছে!'
                      );
                      setAlertTestStatus({
                        channel: 'browser',
                        ok: true,
                        msg: 'ব্রাউজার নোটিফিকেশন ও সাউন্ড সফলভাবে টেস্ট হয়েছে!',
                      });
                    } else {
                      setAlertTestStatus({
                        channel: 'browser',
                        ok: false,
                        msg: 'ব্রাউজার নোটিফিকেশনের অনুমতি ব্লক করা আছে। Chrome সেটিংস থেকে Allow করুন।',
                      });
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs font-bold whitespace-nowrap shadow-2xs"
                >
                  ব্রাউজার পুশ + সাউন্ড টেস্ট
                </button>
              </div>

              {alertTestStatus && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
                    alertTestStatus.ok
                      ? 'bg-emerald-100/80 text-emerald-900 border-emerald-300'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  {alertTestStatus.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <span>{alertTestStatus.msg}</span>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Method 1: ntfy Mobile App (Easiest - Zero Account Needed) */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 font-extrabold text-xs flex items-center justify-center">
                        ১
                      </span>
                      <div>
                        <h5 className="font-bold text-xs sm:text-sm text-slate-900">
                          ntfy মোবাইল পুশ অ্যাপ (সবচেয়ে সহজ)
                        </h5>
                        <p className="text-[11px] text-slate-500">কোনো অ্যাকাউন্ট বা Bot লাগে না · ১০০% ফ্রি</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !ntfyEnabled;
                        setNtfyEnabled(next);
                        onUpdateNotificationSettings({
                          ntfyEnabled: next,
                          ntfyTopic: ntfyTopic.trim(),
                        });
                      }}
                      className={`px-3 py-1 rounded-xl text-xs font-bold transition-colors ${
                        ntfyEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {ntfyEnabled ? 'চালু আছে' : 'বন্ধ'}
                    </button>
                  </div>

                  <ol className="text-[11px] text-slate-600 space-y-1 bg-slate-50 p-2.5 rounded-xl border border-slate-100 list-decimal list-inside">
                    <li>Play Store বা App Store থেকে ফ্রি <b>ntfy</b> অ্যাপ ইনস্টল করুন।</li>
                    <li>নিচের <b>অটো তৈরি</b> বাটনে চাপ দিয়ে সিক্রেট নাম কপি করুন।</li>
                    <li>ফোনের ntfy অ্যাপে <b>+</b> চেপে ওই নামটি দিয়ে <b>Subscribe</b> করুন।</li>
                  </ol>

                  <div className="space-y-2 text-xs">
                    <label className="block font-bold text-slate-700">আপনার সিক্রেট ntfy টপিক নাম (এটি কপি করে ntfy অ্যাপে দিন)</label>
                    {ntfyTopic.trim() && (
                      <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2">
                        <span className="font-mono-nums font-extrabold text-sm text-emerald-900 select-all break-all">
                          {ntfyTopic.trim()}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(ntfyTopic.trim())}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 shrink-0"
                        >
                          {copiedText === ntfyTopic.trim() ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>কপি হয়েছে</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>কপি করুন</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={ntfyTopic}
                        onChange={(e) => setNtfyTopic(e.target.value)}
                        placeholder="যেমন: bd-telecom-alert-9283"
                        className="flex-1 min-w-0 p-2 rounded-xl border border-slate-200 focus:border-emerald-600 outline-none font-mono-nums text-xs bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const generated = generateSecretNtfyTopic();
                          setNtfyTopic(generated);
                          setNtfyEnabled(true);
                          onUpdateNotificationSettings({
                            ntfyEnabled: true,
                            ntfyTopic: generated,
                          });
                        }}
                        className="px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[11px] whitespace-nowrap shadow-2xs"
                      >
                        নতুন নাম তৈরি করুন
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateNotificationSettings({
                          ntfyEnabled,
                          ntfyTopic: ntfyTopic.trim(),
                        });
                        setAlertTestStatus({
                          channel: 'ntfy',
                          ok: true,
                          msg: 'ntfy পুশ সেটিংস সংরক্ষণ করা হয়েছে!',
                        });
                      }}
                      className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>সেভ করুন</span>
                    </button>
                    <button
                      type="button"
                      disabled={isTestingAlert === 'ntfy'}
                      onClick={async () => {
                        const clean = ntfyTopic.trim();
                        if (!clean) {
                          setAlertTestStatus({
                            channel: 'ntfy',
                            ok: false,
                            msg: 'আগে একটি ntfy টপিক নাম লিখুন বা "অটো তৈরি" বাটনে চাপ দিন।',
                          });
                          return;
                        }
                        setIsTestingAlert('ntfy');
                        onUpdateNotificationSettings({
                          ntfyEnabled: true,
                          ntfyTopic: clean,
                        });
                        setNtfyEnabled(true);
                        const res = await testNtfyAlert(clean);
                        setIsTestingAlert(null);
                        setAlertTestStatus({
                          channel: 'ntfy',
                          ok: res.ok,
                          msg: res.ok
                            ? 'টেস্ট পুশ পাঠানো হয়েছে! ফোনের ntfy অ্যাপে এখনই নোটিফিকেশন চেক করুন।'
                            : `পাঠানো যায়নি: ${res.error}`,
                        });
                      }}
                      className="flex-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isTestingAlert === 'ntfy' ? 'পাঠানো হচ্ছে...' : 'সেভ ও টেস্ট পুশ পাঠান'}</span>
                    </button>
                  </div>
                </div>

                {/* Method 2: Telegram Bot Instant Message */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 font-extrabold text-xs flex items-center justify-center">
                        <MessageCircle className="w-4 h-4" />
                      </span>
                      <div>
                        <h5 className="font-bold text-xs sm:text-sm text-slate-900">
                          টেলিগ্রাম (Telegram) অটো মেসেজ
                        </h5>
                        <p className="text-[11px] text-slate-500">সরাসরি আপনার টেলিগ্রামে অর্ডার মেসেজ যাবে</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !telegramEnabled;
                        setTelegramEnabled(next);
                        onUpdateNotificationSettings({
                          telegramEnabled: next,
                          telegramBotToken: telegramBotToken.trim(),
                          telegramChatId: telegramChatId.trim(),
                        });
                      }}
                      className={`px-3 py-1 rounded-xl text-xs font-bold transition-colors ${
                        telegramEnabled ? 'bg-sky-600 text-white' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {telegramEnabled ? 'চালু আছে' : 'বন্ধ'}
                    </button>
                  </div>

                  <ol className="text-[11px] text-slate-600 space-y-1 bg-slate-50 p-2.5 rounded-xl border border-slate-100 list-decimal list-inside">
                    <li>Telegram-এ <b>@BotFather</b> এ গিয়ে <code>/newbot</code> দিয়ে Bot Token নিন এবং আপনার Bot-এ <b>Start</b> চাপুন।</li>
                    <li><b>@userinfobot</b> এ মেসেজ দিয়ে আপনার নিজের <b>Chat ID</b> সংখ্যাটি নিন।</li>
                  </ol>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Bot Token</label>
                      <input
                        type="password"
                        value={telegramBotToken}
                        onChange={(e) => setTelegramBotToken(e.target.value)}
                        placeholder="123456:ABC-DEF..."
                        className="w-full p-2 rounded-xl border border-slate-200 focus:border-sky-600 outline-none font-mono-nums text-xs bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">আপনার Chat ID</label>
                      <input
                        type="text"
                        value={telegramChatId}
                        onChange={(e) => setTelegramChatId(e.target.value)}
                        placeholder="যেমন: 5123456789"
                        className="w-full p-2 rounded-xl border border-slate-200 focus:border-sky-600 outline-none font-mono-nums text-xs bg-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateNotificationSettings({
                          telegramEnabled,
                          telegramBotToken: telegramBotToken.trim(),
                          telegramChatId: telegramChatId.trim(),
                        });
                        setAlertTestStatus({
                          channel: 'telegram',
                          ok: true,
                          msg: 'টেলিগ্রাম অ্যালার্ট সেটিংস সংরক্ষণ করা হয়েছে!',
                        });
                      }}
                      className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>সেভ করুন</span>
                    </button>
                    <button
                      type="button"
                      disabled={isTestingAlert === 'telegram'}
                      onClick={async () => {
                        const tok = telegramBotToken.trim();
                        const cid = telegramChatId.trim();
                        if (!tok || !cid) {
                          setAlertTestStatus({
                            channel: 'telegram',
                            ok: false,
                            msg: 'Bot Token এবং Chat ID দুটোই দিন।',
                          });
                          return;
                        }
                        setIsTestingAlert('telegram');
                        onUpdateNotificationSettings({
                          telegramEnabled: true,
                          telegramBotToken: tok,
                          telegramChatId: cid,
                        });
                        setTelegramEnabled(true);
                        const res = await testTelegramAlert(tok, cid);
                        setIsTestingAlert(null);
                        setAlertTestStatus({
                          channel: 'telegram',
                          ok: res.ok,
                          msg: res.ok
                            ? 'টেস্ট টেলিগ্রাম মেসেজ পাঠানো হয়েছে! এখনই আপনার Telegram চেক করুন।'
                            : `পাঠানো যায়নি: ${res.error}`,
                        });
                      }}
                      className="flex-1 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isTestingAlert === 'telegram' ? 'পাঠানো হচ্ছে...' : 'সেভ ও টেস্ট মেসেজ পাঠান'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Filter Pills */}
            <div className="flex flex-wrap gap-2 pb-4 mb-4 border-b border-slate-100">
              <button
                onClick={() => setNotifFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  notifFilter === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                সব ({notifications.length})
              </button>
              <button
                onClick={() => setNotifFilter('unread')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  notifFilter === 'unread'
                    ? 'bg-rose-600 text-white'
                    : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                }`}
              >
                অপঠিত ({unreadNotificationsCount})
              </button>
              <button
                onClick={() => setNotifFilter('nid_order')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  notifFilter === 'nid_order'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                NID ও ডিজিটাল সেবা
              </button>
              <button
                onClick={() => setNotifFilter('drive_offer')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  notifFilter === 'drive_offer'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                ড্রাইভ অফার
              </button>
              <button
                onClick={() => setNotifFilter('recharge')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  notifFilter === 'recharge'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                মোবাইল রিচার্জ
              </button>
              <button
                onClick={() => setNotifFilter('add_money')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  notifFilter === 'add_money'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                অ্যাড মানি
              </button>
            </div>

            {/* Notifications Feed */}
            {filteredNotifications.length === 0 ? (
              <div className="py-12 text-center text-slate-400 space-y-2">
                <Bell className="w-10 h-10 text-slate-300 mx-auto" />
                <p className="font-semibold text-slate-600 text-sm">এই ক্যাটাগরিতে কোনো নোটিফিকেশন নেই</p>
                <p className="text-xs text-slate-400">কাস্টমার নতুন কোনো অর্ডার দিলে এখানে নোটিফিকেশন জমা হবে।</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredNotifications.map((notif) => {
                  const handleGoToOrder = () => {
                    onMarkNotificationAsRead(notif.id);
                    if (notif.type === 'nid_order') {
                      setAdminTab('nid-orders');
                    } else if (notif.type === 'drive_offer') {
                      setAdminTab('drive-orders');
                    } else if (notif.type === 'recharge') {
                      setAdminTab('recharges');
                    } else if (notif.type === 'add_money') {
                      setAdminTab('add-money');
                    }
                  };

                  return (
                    <div
                      key={notif.id}
                      onClick={() => onMarkNotificationAsRead(notif.id)}
                      className={`p-4 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        !notif.read
                          ? 'border-indigo-200 bg-indigo-50/60 shadow-xs'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                            notif.type === 'nid_order'
                              ? 'bg-amber-100 text-amber-700'
                              : notif.type === 'drive_offer'
                              ? 'bg-indigo-100 text-indigo-700'
                              : notif.type === 'recharge'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-purple-100 text-purple-700'
                          }`}
                        >
                          {notif.type === 'nid_order' && <FileText className="w-4 h-4" />}
                          {notif.type === 'drive_offer' && <Tag className="w-4 h-4" />}
                          {notif.type === 'recharge' && <Smartphone className="w-4 h-4" />}
                          {notif.type === 'add_money' && <Wallet className="w-4 h-4" />}
                        </div>

                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-slate-900">
                              {notif.title}
                            </span>
                            {!notif.read && (
                              <span className="text-[10px] bg-rose-500 text-white font-bold px-1.5 py-0.2 rounded-full">
                                নতুন
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-slate-600 mt-0.5">{notif.message}</p>

                          <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-slate-500">
                            <span>গ্রাহক: <b className="text-slate-800">{notif.customerName}</b></span>
                            <span>·</span>
                            <span className="font-mono-nums">{notif.customerPhone}</span>
                            <span>·</span>
                            <span>{formatDateTime(notif.timestamp)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 sm:self-center shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0">
                        {notif.amount && (
                          <span className="font-mono-nums font-bold text-indigo-700 text-sm mr-2">
                            {formatTaka(notif.amount)}
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleGoToOrder();
                          }}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors shadow-xs"
                        >
                          <span>অর্ডারে যান</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteNotification(notif.id);
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-slate-100 transition-colors"
                          title="মুছে ফেলুন"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* REAL FILE / PDF UPLOAD & DELIVERY MODAL */}
      {deliveringNidOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 text-slate-800 shadow-2xl border border-slate-200 animate-in fade-in zoom-in duration-150 my-6">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <FileCheck className="w-5 h-5 text-emerald-600" />
                <h4 className="font-bold text-base text-slate-900">
                  ফাইল / PDF আপলোড ও অর্ডার সফল করুন
                </h4>
              </div>
              <button onClick={() => setDeliveringNidOrder(null)} className="text-slate-400">✕</button>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80 mb-4 text-xs space-y-1">
              <div>সেবা: <b>{deliveringNidOrder.serviceTitle}</b></div>
              <div>NID / তথ্য: <b className="font-mono-nums">{deliveringNidOrder.nidNumber}</b></div>
              <div>গ্রাহক: <b>{deliveringNidOrder.userName}</b> ({deliveringNidOrder.userPhone})</div>
            </div>

            <form onSubmit={handleConfirmNidDelivery} className="space-y-4 text-xs">
              
              {/* Universal File Upload Zone (Native label + sr-only input works reliably on ALL devices) */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  ১. ডেলিভারি ফাইল / PDF আপলোড করুন (PDF, ছবি, Word বা যেকোনো ফাইল)
                </label>

                {uploadFileError && (
                  <div className="mb-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{uploadFileError}</span>
                  </div>
                )}

                <label
                  htmlFor="admin-delivery-file-input"
                  className={`block border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-all ${
                    uploadedPdfFileName
                      ? 'border-emerald-500 bg-emerald-50/50'
                      : 'border-slate-300 hover:border-indigo-500 bg-slate-50/50'
                  }`}
                >
                  <input
                    id="admin-delivery-file-input"
                    type="file"
                    ref={fileInputRef}
                    onChange={handlePdfFileChange}
                    className="sr-only"
                  />
                  <FileUp className="w-6 h-6 text-indigo-600 mx-auto mb-1.5" />
                  {isReadingAdminFile ? (
                    <p className="font-bold text-indigo-700 text-xs">
                      ফাইল লোড হচ্ছে, অনুগ্রহ করে অপেক্ষা করুন...
                    </p>
                  ) : uploadedPdfFileName ? (
                    <div>
                      <p className="font-bold text-emerald-700 text-xs break-all">
                        ✓ ফাইল সিলেক্ট হয়েছে: {uploadedPdfFileName}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        সাইজ: {uploadedPdfFileSize} · অন্য ফাইল দিতে আবার ক্লিক করুন
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="font-semibold text-slate-700">
                        মোবাইল বা কম্পিউটার থেকে ফাইল সিলেক্ট করতে এখানে ক্লিক করুন
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        PDF, JPG, PNG, DOC, ZIP বা যেকোনো ফাইল (সর্বোচ্চ ১০ MB)
                      </p>
                    </div>
                  )}
                </label>

                {/* Or Instant Sample PDF generator */}
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[10px] text-slate-400">হাতে ফাইল না থাকলে?</span>
                  <button
                    type="button"
                    onClick={handleGenerateSamplePdf}
                    className="text-[11px] font-semibold text-indigo-600 hover:underline flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3 text-amber-500" />
                    <span>নমুনা NID PDF অটো-তৈরি করুন</span>
                  </button>
                </div>
              </div>

              {/* Delivery Note */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  ২. গ্রাহকের জন্য ডেলিভারি বার্তা
                </label>
                <textarea
                  rows={2}
                  required
                  value={deliveryNoteInput}
                  onChange={(e) => setDeliveryNoteInput(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeliveringNidOrder(null)}
                  className="flex-1 py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isReadingAdminFile}
                  className="flex-1 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Check className="w-4 h-4" />
                  <span>অর্ডার সফল করুন</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UNIFIED REJECTION MODAL WITH REASON TEXT + PDF/FILE UPLOAD */}
      {rejectingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 text-slate-800 shadow-2xl border border-rose-200 animate-in fade-in zoom-in duration-150 my-6">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center">
                  <XCircle className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-base text-slate-900">
                    অর্ডার বাতিল ও কারণ / PDF সংযুক্ত করুন
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    গ্রাহক ড্যাশবোর্ড ও রশিদে আপনার লেখা কারণ ও ফাইল দেখতে পাবেন
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRejectingTarget(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            {/* Target Order Info Box */}
            <div className="bg-rose-50/60 p-3 rounded-xl border border-rose-200/80 mb-4 text-xs space-y-1">
              {rejectingTarget.kind === 'nid' && (
                <>
                  <div>সেবা: <b>{rejectingTarget.order.serviceTitle}</b></div>
                  <div>NID / তথ্য: <b className="font-mono-nums">{rejectingTarget.order.nidNumber}</b></div>
                  <div>
                    গ্রাহক: <b>{rejectingTarget.order.userName}</b> ({rejectingTarget.order.userPhone}) ·{' '}
                    <b className="font-mono-nums">{formatTaka(rejectingTarget.order.fee)}</b>
                  </div>
                </>
              )}
              {rejectingTarget.kind === 'recharge' && (
                <>
                  <div>
                    অর্ডার:{' '}
                    <b>
                      {rejectingTarget.req.type === 'drive_offer'
                        ? rejectingTarget.req.offerTitle || 'ড্রাইভ অফার'
                        : `${rejectingTarget.req.operator} রিচার্জ`}
                    </b>
                  </div>
                  <div>নাম্বার: <b className="font-mono-nums">{rejectingTarget.req.targetPhone}</b></div>
                  <div>
                    গ্রাহক: <b>{rejectingTarget.req.userName}</b> ·{' '}
                    <b className="font-mono-nums">{formatTaka(rejectingTarget.req.amount)}</b>
                  </div>
                </>
              )}
              {rejectingTarget.kind === 'add_money' && (
                <>
                  <div>মেথড: <b>{rejectingTarget.req.method} অ্যাড মানি</b></div>
                  <div>প্রেরক: <b className="font-mono-nums">{rejectingTarget.req.senderNumber}</b> · TrxID: <b className="font-mono-nums">{rejectingTarget.req.trxId}</b></div>
                  <div>
                    গ্রাহক: <b>{rejectingTarget.req.userName}</b> ·{' '}
                    <b className="font-mono-nums">{formatTaka(rejectingTarget.req.amount)}</b>
                  </div>
                </>
              )}
            </div>

            <form onSubmit={handleConfirmReject} className="space-y-4 text-xs">
              {/* 1. Rejection Reason Text */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  ১. বাতিল করার কারণ লিখুন (গ্রাহক সরাসরি দেখতে পাবেন) *
                </label>

                {/* Quick Reason Chips */}
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[
                    'তথ্য সঠিক নয়, সঠিক তথ্য দিয়ে পুনরায় অর্ডার করুন',
                    'NID নাম্বার বা জন্ম তারিখ মিলছে না',
                    'দেওয়া ফাইল অস্পষ্ট, পরিষ্কার কপি দিন',
                    'সার্ভার সমস্যার কারণে অর্ডারটি বাতিল করা হলো',
                    'TrxID বা পেমেন্ট পাওয়া যায়নি',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRejectReasonInput(preset)}
                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-200 text-[10px] font-semibold transition-colors text-left"
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <textarea
                  rows={3}
                  required
                  value={rejectReasonInput}
                  onChange={(e) => setRejectReasonInput(e.target.value)}
                  placeholder="গ্রাহককে জানান কেন অর্ডারটি বাতিল করা হলো..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:border-rose-500 focus:ring-2 focus:ring-rose-100 outline-none text-xs leading-relaxed"
                />
              </div>

              {/* 2. Optional PDF / Screenshot / File Upload */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  ২. প্রমাণ বা ব্যাখ্যাসহ PDF / ফাইল আপলোড করুন (ঐচ্ছিক)
                </label>

                {rejectFileError && (
                  <div className="mb-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{rejectFileError}</span>
                  </div>
                )}

                <label
                  htmlFor="admin-reject-file-input"
                  className={`block border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-all ${
                    rejectPdfFileName
                      ? 'border-rose-400 bg-rose-50/50'
                      : 'border-slate-300 hover:border-rose-400 bg-slate-50/50'
                  }`}
                >
                  <input
                    id="admin-reject-file-input"
                    type="file"
                    onChange={handleRejectFileChange}
                    className="sr-only"
                  />
                  <FileUp className="w-6 h-6 text-rose-600 mx-auto mb-1.5" />
                  {isReadingRejectFile ? (
                    <p className="font-bold text-rose-700 text-xs">
                      ফাইল লোড হচ্ছে, অনুগ্রহ করে অপেক্ষা করুন...
                    </p>
                  ) : rejectPdfFileName ? (
                    <div>
                      <p className="font-bold text-rose-700 text-xs break-all">
                        ✓ ফাইল সিলেক্ট হয়েছে: {rejectPdfFileName}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        সাইজ: {rejectPdfFileSize} · অন্য ফাইল দিতে আবার ক্লিক করুন
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="font-semibold text-slate-700">
                        PDF, স্ক্রিনশট বা যেকোনো ফাইল আপলোড করতে এখানে ক্লিক করুন
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        সর্বোচ্চ ১০ MB (PDF, JPG, PNG, DOC ইত্যাদি)
                      </p>
                    </div>
                  )}
                </label>

                {rejectPdfFileName && (
                  <button
                    type="button"
                    onClick={() => {
                      setRejectPdfDataUrl(null);
                      setRejectPdfFileName(null);
                      setRejectPdfFileSize(null);
                    }}
                    className="mt-1.5 text-[11px] font-semibold text-slate-500 hover:text-rose-600"
                  >
                    ✕ সিলেক্টেড ফাইল সরিয়ে ফেলুন
                  </button>
                )}
              </div>

              {/* 3. Refund Checkbox for Pending Paid Orders */}
              {rejectingTarget.kind !== 'add_money' &&
                ((rejectingTarget.kind === 'nid' && rejectingTarget.order.status === 'pending') ||
                  (rejectingTarget.kind === 'recharge' && rejectingTarget.req.status === 'pending')) && (
                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rejectRefundEnabled}
                      onChange={(e) => setRejectRefundEnabled(e.target.checked)}
                      className="rounded border-amber-400 text-rose-600 focus:ring-rose-500"
                    />
                    <span className="font-bold text-amber-950">
                      গ্রাহকের ওয়ালেটে টাকা ফেরত (রিফান্ড) দিন
                    </span>
                  </label>
                )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectingTarget(null)}
                  className="flex-1 py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl"
                >
                  ফিরে যান
                </button>
                <button
                  type="submit"
                  disabled={isReadingRejectFile}
                  className="flex-1 py-2.5 px-3 bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <XCircle className="w-4 h-4" />
                  <span>কারণ ও ফাইলসহ বাতিল করুন</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE / EDIT CUSTOM DIGITAL SERVICE BUILDER MODAL */}
      {showServiceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 text-slate-800 shadow-2xl border border-slate-200 animate-in fade-in zoom-in duration-150 my-6">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <div>
                <h4 className="font-bold text-base text-slate-900">
                  {serviceModalMode === 'create'
                    ? 'নতুন ডিজিটাল সেবা তৈরি করুন'
                    : 'ডিজিটাল সেবা এডিট ও ফিল্ড কনফিগার করুন'}
                </h4>
                <p className="text-xs text-slate-500">
                  সেবাটি কাস্টমারদের জন্য চালু বা বন্ধ রাখতে পারবেন
                </p>
              </div>
              <button onClick={() => setShowServiceModal(false)} className="text-slate-400">✕</button>
            </div>

            <form onSubmit={handleSaveService} className="space-y-4 text-xs">
              
              {/* Title & Fee */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">সেবার নাম (Title) *</label>
                  <input
                    type="text"
                    required
                    value={serviceForm.title}
                    onChange={(e) => setServiceForm({ ...serviceForm, title: e.target.value })}
                    placeholder="উদাঃ টিন সার্টিফিকেট"
                    className="w-full p-2.5 rounded-xl border border-slate-200 outline-none font-semibold"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">ফি / চার্জ (৳) *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={serviceForm.fee}
                    onChange={(e) =>
                      setServiceForm({ ...serviceForm, fee: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 outline-none font-mono-nums font-bold text-indigo-700"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">সংক্ষিপ্ত বিবরণ (গ্রাহক দেখবে)</label>
                <input
                  type="text"
                  value={serviceForm.description}
                  onChange={(e) => setServiceForm({ ...serviceForm, description: e.target.value })}
                  placeholder="উদাঃ অনলাইন ভেরিফাইড কপি, ৫-১০ মিনিটে ডেলিভারি"
                  className="w-full p-2.5 rounded-xl border border-slate-200 outline-none"
                />
              </div>

              {/* Category & Status */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">ক্যাটাগরি</label>
                  <select
                    value={serviceForm.category}
                    onChange={(e) =>
                      setServiceForm({
                        ...serviceForm,
                        category: e.target.value as any,
                      })
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 outline-none"
                  >
                    <option value="nid">এনআইডি সেবা</option>
                    <option value="certificate">সার্টিফিকেট সেবা</option>
                    <option value="gov">সরকারি ডিজিটাল সেবা</option>
                    <option value="other">অন্যান্য সেবা</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">স্ট্যাটাস (কাস্টমারদের জন্য)</label>
                  <select
                    value={serviceForm.active ? 'active' : 'inactive'}
                    onChange={(e) =>
                      setServiceForm({ ...serviceForm, active: e.target.value === 'active' })
                    }
                    className={`w-full p-2.5 rounded-xl border outline-none font-bold ${
                      serviceForm.active ? 'text-emerald-700 bg-emerald-50' : 'text-slate-600'
                    }`}
                  >
                    <option value="active">চালু রাখুন (Active)</option>
                    <option value="inactive">বন্ধ রাখুন (Off)</option>
                  </select>
                </div>
              </div>

              {/* Dynamic Fields Builder (Required / Optional Toggle) */}
              <div className="pt-3 border-t border-slate-100">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
                  <div>
                    <span className="font-bold text-slate-900 block">
                      অর্ডারের জন্য কি কি তথ্য / ডকুমেন্ট লাগবে?
                    </span>
                    <span className="text-[10px] text-slate-500">
                      যে তথ্য বা ডকুমেন্ট না দিলেও চলবে সেটির পাশে <b>&quot;ঐচ্ছিক&quot;</b> সিলেক্ট করে দিন
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleAddOptionalFileField}
                      className="px-2.5 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 font-bold text-[11px] rounded-lg transition-colors flex items-center gap-1"
                    >
                      <Paperclip className="w-3 h-3" />
                      <span>+ ঐচ্ছিক ডকুমেন্ট</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddField}
                      className="px-2.5 py-1 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 font-bold text-[11px] rounded-lg transition-colors flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+ ফিল্ড যোগ করুন</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {serviceForm.fields.map((field, idx) => (
                    <div
                      key={field.id}
                      className={`p-2.5 rounded-xl border space-y-2 transition-colors ${
                        field.required
                          ? 'bg-slate-50 border-slate-200'
                          : 'bg-emerald-50/50 border-emerald-200'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-400 text-xs w-4 shrink-0">{idx + 1}.</span>
                        <input
                          type="text"
                          required
                          value={field.label}
                          onChange={(e) => handleFieldPropChange(idx, 'label', e.target.value)}
                          placeholder="ফিল্ড বা ডকুমেন্টের নাম (উদাঃ জন্ম নিবন্ধন কপি)"
                          className="flex-1 min-w-0 p-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium outline-none focus:border-indigo-500"
                        />
                        {serviceForm.fields.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveField(idx)}
                            className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                            title="ফিল্ড মুছুন"
                          >
                            ✕
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pl-6">
                        <select
                          value={field.type}
                          onChange={(e) => handleFieldPropChange(idx, 'type', e.target.value)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium outline-none focus:border-indigo-500"
                        >
                          <option value="text">টেক্সট</option>
                          <option value="number">নাম্বার</option>
                          <option value="date">তারিখ (Date)</option>
                          <option value="tel">মোবাইল (Tel)</option>
                          <option value="file">ফাইল / ডকুমেন্ট (PDF/ছবি)</option>
                        </select>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={!field.required}
                          onClick={() => handleFieldPropChange(idx, 'required', !field.required)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                            field.required
                              ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-2xs'
                          }`}
                          title="ক্লিক করে আবশ্যক বা ঐচ্ছিক পরিবর্তন করুন"
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${
                              field.required ? 'bg-rose-500' : 'bg-white'
                            }`}
                          />
                          <span>{field.required ? 'আবশ্যক (দিতেই হবে)' : 'ঐচ্ছিক (না দিলেও চলবে)'}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowServiceModal(false)}
                  className="flex-1 py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 px-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-xs"
                >
                  {serviceModalMode === 'create' ? 'সেবা প্রকাশ করুন' : 'পরিবর্তন সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BALANCE ADJUST MODAL */}
      {adjustingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 text-slate-800 shadow-2xl border border-slate-200 animate-in fade-in zoom-in duration-150">
            <h4 className="font-bold text-base text-slate-900 mb-1">ব্যালেন্স সমন্বয়</h4>
            <p className="text-xs text-slate-500 mb-4">{adjustingUser.name} ({adjustingUser.phone})</p>
            <form onSubmit={handleApplyUserAdjust} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1 font-semibold">ধরণ</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustType('add')}
                    className={`py-1.5 px-3 rounded-xl border text-center font-bold ${
                      adjustType === 'add'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    + ব্যালেন্স যোগ
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustType('deduct')}
                    className={`py-1.5 px-3 rounded-xl border text-center font-bold ${
                      adjustType === 'deduct'
                        ? 'border-rose-600 bg-rose-50 text-rose-800'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    - ব্যালেন্স কর্তন
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-slate-600 mb-1 font-semibold">টাকার পরিমাণ (৳)</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(e.target.value)}
                  className="w-full p-2.5 border rounded-xl font-bold font-mono-nums"
                  placeholder="১০০"
                />
              </div>

              <div>
                <label className="block text-slate-600 mb-1 font-semibold">কারণ / নোট</label>
                <input
                  type="text"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="w-full p-2 border rounded-xl text-slate-800"
                  placeholder="উদাঃ অফার বোনাস বা ক্যাশ পেমেন্ট"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustingUser(null)}
                  className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl font-semibold text-slate-700"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className={`flex-1 py-2 text-white rounded-xl font-bold transition-colors ${
                    adjustType === 'add'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {adjustType === 'add' ? 'যোগ করুন' : 'কর্তন করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADMIN RESET CUSTOMER PASSWORD MODAL */}
      {resetPasswordUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 text-slate-800 shadow-2xl border border-slate-200 animate-in fade-in zoom-in duration-150">
            <div className="flex items-center gap-2.5 mb-2">
              <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-base text-slate-900 leading-tight">পাসওয়ার্ড রিসেট</h4>
                <p className="text-[11px] text-slate-500">
                  {resetPasswordUser.name} ({resetPasswordUser.phone})
                </p>
              </div>
            </div>

            {resetPassError && (
              <div className="mb-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {resetPassError}
              </div>
            )}

            <form onSubmit={handleResetCustomerPassword} className="space-y-3 text-xs mt-3">
              <div>
                <label className="block text-slate-700 mb-1 font-semibold">
                  গ্রাহকের জন্য নতুন পাসওয়ার্ড দিন
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type={showResetPass ? 'text' : 'password'}
                    required
                    minLength={4}
                    value={newCustomerPass}
                    onChange={(e) => setNewCustomerPass(e.target.value)}
                    placeholder="কমপক্ষে ৪ অক্ষরের পাসওয়ার্ড"
                    className="w-full pl-9 pr-10 py-2.5 border border-slate-200 focus:border-indigo-500 rounded-xl font-medium outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPass((v) => !v)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showResetPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetPasswordUser(null)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 rounded-xl font-semibold text-slate-700"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isResettingPass}
                  className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl font-bold transition-colors"
                >
                  {isResettingPass ? 'সংরক্ষণ হচ্ছে...' : 'নতুন পাসওয়ার্ড সেট'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADMIN DELETE USER CONFIRMATION MODAL */}
      {deletingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 text-slate-800 shadow-2xl border border-slate-200 animate-in fade-in zoom-in duration-150">
            <div className="flex items-center gap-2.5 mb-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-base text-slate-900 leading-tight">অ্যাকাউন্ট মুছে ফেলুন?</h4>
                <p className="text-[11px] text-slate-500">
                  {deletingUser.name} ({deletingUser.phone})
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1 mb-4">
              <div className="flex justify-between">
                <span className="text-slate-500">বর্তমান ব্যালেন্স:</span>
                <span className="font-bold font-mono-nums text-indigo-700">{formatTaka(deletingUser.balance)}</span>
              </div>
              {deletingUser.balance > 0 && (
                <p className="text-rose-700 font-semibold pt-1">
                  সতর্কতা: এই অ্যাকাউন্টে ব্যালেন্স রয়েছে! মুছে ফেললে অ্যাকাউন্টটি আর লগইন করা যাবে না।
                </p>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDeletingUser(null)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 rounded-xl font-semibold text-slate-700 text-xs"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={isDeletingUser}
                onClick={async () => {
                  setIsDeletingUser(true);
                  try {
                    await onDeleteUser(deletingUser.id);
                    setDeletingUser(null);
                  } finally {
                    setIsDeletingUser(false);
                  }
                }}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white rounded-xl font-bold text-xs transition-colors"
              >
                {isDeletingUser ? 'মুছে ফেলা হচ্ছে...' : 'হ্যাঁ, মুছে ফেলুন'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE / EDIT DRIVE OFFER MODAL */}
      {showOfferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 text-slate-800 shadow-2xl border border-slate-200 animate-in fade-in zoom-in duration-150 my-6">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Tag className="w-5 h-5 text-indigo-600" />
                <div>
                  <h4 className="font-bold text-base text-slate-900">
                    {offerModalMode === 'create' ? 'নতুন ড্রাইভ অফার প্রকাশ করুন' : 'ড্রাইভ অফার এডিট করুন'}
                  </h4>
                  <p className="text-xs text-slate-500">
                    প্রকাশ করার সাথে সাথেই কাস্টমারদের ডিসকাউন্ট অফার তালিকায় দেখা যাবে
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowOfferModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveOffer} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">অপারেটর *</label>
                  <select
                    value={offerForm.operator}
                    onChange={(e) => setOfferForm({ ...offerForm, operator: e.target.value as Operator })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 outline-none font-bold"
                  >
                    {Object.keys(OPERATORS).map((op) => (
                      <option key={op} value={op}>
                        {op} ({OPERATORS[op as Operator].nameBn})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">ক্যাটাগরি *</label>
                  <select
                    value={offerForm.category}
                    onChange={(e) =>
                      setOfferForm({ ...offerForm, category: e.target.value as OfferCategory })
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 outline-none font-semibold"
                  >
                    <option value="combo">কম্বো প্যাক (Combo)</option>
                    <option value="internet">ইন্টারনেট (Internet)</option>
                    <option value="minute">মিনিট প্যাক (Minute)</option>
                    <option value="cashback">ক্যাশব্যাক (Cashback)</option>
                    <option value="special">স্পেশাল অফার (Special)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">অফারের নাম / শিরোনাম *</label>
                <input
                  type="text"
                  required
                  value={offerForm.title}
                  onChange={(e) => setOfferForm({ ...offerForm, title: e.target.value })}
                  placeholder="উদাঃ 50 GB + 1000 মিনিট (৩০ দিন)"
                  className="w-full p-2.5 rounded-xl border border-slate-200 outline-none font-semibold"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={offerForm.description}
                  onChange={(e) => setOfferForm({ ...offerForm, description: e.target.value })}
                  placeholder="উদাঃ সারাদেশে চলবে, ব্যালেন্স চেক *121#"
                  className="w-full p-2.5 rounded-xl border border-slate-200 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">রেগুলার মূল্য (৳) *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={offerForm.regularPrice}
                    onChange={(e) =>
                      setOfferForm({ ...offerForm, regularPrice: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 outline-none font-mono-nums font-bold"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">অফার মূল্য (৳) *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={offerForm.offerPrice}
                    onChange={(e) =>
                      setOfferForm({ ...offerForm, offerPrice: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 outline-none font-mono-nums font-bold text-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">মেয়াদ *</label>
                  <input
                    type="text"
                    required
                    value={offerForm.validity}
                    onChange={(e) => setOfferForm({ ...offerForm, validity: e.target.value })}
                    placeholder="উদাঃ ৩০ দিন"
                    className="w-full p-2.5 rounded-xl border border-slate-200 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">এরিয়া / বিভাগ *</label>
                  <input
                    type="text"
                    required
                    value={offerForm.division}
                    onChange={(e) => setOfferForm({ ...offerForm, division: e.target.value })}
                    placeholder="উদাঃ সারাদেশে চলবে"
                    className="w-full p-2.5 rounded-xl border border-slate-200 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">ট্যাগ / ব্যাজ (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    value={offerForm.tag}
                    onChange={(e) => setOfferForm({ ...offerForm, tag: e.target.value })}
                    placeholder="উদাঃ হট ডিল 🔥"
                    className="w-full p-2.5 rounded-xl border border-slate-200 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">স্ট্যাটাস</label>
                  <select
                    value={offerForm.active ? 'active' : 'inactive'}
                    onChange={(e) => setOfferForm({ ...offerForm, active: e.target.value === 'active' })}
                    className={`w-full p-2.5 rounded-xl border outline-none font-bold ${
                      offerForm.active ? 'text-emerald-700 bg-emerald-50' : 'text-slate-600'
                    }`}
                  >
                    <option value="active">চালু (Active)</option>
                    <option value="inactive">বন্ধ (Off)</option>
                  </select>
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-between">
                <span className="font-semibold">গ্রাহক সাশ্রয় / ডিসকাউন্ট:</span>
                <span className="font-mono-nums font-extrabold text-sm">
                  {formatTaka(Math.max(0, offerForm.regularPrice - offerForm.offerPrice))}
                </span>
              </div>

              <div className="flex gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowOfferModal(false)}
                  className="flex-1 py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 px-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-xs flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{offerModalMode === 'create' ? 'অফার প্রকাশ করুন' : 'পরিবর্তন সংরক্ষণ করুন'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
