'use client';

import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck,
  FileText,
  Mail,
  MapPin,
  Phone,
  ShieldAlert,
  ShieldCheck,
  User,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';

import {
  doIndianNamesMatch,
  hasValidGst,
  verifyEnrollmentIdMatch,
} from '@/shared/utils/gst-eligibility';

export function AdminSellerReviewClient({
  shop: propShop,
  shopData,
}: {
  shop?: any;
  shopData?: any;
}) {
  const shop = propShop || shopData || {};
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionMode, setActionMode] = useState<'none' | 'approve' | 'request_changes' | 'reject'>(
    'none',
  );
  const [commissionRate, setCommissionRate] = useState<number>(shop.commissionRate || 10.0);
  const [verificationBadge, setVerificationBadge] = useState<string>(
    shop.verificationBadge || 'VERIFIED_SELLER',
  );
  const [rejectionReason, setRejectionReason] = useState<string>('');
  const [changeNotes, setChangeNotes] = useState<string>('');
  const [kycVerifiedAck, setKycVerifiedAck] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const owner = shop.owner || {};
  const profile = shop.sellerProfile || {};
  const addresses = shop.addresses || [];
  const primaryAddress = addresses[0] || {};
  const documents = Array.isArray(shop.documents) ? shop.documents : [];

  const resolvedGstin = shop.gstin || profile.gstin || '';
  const resolvedPan = shop.panNumber || profile.panNumber || '';
  const resolvedEnrollmentId = shop.enrollmentId || profile.enrollmentId || '';
  const resolvedDigitalSignatureUrl =
    shop.digitalSignatureUrl ||
    profile.digitalSignatureUrl ||
    documents.find((d: any) => d.documentType === 'DIGITAL_SIGNATURE')?.fileUrl ||
    '';
  const resolvedEnrollmentCertUrl =
    shop.enrollmentCertificateUrl ||
    profile.enrollmentCertificateUrl ||
    documents.find((d: any) => d.documentType === 'ENROLMENT_CERTIFICATE')?.fileUrl ||
    '';
  const resolvedCancelledChequeUrl =
    shop.cancelledChequeUrl ||
    profile.cancelledChequeUrl ||
    documents.find((d: any) => d.documentType === 'CANCELLED_CHEQUE')?.fileUrl ||
    '';
  const resolvedPanDocUrl =
    profile.panDocumentUrl ||
    documents.find((d: any) => d.documentType === 'PAN_CARD')?.fileUrl ||
    '';
  const resolvedGstDocUrl =
    profile.gstDocumentUrl ||
    documents.find((d: any) => d.documentType === 'GST_CERTIFICATE')?.fileUrl ||
    '';

  const hasTaxRegistration = Boolean(resolvedGstin || resolvedEnrollmentId);
  const hasTaxProofDoc = Boolean(resolvedGstin ? resolvedGstDocUrl : resolvedEnrollmentCertUrl);
  const effectiveLegalName = (profile.legalName || owner.name || '').trim();
  const effectiveBankHolder = (shop.bankAccountHolder || profile.bankAccountHolder || '').trim();
  const enrollmentMatch =
    !hasValidGst(resolvedGstin) && resolvedEnrollmentId
      ? verifyEnrollmentIdMatch({
          enrollmentId: resolvedEnrollmentId,
          pan: resolvedPan || undefined,
          state: shop.state || profile.state || undefined,
        })
      : null;
  const bankPanNameMatches = Boolean(
    effectiveLegalName &&
    effectiveBankHolder &&
    doIndianNamesMatch(effectiveLegalName, effectiveBankHolder),
  );

  const kycChecklist = [
    {
      label: 'Email Verified',
      ok: Boolean(owner.emailVerified || shop.email || owner.email),
      detail: owner.email || shop.email || 'Missing',
    },
    {
      label: 'PAN Number & PAN Photo',
      ok: Boolean(resolvedPan && resolvedPanDocUrl),
      detail: resolvedPan
        ? resolvedPanDocUrl
          ? `${resolvedPan} (Photo attached)`
          : `${resolvedPan} (Photo missing)`
        : 'Missing PAN',
    },
    {
      label: resolvedGstin ? 'Active GSTIN' : 'GST Enrolment ID (State Match)',
      ok: Boolean(
        hasTaxRegistration &&
        hasTaxProofDoc &&
        (hasValidGst(resolvedGstin) || enrollmentMatch?.isValid),
      ),
      detail: resolvedGstin
        ? `${resolvedGstin} ${resolvedGstDocUrl ? '(Cert attached)' : '(Cert missing)'}`
        : resolvedEnrollmentId
          ? `${resolvedEnrollmentId} — ${enrollmentMatch?.isValid ? `State ${enrollmentMatch.stateCode} (${enrollmentMatch.stateName}) Match ✓` : enrollmentMatch?.message || 'Check failed'} ${resolvedEnrollmentCertUrl ? '(Proof attached)' : '(Proof missing)'}`
          : 'Missing Enrolment ID / GSTIN',
    },
    {
      label: 'Digital Signature (White BG)',
      ok: Boolean(resolvedDigitalSignatureUrl),
      detail: resolvedDigitalSignatureUrl ? 'Uploaded for invoices' : 'Missing signature',
    },
    {
      label: 'Bank IFSC & PAN == Bank Name Match',
      ok: Boolean(
        (shop.bankAccountNumber || profile.bankAccountNumber) &&
        (shop.bankIfscCode || profile.bankIfscCode) &&
        bankPanNameMatches,
      ),
      detail:
        shop.bankIfscCode || profile.bankIfscCode
          ? bankPanNameMatches
            ? `${shop.bankIfscCode || profile.bankIfscCode} • PAN == Bank Name ✓`
            : `Name mismatch: PAN '${effectiveLegalName || '?'}' vs Bank '${effectiveBankHolder || '?'}'`
          : 'Missing bank details',
    },
  ];

  const allMergedProofs = [...documents];
  const addSyntheticProof = (docType: string, fileUrl: string) => {
    if (fileUrl && !allMergedProofs.some((d: any) => d.documentType === docType)) {
      allMergedProofs.push({
        id: `profile-${docType}`,
        documentType: docType,
        status: shop.status === 'APPROVED' ? 'APPROVED' : 'PENDING',
        fileUrl,
      });
    }
  };
  addSyntheticProof('PAN_CARD', resolvedPanDocUrl);
  addSyntheticProof('GST_CERTIFICATE', resolvedGstDocUrl);
  addSyntheticProof('ENROLMENT_CERTIFICATE', resolvedEnrollmentCertUrl);
  addSyntheticProof('DIGITAL_SIGNATURE', resolvedDigitalSignatureUrl);
  addSyntheticProof('CANCELLED_CHEQUE', resolvedCancelledChequeUrl);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 5000);
  };

  const handleApprove = async () => {
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/v1/admin/sellers/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: shop.id,
          commissionRate,
          verificationBadge,
        }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Seller approved successfully!', 'success');
        setTimeout(() => window.location.reload(), 1500);
      } else {
        showToast(data.message || 'Failed to approve seller.', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'An error occurred.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRequestChanges = async () => {
    if (!changeNotes.trim()) {
      showToast('Please specify the changes required.', 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/v1/admin/sellers/request-changes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: shop.id,
          notes: changeNotes,
        }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('Change request dispatched to seller.', 'success');
        setTimeout(() => window.location.reload(), 1500);
      } else {
        showToast(data.message || 'Failed to request changes.', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'An error occurred.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!rejectionReason.trim()) {
      showToast('Please specify a rejection reason.', 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/v1/admin/sellers/reject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: shop.id,
          rejectionReason,
        }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('Seller application rejected.', 'success');
        setTimeout(() => window.location.reload(), 1500);
      } else {
        showToast(data.message || 'Failed to reject seller.', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'An error occurred.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const submissionTime = new Date(shop.createdAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="p-6 md:p-10 space-y-8 bg-slate-50 min-h-screen text-slate-900 font-sans">
      {/* Toast Alert */}
      {toastMessage && (
        <div
          className={`p-4 rounded-xl text-sm font-medium border flex items-center justify-between transition-all ${
            toastMessage.type === 'error'
              ? 'bg-rose-50 border-rose-300 text-rose-800'
              : 'bg-emerald-50 border-emerald-300 text-emerald-800'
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

      {/* Top Bar Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <Link
            href="/admin/sellers"
            className="inline-flex items-center gap-1.5 text-xs text-orange font-bold hover:text-navy hover:underline mb-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Sellers Governance
          </Link>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl md:text-3xl font-extrabold text-navy tracking-tight flex items-center gap-3">
              <Building2 className="w-8 h-8 text-navy shrink-0" />
              {shop.name}
            </h1>
            <span
              className={`px-3 py-1 text-xs font-extrabold rounded-full border uppercase tracking-wider ${
                shop.status === 'APPROVED'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : shop.status === 'PENDING_VERIFICATION'
                    ? 'bg-orange/10 text-orange border-orange/30 animate-pulse'
                    : shop.status === 'REJECTED'
                      ? 'bg-rose-50 text-rose-800 border-rose-300'
                      : 'bg-slate-100 text-slate-800 border-slate-300'
              }`}
            >
              {shop.status}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1 font-mono">
            Shop ID: <span className="text-navy font-bold">{shop.id}</span> | Submitted:{' '}
            {submissionTime}
          </p>
        </div>

        {/* Action Header Buttons */}
        <div className="flex items-center gap-3 flex-wrap">
          <button
            onClick={() => setActionMode('approve')}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl shadow-sm transition-all flex items-center gap-2 cursor-pointer active:scale-95"
          >
            <CheckCircle2 className="w-4 h-4" />
            Approve Seller
          </button>
          <button
            onClick={() => setActionMode('request_changes')}
            className="px-4 py-2.5 bg-navy hover:bg-navy/90 text-white font-extrabold text-xs rounded-xl shadow-sm transition-all flex items-center gap-2 cursor-pointer active:scale-95"
          >
            <Clock className="w-4 h-4" />
            Request Changes
          </button>
          <button
            onClick={() => setActionMode('reject')}
            className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs rounded-xl shadow-sm transition-all flex items-center gap-2 cursor-pointer active:scale-95"
          >
            <ShieldAlert className="w-4 h-4" />
            Reject Application
          </button>
        </div>
      </div>

      {/* ACTION PANELS */}
      {actionMode === 'approve' && (
        <div className="p-6 bg-emerald-50/80 border border-emerald-200 rounded-3xl space-y-4 shadow-sm">
          <h3 className="text-sm font-extrabold text-emerald-900 uppercase tracking-wider">
            Configure & Confirm Seller Approval
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-2">
                Commission Rate (%)
              </label>
              <input
                type="number"
                step="0.5"
                value={commissionRate}
                onChange={(e) => setCommissionRate(parseFloat(e.target.value))}
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-slate-900 font-mono text-xs font-bold focus:border-emerald-500 focus:outline-none shadow-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-2">
                Verification Badge
              </label>
              <select
                value={verificationBadge}
                onChange={(e) => setVerificationBadge(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-slate-900 text-xs font-bold focus:border-emerald-500 focus:outline-none shadow-xs cursor-pointer"
              >
                <option value="VERIFIED_SELLER">VERIFIED_SELLER</option>
                <option value="TRUSTED_SELLER">TRUSTED_SELLER</option>
                <option value="TOP_RATED">TOP_RATED</option>
                <option value="PREMIUM_STORE">PREMIUM_STORE</option>
              </select>
            </div>
          </div>
          <div className="pt-1">
            <label className="flex items-start gap-2.5 text-xs font-bold text-slate-800 cursor-pointer bg-white/80 border border-emerald-200 rounded-xl p-3">
              <input
                type="checkbox"
                checked={kycVerifiedAck}
                onChange={(e) => setKycVerifiedAck(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>
                I have inspected all uploaded documents (PAN Card, Active GSTIN or 15-Digit
                Enrolment ID, Digital Signature, Bank details) and confirm KYC verification is
                complete.
              </span>
            </label>
          </div>
          <div className="flex gap-2 justify-end pt-2">
            <button
              onClick={() => setActionMode('none')}
              className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-200 text-slate-700 hover:bg-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleApprove}
              disabled={isSubmitting || !kycVerifiedAck}
              className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl shadow-md transition-all disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? 'Processing Approval...' : 'Confirm Seller Approval ✓'}
            </button>
          </div>
        </div>
      )}

      {actionMode === 'request_changes' && (
        <div className="p-6 bg-orange/5 border border-orange/20 rounded-3xl space-y-4 shadow-sm">
          <h3 className="text-sm font-extrabold text-orange uppercase tracking-wider">
            Request Changes / Mark Under Review
          </h3>
          <div>
            <textarea
              rows={3}
              placeholder="Specify required changes or document clarifications for the seller..."
              value={changeNotes}
              onChange={(e) => setChangeNotes(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl p-3 text-xs text-slate-900 font-medium focus:border-orange focus:outline-none shadow-xs"
            />
          </div>
          <div className="flex gap-2 justify-end pt-2">
            <button
              onClick={() => setActionMode('none')}
              className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-200 text-slate-700 hover:bg-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleRequestChanges}
              disabled={isSubmitting}
              className="px-6 py-2.5 bg-navy hover:bg-navy/90 text-white font-extrabold text-xs rounded-xl shadow-md transition-all disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? 'Updating Status...' : 'Send Change Request ⏳'}
            </button>
          </div>
        </div>
      )}

      {actionMode === 'reject' && (
        <div className="p-6 bg-rose-50/80 border border-rose-200 rounded-3xl space-y-4 shadow-sm">
          <h3 className="text-sm font-extrabold text-rose-900 uppercase tracking-wider">
            Provide Application Rejection Reason
          </h3>
          <div>
            <textarea
              rows={3}
              placeholder="e.g. GSTIN certificate mismatch or unverified PAN tax documentation..."
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl p-3 text-xs text-slate-900 font-medium focus:border-rose-500 focus:outline-none shadow-xs"
            />
          </div>
          <div className="flex gap-2 justify-end pt-2">
            <button
              onClick={() => setActionMode('none')}
              className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-200 text-slate-700 hover:bg-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleReject}
              disabled={isSubmitting}
              className="px-6 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs rounded-xl shadow-md transition-all disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? 'Rejecting...' : 'Confirm Rejection ✕'}
            </button>
          </div>
        </div>
      )}

      {/* Main Review Sections Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Seller & Owner Profile */}
        <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-4 shadow-sm">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-navy flex items-center gap-2">
            <User className="w-4 h-4 text-orange" />
            Seller & Owner Details
          </h2>
          <div className="space-y-3 text-xs">
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500 font-medium">Applicant Name:</span>
              <span className="font-bold text-slate-900">{owner.name || 'N/A'}</span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500 font-medium">Email Address:</span>
              <span className="font-bold text-navy flex items-center gap-1">
                <Mail className="w-3.5 h-3.5 text-navy" /> {owner.email}
              </span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500 font-medium">Contact Mobile:</span>
              <span className="font-bold text-slate-900 flex items-center gap-1">
                <Phone className="w-3.5 h-3.5 text-navy" /> {owner.mobile || shop.phone || 'N/A'}
              </span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500 font-medium">Account Role & Status:</span>
              <span className="font-mono font-bold text-emerald-700">
                {owner.role} ({owner.approvalStatus})
              </span>
            </div>
          </div>
        </div>

        {/* Business & Tax Details */}
        <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-4 shadow-sm">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-navy flex items-center gap-2">
            <FileText className="w-4 h-4 text-orange" />
            Business & Tax Registrations
          </h2>
          <div className="space-y-3 text-xs">
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500 font-medium">Legal Registered Name:</span>
              <span className="font-bold text-slate-900">{profile.legalName || 'N/A'}</span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500 font-medium">PAN Number:</span>
              <span className="font-mono font-extrabold text-navy">
                {shop.panNumber || profile.panNumber || 'N/A'}
              </span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500 font-medium">GSTIN Number:</span>
              <span className="font-mono font-extrabold text-navy">
                {resolvedGstin || 'N/A (Non-GST Intra-State)'}
              </span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500 font-medium">GST Enrolment ID:</span>
              <span className="font-mono font-extrabold text-navy">
                {resolvedEnrollmentId || (resolvedGstin ? 'Not Required (GST)' : 'MISSING')}
              </span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500 font-medium">Selling Scope:</span>
              <span className="font-bold text-navy">
                {resolvedGstin
                  ? 'Pan-India (Tax Invoice)'
                  : `Intra-State (${shop.state || profile.state || 'Registered State'})`}
              </span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500 font-medium">Udyam Registration:</span>
              <span className="font-mono font-extrabold text-navy">
                {shop.udyamNumber || profile.udyamNumber || 'N/A'}
              </span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500 font-medium">Selling Scope:</span>
              <span
                className={`font-extrabold px-2 py-0.5 rounded-full text-[10px] ${
                  shop.gstin || profile.gstin
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {shop.gstin || profile.gstin
                  ? 'PAN-INDIA (GST Active)'
                  : `INTRA-STATE ONLY (${shop.state || profile.state || 'Home State'})`}
              </span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500 font-medium">Commission Rate:</span>
              <span className="font-bold text-emerald-700">
                {shop.commissionRate ? `${shop.commissionRate}%` : '10.00%'}
              </span>
            </div>
          </div>
        </div>

        {/* Pickup Address */}
        <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-4 shadow-sm">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-navy flex items-center gap-2">
            <MapPin className="w-4 h-4 text-orange" />
            Pickup Warehouse Address
          </h2>
          <div className="space-y-2 text-xs">
            <p className="text-slate-800 font-bold">
              {shop.fullAddress || primaryAddress.addressLine1 || profile.businessAddress || 'N/A'}
            </p>
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-[11px]">
              <div>
                <span className="text-slate-500 block font-medium">City</span>
                <span className="font-bold text-slate-900">
                  {shop.city || profile.city || 'N/A'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block font-medium">State</span>
                <span className="font-bold text-slate-900">
                  {shop.state || profile.state || 'N/A'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block font-medium">Pincode</span>
                <span className="font-mono font-extrabold text-navy">
                  {shop.pincode || profile.pincode || 'N/A'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Settlement Bank Details */}
        <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-4 shadow-sm">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-navy flex items-center gap-2">
            <Wallet className="w-4 h-4 text-orange" />
            Settlement Bank Account & UPI
          </h2>
          <div className="space-y-3 text-xs">
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500 font-medium">Account Holder Name:</span>
              <span className="font-bold text-slate-900">
                {shop.bankAccountHolder || profile.bankAccountHolder || 'N/A'}
              </span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500 font-medium">Bank Name & Account:</span>
              <span className="font-bold text-slate-900">
                {shop.bankName || profile.bankName || 'N/A'} (
                {shop.bankAccountNumber || profile.bankAccountNumber || 'N/A'})
              </span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-500 font-medium">IFSC Code & UPI:</span>
              <span className="font-mono font-extrabold text-navy">
                {shop.bankIfscCode || profile.bankIfscCode || 'N/A'} | {profile.upiId || 'N/A'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ADMIN KYC VERIFICATION CHECKLIST */}
      <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-4 shadow-sm">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-navy flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-orange" />
          Pre-Approval KYC Verification Checklist
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {kycChecklist.map((item) => (
            <div
              key={item.label}
              className={`rounded-2xl border p-3 flex items-start gap-2.5 ${
                item.ok
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                  : 'bg-rose-50/70 border-rose-200 text-rose-950'
              }`}
            >
              {item.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="font-extrabold">{item.label}</p>
                <p className="text-[11px] opacity-80 break-all">{item.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* UPLOADED DOCUMENTS SECTION */}
      <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-4 shadow-sm">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-navy flex items-center gap-2">
          <FileCheck className="w-4 h-4 text-orange" />
          Uploaded Documents &amp; Verification Proofs ({allMergedProofs.length})
        </h2>

        {allMergedProofs.length === 0 ? (
          <div className="p-8 text-center text-slate-500 border border-dashed border-slate-200 bg-slate-50 rounded-2xl text-xs font-medium">
            No verification documents attached with this submission.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {allMergedProofs.map((doc: any) => (
              <div
                key={doc.id}
                className="p-4 bg-slate-50/80 border border-slate-200 rounded-2xl space-y-3"
              >
                <div>
                  <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wider block">
                    {doc.documentType}
                  </span>
                  <span className="text-[10px] text-navy font-bold block mt-0.5">
                    Status: {doc.status}
                  </span>
                </div>
                {doc.fileUrl && (
                  <a
                    href={doc.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="relative block rounded-xl overflow-hidden border border-slate-200 bg-white aspect-video"
                  >
                    <Image
                      src={doc.fileUrl}
                      alt={doc.documentType}
                      fill
                      unoptimized
                      className="object-contain p-1"
                    />
                  </a>
                )}
                <a
                  href={doc.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full py-2 bg-navy/5 hover:bg-navy/10 text-navy border border-navy/20 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all shadow-xs"
                >
                  Inspect Document <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
