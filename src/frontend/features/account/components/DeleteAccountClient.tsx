'use client';

import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import Link from 'next/link';

import { useAuth } from '@/providers/auth-provider';
import { useAuthStore, useCartStore, useWishlistStore } from '@/stores';

interface AccountSummary {
  ordersRetainedCount: number;
  savedAddressesCount: number;
  hasActiveShop: boolean;
  isAdminAccount: boolean;
  canSelfDelete: boolean;
  blockReason?: string;
}

export function DeleteAccountClient() {
  const { user, isAuthenticated, isLoading: authLoading, sendOtp, verifyOtp } = useAuth();
  const clearStore = useAuthStore((s) => s.logout);

  const [summary, setSummary] = useState<AccountSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  // Inline OTP verification state for logged-out visitors
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);

  // Final delete confirmation state
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    message: string;
    deletedAt?: string;
    retainedOrdersCount?: number;
  } | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !user?.id || successInfo) return;

    let cancelled = false;
    setLoadingSummary(true);
    fetch('/api/v1/account', { method: 'GET', credentials: 'include', cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled && json?.success && json?.data) {
          setSummary(json.data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingSummary(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user?.id, successInfo]);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      setError('Please enter a valid registered email address.');
      return;
    }

    setOtpBusy(true);
    try {
      const res = await sendOtp(trimmed);
      if (res && res.success) {
        setOtpSent(true);
      } else {
        setError(res?.message || 'Unable to send verification code. Please check your email.');
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to send verification code.');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!otp.trim() || otp.trim().length < 4) {
      setError('Please enter the 6-digit verification code sent to your email.');
      return;
    }

    setOtpBusy(true);
    try {
      const res = await verifyOtp(email.trim().toLowerCase(), otp.trim());
      if (!res || !res.success) {
        setError(res?.message || 'Invalid or expired verification code.');
      }
    } catch (err: any) {
      setError(err?.message || 'OTP verification failed.');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (confirmText.trim().toUpperCase() !== 'DELETE') {
      setError('Please type DELETE in the confirmation box to proceed.');
      return;
    }

    setDeleting(true);
    try {
      const res = await fetch('/api/v1/account', {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok || !json?.success) {
        setError(json?.message || 'Account deletion could not be completed. Please try again.');
        return;
      }

      clearStore();
      try {
        useCartStore.getState().resetLocalCart();
        useWishlistStore.getState().resetLocalWishlist();
      } catch {
        // Ignore store reset errors
      }

      setSuccessInfo({
        message: json.message,
        deletedAt: json.deletedAt,
        retainedOrdersCount: json.retainedOrdersCount,
      });
    } catch (err: any) {
      setError(err?.message || 'Network error while deleting account.');
    } finally {
      setDeleting(false);
    }
  };

  if (successInfo) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 space-y-3">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h3 className="text-base font-bold text-emerald-950">
              Account Deletion Request Completed
            </h3>
            <p className="text-sm text-emerald-900 leading-relaxed">{successInfo.message}</p>
            {successInfo.deletedAt && (
              <p className="text-xs text-emerald-700 font-medium">
                Processed at: {new Date(successInfo.deletedAt).toLocaleString('en-IN')}
                {typeof successInfo.retainedOrdersCount === 'number' &&
                successInfo.retainedOrdersCount > 0
                  ? ` • ${successInfo.retainedOrdersCount} anonymized GST invoice record(s) retained for tax compliance`
                  : ''}
              </p>
            )}
          </div>
        </div>
        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex items-center rounded-full bg-navy px-5 py-2 text-xs font-bold text-white hover:bg-navy/90 transition"
          >
            Return to JiivaaKart Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-red-200/80 bg-white p-5 sm:p-6 shadow-xs space-y-5">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-red-50 p-2.5 text-red-600 border border-red-100 shrink-0">
          <Trash2 className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-base sm:text-lg font-bold text-navy">
            Delete Your JiivaaKart Account Online
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Verify your identity below to permanently delete your profile, saved addresses, and
            active sessions.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-medium text-red-800 flex items-start gap-2">
          <ShieldAlert className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {authLoading ? (
        <div className="flex items-center gap-2 text-xs text-slate-500 py-3">
          <Loader2 className="h-4 w-4 animate-spin text-navy" />
          <span>Checking active session...</span>
        </div>
      ) : isAuthenticated && user ? (
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs space-y-1.5">
            <p className="text-slate-600">
              Signed in as:{' '}
              <strong className="text-navy">
                {user.email || user.mobile || user.name || user.id}
              </strong>
            </p>
            {loadingSummary ? (
              <p className="text-slate-500 flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking linked orders &amp;
                records...
              </p>
            ) : summary ? (
              <p className="text-slate-600">
                Linked Orders / GST Invoices to retain anonymously:{' '}
                <strong className="text-navy">{summary.ordersRetainedCount}</strong> &bull; Saved
                Addresses to scrub/delete:{' '}
                <strong className="text-navy">{summary.savedAddressesCount}</strong>
              </p>
            ) : null}
          </div>

          {summary && !summary.canSelfDelete ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-1.5">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Manual Offboarding Required
              </p>
              <p>{summary.blockReason}</p>
            </div>
          ) : (
            <form onSubmit={handleDeleteAccount} className="space-y-3">
              <div>
                <label
                  htmlFor="confirm-delete-input"
                  className="block text-xs font-bold text-navy mb-1.5"
                >
                  Type <span className="text-red-600 font-mono">DELETE</span> to permanently close
                  this account
                </label>
                <input
                  id="confirm-delete-input"
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="Type DELETE"
                  autoComplete="off"
                  className="w-full sm:max-w-xs rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-navy focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
                />
              </div>

              <button
                type="submit"
                disabled={deleting || confirmText.trim().toUpperCase() !== 'DELETE'}
                className="inline-flex items-center gap-2 rounded-full bg-red-600 px-6 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
              >
                {deleting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Deleting Account...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" />
                    Permanently Delete My Account
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {!otpSent ? (
            <form onSubmit={handleSendOtp} className="space-y-3">
              <label htmlFor="delete-account-email" className="block text-xs font-bold text-navy">
                Step 1: Verify your registered account email via OTP
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="delete-account-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your registered email (e.g. name@gmail.com)"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm text-navy focus:border-navy focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={otpBusy}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-navy px-5 py-2.5 text-xs font-bold text-white hover:bg-navy/90 disabled:opacity-60 transition cursor-pointer shrink-0"
                >
                  {otpBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Sending OTP...
                    </>
                  ) : (
                    'Send Verification Code'
                  )}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-3">
              <label htmlFor="delete-account-otp" className="block text-xs font-bold text-navy">
                Step 2: Enter the 6-digit verification code sent to{' '}
                <span className="text-orange">{email}</span>
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <KeyRound className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="delete-account-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder="6-digit OTP"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm tracking-widest text-navy focus:border-navy focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={otpBusy}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-navy px-5 py-2.5 text-xs font-bold text-white hover:bg-navy/90 disabled:opacity-60 transition cursor-pointer shrink-0"
                >
                  {otpBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Verifying...
                    </>
                  ) : (
                    'Verify & Continue'
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOtpSent(false);
                    setOtp('');
                    setError(null);
                  }}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                >
                  Change Email
                </button>
              </div>
            </form>
          )}

          <p className="text-[11px] text-slate-500">
            No access to your email? Send a deletion request from your registered phone/email
            details to{' '}
            <a
              href="mailto:helpdesk@jiivaakart.com?subject=Account%20Deletion%20Request"
              className="font-semibold text-navy underline hover:text-orange"
            >
              helpdesk@jiivaakart.com
            </a>{' '}
            and our Grievance Team will complete it within 48 hours – 30 days as per the DPDP Act
            2023.
          </p>
        </div>
      )}
    </div>
  );
}
