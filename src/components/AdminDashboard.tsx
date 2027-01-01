import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Calendar,
  Car,
  CheckCircle2,
  ClipboardCheck,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, formatDate, formatDateTime, formatKes, statusLabel, statusTextColor } from '../lib/api.ts';
import {
  OFFICIAL_MPESA_TILL,
  type AdminOverviewStats,
  type AdminProfile,
  type AuditLogRecord,
  type BookingRecord,
  type CustomerProfile,
  type PaymentRecord,
  type Vehicle,
  type VehicleCategory,
  type WebsiteSettings,
} from '../types.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { ReceiptModal } from './ReceiptModal.tsx';

type AdminTab =
  | 'overview'
  | 'verifications'
  | 'bookings'
  | 'fleet'
  | 'customers'
  | 'audit'
  | 'settings'
  | 'password';

interface AdminDashboardProps {
  token: string;
  admin: AdminProfile;
  onAdminUpdate: (admin: AdminProfile) => void;
  onLogout: () => void;
  onBackToSite: () => void;
  onCatalogChanged: () => void;
}

export function AdminDashboard({
  token,
  admin,
  onAdminUpdate,
  onLogout,
  onBackToSite,
  onCatalogChanged,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('verifications');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [emailProvider, setEmailProvider] = useState<'MAILTRAP_HTTPS' | 'BREVO_HTTPS' | 'RESEND_HTTPS' | 'NONE'>('NONE');
  const [senderEmail, setSenderEmail] = useState('bookingsgrentalcars@gmail.com');
  const [testEmailTo, setTestEmailTo] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  // Verification modal state
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED'>('ALL');
  const [activePayment, setActivePayment] = useState<PaymentRecord | null>(null);
  const [verificationNotes, setVerificationNotes] = useState('');
  const [inspectCustomer, setInspectCustomer] = useState<CustomerProfile | null>(null);
  const [inspectBooking, setInspectBooking] = useState<BookingRecord | null>(null);
  const [receiptBooking, setReceiptBooking] = useState<BookingRecord | null>(null);

  // Add vehicle modal state
  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [newVehicle, setNewVehicle] = useState({
    categoryId: 'cat_suv',
    name: '',
    make: '',
    model: '',
    year: 2024,
    plateNumber: '',
    dailyRateKes: 10000,
    seats: 5,
    transmission: 'Automatic' as 'Automatic' | 'Manual',
    fuelType: 'Petrol' as 'Petrol' | 'Diesel' | 'Hybrid',
    primaryImageUrl: '/src/assets/images/fleet_suv_prado_1798724977936.jpg',
    description: '',
  });

  // Settings form state
  const [settingsForm, setSettingsForm] = useState({
    companyName: '',
    mpesaBusinessName: '',
    supportEmail: '',
    supportPhone: '',
    officeAddress: '',
    pickupLocationsText: '',
  });
  const [logoUrlInput, setLogoUrlInput] = useState('');
  const [logoBusy, setLogoBusy] = useState(false);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);

  // Password change state
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confPass, setConfPass] = useState('');
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (admin.mustChangePassword) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{
        stats: AdminOverviewStats;
        payments: PaymentRecord[];
        bookings: BookingRecord[];
        customers: CustomerProfile[];
        vehicles: Vehicle[];
        categories: VehicleCategory[];
        settings: WebsiteSettings;
        emailConfigured?: boolean;
        emailProvider?: 'MAILTRAP_HTTPS' | 'BREVO_HTTPS' | 'RESEND_HTTPS' | 'NONE';
        senderEmail?: string;
        auditLogs: AuditLogRecord[];
      }>('/api/admin/dashboard', { token });
      setStats(res.stats);
      setPayments(res.payments);
      setBookings(res.bookings);
      setCustomers(res.customers);
      setVehicles(res.vehicles);
      setCategories(res.categories);
      setSettings(res.settings);
      setEmailConfigured(Boolean(res.emailConfigured));
      setEmailProvider(res.emailProvider || 'NONE');
      if (res.senderEmail) setSenderEmail(res.senderEmail);
      setAuditLogs(res.auditLogs);
      if (res.categories[0]) {
        setNewVehicle((prev) => ({ ...prev, categoryId: prev.categoryId || res.categories[0].id }));
      }
      if (res.settings) {
        setSettingsForm({
          companyName: res.settings.companyName,
          mpesaBusinessName: res.settings.mpesaBusinessName,
          supportEmail: res.settings.supportEmail,
          supportPhone: res.settings.supportPhone,
          officeAddress: res.settings.officeAddress,
          pickupLocationsText: res.settings.pickupLocations.join('\n'),
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [token, admin.mustChangePassword]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await apiRequest<{ admin: AdminProfile; message: string }>(
        '/api/admin/change-password',
        {
          method: 'POST',
          token,
          body: { currentPassword: currPass, newPassword: newPass, confirmPassword: confPass },
        }
      );
      setCurrPass('');
      setNewPass('');
      setConfPass('');
      onAdminUpdate(res.admin);
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyDecision(payment: PaymentRecord, decision: 'VERIFIED' | 'REJECTED') {
    setError('');
    setSuccess('');
    if (decision === 'REJECTED' && !verificationNotes.trim()) {
      setError('Please enter a rejection reason so the customer knows what to correct.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{
        emailDelivery?: { status: 'SENT' | 'NOT_CONFIGURED' | 'FAILED'; recipient: string; error?: string };
      }>(`/api/admin/payments/${payment.id}/verify`, {
        method: 'POST',
        token,
        body: { decision, notes: verificationNotes.trim() },
      });
      setActivePayment(null);
      setVerificationNotes('');
      const recipient = res.emailDelivery?.recipient || payment.customer?.email || 'customer';
      const emailNote =
        res.emailDelivery?.status === 'SENT'
          ? `Email notification sent to ${recipient}.`
          : res.emailDelivery?.status === 'NOT_CONFIGURED'
          ? 'Saved in customer dashboard. Set MAILTRAP_API_TOKEN in Render environment variables to enable live HTTPS email delivery.'
          : `Saved in customer dashboard, but email delivery failed (${res.emailDelivery?.error || 'HTTPS email error'}).`;
      setSuccess(
        decision === 'VERIFIED'
          ? `Payment ${payment.mpesaCode} verified. Booking confirmed, receipt issued, vehicle updated. ${emailNote}`
          : `Payment ${payment.mpesaCode} rejected. Booking kept unconfirmed. ${emailNote}`
      );
      await loadData();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification action failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleResendEmail(bookingId: string) {
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await apiRequest<{
        emailDelivery: { status: 'SENT' | 'NOT_CONFIGURED' | 'FAILED'; recipient: string; error?: string };
      }>(`/api/admin/bookings/${bookingId}/resend-email`, {
        method: 'POST',
        token,
      });
      if (res.emailDelivery.status === 'SENT') {
        setSuccess(`Confirmation receipt emailed to ${res.emailDelivery.recipient}.`);
      } else if (res.emailDelivery.status === 'NOT_CONFIGURED') {
        setError('Mailtrap API token (MAILTRAP_API_TOKEN) is not set yet in your server environment variables.');
      } else {
        setError(`Email delivery failed: ${res.emailDelivery.error || 'Check MAILTRAP_API_TOKEN and verified sender domain.'}`);
      }
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send confirmation email.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendTestEmail(e: React.FormEvent) {
    e.preventDefault();
    const target = testEmailTo.trim();
    if (!target) return;
    setError('');
    setSuccess('');
    setEmailBusy(true);
    try {
      const res = await apiRequest<{
        emailDelivery: { status: 'SENT' | 'NOT_CONFIGURED' | 'FAILED'; recipient: string; error?: string };
      }>('/api/admin/email/test', {
        method: 'POST',
        token,
        body: { to: target },
      });
      if (res.emailDelivery.status === 'SENT') {
        setSuccess(`Test email delivered to ${res.emailDelivery.recipient} from ${senderEmail}.`);
      } else if (res.emailDelivery.status === 'NOT_CONFIGURED') {
        setError('Add MAILTRAP_API_TOKEN in your Render environment variables to send emails via Mailtrap HTTPS.');
      } else {
        setError(`Test email failed: ${res.emailDelivery.error || 'Check MAILTRAP_API_TOKEN and sender domain settings.'}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send test email.');
    } finally {
      setEmailBusy(false);
    }
  }

  async function handleLogoFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setError('');
    setSuccess('');
    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.type)) {
      setError('Please select a PNG, JPG, WebP, or GIF image file.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Logo image must be 2 MB or smaller.');
      return;
    }
    setLogoBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Unable to read image file.'));
        reader.readAsDataURL(file);
      });
      await apiRequest('/api/admin/logo', {
        method: 'POST',
        token,
        body: { dataUrl },
      });
      setSuccess('Company logo updated across the website and receipts.');
      await loadData();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload logo.');
    } finally {
      setLogoBusy(false);
    }
  }

  async function handleSaveLogoUrl(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = logoUrlInput.trim();
    if (!trimmed) return;
    setError('');
    setSuccess('');
    setLogoBusy(true);
    try {
      await apiRequest('/api/admin/logo', {
        method: 'POST',
        token,
        body: { logoUrl: trimmed },
      });
      setLogoUrlInput('');
      setSuccess('Company logo updated across the website and receipts.');
      await loadData();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save logo URL.');
    } finally {
      setLogoBusy(false);
    }
  }

  async function handleRemoveLogo() {
    setError('');
    setSuccess('');
    setLogoBusy(true);
    try {
      await apiRequest('/api/admin/logo', {
        method: 'DELETE',
        token,
      });
      setSuccess('Company logo removed. Default wordmark restored.');
      await loadData();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove logo.');
    } finally {
      setLogoBusy(false);
    }
  }

  async function handleAddVehicle(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await apiRequest('/api/admin/vehicles', {
        method: 'POST',
        token,
        body: newVehicle,
      });
      setShowAddVehicle(false);
      setSuccess('New vehicle added to the fleet.');
      await loadData();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add vehicle.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVehicleStatus(vehicleId: string, availabilityStatus: 'AVAILABLE' | 'BOOKED' | 'MAINTENANCE') {
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/api/admin/vehicles/${vehicleId}`, {
        method: 'PUT',
        token,
        body: { availabilityStatus },
      });
      setSuccess('Vehicle availability updated.');
      await loadData();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update vehicle.');
    }
  }

  async function handleCompleteBooking(bookingId: string) {
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/api/admin/bookings/${bookingId}/complete`, { method: 'POST', token });
      setSuccess('Booking marked completed and vehicle released back to Available.');
      await loadData();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete booking.');
    }
  }

  async function handleCustomerStatus(customerId: string, status: 'ACTIVE' | 'SUSPENDED') {
    setError('');
    try {
      await apiRequest(`/api/admin/customers/${customerId}/status`, {
        method: 'POST',
        token,
        body: { status },
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update customer status.');
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PUT',
        token,
        body: {
          companyName: settingsForm.companyName,
          mpesaBusinessName: settingsForm.mpesaBusinessName,
          supportEmail: settingsForm.supportEmail,
          supportPhone: settingsForm.supportPhone,
          officeAddress: settingsForm.officeAddress,
          pickupLocations: settingsForm.pickupLocationsText
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean),
        },
      });
      setSuccess('Website settings updated.');
      await loadData();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setBusy(false);
    }
  }

  // Mandatory first-login password change gate
  if (admin.mustChangePassword) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-xl p-8 space-y-5">
          <div>
            <p className="text-xs font-medium text-amber-400">Security Requirement</p>
            <h1 className="text-xl font-bold mt-1">Change Initial Password</h1>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Before accessing the G Rental Cars Limited administration console, you must replace
              your initial password with a private password (minimum 10 characters).
            </p>
          </div>
          {error && (
            <div className="p-3 text-xs text-red-200 bg-red-950/60 border border-red-800 rounded-lg">
              {error}
            </div>
          )}
          <form onSubmit={handlePasswordChange} className="space-y-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Current Password</label>
              <input
                type="password"
                required
                value={currPass}
                onChange={(e) => setCurrPass(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 rounded-lg outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">New Password (min 10 chars)</label>
              <input
                type="password"
                required
                minLength={10}
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 rounded-lg outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Confirm New Password</label>
              <input
                type="password"
                required
                minLength={10}
                value={confPass}
                onChange={(e) => setConfPass(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 rounded-lg outline-none focus:border-emerald-500"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg transition-colors"
            >
              {busy ? 'Updating...' : 'Save Password & Enter Dashboard'}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="w-full text-xs text-slate-400 hover:text-white pt-1"
            >
              Sign Out
            </button>
          </form>
        </div>
      </div>
    );
  }

  const filteredPayments =
    paymentFilter === 'ALL' ? payments : payments.filter((p) => p.status === paymentFilter);

  const navItems: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'verifications',
      label: 'Payment Verification',
      icon: ClipboardCheck,
      badge: stats?.pendingVerifications || 0,
    },
    { id: 'bookings', label: 'Bookings', icon: Calendar },
    { id: 'fleet', label: 'Fleet', icon: Car },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'audit', label: 'Audit Logs', icon: Activity },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'password', label: 'Change Password', icon: KeyRound },
  ];

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex flex-col lg:flex-row">
      <aside className="lg:w-64 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto bg-slate-950 text-slate-200 flex flex-col shrink-0">
        <div className="px-6 py-5 border-b border-slate-800">
          <BrandLogo
            logoUrl={settings?.logoUrl}
            companyName={settings?.companyName || 'G Rental Cars'}
            variant="dark"
            size="sm"
          />
          <p className="text-[11px] text-slate-400 mt-1 truncate">
            {admin.role === 'SUPER_ADMIN' ? 'Super Administrator' : admin.role}
          </p>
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
                  setError('');
                  setSuccess('');
                }}
                className={`flex items-center justify-between gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-emerald-700 text-white font-semibold'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 hidden lg:block space-y-1">
          <button
            type="button"
            onClick={onBackToSite}
            className="w-full text-left px-3 py-2 text-xs text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          >
            View Public Site
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-red-400 hover:bg-slate-800 rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0">
        <div className="bg-white border-b border-slate-200 px-6 lg:px-8 py-4 flex items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {navItems.find((i) => i.id === tab)?.label}
            </h1>
            <p className="text-xs text-slate-500 tabular-nums">
              Official M-Pesa Till Number: <span className="font-mono font-semibold text-slate-900">{OFFICIAL_MPESA_TILL}</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {tab === 'fleet' && (
              <button
                type="button"
                onClick={() => setShowAddVehicle(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Vehicle
              </button>
            )}
            <button
              type="button"
              onClick={onBackToSite}
              className="lg:hidden px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              View Site
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          </div>
        </div>

        <div className="p-6 lg:p-8 space-y-6">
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

          {loading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Loading administrator data...
            </div>
          ) : (
            <>
              {tab === 'overview' && stats && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <StatCard label="Pending Verifications" value={String(stats.pendingVerifications)} accent="text-amber-700" />
                    <StatCard label="Confirmed Bookings" value={String(stats.confirmedBookings)} accent="text-emerald-700" />
                    <StatCard label="Verified Revenue" value={formatKes(stats.verifiedRevenueKes)} accent="text-slate-900" mono />
                    <StatCard label="Available Fleet" value={`${stats.availableVehicles} / ${stats.totalVehicles}`} accent="text-slate-900" mono />
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <h2 className="text-sm font-bold text-slate-900 mb-3">Platform Summary</h2>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-xs">
                      <div>
                        <p className="text-slate-500">Registered Customers</p>
                        <p className="text-lg font-bold font-mono text-slate-900 mt-1 tabular-nums">{stats.totalCustomers}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Vehicles Booked</p>
                        <p className="text-lg font-bold font-mono text-slate-900 mt-1 tabular-nums">{stats.bookedVehicles}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Rejected Payments</p>
                        <p className="text-lg font-bold font-mono text-red-700 mt-1 tabular-nums">{stats.rejectedPayments}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Payment Gateway</p>
                        <p className="text-sm font-semibold text-emerald-700 mt-2 font-mono tabular-nums">
                          Till {OFFICIAL_MPESA_TILL} Only
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'verifications' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                      {(['ALL', 'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED'] as const).map((status) => (
                        <button
                          key={status}
                          type="button"
                          onClick={() => setPaymentFilter(status)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            paymentFilter === status
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {status === 'ALL' ? 'All Payments' : statusLabel(status)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    {filteredPayments.length === 0 ? (
                      <div className="p-10 text-center text-sm text-slate-500">
                        No M-Pesa payment submissions match this filter.
                      </div>
                    ) : (
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                          <tr>
                            <th className="py-3 px-4 font-medium">Customer</th>
                            <th className="py-3 px-4 font-medium">Booking / Vehicle</th>
                            <th className="py-3 px-4 font-medium">M-Pesa Code</th>
                            <th className="py-3 px-4 font-medium text-right">Expected / Submitted</th>
                            <th className="py-3 px-4 font-medium">Submitted</th>
                            <th className="py-3 px-4 font-medium">Status</th>
                            <th className="py-3 px-4 font-medium text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredPayments.map((p) => (
                            <tr key={p.id} className="hover:bg-slate-50/60 align-top">
                              <td className="py-3.5 px-4">
                                <p className="font-semibold text-slate-900">{p.customer?.fullName || '—'}</p>
                                <p className="text-slate-500">{p.customer?.email || '—'}</p>
                                <p className="text-slate-500 font-mono">{p.customer?.phone || p.mpesaPhone}</p>
                              </td>
                              <td className="py-3.5 px-4">
                                <p className="font-mono font-semibold text-slate-900">
                                  {p.booking?.reference || '—'}
                                </p>
                                <p className="text-slate-700">{p.vehicle?.name || '—'}</p>
                                <p className="text-slate-500 tabular-nums">
                                  {p.booking ? `${formatDate(p.booking.pickupDate)} — ${formatDate(p.booking.returnDate)}` : ''}
                                </p>
                              </td>
                              <td className="py-3.5 px-4">
                                <p className="font-mono font-semibold text-slate-900">{p.mpesaCode}</p>
                                <p className="text-slate-500 font-mono">Till {p.tillNumber}</p>
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                                <p className="text-slate-500">{formatKes(p.amountExpectedKes)}</p>
                                <p
                                  className={`font-semibold ${
                                    p.amountSubmittedKes >= p.amountExpectedKes
                                      ? 'text-emerald-700'
                                      : 'text-red-700'
                                  }`}
                                >
                                  {formatKes(p.amountSubmittedKes)}
                                </p>
                              </td>
                              <td className="py-3.5 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                                {formatDateTime(p.submittedAt)}
                              </td>
                              <td className="py-3.5 px-4">
                                <span className={`font-semibold ${statusTextColor(p.status)}`}>
                                  {statusLabel(p.status)}
                                </span>
                                {p.verifiedByAdminName && (
                                  <p className="text-[11px] text-slate-400 mt-0.5">
                                    By {p.verifiedByAdminName}
                                  </p>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                                {p.customer && (
                                  <button
                                    type="button"
                                    onClick={() => setInspectCustomer(p.customer!)}
                                    className="text-slate-600 hover:text-slate-900 font-medium"
                                  >
                                    Customer
                                  </button>
                                )}
                                {p.booking && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const full = bookings.find((b) => b.id === p.booking!.id);
                                      if (full) setInspectBooking(full);
                                    }}
                                    className="text-slate-600 hover:text-slate-900 font-medium"
                                  >
                                    Booking
                                  </button>
                                )}
                                {p.status === 'PENDING_VERIFICATION' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActivePayment(p);
                                      setVerificationNotes('');
                                    }}
                                    className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                                  >
                                    Review
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              )}

              {tab === 'bookings' && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  {bookings.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">No bookings recorded yet.</div>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                        <tr>
                          <th className="py-3 px-4 font-medium">Reference</th>
                          <th className="py-3 px-4 font-medium">Customer</th>
                          <th className="py-3 px-4 font-medium">Vehicle</th>
                          <th className="py-3 px-4 font-medium">Dates</th>
                          <th className="py-3 px-4 font-medium text-right">Total</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bookings.map((b) => (
                          <tr key={b.id} className="hover:bg-slate-50/60">
                            <td className="py-3 px-4 font-mono font-semibold text-slate-900">{b.reference}</td>
                            <td className="py-3 px-4 text-slate-700">{b.customer?.fullName || '—'}</td>
                            <td className="py-3 px-4 text-slate-700">{b.vehicle?.name || '—'}</td>
                            <td className="py-3 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                              {formatDate(b.pickupDate)} — {formatDate(b.returnDate)}
                            </td>
                            <td className="py-3 px-4 font-mono text-right text-slate-900 tabular-nums">
                              {formatKes(b.totalAmountKes)}
                            </td>
                            <td className="py-3 px-4">
                              <span className={`font-semibold ${statusTextColor(b.status)}`}>
                                {statusLabel(b.status)}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                              {b.receiptNumber && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleResendEmail(b.id)}
                                    className="text-emerald-700 hover:text-emerald-900 font-medium disabled:opacity-50"
                                  >
                                    Send Email
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setReceiptBooking(b)}
                                    className="text-slate-700 hover:text-slate-900 font-medium"
                                  >
                                    Receipt
                                  </button>
                                </>
                              )}
                              {b.status === 'CONFIRMED' && (
                                <button
                                  type="button"
                                  onClick={() => handleCompleteBooking(b.id)}
                                  className="px-2.5 py-1 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md"
                                >
                                  Mark Returned
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {tab === 'fleet' && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                      <tr>
                        <th className="py-3 px-4 font-medium">Vehicle</th>
                        <th className="py-3 px-4 font-medium">Category</th>
                        <th className="py-3 px-4 font-medium">Plate</th>
                        <th className="py-3 px-4 font-medium text-right">Daily Rate</th>
                        <th className="py-3 px-4 font-medium">Availability</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {vehicles.map((v) => (
                        <tr key={v.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4 font-semibold text-slate-900">{v.name}</td>
                          <td className="py-3 px-4 text-slate-600">{v.categoryName}</td>
                          <td className="py-3 px-4 font-mono text-slate-600">{v.plateNumber}</td>
                          <td className="py-3 px-4 font-mono text-right text-slate-900 tabular-nums">
                            {formatKes(v.dailyRateKes)}
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={v.availabilityStatus}
                              onChange={(e) =>
                                handleVehicleStatus(
                                  v.id,
                                  e.target.value as 'AVAILABLE' | 'BOOKED' | 'MAINTENANCE'
                                )
                              }
                              className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white"
                            >
                              <option value="AVAILABLE">Available</option>
                              <option value="BOOKED">Booked</option>
                              <option value="MAINTENANCE">Maintenance</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {tab === 'customers' && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  {customers.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">No customers registered yet.</div>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                        <tr>
                          <th className="py-3 px-4 font-medium">Name</th>
                          <th className="py-3 px-4 font-medium">Contact</th>
                          <th className="py-3 px-4 font-medium">Nationality</th>
                          <th className="py-3 px-4 font-medium">Email Verified</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {customers.map((c) => (
                          <tr key={c.id}>
                            <td className="py-3 px-4 font-semibold text-slate-900">{c.fullName}</td>
                            <td className="py-3 px-4 text-slate-600">
                              {c.email}
                              <div className="font-mono text-slate-500">{c.phone}</div>
                            </td>
                            <td className="py-3 px-4 text-slate-600">{c.nationality}</td>
                            <td className="py-3 px-4 text-slate-600">
                              {c.emailVerified ? 'Verified' : 'Pending'}
                            </td>
                            <td className="py-3 px-4">
                              <span className={`font-semibold ${statusTextColor(c.status)}`}>
                                {statusLabel(c.status)}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  handleCustomerStatus(
                                    c.id,
                                    c.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'
                                  )
                                }
                                className="text-xs font-medium text-slate-700 hover:text-slate-900"
                              >
                                {c.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {tab === 'audit' && (
                <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-mono font-semibold text-slate-900">{log.action}</span>
                        <span className="text-slate-400"> · {log.actorRole}</span>
                        <p className="text-slate-600 mt-0.5">{log.summary}</p>
                      </div>
                      <span className="text-slate-400 tabular-nums whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'settings' && (
                <div className="space-y-6 max-w-2xl">
                  <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">Company Logo</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Upload a PNG, JPG, WebP, or GIF image (max 2 MB) or provide an image URL.
                        Displayed in the site header, dashboards, and printable receipts.
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 bg-slate-50 border border-slate-200 rounded-lg">
                      <div className="flex items-center justify-center bg-white border border-slate-200 rounded-lg px-5 py-3 min-h-[56px] shrink-0">
                        <BrandLogo
                          logoUrl={settings?.logoUrl}
                          companyName={settings?.companyName || 'G Rental Cars'}
                          variant="light"
                          size="md"
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <p className="text-xs font-medium text-slate-700">
                          {settings?.logoUrl ? 'Custom logo active' : 'Using default text wordmark'}
                        </p>
                        {settings?.logoUrl && (
                          <p className="text-[11px] font-mono text-slate-500 truncate">
                            {settings.logoUrl}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          ref={logoFileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          onChange={handleLogoFileChange}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={logoBusy}
                          onClick={() => logoFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          {logoBusy ? 'Uploading...' : settings?.logoUrl ? 'Change Logo' : 'Upload Logo'}
                        </button>
                        {settings?.logoUrl && (
                          <button
                            type="button"
                            disabled={logoBusy}
                            onClick={handleRemoveLogo}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        )}
                      </div>
                    </div>

                    <form onSubmit={handleSaveLogoUrl} className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={logoUrlInput}
                        onChange={(e) => setLogoUrlInput(e.target.value)}
                        placeholder="Or paste an https:// logo image URL..."
                        className="flex-1 px-3.5 py-2 text-xs font-mono border border-slate-300 rounded-lg outline-none focus:border-emerald-700"
                      />
                      <button
                        type="submit"
                        disabled={logoBusy || !logoUrlInput.trim()}
                        className="px-4 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        Save Logo URL
                      </button>
                    </form>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">Customer Email Notifications</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Emails are sent from <span className="font-mono font-semibold text-slate-800">{senderEmail}</span> for
                        registrations, new bookings, M-Pesa payment submissions, confirmations, rejections, and completed rentals.
                      </p>
                    </div>
                    <div
                      className={`p-3.5 border rounded-lg text-xs ${
                        emailConfigured
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      {emailConfigured ? (
                        <span>
                          HTTPS email delivery is connected ({emailProvider === 'MAILTRAP_HTTPS' ? 'Mailtrap' : emailProvider === 'RESEND_HTTPS' ? 'Resend' : 'Brevo'} API over port 443) and sending live customer emails.
                        </span>
                      ) : (
                        <span>
                          Emails send over <strong>HTTPS</strong> (works on Render free and paid plans without SMTP ports). Add{' '}
                          <span className="font-mono font-semibold">MAILTRAP_API_TOKEN</span> and{' '}
                          <span className="font-mono font-semibold">EMAIL_FROM</span> in your Render environment variables
                          (set <span className="font-mono font-semibold">MAILTRAP_INBOX_ID</span> only for Mailtrap Sandbox testing).
                        </span>
                      )}
                    </div>
                    <form onSubmit={handleSendTestEmail} className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="email"
                        required
                        value={testEmailTo}
                        onChange={(e) => setTestEmailTo(e.target.value)}
                        placeholder="Send a test email to..."
                        className="flex-1 px-3.5 py-2 text-xs border border-slate-300 rounded-lg outline-none focus:border-emerald-700"
                      />
                      <button
                        type="submit"
                        disabled={emailBusy}
                        className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {emailBusy ? 'Sending...' : 'Send Test Email'}
                      </button>
                    </form>
                  </div>

                  <form
                    onSubmit={handleSaveSettings}
                    className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                  >
                    <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                      Official M-Pesa Till Number is locked to{' '}
                      <span className="font-mono font-bold">{OFFICIAL_MPESA_TILL}</span>. All other
                      payment gateways are disabled.
                    </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">Company Name</label>
                      <input
                        type="text"
                        required
                        value={settingsForm.companyName}
                        onChange={(e) => setSettingsForm({ ...settingsForm, companyName: e.target.value })}
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">M-Pesa Till Name</label>
                      <input
                        type="text"
                        required
                        value={settingsForm.mpesaBusinessName}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, mpesaBusinessName: e.target.value })
                        }
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">Support Email</label>
                      <input
                        type="email"
                        required
                        value={settingsForm.supportEmail}
                        onChange={(e) => setSettingsForm({ ...settingsForm, supportEmail: e.target.value })}
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">Support Phone</label>
                      <input
                        type="tel"
                        required
                        value={settingsForm.supportPhone}
                        onChange={(e) => setSettingsForm({ ...settingsForm, supportPhone: e.target.value })}
                        className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Office Address</label>
                    <input
                      type="text"
                      required
                      value={settingsForm.officeAddress}
                      onChange={(e) => setSettingsForm({ ...settingsForm, officeAddress: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Pickup Locations (one per line)
                    </label>
                    <textarea
                      rows={4}
                      value={settingsForm.pickupLocationsText}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, pickupLocationsText: e.target.value })
                      }
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                  >
                    {busy ? 'Saving...' : 'Save Settings'}
                  </button>
                </form>
                </div>
              )}

              {tab === 'password' && (
                <form
                  onSubmit={handlePasswordChange}
                  className="bg-white border border-slate-200 rounded-xl p-6 max-w-md space-y-4"
                >
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Current Password</label>
                    <input
                      type="password"
                      required
                      value={currPass}
                      onChange={(e) => setCurrPass(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">New Password (min 10 chars)</label>
                    <input
                      type="password"
                      required
                      minLength={10}
                      value={newPass}
                      onChange={(e) => setNewPass(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Confirm New Password</label>
                    <input
                      type="password"
                      required
                      minLength={10}
                      value={confPass}
                      onChange={(e) => setConfPass(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                  >
                    {busy ? 'Updating...' : 'Update Password'}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </main>

      {/* Review Payment Modal */}
      {activePayment && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 space-y-5">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Verify M-Pesa Payment</h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {activePayment.booking?.reference} · Till {OFFICIAL_MPESA_TILL}
                </p>
              </div>
              <button type="button" onClick={() => setActivePayment(null)} aria-label="Close" className="text-slate-500 hover:text-slate-900">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-slate-500">Customer</p>
                <p className="font-semibold text-slate-900">{activePayment.customer?.fullName}</p>
              </div>
              <div>
                <p className="text-slate-500">M-Pesa Phone</p>
                <p className="font-mono font-semibold text-slate-900">{activePayment.mpesaPhone}</p>
              </div>
              <div>
                <p className="text-slate-500">M-Pesa Code</p>
                <p className="font-mono font-bold text-slate-900">{activePayment.mpesaCode}</p>
              </div>
              <div>
                <p className="text-slate-500">Expected / Submitted</p>
                <p className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatKes(activePayment.amountExpectedKes)} / {formatKes(activePayment.amountSubmittedKes)}
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="ver-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
                Verification Notes (required when rejecting)
              </label>
              <textarea
                id="ver-notes"
                rows={3}
                value={verificationNotes}
                onChange={(e) => setVerificationNotes(e.target.value)}
                placeholder="Confirm M-Pesa statement match or explain rejection reason..."
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg outline-none focus:border-emerald-700"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleVerifyDecision(activePayment, 'REJECTED')}
                className="px-4 py-2 text-xs font-semibold text-red-700 border border-red-200 hover:bg-red-50 rounded-lg transition-colors"
              >
                Reject Payment
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleVerifyDecision(activePayment, 'VERIFIED')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Verify Payment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inspect Customer Modal */}
      {inspectCustomer && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Customer Details</h3>
              <button type="button" onClick={() => setInspectCustomer(null)} className="text-slate-500 hover:text-slate-900">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-sm">
              <p><span className="text-slate-500">Full Name:</span> {inspectCustomer.fullName}</p>
              <p><span className="text-slate-500">Email:</span> {inspectCustomer.email}</p>
              <p><span className="text-slate-500">Telephone:</span> <span className="font-mono">{inspectCustomer.phone}</span></p>
              <p><span className="text-slate-500">Nationality:</span> {inspectCustomer.nationality}</p>
              <p><span className="text-slate-500">ID / Passport:</span> {inspectCustomer.idNumber || 'Not provided'}</p>
              <p><span className="text-slate-500">Email Verified:</span> {inspectCustomer.emailVerified ? 'Yes' : 'No'}</p>
            </div>
          </div>
        </div>
      )}

      {/* Inspect Booking Modal */}
      {inspectBooking && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Booking {inspectBooking.reference}</h3>
              <button type="button" onClick={() => setInspectBooking(null)} className="text-slate-500 hover:text-slate-900">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-sm">
              <p><span className="text-slate-500">Vehicle:</span> {inspectBooking.vehicle?.name}</p>
              <p><span className="text-slate-500">Pickup:</span> {formatDate(inspectBooking.pickupDate)}</p>
              <p><span className="text-slate-500">Return:</span> {formatDate(inspectBooking.returnDate)}</p>
              <p><span className="text-slate-500">Location:</span> {inspectBooking.pickupLocation}</p>
              <p><span className="text-slate-500">Total:</span> <span className="font-mono font-semibold">{formatKes(inspectBooking.totalAmountKes)}</span></p>
              <p><span className="text-slate-500">Status:</span> <span className={statusTextColor(inspectBooking.status)}>{statusLabel(inspectBooking.status)}</span></p>
            </div>
          </div>
        </div>
      )}

      {/* Add Vehicle Modal */}
      {showAddVehicle && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleAddVehicle}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Add Fleet Vehicle</h3>
              <button type="button" onClick={() => setShowAddVehicle(false)} className="text-slate-500 hover:text-slate-900">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Display Name</label>
                <input
                  required
                  value={newVehicle.name}
                  onChange={(e) => setNewVehicle({ ...newVehicle, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={newVehicle.categoryId}
                  onChange={(e) => setNewVehicle({ ...newVehicle, categoryId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Make</label>
                <input
                  required
                  value={newVehicle.make}
                  onChange={(e) => setNewVehicle({ ...newVehicle, make: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Model</label>
                <input
                  required
                  value={newVehicle.model}
                  onChange={(e) => setNewVehicle({ ...newVehicle, model: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Plate Number</label>
                <input
                  required
                  value={newVehicle.plateNumber}
                  onChange={(e) => setNewVehicle({ ...newVehicle, plateNumber: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Daily Rate (KES)</label>
                <input
                  type="number"
                  required
                  min={500}
                  value={newVehicle.dailyRateKes}
                  onChange={(e) => setNewVehicle({ ...newVehicle, dailyRateKes: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Year</label>
                <input
                  type="number"
                  required
                  value={newVehicle.year}
                  onChange={(e) => setNewVehicle({ ...newVehicle, year: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Seats</label>
                <input
                  type="number"
                  required
                  value={newVehicle.seats}
                  onChange={(e) => setNewVehicle({ ...newVehicle, seats: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Image URL</label>
              <input
                required
                value={newVehicle.primaryImageUrl}
                onChange={(e) => setNewVehicle({ ...newVehicle, primaryImageUrl: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <textarea
                rows={3}
                required
                value={newVehicle.description}
                onChange={(e) => setNewVehicle({ ...newVehicle, description: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddVehicle(false)} className="px-4 py-2 text-xs text-slate-600">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
              >
                Save Vehicle
              </button>
            </div>
          </form>
        </div>
      )}

      {receiptBooking && (
        <ReceiptModal booking={receiptBooking} settings={settings} onClose={() => setReceiptBooking(null)} />
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  accent,
  mono = false,
}: {
  label: string;
  value: string;
  accent: string;
  mono?: boolean;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`text-2xl font-bold mt-2 tabular-nums ${mono ? 'font-mono' : ''} ${accent}`}>
        {value}
      </p>
    </div>
  );
}
