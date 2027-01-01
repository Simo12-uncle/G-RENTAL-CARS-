import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Check, MapPin, Phone, Mail } from 'lucide-react';
import { apiRequest, formatKes, statusLabel, statusTextColor } from './lib/api.ts';
import {
  COMPANY_NAME,
  OFFICIAL_MPESA_TILL,
  type AdminProfile,
  type BookingRecord,
  type CustomerProfile,
  type Vehicle,
  type VehicleCategory,
  type WebsiteSettings,
} from './types.ts';
import { BrandLogo } from './components/BrandLogo.tsx';
import { VehicleImageFrame } from './components/VehicleImageFrame.tsx';
import { CustomerAuthView, AdminAuthView } from './components/AuthViews.tsx';
import { CustomerDashboard } from './components/CustomerDashboard.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { BookingModal } from './components/BookingModal.tsx';

type ViewMode = 'public' | 'customer_auth' | 'customer_dashboard' | 'admin_auth' | 'admin_dashboard';

const HERO_IMAGE_URL = '/src/assets/images/hero_landcruiser_nairobi_1798724978876.jpg';

export default function App() {
  const [view, setView] = useState<ViewMode>(() =>
    window.location.hash === '#/admin' ? 'admin_auth' : 'public'
  );
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');

  // Public catalog state
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState('');

  // In-memory session state (tokens are never persisted in localStorage/sessionStorage)
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [admin, setAdmin] = useState<AdminProfile | null>(null);

  // Booking flow state
  const [bookingVehicle, setBookingVehicle] = useState<Vehicle | null>(null);
  const [pendingVehicleAfterAuth, setPendingVehicleAfterAuth] = useState<Vehicle | null>(null);
  const [bookingForPayment, setBookingForPayment] = useState<BookingRecord | null>(null);
  const [copiedTill, setCopiedTill] = useState(false);

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError('');
    try {
      const res = await apiRequest<{
        settings: WebsiteSettings;
        categories: VehicleCategory[];
        vehicles: Vehicle[];
      }>('/api/public/bootstrap');
      setSettings(res.settings);
      setCategories(res.categories);
      setVehicles(res.vehicles);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Unable to load vehicle fleet.');
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash === '#/admin') {
        setView(adminToken && admin ? 'admin_dashboard' : 'admin_auth');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [adminToken, admin]);

  function handleReserveClick(vehicle: Vehicle) {
    if (customerToken && customer) {
      setBookingVehicle(vehicle);
    } else {
      setPendingVehicleAfterAuth(vehicle);
      setAuthInitialMode('login');
      setView('customer_auth');
    }
  }

  function handleCustomerAuthSuccess(token: string, profile: CustomerProfile) {
    setCustomerToken(token);
    setCustomer(profile);
    if (pendingVehicleAfterAuth) {
      setBookingVehicle(pendingVehicleAfterAuth);
      setPendingVehicleAfterAuth(null);
      setView('public');
    } else {
      setView('customer_dashboard');
    }
  }

  async function handleCustomerLogout() {
    if (customerToken) {
      await apiRequest('/api/auth/logout', { method: 'POST', token: customerToken }).catch(() => {});
    }
    setCustomerToken(null);
    setCustomer(null);
    setBookingForPayment(null);
    setView('public');
  }

  async function handleAdminLogout() {
    if (adminToken) {
      await apiRequest('/api/admin/logout', { method: 'POST', token: adminToken }).catch(() => {});
    }
    setAdminToken(null);
    setAdmin(null);
    window.location.hash = '';
    setView('public');
  }

  function handleCopyTill() {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(OFFICIAL_MPESA_TILL).catch(() => {});
    }
    setCopiedTill(true);
    setTimeout(() => setCopiedTill(false), 2000);
  }

  const filteredVehicles =
    selectedCategory === 'all'
      ? vehicles
      : vehicles.filter((v) => v.categoryId === selectedCategory);

  if (view === 'customer_auth') {
    return (
      <CustomerAuthView
        initialMode={authInitialMode}
        pendingVehicleName={pendingVehicleAfterAuth?.name}
        onSuccess={handleCustomerAuthSuccess}
        onBack={() => {
          setPendingVehicleAfterAuth(null);
          setView('public');
        }}
      />
    );
  }

  if (view === 'customer_dashboard' && customerToken && customer) {
    return (
      <>
        <CustomerDashboard
          token={customerToken}
          customer={customer}
          settings={settings}
          initialTab={bookingForPayment ? 'pending_payments' : 'bookings'}
          initialBookingForPayment={bookingForPayment}
          onStartBooking={(v) => setBookingVehicle(v)}
          onCustomerUpdate={setCustomer}
          onLogout={handleCustomerLogout}
          onBackToSite={() => {
            setBookingForPayment(null);
            setView('public');
          }}
        />
        {bookingVehicle && (
          <BookingModal
            vehicle={bookingVehicle}
            settings={settings}
            token={customerToken}
            onClose={() => setBookingVehicle(null)}
            onBookingCreated={(bk) => {
              setBookingVehicle(null);
              setBookingForPayment(bk);
              setView('customer_dashboard');
            }}
          />
        )}
      </>
    );
  }

  if (view === 'admin_auth') {
    return (
      <AdminAuthView
        onSuccess={(tok, adm) => {
          setAdminToken(tok);
          setAdmin(adm);
          setView('admin_dashboard');
        }}
        onBack={() => {
          window.location.hash = '';
          setView('public');
        }}
      />
    );
  }

  if (view === 'admin_dashboard' && adminToken && admin) {
    return (
      <AdminDashboard
        token={adminToken}
        admin={admin}
        onAdminUpdate={setAdmin}
        onLogout={handleAdminLogout}
        onBackToSite={() => {
          window.location.hash = '';
          setView('public');
        }}
        onCatalogChanged={loadCatalog}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-slate-900 flex flex-col">
      {/* Top Bar Contract: strictly 3 zones, gap-8, single-line controls */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="inline-flex items-center whitespace-nowrap shrink-0"
          >
            <BrandLogo
              logoUrl={settings?.logoUrl}
              companyName={settings?.companyName || 'G Rental Cars'}
              variant="light"
              size="md"
            />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#fleet" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Fleet
            </a>
            <a href="#how-to-book" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              How to Book
            </a>
            <a href="#mpesa-guide" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              M-Pesa Guide
            </a>
            <a href="#contact" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Contact
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            {customerToken && customer ? (
              <button
                type="button"
                onClick={() => {
                  setBookingForPayment(null);
                  setView('customer_dashboard');
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                My Account
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthInitialMode('login');
                  setPendingVehicleAfterAuth(null);
                  setView('customer_auth');
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="relative bg-slate-950 overflow-hidden">
          <div className="absolute inset-0">
            <img
              src={HERO_IMAGE_URL}
              alt="Pearl white Toyota Land Cruiser Prado TXL parked outside a modern Nairobi hotel"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-slate-950/20" />
          </div>

          <div className="relative max-w-7xl mx-auto px-6 py-20 lg:py-28">
            <div className="max-w-2xl space-y-6">
              <p className="text-xs font-medium tracking-wide text-emerald-300">
                Nairobi · JKIA · Mombasa
              </p>
              <h1
                className="font-display font-bold text-white leading-[1.08] tracking-tight"
                style={{ fontSize: 'clamp(2.25rem, 4.4vw, 3.75rem)', textWrap: 'balance' }}
              >
                Executive vehicles ready for every road in Kenya.
              </h1>
              <p className="text-base text-slate-200 leading-relaxed max-w-xl">
                Reserve maintained SUVs, executive sedans, vans, and safari 4x4 cruisers with
                transparent daily rates and direct M-Pesa Till payment verification.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <a
                  href="#fleet"
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg transition-colors whitespace-nowrap"
                >
                  Browse Fleet
                  <ArrowRight className="w-4 h-4" />
                </a>
                {!customerToken && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthInitialMode('register');
                      setPendingVehicleAfterAuth(null);
                      setView('customer_auth');
                    }}
                    className="px-5 py-3 text-sm font-medium text-white border border-white/30 hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Register Account
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Full-Width 4-Column Operational Summary Strip */}
        <section className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-6 py-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:divide-x divide-slate-200">
            <div className="lg:pr-6">
              <p className="text-xs text-slate-500">Official M-Pesa Till Number</p>
              <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {OFFICIAL_MPESA_TILL}
              </p>
            </div>
            <div className="lg:px-6">
              <p className="text-xs text-slate-500">Booking Confirmation</p>
              <p className="text-sm font-semibold text-slate-900 mt-2">
                Manual verification before release
              </p>
            </div>
            <div className="lg:px-6">
              <p className="text-xs text-slate-500">Pickup Hubs</p>
              <p className="text-sm font-semibold text-slate-900 mt-2">
                Westlands, JKIA &amp; Mombasa
              </p>
            </div>
            <div className="lg:pl-6">
              <p className="text-xs text-slate-500">Vehicle Protection</p>
              <p className="text-sm font-semibold text-slate-900 mt-2">
                Comprehensive fleet coverage
              </p>
            </div>
          </div>
        </section>

        {/* Featured Fleet Section */}
        <section id="fleet" className="max-w-7xl mx-auto px-6 py-16 lg:py-20 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <h2 className="text-3xl font-bold text-slate-900 tracking-tight">Available Fleet</h2>
              <p className="text-sm text-slate-600 mt-1.5">
                Customer registration is required before submitting a vehicle reservation.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategory === 'all'
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Vehicles
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selectedCategory === cat.id
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          {catalogError && (
            <div className="p-4 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {catalogError}
            </div>
          )}

          {loadingCatalog ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {[1, 2, 3].map((i) => (
                <div key={i} className="bg-white border border-slate-200 rounded-xl overflow-hidden animate-pulse">
                  <div className="aspect-[4/3] bg-slate-200" />
                  <div className="p-6 space-y-3">
                    <div className="h-3 bg-slate-200 rounded w-1/3" />
                    <div className="h-5 bg-slate-200 rounded w-3/4" />
                    <div className="h-3 bg-slate-200 rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {filteredVehicles.map((vehicle) => {
                const isAvailable = vehicle.availabilityStatus === 'AVAILABLE';
                return (
                  <article
                    key={vehicle.id}
                    className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                  >
                    <VehicleImageFrame
                      src={vehicle.primaryImageUrl}
                      alt={vehicle.name}
                      className="group-hover:[&_img]:scale-[1.03]"
                    />
                    <div className="p-6 flex-1 flex flex-col">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500">
                          {vehicle.categoryName} · {vehicle.year}
                        </span>
                        <span className={`font-semibold ${statusTextColor(vehicle.availabilityStatus)}`}>
                          {statusLabel(vehicle.availabilityStatus)}
                        </span>
                      </div>

                      <h3 className="text-lg font-bold text-slate-900 mt-1.5 tracking-tight">
                        {vehicle.name}
                      </h3>

                      <p className="text-xs text-slate-500 mt-1">
                        {vehicle.seats} seats · {vehicle.transmission} · {vehicle.fuelType}
                      </p>

                      <p className="text-xs text-slate-600 leading-relaxed mt-3 line-clamp-2">
                        {vehicle.description}
                      </p>

                      <div className="mt-auto pt-5 border-t border-slate-100 flex items-center justify-between gap-4">
                        <div>
                          <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                            {formatKes(vehicle.dailyRateKes)}
                          </span>
                          <span className="text-xs text-slate-500"> / day</span>
                        </div>
                        <button
                          type="button"
                          disabled={!isAvailable}
                          onClick={() => handleReserveClick(vehicle)}
                          className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
                        >
                          {isAvailable ? 'Reserve Vehicle' : 'Unavailable'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Booking Process & M-Pesa Till 8198458 Guide */}
        <section id="how-to-book" className="bg-white border-y border-slate-200">
          <div className="max-w-7xl mx-auto px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-7 space-y-8">
              <div>
                <h2 className="text-3xl font-bold text-slate-900 tracking-tight">
                  How Booking &amp; Verification Works
                </h2>
                <p className="text-sm text-slate-600 mt-2 max-w-xl">
                  Every reservation follows a transparent, manually verified M-Pesa Till process so
                  your payment and vehicle allocation are protected.
                </p>
              </div>

              <div className="divide-y divide-slate-200 border-t border-slate-200">
                {[
                  {
                    step: '01. Register and choose your vehicle',
                    body: 'Create your customer account with your name, unique email, telephone number, and nationality. Pick your preferred vehicle, pickup date, and return date.',
                  },
                  {
                    step: '02. Pay via official M-Pesa Till 8198458',
                    body: 'Review the calculated rental total and send the full amount directly to Buy Goods Till Number 8198458 using M-Pesa on your phone.',
                  },
                  {
                    step: '03. Submit code for administrator verification',
                    body: 'Enter your unique M-Pesa transaction code in your dashboard. Our team verifies the payment on our statement, confirms your booking, updates availability, and issues your official receipt.',
                  },
                ].map((item) => (
                  <div key={item.step} className="py-5 space-y-1.5">
                    <h3 className="text-base font-semibold text-slate-900">{item.step}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">{item.body}</p>
                  </div>
                ))}
              </div>
            </div>

            <div
              id="mpesa-guide"
              className="lg:col-span-5 bg-slate-950 text-white rounded-xl p-8 space-y-6"
            >
              <div>
                <p className="text-xs font-medium text-emerald-400">Official Payment Destination</p>
                <h3 className="text-lg font-bold mt-1">Lipa na M-Pesa — Buy Goods</h3>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-lg p-5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-400">Official Till Number</p>
                  <p className="font-mono text-3xl font-bold tracking-tight text-white tabular-nums mt-0.5">
                    {OFFICIAL_MPESA_TILL}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {settings?.mpesaBusinessName || 'G RENTAL CARS LIMITED'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyTill}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedTill ? <Check className="w-3.5 h-3.5" /> : null}
                  {copiedTill ? 'Copied' : 'Copy Till'}
                </button>
              </div>

              <ol className="space-y-2.5 text-xs text-slate-300 list-decimal list-inside leading-relaxed">
                <li>Go to your <span className="text-white font-medium">M-Pesa Menu</span> → <span className="text-white font-medium">Lipa na M-Pesa</span>.</li>
                <li>Select <span className="text-white font-medium">Buy Goods and Services</span>.</li>
                <li>Enter Till Number <span className="font-mono text-white font-semibold">{OFFICIAL_MPESA_TILL}</span>.</li>
                <li>Enter the exact total shown on your booking summary and your M-Pesa PIN.</li>
                <li>Return to your customer dashboard and submit the M-Pesa confirmation code.</li>
              </ol>

              <p className="text-xs text-slate-400 pt-2 border-t border-slate-800">
                Direct M-Pesa Till payment is the sole payment method accepted by G Rental Cars
                Limited. Never send funds to personal phone numbers.
              </p>
            </div>
          </div>
        </section>

        {/* Contact Section */}
        <section id="contact" className="max-w-7xl mx-auto px-6 py-16">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                <MapPin className="w-4 h-4 text-emerald-700" />
                Head Office
              </div>
              <p className="text-sm font-semibold text-slate-900">
                {settings?.officeAddress || 'Waiyaki Way, Westlands, Nairobi, Kenya'}
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                <Phone className="w-4 h-4 text-emerald-700" />
                Reservations Desk
              </div>
              <p className="text-sm font-mono font-semibold text-slate-900">
                {settings?.supportPhone || '+254 700 412 890'}
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                <Mail className="w-4 h-4 text-emerald-700" />
                Email Inquiries
              </div>
              <p className="text-sm font-semibold text-slate-900">
                {settings?.supportEmail || 'bookingsgrentalcars@gmail.com'}
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-500">
          <p>
            © {new Date().getFullYear()} {settings?.companyName || COMPANY_NAME}. All rights reserved.
          </p>
          <div className="flex items-center gap-6">
            <span>M-Pesa Till: {OFFICIAL_MPESA_TILL}</span>
            <button
              type="button"
              onClick={() => {
                window.location.hash = '#/admin';
                setView(adminToken && admin ? 'admin_dashboard' : 'admin_auth');
              }}
              className="hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              Staff Sign In
            </button>
          </div>
        </div>
      </footer>

      {bookingVehicle && customerToken && (
        <BookingModal
          vehicle={bookingVehicle}
          settings={settings}
          token={customerToken}
          onClose={() => setBookingVehicle(null)}
          onBookingCreated={(bk) => {
            setBookingVehicle(null);
            setBookingForPayment(bk);
            setView('customer_dashboard');
          }}
        />
      )}
    </div>
  );
}
