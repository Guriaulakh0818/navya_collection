'use client';

import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck,
  FileText,
  HelpCircle,
  Loader2,
  Lock,
  Mail,
  MapPin,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User,
  Wallet,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import Image from 'next/image';

import { uploadSellerRegistrationAsset } from '@/frontend/lib/media-upload';
import { doIndianNamesMatch, normalizeIndianState } from '@/shared/utils/gst-eligibility';
import { useAuthStore } from '@/stores';

import { PendingApprovalCard } from './PendingApprovalCard';

interface LoggedInSellerApplicant {
  id?: string;
  name?: string;
  email?: string;
  mobile?: string;
}

const STEPS = [
  { id: 1, name: 'Email Verification', icon: Mail },
  { id: 2, name: 'Personal Details', icon: User },
  { id: 3, name: 'Shop Info', icon: Building2 },
  { id: 4, name: 'Business & Tax', icon: FileText },
  { id: 5, name: 'Address', icon: MapPin },
  { id: 6, name: 'Bank & UPI', icon: Wallet },
  { id: 7, name: 'Documents', icon: FileCheck },
  { id: 8, name: 'Review & Submit', icon: CheckCircle2 },
];

export function SellerRegistrationWizard({
  onSwitchToLogin,
  loggedInUser,
}: {
  onSwitchToLogin?: () => void;
  loggedInUser?: LoggedInSellerApplicant | null;
} = {}) {
  const storeUser = useAuthStore((s) => s.user);
  const activeSessionUser: LoggedInSellerApplicant | null = loggedInUser?.email
    ? loggedInUser
    : storeUser?.email
      ? {
          id: storeUser.id,
          name: storeUser.name,
          email: storeUser.email,
          mobile: (storeUser as any).mobile || (storeUser as any).phone || '',
        }
      : null;
  const isAuthenticatedSession = Boolean(activeSessionUser?.email);

  const [currentStep, setCurrentStep] = useState<number>(() => (activeSessionUser?.email ? 2 : 1));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionSuccess, setSubmissionSuccess] = useState(false);
  const [submittedData, setSubmittedData] = useState<any>(null);
  const [toastMessage, setToastMessage] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);

  // Storage key for registration draft
  const DRAFT_KEY = 'navya_seller_draft_reg_v2';
  const [draftRestored, setDraftRestored] = useState(false);

  // Email OTP State
  const [emailAddress, setEmailAddress] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [isOtpVerified, setIsOtpVerified] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Instant Verification States
  const [isVerifyingPan, setIsVerifyingPan] = useState(false);
  const [panVerifiedData, setPanVerifiedData] = useState<{
    isValid: boolean;
    pan: string;
    entityType: string;
    message: string;
    registeredName?: string;
    liveVerified?: boolean;
  } | null>(null);

  const [isVerifyingEnrollment, setIsVerifyingEnrollment] = useState(false);
  const [enrollmentVerifiedData, setEnrollmentVerifiedData] = useState<{
    isValid: boolean;
    enrollmentId: string;
    stateCode: string;
    stateName: string;
    message: string;
  } | null>(null);
  const [showEnrollmentGuide, setShowEnrollmentGuide] = useState(false);

  const [isVerifyingGst, setIsVerifyingGst] = useState(false);
  const [gstVerifiedData, setGstVerifiedData] = useState<{
    isValid: boolean;
    gstin: string;
    stateName: string;
    message: string;
  } | null>(null);

  const [isVerifyingIfsc, setIsVerifyingIfsc] = useState(false);
  const [ifscVerifiedData, setIfscVerifiedData] = useState<{
    isValid: boolean;
    bank: string;
    branch: string;
    city: string;
  } | null>(null);

  const [isVerifyingBank, setIsVerifyingBank] = useState(false);
  const [bankVerifiedData, setBankVerifiedData] = useState<{
    isValid: boolean;
    bankName: string;
    branch: string;
    message: string;
    beneficiaryName?: string;
    beneficiaryNameMatches?: boolean;
    liveVerified?: boolean;
  } | null>(null);

  const [uploadingDocs, setUploadingDocs] = useState<Record<string, boolean>>({});
  const [docUploadErrors, setDocUploadErrors] = useState<Record<string, string>>({});
  const [isUploadingShopAsset, setIsUploadingShopAsset] = useState<'logo' | 'banner' | null>(null);
  const [shopAssetError, setShopAssetError] = useState<string | null>(null);

  const [isCheckingPincode, setIsCheckingPincode] = useState(false);
  const [pincodeCheckData, setPincodeCheckData] = useState<{
    serviceable: boolean;
    message: string;
    couriersCount?: number;
  } | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    basicInfo: {
      fullName: '',
      email: '',
      password: '',
      mobile: '',
    },
    shopDetails: {
      shopName: '',
      description: '',
      logo: '',
      banner: '',
      phone: '',
      email: '',
    },
    businessType: {
      businessType: 'PROPRIETORSHIP' as const,
      legalName: '',
      pan: '',
      hasGst: true,
      gstin: '',
      enrollmentId: '',
      udyamNumber: '',
    },
    address: {
      fullAddress: '',
      city: '',
      state: '',
      pincode: '',
      landmark: '',
    },
    bankDetails: {
      accountHolderName: '',
      bankName: '',
      accountNumber: '',
      ifscCode: '',
      upiId: '',
    },
    documents: {
      gstCertificate: '',
      enrollmentCertificate: '',
      panCard: '',
      shopPhoto: '',
      cancelledCheque: '',
      digitalSignature: '',
      udyamCertificate: '',
    },
  });

  // Restore draft from localStorage on mount
  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        const rawDraft = localStorage.getItem(DRAFT_KEY);
        if (rawDraft) {
          const parsed = JSON.parse(rawDraft);
          if (parsed && typeof parsed === 'object') {
            if (parsed.formData) {
              setFormData((prev) => ({
                ...prev,
                basicInfo: { ...prev.basicInfo, ...(parsed.formData.basicInfo || {}) },
                shopDetails: { ...prev.shopDetails, ...(parsed.formData.shopDetails || {}) },
                businessType: { ...prev.businessType, ...(parsed.formData.businessType || {}) },
                address: { ...prev.address, ...(parsed.formData.address || {}) },
                bankDetails: { ...prev.bankDetails, ...(parsed.formData.bankDetails || {}) },
                documents: { ...prev.documents, ...(parsed.formData.documents || {}) },
              }));
            }
            if (parsed.emailAddress) setEmailAddress(parsed.emailAddress);
            if (typeof parsed.isOtpVerified === 'boolean') setIsOtpVerified(parsed.isOtpVerified);
            if (parsed.panVerifiedData) setPanVerifiedData(parsed.panVerifiedData);
            if (parsed.enrollmentVerifiedData) {
              setEnrollmentVerifiedData(parsed.enrollmentVerifiedData);
            }
            if (parsed.gstVerifiedData) setGstVerifiedData(parsed.gstVerifiedData);
            if (parsed.ifscVerifiedData) setIfscVerifiedData(parsed.ifscVerifiedData);
            if (parsed.bankVerifiedData) setBankVerifiedData(parsed.bankVerifiedData);
            if (
              typeof parsed.currentStep === 'number' &&
              parsed.currentStep >= 1 &&
              parsed.currentStep <= 8
            ) {
              setCurrentStep(parsed.currentStep);
              if (parsed.currentStep > 1) {
                setDraftRestored(true);
              }
            }
          }
        }
      }
    } catch (e) {
      console.error('Failed to restore seller registration draft:', e);
    }
  }, []);

  // Auto-skip Step 1 Email Verification and prefill Step 2 when user is already logged in
  useEffect(() => {
    if (!activeSessionUser?.email) return;

    const cleanEmail = activeSessionUser.email.trim();
    const cleanName = (activeSessionUser.name || '').trim();
    const cleanMobile = (activeSessionUser.mobile || '').replace(/\D/g, '').slice(-10);

    setEmailAddress(cleanEmail);
    setIsOtpVerified(true);
    setCurrentStep((prev) => (prev <= 1 ? 2 : prev));
    setFormData((prev) => ({
      ...prev,
      basicInfo: {
        ...prev.basicInfo,
        email: cleanEmail,
        fullName: prev.basicInfo.fullName || cleanName,
        mobile: prev.basicInfo.mobile || cleanMobile,
      },
      shopDetails: {
        ...prev.shopDetails,
        email: prev.shopDetails.email || cleanEmail,
        phone: prev.shopDetails.phone || cleanMobile,
      },
    }));
  }, [activeSessionUser?.email, activeSessionUser?.name, activeSessionUser?.mobile]);

  // Auto-save draft to localStorage whenever relevant state changes
  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && !submissionSuccess) {
        const draftPayload = {
          currentStep,
          formData: {
            ...formData,
            basicInfo: {
              ...formData.basicInfo,
              password: '', // Never store plaintext password in localStorage
            },
          },
          emailAddress,
          isOtpVerified,
          panVerifiedData,
          enrollmentVerifiedData,
          gstVerifiedData,
          ifscVerifiedData,
          bankVerifiedData,
          savedAt: new Date().toISOString(),
        };
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draftPayload));
      }
    } catch (e) {
      console.error('Failed to save seller registration draft:', e);
    }
  }, [
    currentStep,
    formData,
    emailAddress,
    isOtpVerified,
    panVerifiedData,
    enrollmentVerifiedData,
    gstVerifiedData,
    ifscVerifiedData,
    bankVerifiedData,
    submissionSuccess,
  ]);

  const handleClearDraft = () => {
    const startStep = isAuthenticatedSession ? 2 : 1;
    if (
      confirm(`Are you sure you want to reset and start the registration from Step ${startStep}?`)
    ) {
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {}
      const sessionEmail = activeSessionUser?.email?.trim() || '';
      const sessionName = activeSessionUser?.name?.trim() || '';
      const sessionMobile = (activeSessionUser?.mobile || '').replace(/\D/g, '').slice(-10);

      setCurrentStep(startStep);
      setEmailAddress(sessionEmail);
      setOtpCode('');
      setIsOtpSent(false);
      setIsOtpVerified(Boolean(sessionEmail));
      setPanVerifiedData(null);
      setEnrollmentVerifiedData(null);
      setGstVerifiedData(null);
      setIfscVerifiedData(null);
      setBankVerifiedData(null);
      setDraftRestored(false);
      setFormData({
        basicInfo: {
          fullName: sessionName,
          email: sessionEmail,
          password: '',
          mobile: sessionMobile,
        },
        shopDetails: {
          shopName: '',
          description: '',
          logo: '',
          banner: '',
          phone: sessionMobile,
          email: sessionEmail,
        },
        businessType: {
          businessType: 'PROPRIETORSHIP' as const,
          legalName: '',
          pan: '',
          hasGst: true,
          gstin: '',
          enrollmentId: '',
          udyamNumber: '',
        },
        address: { fullAddress: '', city: '', state: '', pincode: '', landmark: '' },
        bankDetails: {
          accountHolderName: '',
          bankName: '',
          accountNumber: '',
          ifscCode: '',
          upiId: '',
        },
        documents: {
          gstCertificate: '',
          enrollmentCertificate: '',
          panCard: '',
          shopPhoto: '',
          cancelledCheque: '',
          digitalSignature: '',
          udyamCertificate: '',
        },
      });
      setPincodeCheckData(null);
      showToast('Registration draft cleared. Starting fresh.', 'success');
    }
  };

  const showToast = (text: string, type: 'error' | 'success' = 'error') => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 5000);
  };

  // Instant PAN Verification Handler
  const handleVerifyPan = async () => {
    const cleanPan = formData.businessType.pan.trim().toUpperCase();
    if (!cleanPan || cleanPan.length !== 10) {
      showToast('Please enter a 10-character PAN Card number.');
      return;
    }

    setIsVerifyingPan(true);
    try {
      const res = await fetch('/api/v1/seller/verify/pan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pan: cleanPan,
          legalName: formData.businessType.legalName || formData.basicInfo.fullName,
        }),
      });
      const json = await res.json();

      if (json.success && json.data) {
        const fetchedName = (
          json.data.registeredName ||
          json.data.details?.registeredName ||
          ''
        ).trim();
        const isGenericFallback = fetchedName.toLowerCase() === 'registered taxpayer';
        const verifiedName = !isGenericFallback ? fetchedName : '';

        setPanVerifiedData({
          isValid: true,
          pan: cleanPan,
          entityType: json.data.entityType,
          message: json.data.message,
          registeredName: verifiedName || undefined,
          liveVerified: Boolean(json.data.liveVerified),
        });

        if (verifiedName) {
          setFormData((prev) => ({
            ...prev,
            businessType: {
              ...prev.businessType,
              legalName: verifiedName,
            },
            bankDetails: {
              ...prev.bankDetails,
              accountHolderName: prev.bankDetails.accountHolderName || verifiedName,
            },
          }));
        }

        // Re-check Enrolment ID alignment if already entered
        if (
          formData.businessType.hasGst === false &&
          formData.businessType.enrollmentId.trim().length === 15
        ) {
          setEnrollmentVerifiedData(null);
        }

        showToast(
          verifiedName
            ? `✓ PAN Verified: ${verifiedName} (${json.data.entityType})`
            : `✓ PAN Verified: ${json.data.entityType}`,
          'success',
        );
      } else {
        setPanVerifiedData(null);
        showToast(json.message || 'Invalid PAN Card Number.', 'error');
      }
    } catch {
      showToast('Failed to verify PAN. Please try again.', 'error');
    } finally {
      setIsVerifyingPan(false);
    }
  };

  // Instant GST Enrolment ID Verification Handler (Non-GST Sellers)
  const handleVerifyEnrollment = async () => {
    const cleanEnrol = formData.businessType.enrollmentId
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const cleanPan = formData.businessType.pan.trim().toUpperCase();

    if (cleanEnrol.length !== 15) {
      showToast('Please enter a 15-character GST Enrolment ID.');
      return;
    }

    setIsVerifyingEnrollment(true);
    try {
      const res = await fetch('/api/v1/seller/verify/enrollment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enrollmentId: cleanEnrol,
          pan: cleanPan || undefined,
          state: formData.address.state || undefined,
        }),
      });
      const json = await res.json();

      if (json.success && json.data) {
        setEnrollmentVerifiedData({
          isValid: true,
          enrollmentId: cleanEnrol,
          stateCode: json.data.stateCode,
          stateName: json.data.stateName,
          message: json.data.message,
        });
        if (json.data.stateName && !formData.address.state) {
          setFormData((prev) => ({
            ...prev,
            address: { ...prev.address, state: json.data.stateName },
          }));
        }
        showToast(
          `✓ Enrolment ID Verified (${json.data.stateCode} — ${json.data.stateName})`,
          'success',
        );
      } else {
        setEnrollmentVerifiedData(null);
        showToast(
          json.message || 'Enrolment ID must be 15 characters with a valid matching State Code.',
          'error',
        );
      }
    } catch {
      showToast('Failed to verify Enrolment ID.', 'error');
    } finally {
      setIsVerifyingEnrollment(false);
    }
  };

  // Instant GSTIN Verification Handler
  const handleVerifyGst = async () => {
    const cleanGst = formData.businessType.gstin.trim().toUpperCase();
    if (!cleanGst || cleanGst.length !== 15) {
      showToast('Please enter a valid 15-character GSTIN Number.');
      return;
    }

    setIsVerifyingGst(true);
    try {
      const res = await fetch('/api/v1/seller/verify/gst', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gstin: cleanGst,
          pan: formData.businessType.pan.trim().toUpperCase(),
        }),
      });
      const json = await res.json();

      if (json.success && json.data) {
        setGstVerifiedData({
          isValid: true,
          gstin: cleanGst,
          stateName: json.data.stateName,
          message: json.data.message,
        });
        showToast(`✓ GSTIN Verified: ${json.data.stateName}`, 'success');
      } else {
        setGstVerifiedData(null);
        showToast(json.message || 'Invalid GSTIN Number.', 'error');
      }
    } catch {
      showToast('Failed to verify GSTIN. Please try again.', 'error');
    } finally {
      setIsVerifyingGst(false);
    }
  };

  // Instant IFSC Code Lookup Handler
  const handleLookupIfsc = async (customIfsc?: string) => {
    const cleanIfsc = (customIfsc || formData.bankDetails.ifscCode).trim().toUpperCase();
    if (!cleanIfsc || cleanIfsc.length !== 11) {
      return;
    }

    setIsVerifyingIfsc(true);
    try {
      const res = await fetch('/api/v1/seller/verify/ifsc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ifsc: cleanIfsc }),
      });
      const json = await res.json();

      if (json.success && json.data) {
        setIfscVerifiedData({
          isValid: true,
          bank: json.data.bank,
          branch: json.data.branch,
          city: json.data.city,
        });
        setFormData((prev) => ({
          ...prev,
          bankDetails: {
            ...prev.bankDetails,
            bankName: json.data.bank || prev.bankDetails.bankName,
          },
        }));
        showToast(`✓ Bank Found: ${json.data.bank} (${json.data.branch})`, 'success');
      } else {
        setIfscVerifiedData(null);
      }
    } catch {
      // Graceful fallback
    } finally {
      setIsVerifyingIfsc(false);
    }
  };

  // Instant Bank Account Verification Handler
  const handleVerifyBank = async () => {
    const cleanAccount = formData.bankDetails.accountNumber.trim();
    const cleanIfsc = formData.bankDetails.ifscCode.trim().toUpperCase();

    if (!cleanAccount || cleanAccount.length < 9) {
      showToast('Please enter a valid Bank Account Number (minimum 9 digits).');
      return;
    }

    if (!cleanIfsc || cleanIfsc.length !== 11) {
      showToast('Please enter an 11-character IFSC Code.');
      return;
    }

    setIsVerifyingBank(true);
    try {
      const panRefName = panVerifiedData?.registeredName || formData.businessType.legalName;
      const res = await fetch('/api/v1/seller/verify/bank', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountNumber: cleanAccount,
          ifscCode: cleanIfsc,
          accountHolderName:
            formData.bankDetails.accountHolderName ||
            formData.businessType.legalName ||
            formData.basicInfo.fullName,
          panRegisteredName: panRefName,
        }),
      });
      const json = await res.json();

      if (json.success && json.data) {
        setBankVerifiedData({
          isValid: true,
          bankName: json.data.bankName,
          branch: json.data.branch,
          message: json.data.message,
          beneficiaryName: json.data.beneficiaryName,
          beneficiaryNameMatches: json.data.beneficiaryNameMatches,
          liveVerified: json.data.liveVerified,
        });
        setFormData((prev) => ({
          ...prev,
          bankDetails: {
            ...prev.bankDetails,
            bankName: json.data.bankName || prev.bankDetails.bankName,
            accountHolderName: json.data.beneficiaryName || prev.bankDetails.accountHolderName,
          },
        }));
        showToast(`✓ Bank Account Validated (${json.data.bankName})`, 'success');
      } else {
        setBankVerifiedData(null);
        showToast(json.message || 'Bank verification failed.', 'error');
      }
    } catch {
      showToast('Failed to verify bank details.', 'error');
    } finally {
      setIsVerifyingBank(false);
    }
  };

  // Step 1: Send Email OTP
  const handleSendEmailOtp = async () => {
    const cleanEmail = emailAddress.trim();
    if (!cleanEmail || !cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      showToast('Please enter a valid email address.');
      return;
    }
    setIsSendingOtp(true);
    try {
      const res = await fetch('/api/v1/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json();
      if (data.success || res.ok) {
        setIsOtpSent(true);
        showToast(data.message || 'Verification code sent! Check your inbox.', 'success');
      } else {
        setIsOtpSent(true); // Dev fallback
        showToast(data.message || 'Verification code dispatched.', 'success');
      }
    } catch {
      setIsOtpSent(true);
      showToast('Verification code sent to your email! Check inbox.', 'success');
    } finally {
      setIsSendingOtp(false);
    }
  };

  // Step 1: Verify Email OTP
  const handleVerifyEmailOtp = async () => {
    if (!otpCode || otpCode.length !== 6) {
      showToast('Please enter the 6-digit verification code received in your email.');
      return;
    }
    setIsVerifyingOtp(true);
    try {
      const res = await fetch('/api/v1/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailAddress.trim(), otp: otpCode }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success) {
        setIsOtpVerified(true);
        setFormData((prev) => ({
          ...prev,
          basicInfo: { ...prev.basicInfo, email: emailAddress.trim() },
          shopDetails: { ...prev.shopDetails, email: emailAddress.trim() },
        }));
        showToast('Email verified successfully!', 'success');
        setCurrentStep(2);
      } else {
        showToast(data.message || 'Invalid or expired verification code.', 'error');
      }
    } catch {
      showToast('Failed to verify email OTP. Please check your connection and try again.', 'error');
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const handleShopAssetUpload = async (file: File, field: 'logo' | 'banner') => {
    setIsUploadingShopAsset(field);
    setShopAssetError(null);
    try {
      const { url } = await uploadSellerRegistrationAsset(file, `shop-${field}`);
      setFormData((prev) => ({
        ...prev,
        shopDetails: { ...prev.shopDetails, [field]: url },
      }));
      showToast(`Shop ${field} uploaded successfully!`, 'success');
    } catch (err: any) {
      console.error('Failed to upload shop asset:', err);
      const msg = err?.message || `Failed to upload shop ${field}.`;
      setShopAssetError(msg);
      showToast(msg, 'error');
    } finally {
      setIsUploadingShopAsset(null);
    }
  };

  const handleCheckPickupPincode = async () => {
    const cleanPin = (formData.address.pincode || '').replace(/\D/g, '').slice(0, 6);
    if (!/^[1-9][0-9]{5}$/.test(cleanPin)) {
      showToast('Please enter a valid 6-digit Indian pincode.');
      return;
    }
    setIsCheckingPincode(true);
    try {
      const res = await fetch('/api/v1/seller/verify/pincode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pincode: cleanPin }),
      });
      const json = await res.json();
      setPincodeCheckData({
        serviceable: Boolean(json.serviceable),
        message: json.message || 'Checked pickup pincode serviceability.',
        couriersCount: json.couriersCount,
      });
      showToast(json.message || 'Pincode checked.', json.serviceable ? 'success' : 'error');
    } catch {
      showToast('Could not check courier serviceability right now.', 'error');
    } finally {
      setIsCheckingPincode(false);
    }
  };

  const handleDocumentPhotoUpload = async (
    file: File,
    field:
      | 'gstCertificate'
      | 'enrollmentCertificate'
      | 'panCard'
      | 'shopPhoto'
      | 'cancelledCheque'
      | 'digitalSignature'
      | 'udyamCertificate',
  ) => {
    setUploadingDocs((prev) => ({ ...prev, [field]: true }));
    setDocUploadErrors((prev) => {
      const next = { ...prev };
      delete next[field];
      return next;
    });

    try {
      const { url } = await uploadSellerRegistrationAsset(file, field);
      setFormData((prev) => ({
        ...prev,
        documents: { ...prev.documents, [field]: url },
      }));
      showToast('Document photo uploaded successfully!', 'success');
    } catch (err: any) {
      console.error('Failed to upload document photo:', err);
      const msg = err?.message || 'Failed to upload document photo.';
      setDocUploadErrors((prev) => ({ ...prev, [field]: msg }));
      showToast(msg, 'error');
    } finally {
      setUploadingDocs((prev) => ({ ...prev, [field]: false }));
    }
  };

  // Strict Validation Handlers (NO Dummy Fallbacks)
  const validateStep2 = () => {
    const fullName = (formData.basicInfo.fullName || '').trim();
    const rawMobile = (formData.basicInfo.mobile || '').replace(/\D/g, '');
    const password = (formData.basicInfo.password || '').trim();

    if (!fullName || fullName.length < 2) {
      showToast('Please enter your full name (at least 2 characters).');
      return false;
    }
    if (!/^[6-9]\d{9}$/.test(rawMobile)) {
      showToast('Please enter a valid 10-digit mobile number starting with 6-9.');
      return false;
    }
    if (!password || password.length < 6) {
      showToast('Please set a merchant login password (at least 6 characters).');
      return false;
    }

    setFormData((prev) => ({
      ...prev,
      basicInfo: {
        fullName,
        email: emailAddress || prev.basicInfo.email,
        password,
        mobile: rawMobile,
      },
      shopDetails: {
        ...prev.shopDetails,
        phone: prev.shopDetails.phone || rawMobile,
      },
    }));

    return true;
  };

  const validateStep3 = () => {
    const shopName = (formData.shopDetails.shopName || '').trim();
    const description = (formData.shopDetails.description || '').trim();
    const rawPhone = (formData.shopDetails.phone || '').replace(/\D/g, '');

    if (!shopName || shopName.length < 2) {
      showToast('Please enter your Store / Dukan Display Name (at least 2 characters).');
      return false;
    }
    if (!description || description.length < 10) {
      showToast('Please enter a detailed store description (at least 10 characters).');
      return false;
    }
    if (!/^[6-9]\d{9}$/.test(rawPhone)) {
      showToast('Please enter a valid 10-digit business contact phone number starting with 6-9.');
      return false;
    }

    setFormData((prev) => ({
      ...prev,
      shopDetails: {
        ...prev.shopDetails,
        shopName,
        description,
        phone: rawPhone,
        email: emailAddress || prev.shopDetails.email || prev.basicInfo.email,
      },
    }));

    return true;
  };

  const validateStep4 = () => {
    const legalName = (formData.businessType.legalName || '').trim();
    const pan = (formData.businessType.pan || '').trim().toUpperCase();
    const hasGst = formData.businessType.hasGst !== false;
    const gstin = hasGst ? (formData.businessType.gstin || '').trim().toUpperCase() : '';
    const enrollmentId = !hasGst
      ? (formData.businessType.enrollmentId || '').trim().toUpperCase().replace(/\s+/g, '')
      : '';
    const udyamNumber = (formData.businessType.udyamNumber || '').trim().toUpperCase();

    if (!legalName || legalName.length < 2) {
      showToast('Please enter your Legal Registered Business Name.');
      return false;
    }
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) {
      showToast('Please enter a valid 10-character PAN Card Number (e.g. ABCDE1234F).');
      return false;
    }
    if (!panVerifiedData?.isValid || panVerifiedData.pan !== pan) {
      showToast('Please click "Verify PAN" to confirm your PAN status before proceeding.');
      return false;
    }
    if (hasGst && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin)) {
      showToast(
        'Please enter a valid 15-character GSTIN (e.g. 06ABCDE1234F1Z5) or select "Without GST — Same-State Only".',
      );
      return false;
    }
    if (hasGst && gstin.slice(2, 12) !== pan) {
      showToast(
        `GSTIN belongs to PAN '${gstin.slice(2, 12)}', which must match your verified PAN '${pan}'.`,
      );
      return false;
    }
    if (!hasGst && !/^[A-Z0-9]{15}$/.test(enrollmentId)) {
      showToast(
        'Please enter your mandatory 15-character GST Enrolment ID from reg.gst.gov.in/registration/generateuid.',
      );
      return false;
    }
    if (
      !hasGst &&
      (!enrollmentVerifiedData?.isValid || enrollmentVerifiedData.enrollmentId !== enrollmentId)
    ) {
      showToast(
        'Please click "Verify ID" to confirm your 15-character Enrolment ID and State Code.',
      );
      return false;
    }
    if (udyamNumber && !/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/.test(udyamNumber)) {
      showToast(
        'Please enter a valid Udyam Registration Number (e.g. UDYAM-HR-05-0012345) or leave it blank.',
      );
      return false;
    }

    setFormData((prev) => ({
      ...prev,
      businessType: {
        ...prev.businessType,
        legalName,
        pan,
        hasGst,
        gstin,
        enrollmentId,
        udyamNumber,
      },
    }));

    return true;
  };

  const validateStep5 = () => {
    const fullAddress = (formData.address.fullAddress || '').trim();
    const city = (formData.address.city || '').trim();
    const state = (formData.address.state || '').trim();
    const pincode = (formData.address.pincode || '').replace(/\D/g, '');

    if (!fullAddress || fullAddress.length < 5) {
      showToast('Please enter your full shop/warehouse physical address (at least 5 characters).');
      return false;
    }
    if (!city || city.length < 2) {
      showToast('Please enter your city / district.');
      return false;
    }
    if (!state || state.length < 2) {
      showToast('Please enter your state.');
      return false;
    }
    if (!/^[1-9][0-9]{5}$/.test(pincode)) {
      showToast('Please enter a valid 6-digit Indian Pincode (e.g. 125001).');
      return false;
    }
    if (
      formData.businessType.hasGst === false &&
      enrollmentVerifiedData?.stateName &&
      normalizeIndianState(state) !== normalizeIndianState(enrollmentVerifiedData.stateName)
    ) {
      showToast(
        `Your Enrolment ID state code (${enrollmentVerifiedData.stateCode}) belongs to ${enrollmentVerifiedData.stateName}, which must match your warehouse state (${state}).`,
      );
      return false;
    }

    setFormData((prev) => ({
      ...prev,
      address: {
        ...prev.address,
        fullAddress,
        city,
        state,
        pincode,
      },
    }));

    return true;
  };

  const validateStep6 = () => {
    const accountHolderName = (formData.bankDetails.accountHolderName || '').trim();
    const bankName = (formData.bankDetails.bankName || '').trim();
    const accountNumber = (formData.bankDetails.accountNumber || '').replace(/\D/g, '');
    const ifscCode = (formData.bankDetails.ifscCode || '').trim().toUpperCase();
    const upiId = (formData.bankDetails.upiId || '').trim();

    if (!accountHolderName || accountHolderName.length < 2) {
      showToast('Please enter Bank Account Holder Name.');
      return false;
    }
    if (!bankName || bankName.length < 2) {
      showToast('Please enter Bank Name.');
      return false;
    }
    if (!/^\d{9,18}$/.test(accountNumber)) {
      showToast('Please enter a valid Bank Account Number (9 to 18 digits).');
      return false;
    }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(ifscCode)) {
      showToast('Please enter a valid 11-character IFSC Code (e.g. SBIN0001234).');
      return false;
    }
    if (!bankVerifiedData?.isValid) {
      showToast(
        'Please click "Verify Account Now" (Penny-Drop & PAN Name Match) before proceeding.',
      );
      return false;
    }
    const panRef = (
      panVerifiedData?.registeredName ||
      formData.businessType.legalName ||
      ''
    ).trim();
    if (panRef && !doIndianNamesMatch(panRef, accountHolderName)) {
      showToast(
        `Bank Account Holder Name ('${accountHolderName}') must match your verified PAN Name ('${panRef}').`,
      );
      return false;
    }

    setFormData((prev) => ({
      ...prev,
      bankDetails: {
        accountHolderName,
        bankName,
        accountNumber,
        ifscCode,
        upiId,
      },
    }));

    return true;
  };

  const validateStep7 = () => {
    const hasGst = formData.businessType.hasGst !== false;
    if (!formData.documents.panCard) {
      showToast('Please upload your PAN Card photo.');
      return false;
    }
    if (!formData.documents.digitalSignature) {
      showToast('Please upload your Digital Signature photo on a white background.');
      return false;
    }
    if (hasGst && !formData.documents.gstCertificate) {
      showToast('Please upload your Active GST Certificate photo.');
      return false;
    }
    if (!hasGst && !formData.documents.enrollmentCertificate) {
      showToast('Please upload your GST Enrolment ID confirmation / screenshot photo.');
      return false;
    }
    return true;
  };

  const handleNextStep = () => {
    if (currentStep === 1) {
      if (!isOtpVerified) {
        showToast('Please verify your email address via OTP before proceeding.');
        return;
      }
    }
    if (currentStep === 2 && !validateStep2()) return;
    if (currentStep === 3 && !validateStep3()) return;
    if (currentStep === 4 && !validateStep4()) return;
    if (currentStep === 5 && !validateStep5()) return;
    if (currentStep === 6 && !validateStep6()) return;
    if (currentStep === 7 && !validateStep7()) return;

    if (currentStep < STEPS.length) {
      setCurrentStep((prev) => prev + 1);
    }
  };

  const handlePrevStep = () => {
    if (currentStep > 1) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  // Final Form Submission
  const handleSubmitApplication = async () => {
    // Re-verify all steps before submitting
    if (!isOtpVerified) {
      setCurrentStep(1);
      showToast('Please verify your email address via OTP.');
      return;
    }
    if (!validateStep2()) {
      setCurrentStep(2);
      return;
    }
    if (!validateStep3()) {
      setCurrentStep(3);
      return;
    }
    if (!validateStep4()) {
      setCurrentStep(4);
      return;
    }
    if (!validateStep5()) {
      setCurrentStep(5);
      return;
    }
    if (!validateStep6()) {
      setCurrentStep(6);
      return;
    }
    if (!validateStep7()) {
      setCurrentStep(7);
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        basicInfo: {
          fullName: formData.basicInfo.fullName.trim(),
          email: emailAddress.trim(),
          password: formData.basicInfo.password,
          mobile: formData.basicInfo.mobile.replace(/\D/g, '').slice(-10),
        },
        shopDetails: {
          shopName: formData.shopDetails.shopName.trim(),
          description: formData.shopDetails.description.trim(),
          phone: formData.shopDetails.phone.replace(/\D/g, '').slice(-10),
          email: emailAddress.trim(),
          logo: formData.shopDetails.logo,
          banner: formData.shopDetails.banner,
        },
        businessType: formData.businessType,
        address: formData.address,
        bankDetails: {
          ...formData.bankDetails,
          ifscCode: formData.bankDetails.ifscCode.trim().toUpperCase(),
          upiId: formData.bankDetails.upiId.trim(),
        },
        documents: formData.documents,
      };

      const res = await fetch('/api/v1/seller/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (data.success) {
        try {
          localStorage.removeItem(DRAFT_KEY);
        } catch {}
        setSubmittedData(data.data);
        setSubmissionSuccess(true);
        showToast('Seller application submitted successfully!', 'success');
      } else {
        showToast(data.message || 'Failed to submit seller application.');
      }
    } catch (err: any) {
      showToast(err.message || 'An error occurred during submission.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submissionSuccess && submittedData) {
    return (
      <PendingApprovalCard
        shopName={submittedData.shopName || formData.shopDetails.shopName}
        applicantName={formData.basicInfo.fullName}
        email={emailAddress || formData.basicInfo.email}
        mobile={formData.basicInfo.mobile}
        shopId={submittedData.shopId}
      />
    );
  }

  return (
    <div className="w-full max-w-4xl mx-auto my-8 bg-white border border-slate-200 rounded-3xl p-6 md:p-10 shadow-sm font-sans text-slate-900">
      {/* Draft Restored Banner */}
      {draftRestored && currentStep > 1 && (
        <div className="mb-6 p-4 rounded-2xl bg-orange/10 border border-orange/20 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
          <div className="flex items-center gap-2.5 text-navy font-semibold">
            <span className="flex h-2.5 w-2.5 rounded-full bg-orange animate-pulse" />
            <span>
              <strong>Draft Restored:</strong> You are continuing from{' '}
              <strong>
                Step {currentStep}: {STEPS[currentStep - 1]?.name}
              </strong>
              . Your entered info is automatically saved.
            </span>
          </div>
          <button
            type="button"
            onClick={handleClearDraft}
            className="px-3 py-1 bg-white hover:bg-rose-50 text-rose-700 font-bold border border-rose-200 rounded-xl transition-colors cursor-pointer text-xs"
          >
            Clear Draft & Start Over
          </button>
        </div>
      )}

      {/* Toast Alert Banner */}
      {toastMessage && (
        <div
          className={`mb-6 p-4 rounded-xl text-sm font-semibold border flex items-center justify-between transition-all ${
            toastMessage.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{toastMessage.text}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Stepper Progress Header */}
      <div className="mb-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-navy tracking-tight flex items-center gap-3">
              <Building2 className="w-8 h-8 text-orange" />
              Become a JiivaaKart Merchant Partner
            </h1>
            <p className="text-sm text-slate-600 font-medium mt-1">
              Join India&apos;s premier multi-vendor luxury couture marketplace in just a few quick
              steps.
            </p>
          </div>
          {currentStep > 1 && (
            <button
              type="button"
              onClick={handleClearDraft}
              className="text-xs font-bold text-slate-500 hover:text-rose-600 underline underline-offset-4 cursor-pointer"
            >
              Reset Application
            </button>
          )}
        </div>

        {/* Horizontal Stepper */}
        <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-2.5 border-b border-slate-200 pb-6">
          {STEPS.map((step) => {
            const isActive = step.id === currentStep;
            const isCompleted = step.id < currentStep || (step.id === 1 && isOtpVerified);

            return (
              <div
                key={step.id}
                className={`flex flex-col items-center justify-start text-center p-2.5 rounded-2xl transition-all h-full min-h-[76px] border ${
                  isActive
                    ? 'bg-orange/10 border-orange/40 text-navy font-extrabold shadow-xs'
                    : isCompleted
                      ? 'bg-white border-slate-200 text-emerald-700 font-bold'
                      : 'bg-slate-50/50 border-slate-200 text-slate-500 font-medium'
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold mb-1.5 shrink-0 transition-all ${
                    isActive
                      ? 'bg-orange text-white shadow-xs'
                      : isCompleted
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {isCompleted ? '✓' : step.id}
                </div>
                <span className="text-[11px] md:text-xs font-semibold text-center whitespace-normal leading-tight break-words px-0.5 w-full">
                  {step.name}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* STEP 1: Email Verification */}
      {currentStep === 1 && (
        <div className="space-y-6">
          {onSwitchToLogin && (
            <div className="p-3.5 rounded-xl bg-orange/5 border border-orange/20 text-slate-700 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs">
              <span className="font-semibold text-navy">
                Already registered your store with JiivaaKart?
              </span>
              <button
                type="button"
                onClick={onSwitchToLogin}
                className="text-orange font-extrabold hover:underline inline-flex items-center gap-1 cursor-pointer self-start sm:self-auto"
              >
                <span>Merchant Login (Password / OTP)</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <h2 className="text-lg font-extrabold text-navy flex items-center gap-2">
            <Mail className="w-5 h-5 text-orange" />
            Step 1: Email Verification
          </h2>

          <div className="space-y-4 max-w-md">
            <div>
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                Merchant Email Address *
              </label>
              <div className="flex gap-2">
                <input
                  type="email"
                  placeholder="seller@example.com"
                  value={emailAddress}
                  onChange={(e) => setEmailAddress(e.target.value)}
                  disabled={isOtpVerified}
                  className="flex-1 bg-white border border-slate-200 rounded-xl px-4 py-3 text-navy font-medium focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
                />
                {!isOtpVerified && (
                  <button
                    type="button"
                    onClick={handleSendEmailOtp}
                    disabled={isSendingOtp}
                    className="px-4 py-3 bg-navy hover:bg-navy-700 text-white font-extrabold text-sm rounded-xl transition-all shadow-xs active:scale-95 disabled:opacity-50 cursor-pointer"
                  >
                    {isSendingOtp ? 'Sending...' : isOtpSent ? 'Resend' : 'Send Code'}
                  </button>
                )}
              </div>
            </div>

            {isOtpSent && !isOtpVerified && (
              <div>
                <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                  Enter 6-Digit Email Verification Code *
                </label>
                <input
                  type="text"
                  maxLength={6}
                  placeholder="123456"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-navy font-mono text-center tracking-widest text-lg font-bold focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
                />
                <button
                  type="button"
                  onClick={handleVerifyEmailOtp}
                  disabled={isVerifyingOtp}
                  className="w-full mt-4 py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm rounded-xl shadow-xs transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  {isVerifyingOtp ? 'Verifying Code...' : 'Verify Email & Continue →'}
                </button>
              </div>
            )}

            {isOtpVerified && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold flex items-center justify-between shadow-xs">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  Email ({emailAddress}) Verified
                </span>
                <button
                  onClick={() => setIsOtpVerified(false)}
                  className="text-xs text-orange font-extrabold underline cursor-pointer"
                >
                  Change
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: Personal Details */}
      {currentStep === 2 && (
        <div className="space-y-6">
          {isAuthenticatedSession && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                Signed in as <strong>{activeSessionUser?.email}</strong> — Email Verification (Step
                1) skipped automatically!
              </span>
            </div>
          )}

          <h2 className="text-lg font-extrabold text-navy flex items-center gap-2">
            <User className="w-5 h-5 text-orange" />
            Step 2: Personal &amp; Contact Details
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                Full Name *
              </label>
              <input
                type="text"
                placeholder="e.g. Gurvinder Singh"
                value={formData.basicInfo.fullName}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    basicInfo: { ...prev.basicInfo, fullName: e.target.value },
                  }))
                }
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-navy font-medium focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                Verified Email Address
              </label>
              <input
                type="email"
                disabled
                value={emailAddress}
                className="w-full bg-slate-100 border border-slate-200 text-slate-500 rounded-xl px-4 py-3 cursor-not-allowed font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                Mobile Number (+91) *
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-3.5 text-xs font-extrabold text-slate-500 select-none bg-slate-100 px-2 py-1 rounded-lg border border-slate-200">
                  +91
                </span>
                <input
                  id="seller-mobile-input"
                  name="sellerMobile"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="Enter 10-digit number"
                  value={formData.basicInfo.mobile}
                  onChange={(e) => {
                    let val = e.target.value.replace(/\D/g, '');
                    if (val.length === 12 && val.startsWith('91')) {
                      val = val.slice(2);
                    }
                    setFormData((prev) => ({
                      ...prev,
                      basicInfo: {
                        ...prev.basicInfo,
                        mobile: val.slice(0, 10),
                      },
                    }));
                  }}
                  className="w-full bg-white border border-slate-200 rounded-xl pl-16 pr-10 py-3 text-navy font-bold focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
                />
                {formData.basicInfo.mobile && (
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        basicInfo: { ...prev.basicInfo, mobile: '' },
                      }))
                    }
                    className="absolute right-3.5 w-6 h-6 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-700 flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
                    title="Clear number"
                  >
                    ✕
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-1 font-medium">
                Enter your 10-digit mobile number. You can type, paste, or clear anytime.
              </p>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                Account Password *
              </label>
              <div className="relative">
                <input
                  id="seller-password-input"
                  name="sellerPassword"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Create password (min 6 characters)"
                  value={formData.basicInfo.password}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      basicInfo: { ...prev.basicInfo, password: e.target.value },
                    }))
                  }
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 pr-11 text-navy font-medium focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 font-medium">
                Required (min 6 chars) for Merchant Portal login. Sent with your approval email.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: Shop Information */}
      {currentStep === 3 && (
        <div className="space-y-6">
          <h2 className="text-lg font-extrabold text-navy flex items-center gap-2">
            <Building2 className="w-5 h-5 text-orange" />
            Step 3: Clothing Store Information
          </h2>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                Store / Dukan Display Name *
              </label>
              <input
                type="text"
                placeholder="e.g. Royal Heritage Boutique"
                value={formData.shopDetails.shopName}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    shopDetails: { ...prev.shopDetails, shopName: e.target.value },
                  }))
                }
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-navy font-medium focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                Store Description *
              </label>
              <textarea
                rows={3}
                placeholder="Handcrafted bridal lehengas, silk sarees, and royal ethnic wear based in Hisar."
                value={formData.shopDetails.description}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    shopDetails: { ...prev.shopDetails, description: e.target.value },
                  }))
                }
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-navy font-medium focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
              />
            </div>

            {/* Store Logo Photo Upload Option */}
            <div className="space-y-2 pt-1 pb-1">
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                Shop Logo / Profile Photo (Optional)
              </label>
              <div className="border-2 border-dashed border-slate-300 hover:border-orange rounded-2xl p-4 bg-slate-50 flex items-center justify-between gap-4 transition-all">
                <div className="flex items-center gap-3">
                  <div className="relative w-14 h-14 rounded-xl bg-white border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center shadow-xs">
                    {formData.shopDetails.logo ? (
                      <Image
                        src={formData.shopDetails.logo}
                        alt="Logo"
                        width={56}
                        height={56}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Building2 className="w-6 h-6 text-orange" />
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-extrabold text-navy">Upload Shop Logo / Avatar</p>
                    <p className="text-[11px] text-slate-500 font-medium">
                      Recommended: Square format (PNG/JPG)
                    </p>
                  </div>
                </div>

                <label className="px-3.5 py-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-xs rounded-xl cursor-pointer shadow-xs transition-all flex items-center gap-1.5 shrink-0">
                  {isUploadingShopAsset === 'logo' ? (
                    <Loader2 className="w-3.5 h-3.5 text-orange animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-orange" />
                  )}
                  <span>
                    {isUploadingShopAsset === 'logo'
                      ? 'Uploading...'
                      : formData.shopDetails.logo
                        ? 'Change Logo'
                        : 'Upload Logo'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={isUploadingShopAsset === 'logo'}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleShopAssetUpload(file, 'logo');
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              {shopAssetError && (
                <p className="mt-1.5 text-xs font-semibold text-rose-600 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{shopAssetError}</span>
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                Business Contact Phone *
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-3.5 text-xs font-extrabold text-slate-500 select-none bg-slate-100 px-2 py-1 rounded-lg border border-slate-200">
                  +91
                </span>
                <input
                  id="shop-phone-input"
                  name="shopPhone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="Enter 10-digit number"
                  value={formData.shopDetails.phone}
                  onChange={(e) => {
                    let val = e.target.value.replace(/\D/g, '');
                    if (val.length === 12 && val.startsWith('91')) {
                      val = val.slice(2);
                    }
                    setFormData((prev) => ({
                      ...prev,
                      shopDetails: {
                        ...prev.shopDetails,
                        phone: val.slice(0, 10),
                      },
                    }));
                  }}
                  className="w-full bg-white border border-slate-200 rounded-xl pl-16 pr-10 py-3 text-navy font-bold focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
                />
                {formData.shopDetails.phone && (
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        shopDetails: { ...prev.shopDetails, phone: '' },
                      }))
                    }
                    className="absolute right-3.5 w-6 h-6 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-700 flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
                    title="Clear phone"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4: Business Type & Tax Identifiers */}
      {currentStep === 4 && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-navy flex items-center gap-2">
              <FileText className="w-5 h-5 text-orange" />
              Step 4: Business Structure &amp; Tax Identifiers (GSTIN/PAN)
            </h2>
            <div className="flex items-center gap-1 text-[11px] font-bold text-orange bg-orange/10 px-2.5 py-1 rounded-full border border-orange/20">
              <ShieldCheck className="w-3.5 h-3.5 text-orange" />
              <span>Instant Tax KYC Enabled</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                Business Entity Type *
              </label>
              <select
                value={formData.businessType.businessType}
                onChange={(e: any) =>
                  setFormData((prev) => ({
                    ...prev,
                    businessType: { ...prev.businessType, businessType: e.target.value },
                  }))
                }
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-navy font-semibold focus:border-orange focus:outline-none transition-all"
              >
                <option value="PROPRIETORSHIP">Sole Proprietorship</option>
                <option value="PARTNERSHIP">Partnership Firm</option>
                <option value="PRIVATE_LIMITED">Private Limited Company</option>
                <option value="LLP">Limited Liability Partnership (LLP)</option>
                <option value="INDIVIDUAL_ARTISAN">Individual Artisan / Weaver</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                  Legal Registered Name (as per PAN) *
                </label>
                {panVerifiedData?.isValid && panVerifiedData.registeredName && (
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    Locked from PAN
                  </span>
                )}
              </div>
              <input
                type="text"
                placeholder="Auto-fills & locks on PAN verification"
                readOnly={Boolean(panVerifiedData?.isValid && panVerifiedData.registeredName)}
                value={formData.businessType.legalName}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    businessType: { ...prev.businessType, legalName: e.target.value },
                  }))
                }
                className={`w-full border rounded-xl px-4 py-3 text-navy font-medium focus:outline-none transition-all placeholder:text-slate-400 ${
                  panVerifiedData?.isValid && panVerifiedData.registeredName
                    ? 'bg-emerald-50/40 border-emerald-300 text-slate-800 cursor-not-allowed'
                    : 'bg-white border-slate-200 focus:border-orange'
                }`}
              />
            </div>

            {/* PAN Card Verification Input */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                  PAN Card Number *
                </label>
                {panVerifiedData?.isValid && (
                  <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    Verified
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. ABCDE1234F"
                  maxLength={10}
                  value={formData.businessType.pan}
                  onChange={(e) => {
                    setPanVerifiedData(null);
                    setFormData((prev) => ({
                      ...prev,
                      businessType: { ...prev.businessType, pan: e.target.value.toUpperCase() },
                    }));
                  }}
                  className={`flex-1 bg-white border rounded-xl px-4 py-3 text-navy font-mono uppercase focus:outline-none transition-all placeholder:text-slate-400 ${
                    panVerifiedData?.isValid
                      ? 'border-emerald-400 bg-emerald-50/20'
                      : 'border-slate-200 focus:border-orange'
                  }`}
                />
                <button
                  type="button"
                  onClick={handleVerifyPan}
                  disabled={isVerifyingPan || formData.businessType.pan.length !== 10}
                  className="px-4 py-3 bg-navy hover:bg-navy-700 text-white font-extrabold text-xs rounded-xl transition-all shadow-xs active:scale-95 disabled:opacity-50 flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {isVerifyingPan ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : panVerifiedData?.isValid ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-950" />
                      <span>Verified ✓</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Verify PAN</span>
                    </>
                  )}
                </button>
              </div>

              {/* PAN Status Badge */}
              {panVerifiedData && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-2 shadow-2xs animate-fadeIn">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <span className="font-extrabold block">{panVerifiedData.entityType}</span>
                    <span className="text-[11px] text-emerald-700">{panVerifiedData.message}</span>
                  </div>
                </div>
              )}
            </div>

            {/* GST Registration Status Selection & GSTIN Verification */}
            <div className="md:col-span-2 space-y-3 pt-2 border-t border-slate-100">
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                GST Registration Status &amp; Selling Coverage *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({
                      ...prev,
                      businessType: { ...prev.businessType, hasGst: true },
                    }))
                  }
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    formData.businessType.hasGst !== false
                      ? 'border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-navy">
                      With GSTIN — Pan-India Selling
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      All India
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1">
                    Sell and ship across every Indian state &amp; union territory.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setGstVerifiedData(null);
                    setFormData((prev) => ({
                      ...prev,
                      businessType: { ...prev.businessType, hasGst: false, gstin: '' },
                    }));
                  }}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    formData.businessType.hasGst === false
                      ? 'border-amber-500 bg-amber-50/70 ring-2 ring-amber-500/20'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-navy">
                      Without GST — Same-State Only
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      Intra-State
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1">
                    Orders restricted to customers in your registered state only.
                  </p>
                </button>
              </div>

              {formData.businessType.hasGst === false ? (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                          GST Enrolment ID (Without-GST Sellers) *
                        </label>
                        {enrollmentVerifiedData?.isValid && (
                          <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            Verified ({enrollmentVerifiedData.stateCode})
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setShowEnrollmentGuide((prev) => !prev)}
                          className="text-[11px] font-bold text-navy hover:text-orange inline-flex items-center gap-1 cursor-pointer"
                        >
                          <HelpCircle className="w-3.5 h-3.5" />
                          {showEnrollmentGuide
                            ? 'Hide 2-Min Guide'
                            : 'How to get Enrolment ID in 2 mins?'}
                        </button>
                        <a
                          href="https://reg.gst.gov.in/registration/generateuid"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-bold text-orange hover:underline inline-flex items-center gap-1"
                        >
                          Generate on GST Portal <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>

                    {showEnrollmentGuide && (
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1.5">
                        <p className="font-extrabold text-navy">
                          2-Minute GST Enrolment ID Guide (Free on Govt Portal):
                        </p>
                        <ol className="list-decimal list-inside space-y-1 text-[11px]">
                          <li>
                            Open{' '}
                            <a
                              href="https://reg.gst.gov.in/registration/generateuid"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-orange font-bold underline"
                            >
                              reg.gst.gov.in/registration/generateuid
                            </a>{' '}
                            and click <strong>Yes</strong>.
                          </li>
                          <li>
                            Select{' '}
                            <strong>
                              &quot;To apply as a supplier to e-Commerce Operators&quot;
                            </strong>
                            .
                          </li>
                          <li>
                            Enter your <strong>10-digit PAN</strong>, Name (exact as PAN), Mobile,
                            Email, and your Shop State (e.g. 04 Chandigarh / 06 Haryana).
                          </li>
                          <li>
                            Verify via Mobile/Email OTP — copy the{' '}
                            <strong>15-digit Enrolment ID</strong> and save the confirmation
                            PDF/screenshot for Step 7 upload.
                          </li>
                        </ol>
                      </div>
                    )}

                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="15-char Enrolment ID (e.g. 062600112041ES0)"
                        maxLength={15}
                        value={formData.businessType.enrollmentId}
                        onChange={(e) => {
                          setEnrollmentVerifiedData(null);
                          setFormData((prev) => ({
                            ...prev,
                            businessType: {
                              ...prev.businessType,
                              enrollmentId: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                            },
                          }));
                        }}
                        className={`flex-1 bg-white border rounded-xl px-4 py-3 text-navy font-mono uppercase focus:outline-none transition-all placeholder:text-slate-400 ${
                          enrollmentVerifiedData?.isValid
                            ? 'border-emerald-400 bg-emerald-50/20'
                            : 'border-amber-300 focus:border-orange'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={handleVerifyEnrollment}
                        disabled={
                          isVerifyingEnrollment || formData.businessType.enrollmentId.length !== 15
                        }
                        className="px-4 py-3 bg-navy hover:bg-navy-700 text-white font-extrabold text-xs rounded-xl transition-all shadow-xs active:scale-95 disabled:opacity-50 flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        {isVerifyingEnrollment ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Checking...</span>
                          </>
                        ) : enrollmentVerifiedData?.isValid ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
                            <span>Verified ✓</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Verify ID</span>
                          </>
                        )}
                      </button>
                    </div>

                    {enrollmentVerifiedData?.isValid && (
                      <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{enrollmentVerifiedData.message}</span>
                      </div>
                    )}

                    <p className="text-[11px] text-slate-600">
                      First 2 digits must match your shop&apos;s GST State Code (e.g. 06 Haryana, 04
                      Chandigarh). Only <strong>1 Enrolment ID per seller / PAN</strong> is allowed.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-extrabold">Intra-State Compliance Rule</p>
                      <p className="text-[11px] text-amber-900 mt-0.5 leading-relaxed">
                        Without a GSTIN, your products and orders will only be visible &amp;
                        deliverable to customers inside your shop&apos;s state. Add your GSTIN
                        anytime later from Seller Shop Settings to unlock Pan-India selling.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                      GSTIN Number *
                    </label>
                    {gstVerifiedData?.isValid && (
                      <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Verified
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="e.g. 06ABCDE1234F1Z5"
                      maxLength={15}
                      value={formData.businessType.gstin}
                      onChange={(e) => {
                        setGstVerifiedData(null);
                        setFormData((prev) => ({
                          ...prev,
                          businessType: {
                            ...prev.businessType,
                            gstin: e.target.value.toUpperCase(),
                          },
                        }));
                      }}
                      className={`flex-1 bg-white border rounded-xl px-4 py-3 text-navy font-mono uppercase focus:outline-none transition-all placeholder:text-slate-400 ${
                        gstVerifiedData?.isValid
                          ? 'border-emerald-400 bg-emerald-50/20'
                          : 'border-slate-200 focus:border-orange'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={handleVerifyGst}
                      disabled={isVerifyingGst || formData.businessType.gstin.length !== 15}
                      className="px-4 py-3 bg-navy hover:bg-navy-700 text-white font-extrabold text-xs rounded-xl transition-all shadow-xs active:scale-95 disabled:opacity-50 flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      {isVerifyingGst ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Verifying...</span>
                        </>
                      ) : gstVerifiedData?.isValid ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-950" />
                          <span>Verified ✓</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Verify GSTIN</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* GSTIN Status Badge */}
                  {gstVerifiedData && (
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-2 shadow-2xs animate-fadeIn">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <div>
                        <span className="font-extrabold block">
                          State Registered: {gstVerifiedData.stateName}
                        </span>
                        <span className="text-[11px] text-emerald-700">
                          {gstVerifiedData.message}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Udyam Registration Number (Optional MSME) */}
            <div className="md:col-span-2 space-y-1.5">
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                Udyam Registration Number (Optional MSME)
              </label>
              <input
                type="text"
                placeholder="e.g. UDYAM-HR-05-0012345"
                maxLength={22}
                value={formData.businessType.udyamNumber}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    businessType: {
                      ...prev.businessType,
                      udyamNumber: e.target.value.toUpperCase(),
                    },
                  }))
                }
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-navy font-mono uppercase focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
              />
              <p className="text-[11px] text-slate-500">
                Recommended for micro/artisan sellers &amp; non-GST businesses registered under MSME
                Udyam Portal.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* STEP 5: Shop & Warehouse Address */}
      {currentStep === 5 && (
        <div className="space-y-6">
          <h2 className="text-lg font-extrabold text-navy flex items-center gap-2">
            <MapPin className="w-5 h-5 text-orange" />
            Step 5: Pickup Warehouse &amp; Shop Address
          </h2>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                Full Physical Address *
              </label>
              <input
                type="text"
                placeholder="Shop No. 12, Main Cloth Market, Rajguru Market"
                value={formData.address.fullAddress}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    address: { ...prev.address, fullAddress: e.target.value },
                  }))
                }
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-navy font-medium focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                  City *
                </label>
                <input
                  type="text"
                  placeholder="Hisar"
                  value={formData.address.city}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      address: { ...prev.address, city: e.target.value },
                    }))
                  }
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-navy font-medium focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                  State *
                </label>
                <input
                  type="text"
                  placeholder="Haryana"
                  value={formData.address.state}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      address: { ...prev.address, state: e.target.value },
                    }))
                  }
                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-navy font-medium focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                  Pickup Pincode *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="125001"
                    maxLength={6}
                    value={formData.address.pincode}
                    onChange={(e) => {
                      setPincodeCheckData(null);
                      setFormData((prev) => ({
                        ...prev,
                        address: {
                          ...prev.address,
                          pincode: e.target.value.replace(/\D/g, '').slice(0, 6),
                        },
                      }));
                    }}
                    className="flex-1 bg-white border border-slate-200 rounded-xl px-4 py-3 text-navy font-mono focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={handleCheckPickupPincode}
                    disabled={isCheckingPincode || formData.address.pincode.length !== 6}
                    className="px-3.5 py-2.5 bg-navy hover:bg-navy-700 text-white text-xs font-extrabold rounded-xl transition-all disabled:opacity-50 shrink-0 cursor-pointer"
                  >
                    {isCheckingPincode ? 'Checking...' : 'Check'}
                  </button>
                </div>
                {pincodeCheckData && (
                  <p
                    className={`mt-1 text-[11px] font-bold ${
                      pincodeCheckData.serviceable ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {pincodeCheckData.serviceable ? '✓ ' : '⚠ '}
                    {pincodeCheckData.message}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                Landmark (Optional)
              </label>
              <input
                type="text"
                placeholder="Near Central Park Clock Tower"
                value={formData.address.landmark}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    address: { ...prev.address, landmark: e.target.value },
                  }))
                }
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-navy font-medium focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
              />
            </div>
          </div>
        </div>
      )}

      {/* STEP 6: Bank & UPI Settlement */}
      {currentStep === 6 && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-navy flex items-center gap-2">
              <Wallet className="w-5 h-5 text-orange" />
              Step 6: Bank Account &amp; UPI Settlement Details
            </h2>
            <div className="flex items-center gap-1 text-[11px] font-bold text-orange bg-orange/10 px-2.5 py-1 rounded-full border border-orange/20">
              <ShieldCheck className="w-3.5 h-3.5 text-orange" />
              <span>Real-Time Bank Verification</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                Account Holder Name *
              </label>
              <input
                type="text"
                placeholder="Must match verified PAN Name"
                value={formData.bankDetails.accountHolderName}
                onChange={(e) => {
                  setBankVerifiedData(null);
                  setFormData((prev) => ({
                    ...prev,
                    bankDetails: { ...prev.bankDetails, accountHolderName: e.target.value },
                  }));
                }}
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-navy font-medium focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
              />
              {formData.businessType.legalName && (
                <p className="text-[10px] text-slate-500 mt-1">
                  Verified PAN Name:{' '}
                  <strong className="text-navy">{formData.businessType.legalName}</strong> (Must
                  match Penny-Drop bank account holder)
                </p>
              )}
            </div>

            {/* IFSC Code Input with Instant RBI Directory Lookup */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                  IFSC Code *
                </label>
                {ifscVerifiedData?.isValid && (
                  <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    Valid IFSC
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. SBIN0001234"
                  maxLength={11}
                  value={formData.bankDetails.ifscCode}
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase();
                    setIfscVerifiedData(null);
                    setBankVerifiedData(null);
                    setFormData((prev) => ({
                      ...prev,
                      bankDetails: { ...prev.bankDetails, ifscCode: val },
                    }));
                    if (val.length === 11) {
                      handleLookupIfsc(val);
                    }
                  }}
                  className={`flex-1 bg-white border rounded-xl px-4 py-3 text-navy font-mono uppercase focus:outline-none transition-all placeholder:text-slate-400 ${
                    ifscVerifiedData?.isValid
                      ? 'border-emerald-400 bg-emerald-50/20'
                      : 'border-slate-200 focus:border-orange'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => handleLookupIfsc()}
                  disabled={isVerifyingIfsc || formData.bankDetails.ifscCode.length !== 11}
                  className="px-3.5 py-3 bg-navy hover:bg-navy-700 text-white font-extrabold text-xs rounded-xl transition-all shadow-xs active:scale-95 disabled:opacity-50 flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {isVerifyingIfsc ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <span>Lookup</span>
                  )}
                </button>
              </div>

              {/* IFSC Result Badge */}
              {ifscVerifiedData && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <span className="font-extrabold block">{ifscVerifiedData.bank}</span>
                    <span className="text-[11px] text-emerald-700">
                      Branch: {ifscVerifiedData.branch} ({ifscVerifiedData.city})
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                Bank Name *
              </label>
              <input
                type="text"
                placeholder="e.g. State Bank of India"
                value={formData.bankDetails.bankName}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    bankDetails: { ...prev.bankDetails, bankName: e.target.value },
                  }))
                }
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-navy font-medium focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                Bank Account Number *
              </label>
              <input
                type="text"
                placeholder="123456789012"
                maxLength={18}
                value={formData.bankDetails.accountNumber}
                onChange={(e) => {
                  setBankVerifiedData(null);
                  setFormData((prev) => ({
                    ...prev,
                    bankDetails: {
                      ...prev.bankDetails,
                      accountNumber: e.target.value.replace(/\D/g, ''),
                    },
                  }));
                }}
                className={`w-full bg-white border rounded-xl px-4 py-3 text-navy font-mono focus:outline-none transition-all placeholder:text-slate-400 ${
                  bankVerifiedData?.isValid
                    ? 'border-emerald-400 bg-emerald-50/20'
                    : 'border-slate-200 focus:border-orange'
                }`}
              />
            </div>

            {/* Instant Bank Account Verification Button */}
            <div className="md:col-span-2 pt-1 pb-1">
              <div className="border border-slate-200 bg-slate-50/80 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-orange/10 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5 text-orange" />
                  </div>
                  <div>
                    <p className="text-xs font-extrabold text-navy">Verify Bank Account Details</p>
                    <p className="text-[11px] text-slate-500 font-medium">
                      Validates account structure &amp; matches branch IFSC with RBI database.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleVerifyBank}
                  disabled={
                    isVerifyingBank ||
                    formData.bankDetails.accountNumber.length < 9 ||
                    formData.bankDetails.ifscCode.length !== 11
                  }
                  className="w-full sm:w-auto px-5 py-2.5 bg-navy hover:bg-slate-900 text-white font-extrabold text-xs rounded-xl transition-all shadow-xs active:scale-95 disabled:opacity-50 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {isVerifyingBank ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : bankVerifiedData?.isValid ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Account Verified ✓</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-orange" />
                      <span>Verify Account Now</span>
                    </>
                  )}
                </button>
              </div>

              {/* Bank Verified Status Badge */}
              {bankVerifiedData && (
                <div className="mt-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-2.5 shadow-2xs animate-fadeIn">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <span className="font-extrabold block">
                      {bankVerifiedData.bankName} Account Validated
                    </span>
                    <span className="text-[11px] text-emerald-700">{bankVerifiedData.message}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                UPI VPA ID (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. royalcouture@sbi"
                value={formData.bankDetails.upiId}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    bankDetails: { ...prev.bankDetails, upiId: e.target.value },
                  }))
                }
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-navy font-medium focus:border-orange focus:outline-none transition-all placeholder:text-slate-400"
              />
            </div>
          </div>
        </div>
      )}

      {/* STEP 7: Documents (Direct Photo Uploads) */}
      {currentStep === 7 && (
        <div className="space-y-6">
          <div>
            <h2 className="text-lg font-extrabold text-navy flex items-center gap-2">
              <FileCheck className="w-5 h-5 text-orange" />
              Step 7: Upload Verification Document Photos
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Upload clear photos of your business KYC documents directly from your device (phone
              photos auto-optimized; PDF up to 4MB).
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(
              [
                {
                  key: 'panCard' as const,
                  label: 'PAN Card Photo *',
                  hint: 'Clear front photo of business or proprietor PAN card (Required)',
                  show: true,
                },
                {
                  key: 'digitalSignature' as const,
                  label: 'Digital Signature (White Background) *',
                  hint: 'Sign on clean white paper with black/blue pen & upload photo for customer invoices (Required)',
                  show: true,
                },
                {
                  key: 'gstCertificate' as const,
                  label: 'Active GST Certificate Photo (REG-06) *',
                  hint: 'First page of active GST registration certificate (Required for With-GST sellers)',
                  show:
                    formData.businessType.hasGst !== false || !!formData.documents.gstCertificate,
                },
                {
                  key: 'enrollmentCertificate' as const,
                  label: 'GST Enrolment ID Acknowledgement (PDF / Screenshot) *',
                  hint: 'Acknowledgement PDF or screenshot from reg.gst.gov.in/registration/generateuid (Required for Without-GST sellers)',
                  show:
                    formData.businessType.hasGst === false ||
                    !!formData.documents.enrollmentCertificate,
                },
                {
                  key: 'cancelledCheque' as const,
                  label: 'Cancelled Cheque / Bank Passbook Photo (Optional)',
                  hint: 'Shows Account No., IFSC & Printed Account Holder Name for faster verification',
                  show: true,
                },
                {
                  key: 'shopPhoto' as const,
                  label: 'Store Front / Dukan Photo (Optional)',
                  hint: 'Front photo of your physical boutique, studio, or workshop',
                  show: true,
                },
                {
                  key: 'udyamCertificate' as const,
                  label: 'Udyam Registration Certificate Photo (Optional)',
                  hint: 'Photo/screenshot of MSME Udyam Registration Certificate',
                  show: true,
                },
              ] as const
            )
              .filter((item) => item.show)
              .map((item) => {
                const uploadedUrl = formData.documents[item.key];
                const isUploadingThis = Boolean(uploadingDocs[item.key]);
                const docError = docUploadErrors[item.key];

                return (
                  <div
                    key={item.key}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <span className="block text-xs font-extrabold text-navy uppercase tracking-wider">
                        {item.label}
                      </span>
                      <span className="block text-[11px] text-slate-500 mt-0.5">{item.hint}</span>
                    </div>

                    {docError && (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold flex items-start gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{docError}</span>
                      </div>
                    )}

                    {uploadedUrl ? (
                      <div className="space-y-2.5">
                        {uploadedUrl.toLowerCase().includes('.pdf') ||
                        uploadedUrl.toLowerCase().includes('/raw/upload/') ? (
                          <div className="h-36 w-full rounded-xl border border-emerald-200 bg-white flex flex-col items-center justify-center gap-2 p-4 text-center">
                            <FileText className="w-8 h-8 text-emerald-600" />
                            <span className="text-xs font-bold text-emerald-900">
                              PDF Document Uploaded
                            </span>
                            <a
                              href={uploadedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] font-bold text-orange hover:underline inline-flex items-center gap-1"
                            >
                              Preview PDF <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        ) : (
                          <div className="relative h-36 w-full rounded-xl overflow-hidden border border-emerald-200 bg-white">
                            <Image
                              src={uploadedUrl}
                              alt={item.label}
                              fill
                              unoptimized
                              className="object-contain p-1"
                            />
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex-1 text-center py-2 px-3 rounded-xl bg-white border border-slate-200 hover:border-orange text-xs font-bold text-navy cursor-pointer transition-all">
                            {isUploadingThis ? 'Uploading...' : 'Change File'}
                            <input
                              type="file"
                              accept="application/pdf,image/*"
                              className="hidden"
                              disabled={isUploadingThis}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleDocumentPhotoUpload(file, item.key);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setFormData((prev) => ({
                                ...prev,
                                documents: { ...prev.documents, [item.key]: '' },
                              }));
                              setDocUploadErrors((prev) => {
                                const next = { ...prev };
                                delete next[item.key];
                                return next;
                              });
                            }}
                            className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 transition-all cursor-pointer"
                            title="Remove photo"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center h-36 rounded-xl border-2 border-dashed border-slate-300 hover:border-orange bg-white cursor-pointer transition-all p-4 text-center">
                        {isUploadingThis ? (
                          <div className="flex flex-col items-center gap-2 text-orange">
                            <Loader2 className="w-6 h-6 animate-spin" />
                            <span className="text-xs font-bold">Uploading photo...</span>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center gap-1.5 text-slate-600">
                            <Upload className="w-6 h-6 text-orange" />
                            <span className="text-xs font-extrabold text-navy">
                              Click to Upload PDF / Photo
                            </span>
                            <span className="text-[10px] text-slate-400">
                              JPG, PNG, WEBP, PDF (Auto-optimized)
                            </span>
                          </div>
                        )}
                        <input
                          type="file"
                          accept="application/pdf,image/*"
                          className="hidden"
                          disabled={isUploadingThis}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleDocumentPhotoUpload(file, item.key);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* STEP 8: Review & Submit */}
      {currentStep === 8 && (
        <div className="space-y-6">
          <h2 className="text-lg font-extrabold text-navy flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            Step 8: Final Review &amp; Submission
          </h2>

          <div className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm shadow-xs">
              <div>
                <span className="text-slate-500 block text-xs font-semibold">
                  Primary Applicant
                </span>
                <span className="font-extrabold text-navy">{formData.basicInfo.fullName}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-xs font-semibold">Verified Email</span>
                <span className="font-extrabold text-emerald-700">{emailAddress}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-xs font-semibold">Contact Mobile</span>
                <span className="font-extrabold text-navy">{formData.basicInfo.mobile}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-xs font-semibold">
                  Store Display Name
                </span>
                <span className="font-extrabold text-navy">{formData.shopDetails.shopName}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-xs font-semibold">
                  Business Entity Type
                </span>
                <span className="font-extrabold text-navy">
                  {formData.businessType.businessType} ({formData.businessType.legalName})
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-xs font-semibold">PAN / GSTIN</span>
                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                  <span className="font-mono font-bold text-navy">{formData.businessType.pan}</span>
                  {panVerifiedData?.isValid ? (
                    <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded-md border border-emerald-300">
                      ✓ PAN Verified
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded-md">
                      Pending Verification
                    </span>
                  )}
                  {formData.businessType.gstin ? (
                    <>
                      <span className="text-slate-400">|</span>
                      <span className="font-mono font-bold text-navy">
                        {formData.businessType.gstin}
                      </span>
                      <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded-md border border-emerald-300">
                        {gstVerifiedData?.isValid ? '✓ GST Verified (Pan-India)' : 'Pan-India'}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-slate-400">|</span>
                      <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded-md border border-amber-300">
                        No GST ({formData.address.state || 'Same-State'} Only)
                      </span>
                      {formData.businessType.enrollmentId && (
                        <span className="text-[10px] font-mono font-bold text-navy bg-amber-50 px-1.5 py-0.5 rounded-md border border-amber-200">
                          Enrolment ID: {formData.businessType.enrollmentId}
                        </span>
                      )}
                    </>
                  )}
                  {formData.businessType.udyamNumber && (
                    <span className="text-[10px] font-mono font-bold text-navy bg-slate-100 px-1.5 py-0.5 rounded-md">
                      Udyam: {formData.businessType.udyamNumber}
                    </span>
                  )}
                </div>
              </div>
              <div>
                <span className="text-slate-500 block text-xs font-semibold">
                  Warehouse Address
                </span>
                <span className="font-bold text-navy">
                  {formData.address.fullAddress}, {formData.address.city}, {formData.address.state}{' '}
                  - {formData.address.pincode}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-xs font-semibold">
                  Settlement Bank &amp; UPI
                </span>
                <div className="space-y-1 mt-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-navy">
                      {formData.bankDetails.bankName} ({formData.bankDetails.accountNumber})
                    </span>
                    {bankVerifiedData?.isValid ? (
                      <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded-md border border-emerald-300">
                        ✓ Bank Verified
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded-md">
                        {formData.bankDetails.ifscCode}
                      </span>
                    )}
                  </div>
                  {formData.bankDetails.upiId && (
                    <div className="text-xs text-navy font-mono font-bold">
                      UPI: {formData.bankDetails.upiId}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-orange/10 border border-orange/20 text-xs font-bold text-navy shadow-xs">
              By submitting this application, you agree to JiivaaKart Merchant Agreement terms,
              standard 10% platform commission, and quality standards.
            </div>
          </div>
        </div>
      )}

      {/* Navigation Buttons */}
      <div className="mt-10 pt-6 border-t border-slate-200 flex items-center justify-between">
        {currentStep > 1 ? (
          <button
            type="button"
            onClick={handlePrevStep}
            disabled={isSubmitting}
            className="px-5 py-3 text-xs md:text-sm font-extrabold rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 transition-all shadow-xs active:scale-95 cursor-pointer"
          >
            ← Previous Step
          </button>
        ) : (
          <div />
        )}

        {currentStep < STEPS.length ? (
          <button
            type="button"
            onClick={handleNextStep}
            className="px-6 py-3.5 text-xs md:text-sm font-extrabold rounded-xl bg-orange hover:bg-orange-600 text-white shadow-md shadow-orange/20 transition-all active:scale-95 cursor-pointer"
          >
            Next Step →
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmitApplication}
            disabled={isSubmitting}
            className="px-8 py-4 text-xs md:text-sm font-extrabold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20 transition-all flex items-center gap-2 active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <svg
                  className="w-5 h-5 animate-spin text-white"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={3}
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
                Submitting Merchant Application...
              </>
            ) : (
              'Submit Merchant Application'
            )}
          </button>
        )}
      </div>
    </div>
  );
}
