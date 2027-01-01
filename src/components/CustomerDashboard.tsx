import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  History,
  KeyRound,
  LogOut,
  Receipt,
  User,
} from 'lucide-react';
import { apiRequest, formatDate, formatDateTime, formatKes, statusLabel, statusTextColor } from '../lib/api.ts';
import {
  OFFICIAL_MPESA_TILL,
  type BookingRecord,
  type CustomerProfile,
  type NotificationRecord,
  type PaymentRecord,
  type Vehicle,
  type WebsiteSettings,
} from '../types.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { VehicleImageFrame } from './VehicleImageFrame.tsx';
import { ReceiptModal } from './ReceiptModal.tsx';

type CustomerTab =
  | 'profile'
  | 'bookings'
  | 'vehicles'
  | 'pending_payments'
  | 'confirmed'
  | 'history'
  | 'payment_history'
  | 'receipts'
  | 'notifications'
  | 'password';

interface CustomerDashboardProps {
  token: string;
  customer: CustomerProfile;
  settings: WebsiteSettings | null;
  initialTab?: CustomerTab;
  initialBookingForPayment?: BookingRecord | null;
  onStartBooking: (vehicle: Vehicle) => void;
  onCustomerUpdate: (customer: CustomerProfile) => void;
  onLogout: () => void;
  onBackToSite: () => void;
}

export function CustomerDashboard({
  token,
  customer,
  settings,
  initialTab = 'bookings',
  initialBookingForPayment = null,
  onStartBooking,
  onCustomerUpdate,
  onLogout,
  onBackToSite,
}: CustomerDashboardProps) {
  const [tab, setTab] = useState<CustomerTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [availableVehicles, setAvailableVehicles] = useState<Vehicle[]>([]);
  const [verificationCodePreview, setVerificationCodePreview] = useState<string | undefined>();

  const [selectedBookingForPayment, setSelectedBookingForPayment] = useState<BookingRecord | null>(
    initialBookingForPayment
  );
  const [receiptBooking, setReceiptBooking] = useState<BookingRecord | null>(null);

  // Verification code input
  const [verifyCodeInput, setVerifyCodeInput] = useState('');

  // Profile edit state
  const [profName, setProfName] = useState(customer.fullName);
  const [profPhone, setProfPhone] = useState(customer.phone);
  const [profNat, setProfNat] = useState(customer.nationality);
  const [profId, setProfId] = useState(customer.idNumber || '');

  // Change password state
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confPass, setConfPass] = useState('');

  // M-Pesa submission state
  const [mpesaCode, setMpesaCode] = useState('');
  const [mpesaAmount, setMpesaAmount] = useState('');
  const [mpesaPhone, setMpesaPhone] = useState(customer.phone);
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);

  const onCustomerUpdateRef = useRef(onCustomerUpdate);
  useEffect(() => {
    onCustomerUpdateRef.current = onCustomerUpdate;
  }, [onCustomerUpdate]);

  const hasLoadedRef = useRef(false);

  const loadDashboard = useCallback(async () => {
    if (!hasLoadedRef.current) {
      setLoading(true);
    }
    setError('');
    try {
      const res = await apiRequest<{
        customer: CustomerProfile;
        bookings: BookingRecord[];
        payments: PaymentRecord[];
        notifications: NotificationRecord[];
        availableVehicles: Vehicle[];
        verificationCode?: string;
      }>('/api/customer/dashboard', { token });
      hasLoadedRef.current = true;
      setBookings(res.bookings);
      setPayments(res.payments);
      setNotifications(res.notifications);
      setAvailableVehicles(res.availableVehicles);
      setVerificationCodePreview(res.verificationCode);
      setProfName(res.customer.fullName);
      setProfPhone(res.customer.phone);
      setProfNat(res.customer.nationality);
      setProfId(res.customer.idNumber || '');
      onCustomerUpdateRef.current(res.customer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const appliedInitialBookingIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      initialBookingForPayment &&
      appliedInitialBookingIdRef.current !== initialBookingForPayment.id
    ) {
      appliedInitialBookingIdRef.current = initialBookingForPayment.id;
      setSelectedBookingForPayment(initialBookingForPayment);
      setMpesaAmount(String(initialBookingForPayment.totalAmountKes));
      setMpesaPhone(customer.phone);
      setTab('pending_payments');
    }
  }, [initialBookingForPayment, customer.phone]);

  useEffect(() => {
    if (selectedBookingForPayment) {
      setMpesaAmount(String(selectedBookingForPayment.totalAmountKes));
    }
  }, [selectedBookingForPayment]);

  async function handleVerifyEmail(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ customer: CustomerProfile }>('/api/auth/verify-email', {
        method: 'POST',
        token,
        body: { code: verifyCodeInput },
      });
      onCustomerUpdate(res.customer);
      setVerificationCodePreview(undefined);
      setSuccess('Email address verified successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ customer: CustomerProfile }>('/api/customer/profile', {
        method: 'PUT',
        token,
        body: {
          fullName: profName,
          phone: profPhone,
          nationality: profNat,
          idNumber: profId,
        },
      });
      onCustomerUpdate(res.customer);
      setSuccess('Profile details updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/customer/change-password', {
        method: 'POST',
        token,
        body: { currentPassword: currPass, newPassword: newPass, confirmPassword: confPass },
      });
      setCurrPass('');
      setNewPass('');
      setConfPass('');
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMpesaSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBookingForPayment) return;
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      await apiRequest('/api/payments/submit', {
        method: 'POST',
        token,
        body: {
          bookingId: selectedBookingForPayment.id,
          tillNumber: OFFICIAL_MPESA_TILL,
          mpesaCode: mpesaCode.trim().toUpperCase(),
          amountPaidKes: Number(mpesaAmount),
          mpesaPhone: mpesaPhone.trim(),
          paymentDate,
        },
      });
      setMpesaCode('');
      setSelectedBookingForPayment(null);
      setSuccess(
        'M-Pesa transaction code submitted and recorded as pending verification. An administrator will verify your payment before confirming the booking.'
      );
      await loadDashboard();
      setTab('pending_payments');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit payment.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelBooking(bookingId: string) {
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/api/bookings/${bookingId}/cancel`, { method: 'POST', token });
      setSuccess('Booking cancelled.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel booking.');
    }
  }

  async function handleMarkRead(notificationId: string) {
    try {
      await apiRequest(`/api/customer/notifications/${notificationId}/read`, { method: 'POST', token });
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
      );
    } catch {
      // Ignore silent read update failures
    }
  }

  const pendingBookings = bookings.filter(
    (b) => b.status === 'AWAITING_PAYMENT' || b.status === 'PAYMENT_SUBMITTED' || b.status === 'REJECTED'
  );
  const confirmedBookings = bookings.filter((b) => b.status === 'CONFIRMED');
  const historyBookings = bookings.filter(
    (b) => b.status === 'COMPLETED' || b.status === 'CANCELLED' || b.status === 'CONFIRMED'
  );
  const receiptBookings = bookings.filter((b) => b.receiptNumber);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const navItems: { id: CustomerTab; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }[] = [
    { id: 'bookings', label: 'My Bookings', icon: Calendar, count: bookings.length },
    { id: 'vehicles', label: 'Available Vehicles', icon: Car, count: availableVehicles.length },
    { id: 'pending_payments', label: 'Pending Payments', icon: CreditCard, count: pendingBookings.length },
    { id: 'confirmed', label: 'Confirmed Bookings', icon: CheckCircle2, count: confirmedBookings.length },
    { id: 'history', label: 'Booking History', icon: History },
    { id: 'payment_history', label: 'Payment History', icon: FileText },
    { id: 'receipts', label: 'Booking Receipts', icon: Receipt, count: receiptBookings.length },
    { id: 'notifications', label: 'Notifications', icon: Bell, count: unreadCount },
    { id: 'profile', label: 'My Profile', icon: User },
    { id: 'password', label: 'Change Password', icon: KeyRound },
  ];

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col shrink-0">
        <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between lg:block">
          <button
            type="button"
            onClick={onBackToSite}
            className="inline-flex items-center whitespace-nowrap shrink-0"
          >
            <BrandLogo
              logoUrl={settings?.logoUrl}
              companyName={settings?.companyName || 'G Rental Cars'}
              variant="light"
              size="sm"
            />
          </button>
          <p className="text-xs text-slate-500 mt-0.5 hidden lg:block truncate">{customer.fullName}</p>
        </div>

        <nav className="flex-1 p-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setSelectedBookingForPayment(null);
                  setError('');
                  setSuccess('');
                }}
                className={`flex items-center justify-between gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-emerald-50 text-emerald-800 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 hidden lg:block space-y-1">
          <button
            type="button"
            onClick={onBackToSite}
            className="w-full text-left px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
          >
            Browse Public Fleet
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0">
        <div className="bg-white border-b border-slate-200 px-6 lg:px-8 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900 truncate">
              {selectedBookingForPayment
                ? `Pay Booking ${selectedBookingForPayment.reference}`
                : navItems.find((n) => n.id === tab)?.label}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Official M-Pesa Till Number: <span className="font-mono font-semibold text-slate-900">{OFFICIAL_MPESA_TILL}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-lg whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>

        <div className="p-6 lg:p-8 max-w-6xl space-y-6">
          {/* Email verification notice */}
          {!customer.emailVerified && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-amber-900">Verify your email address</p>
                <p className="text-xs text-amber-800">
                  Enter the verification code sent to <span className="font-medium">{customer.email}</span>
                  {verificationCodePreview ? (
                    <>
                      {' '}
                      (Preview code: <span className="font-mono font-semibold">{verificationCodePreview}</span>)
                    </>
                  ) : null}
                  .
                </p>
              </div>
              <form onSubmit={handleVerifyEmail} className="flex items-center gap-2 shrink-0">
                <input
                  type="text"
                  value={verifyCodeInput}
                  onChange={(e) => setVerifyCodeInput(e.target.value)}
                  placeholder="GRC-000000"
                  required
                  className="px-3 py-2 text-xs font-mono bg-white border border-amber-300 rounded-lg w-36 outline-none focus:border-emerald-700"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  Verify Email
                </button>
              </form>
            </div>
          )}

          {error && (
            <div className="p-4 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}
          {success && (
            <div className="p-4 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg">
              {success}
            </div>
          )}

          {/* M-Pesa Till Checkout Submission View */}
          {selectedBookingForPayment ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-5 bg-slate-950 text-white rounded-xl p-6 space-y-5">
                <div>
                  <p className="text-xs text-emerald-400 font-medium">Direct M-Pesa Till Payment Only</p>
                  <p className="text-3xl font-bold font-mono tracking-tight mt-2 tabular-nums">
                    {OFFICIAL_MPESA_TILL}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {settings?.mpesaBusinessName || 'G RENTAL CARS LIMITED'}
                  </p>
                </div>

                <ol className="space-y-2.5 text-xs text-slate-300 border-t border-slate-800 pt-5 list-decimal list-inside">
                  <li>Open M-Pesa on your phone and select <span className="text-white font-medium">Lipa na M-Pesa</span>.</li>
                  <li>Choose <span className="text-white font-medium">Buy Goods and Services</span>.</li>
                  <li>Enter official Till Number <span className="font-mono text-white font-semibold">{OFFICIAL_MPESA_TILL}</span>.</li>
                  <li>Pay the exact total of <span className="font-mono text-emerald-400 font-semibold tabular-nums">{formatKes(selectedBookingForPayment.totalAmountKes)}</span>.</li>
                  <li>Return here and submit your M-Pesa transaction code for verification.</li>
                </ol>

                <div className="border-t border-slate-800 pt-4 text-xs space-y-1.5 text-slate-300">
                  <div className="flex justify-between">
                    <span>Booking Reference</span>
                    <span className="font-mono text-white">{selectedBookingForPayment.reference}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Vehicle</span>
                    <span className="text-white truncate max-w-[180px]">
                      {selectedBookingForPayment.vehicle?.name}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Dates</span>
                    <span className="tabular-nums text-white">
                      {formatDate(selectedBookingForPayment.pickupDate)} — {formatDate(selectedBookingForPayment.returnDate)}
                    </span>
                  </div>
                  <div className="flex justify-between font-semibold text-sm pt-2 border-t border-slate-800">
                    <span>Amount Payable</span>
                    <span className="font-mono text-emerald-400 tabular-nums">
                      {formatKes(selectedBookingForPayment.totalAmountKes)}
                    </span>
                  </div>
                </div>
              </div>

              <form
                onSubmit={handleMpesaSubmit}
                className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Submit M-Pesa Transaction Code
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Payments remain pending until verified by an administrator.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedBookingForPayment(null)}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Booking Reference
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={selectedBookingForPayment.reference}
                      className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Customer Name
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={customer.fullName}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="mpesa-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                      M-Pesa Transaction Code
                    </label>
                    <input
                      id="mpesa-code"
                      type="text"
                      required
                      value={mpesaCode}
                      onChange={(e) => setMpesaCode(e.target.value.toUpperCase())}
                      placeholder="e.g., TJK98A1B2C"
                      className="w-full px-3.5 py-2.5 text-sm font-mono uppercase bg-white border border-slate-300 rounded-lg focus:border-emerald-700 outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="mpesa-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Amount Paid (KES)
                    </label>
                    <input
                      id="mpesa-amount"
                      type="number"
                      required
                      min={1}
                      value={mpesaAmount}
                      onChange={(e) => setMpesaAmount(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:border-emerald-700 outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="mpesa-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                      M-Pesa Telephone Number
                    </label>
                    <input
                      id="mpesa-phone"
                      type="tel"
                      required
                      value={mpesaPhone}
                      onChange={(e) => setMpesaPhone(e.target.value)}
                      placeholder="+254712345678"
                      className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:border-emerald-700 outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="mpesa-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Payment Submission Date
                    </label>
                    <input
                      id="mpesa-date"
                      type="date"
                      required
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm tabular-nums bg-white border border-slate-300 rounded-lg focus:border-emerald-700 outline-none"
                    />
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between gap-4 border-t border-slate-100">
                  <p className="text-xs text-slate-500">
                    Each transaction code can only be submitted once.
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {submitting ? 'Submitting...' : 'Submit for Verification'}
                  </button>
                </div>
              </form>
            </div>
          ) : loading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Loading your account...
            </div>
          ) : (
            <>
              {(tab === 'bookings' || tab === 'pending_payments' || tab === 'confirmed' || tab === 'history') && (
                <div className="space-y-6">
                  {tab === 'bookings' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="bg-white border border-slate-200 rounded-xl p-4">
                        <p className="text-xs text-slate-500">Account Holder</p>
                        <p className="text-sm font-semibold text-slate-900 mt-1 truncate">{customer.fullName}</p>
                        <p className="text-xs text-slate-500 font-mono truncate">{customer.phone}</p>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-xl p-4">
                        <p className="text-xs text-slate-500">Total Bookings</p>
                        <p className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                          {bookings.length}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {confirmedBookings.length} confirmed
                        </p>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-xl p-4">
                        <p className="text-xs text-slate-500">Pending Verification</p>
                        <p className="text-2xl font-bold font-mono text-amber-700 mt-1 tabular-nums">
                          {pendingBookings.length}
                        </p>
                        <p className="text-xs text-slate-500">
                          Awaiting payment or review
                        </p>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-xl p-4">
                        <p className="text-xs text-slate-500">Verified Payments</p>
                        <p className="text-2xl font-bold font-mono text-emerald-700 mt-1 tabular-nums">
                          {formatKes(
                            payments
                              .filter((p) => p.status === 'VERIFIED')
                              .reduce((sum, p) => sum + p.amountSubmittedKes, 0)
                          )}
                        </p>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          Till {OFFICIAL_MPESA_TILL}
                        </p>
                      </div>
                    </div>
                  )}
                  <BookingTableSection
                    bookings={
                      tab === 'pending_payments'
                        ? pendingBookings
                        : tab === 'confirmed'
                        ? confirmedBookings
                        : tab === 'history'
                        ? historyBookings
                        : bookings
                    }
                    emptyTitle={
                      tab === 'pending_payments'
                        ? 'No pending payments'
                        : tab === 'confirmed'
                        ? 'No confirmed bookings yet'
                        : 'No bookings found'
                    }
                    onPay={(b) => setSelectedBookingForPayment(b)}
                    onCancel={handleCancelBooking}
                    onViewReceipt={(b) => setReceiptBooking(b)}
                    onBrowse={() => setTab('vehicles')}
                  />
                </div>
              )}

              {tab === 'vehicles' && (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                  {availableVehicles.length === 0 ? (
                    <div className="col-span-full bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                      All fleet vehicles are currently booked. Please check back shortly.
                    </div>
                  ) : (
                    availableVehicles.map((v) => (
                      <div
                        key={v.id}
                        className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
                      >
                        <VehicleImageFrame src={v.primaryImageUrl} alt={v.name} />
                        <div className="p-5 flex-1 flex flex-col">
                          <p className="text-xs text-slate-500">
                            {v.categoryName} · {v.year}
                          </p>
                          <h3 className="text-base font-semibold text-slate-900 mt-1">{v.name}</h3>
                          <p className="text-xs text-slate-500 mt-1">
                            {v.seats} seats · {v.transmission} · {v.fuelType}
                          </p>
                          <div className="mt-auto pt-4 flex items-center justify-between gap-3">
                            <div>
                              <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                                {formatKes(v.dailyRateKes)}
                              </span>
                              <span className="text-xs text-slate-500"> / day</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onStartBooking(v)}
                              className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                            >
                              Reserve
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'payment_history' && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  {payments.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">
                      You have not submitted any M-Pesa payments yet.
                    </div>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs text-slate-500">
                        <tr>
                          <th className="py-3 px-4 font-medium">Booking Ref</th>
                          <th className="py-3 px-4 font-medium">M-Pesa Code</th>
                          <th className="py-3 px-4 font-medium">Till Number</th>
                          <th className="py-3 px-4 font-medium text-right">Amount</th>
                          <th className="py-3 px-4 font-medium">Phone</th>
                          <th className="py-3 px-4 font-medium">Submitted</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {payments.map((p) => (
                          <tr key={p.id} className="hover:bg-slate-50/60">
                            <td className="py-3 px-4 font-mono text-xs text-slate-900">
                              {p.booking?.reference || '—'}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">
                              {p.mpesaCode}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                              {p.tillNumber}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-right text-slate-900 tabular-nums">
                              {formatKes(p.amountSubmittedKes)}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-slate-600">
                              {p.mpesaPhone}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-500 tabular-nums">
                              {formatDateTime(p.submittedAt)}
                            </td>
                            <td className="py-3 px-4 text-xs">
                              <span className={`font-semibold ${statusTextColor(p.status)}`}>
                                {statusLabel(p.status)}
                              </span>
                              {p.rejectionReason && (
                                <p className="text-[11px] text-red-700 mt-0.5 max-w-[200px]">
                                  {p.rejectionReason}
                                </p>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {tab === 'receipts' && (
                <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {receiptBookings.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">
                      Confirmation receipts appear here once an administrator verifies your M-Pesa payment.
                    </div>
                  ) : (
                    receiptBookings.map((b) => (
                      <div key={b.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                          <p className="font-mono text-sm font-semibold text-slate-900">
                            {b.receiptNumber}
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5">
                            {b.reference} · {b.vehicle?.name} · {formatDate(b.pickupDate)} — {formatDate(b.returnDate)}
                          </p>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                            {formatKes(b.totalAmountKes)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReceiptBooking(b)}
                            className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                          >
                            View Receipt
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'notifications' && (
                <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">No notifications yet.</div>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`p-5 flex items-start justify-between gap-4 ${n.isRead ? 'opacity-75' : ''}`}
                      >
                        <div className="space-y-1">
                          <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                          <p className="text-xs text-slate-600 leading-relaxed">{n.message}</p>
                          <p className="text-[11px] text-slate-400 tabular-nums">
                            {formatDateTime(n.createdAt)}
                            {n.emailStatus === 'SENT' && (
                              <span className="text-emerald-700 font-medium"> · Email sent</span>
                            )}
                            {n.emailStatus === 'NOT_CONFIGURED' && (
                              <span className="text-amber-700 font-medium"> · Saved in dashboard</span>
                            )}
                            {n.emailStatus === 'FAILED' && (
                              <span className="text-red-700 font-medium"> · Email delivery failed</span>
                            )}
                          </p>
                        </div>
                        {!n.isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(n.id)}
                            className="text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0"
                          >
                            Mark Read
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'profile' && (
                <form
                  onSubmit={handleProfileSave}
                  className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-4"
                >
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Email Address</label>
                    <input
                      type="email"
                      readOnly
                      value={customer.email}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-600"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Status: {customer.emailVerified ? 'Verified' : 'Pending verification'}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Full Name
                      </label>
                      <input
                        id="prof-name"
                        type="text"
                        required
                        value={profName}
                        onChange={(e) => setProfName(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:border-emerald-700 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="prof-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Telephone Number
                      </label>
                      <input
                        id="prof-phone"
                        type="tel"
                        required
                        value={profPhone}
                        onChange={(e) => setProfPhone(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:border-emerald-700 outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="prof-nat" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Nationality
                      </label>
                      <input
                        id="prof-nat"
                        type="text"
                        required
                        value={profNat}
                        onChange={(e) => setProfNat(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:border-emerald-700 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="prof-id" className="block text-xs font-medium text-slate-700 mb-1.5">
                        National ID / Passport
                      </label>
                      <input
                        id="prof-id"
                        type="text"
                        value={profId}
                        onChange={(e) => setProfId(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:border-emerald-700 outline-none"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                  >
                    {submitting ? 'Saving...' : 'Save Changes'}
                  </button>
                </form>
              )}

              {tab === 'password' && (
                <form
                  onSubmit={handleChangePassword}
                  className="bg-white border border-slate-200 rounded-xl p-6 max-w-md space-y-4"
                >
                  <div>
                    <label htmlFor="cp-curr" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Current Password
                    </label>
                    <input
                      id="cp-curr"
                      type="password"
                      required
                      value={currPass}
                      onChange={(e) => setCurrPass(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:border-emerald-700 outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="cp-new" className="block text-xs font-medium text-slate-700 mb-1.5">
                      New Password
                    </label>
                    <input
                      id="cp-new"
                      type="password"
                      required
                      minLength={8}
                      value={newPass}
                      onChange={(e) => setNewPass(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:border-emerald-700 outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="cp-conf" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Confirm New Password
                    </label>
                    <input
                      id="cp-conf"
                      type="password"
                      required
                      minLength={8}
                      value={confPass}
                      onChange={(e) => setConfPass(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:border-emerald-700 outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                  >
                    {submitting ? 'Updating...' : 'Update Password'}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </main>

      {receiptBooking && (
        <ReceiptModal
          booking={receiptBooking}
          customer={customer}
          settings={settings}
          onClose={() => setReceiptBooking(null)}
        />
      )}
    </div>
  );
}

function BookingTableSection({
  bookings,
  emptyTitle,
  onPay,
  onCancel,
  onViewReceipt,
  onBrowse,
}: {
  bookings: BookingRecord[];
  emptyTitle: string;
  onPay: (b: BookingRecord) => void;
  onCancel: (id: string) => void;
  onViewReceipt: (b: BookingRecord) => void;
  onBrowse: () => void;
}) {
  if (bookings.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
        <Clock className="w-8 h-8 text-slate-300 mx-auto" />
        <p className="text-sm font-medium text-slate-900">{emptyTitle}</p>
        <p className="text-xs text-slate-500">
          Select a vehicle from our available fleet to start a new reservation.
        </p>
        <button
          type="button"
          onClick={onBrowse}
          className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
        >
          Browse Available Vehicles
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs text-slate-500">
          <tr>
            <th className="py-3 px-4 font-medium">Reference</th>
            <th className="py-3 px-4 font-medium">Vehicle</th>
            <th className="py-3 px-4 font-medium">Rental Dates</th>
            <th className="py-3 px-4 font-medium text-right">Total</th>
            <th className="py-3 px-4 font-medium">Status</th>
            <th className="py-3 px-4 font-medium text-right">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {bookings.map((b) => (
            <tr key={b.id} className="hover:bg-slate-50/60">
              <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-900">
                {b.reference}
              </td>
              <td className="py-3.5 px-4">
                <p className="text-xs font-semibold text-slate-900">{b.vehicle?.name || 'Vehicle'}</p>
                <p className="text-[11px] text-slate-500">{b.pickupLocation}</p>
              </td>
              <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                {formatDate(b.pickupDate)} — {formatDate(b.returnDate)}
                <span className="text-slate-400"> · {b.days}d</span>
              </td>
              <td className="py-3.5 px-4 font-mono text-xs font-semibold text-right text-slate-900 tabular-nums">
                {formatKes(b.totalAmountKes)}
              </td>
              <td className="py-3.5 px-4 text-xs">
                <span className={`font-semibold ${statusTextColor(b.status)}`}>
                  {statusLabel(b.status)}
                </span>
                {b.status === 'REJECTED' && b.latestVerification?.notes && (
                  <p className="text-[11px] text-red-700 mt-0.5 max-w-[190px]">
                    {b.latestVerification.notes}
                  </p>
                )}
              </td>
              <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                {(b.status === 'AWAITING_PAYMENT' || b.status === 'REJECTED') && (
                  <>
                    <button
                      type="button"
                      onClick={() => onPay(b)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                    >
                      {b.status === 'REJECTED' ? 'Resubmit M-Pesa' : 'Pay via M-Pesa'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onCancel(b.id)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700"
                    >
                      Cancel
                    </button>
                  </>
                )}
                {b.receiptNumber && (
                  <button
                    type="button"
                    onClick={() => onViewReceipt(b)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-900 border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
                  >
                    Receipt
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
