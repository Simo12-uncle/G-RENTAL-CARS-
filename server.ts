import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  DATA_DIR,
  INITIAL_ADMIN_EMAIL,
  OFFICIAL_MPESA_TILL,
  appendAuditLog,
  createRawToken,
  generateId,
  getDb,
  hashPassword,
  hashToken,
  sanitizeAdmin,
  sanitizeCustomer,
  saveDb,
  verifyPassword,
  type StoredAdmin,
  type StoredCustomer,
} from './server/db.ts';
import {
  getEmailProvider,
  getSenderEmail,
  isEmailConfigured,
  sendBookingCompletedEmail,
  sendBookingConfirmedEmail,
  sendBookingCreatedEmail,
  sendPasswordResetEmail,
  sendPaymentRejectedEmail,
  sendPaymentSubmittedEmail,
  sendTestEmail,
  sendWelcomeVerificationEmail,
} from './server/email.ts';
import type {
  AdminOverviewStats,
  BookingRecord,
  PaymentRecord,
  Vehicle,
} from './src/types.ts';

const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const SAFE_LOGO_FILENAME = /^logo_[a-f0-9]{16}\.(png|jpg|jpeg|webp|gif)$/;
const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

function removeManagedLogoFile(logoUrl?: string): void {
  if (!logoUrl || !logoUrl.startsWith('/api/uploads/')) return;
  const filename = logoUrl.slice('/api/uploads/'.length);
  if (!SAFE_LOGO_FILENAME.test(filename)) return;
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return;
  try {
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch {
    // Ignore cleanup errors
  }
}

const PORT = Number(process.env.PORT || 3000);
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const RESET_TTL_MS = 1000 * 60 * 30; // 30 minutes

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Security headers suitable for iFrame preview
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Simple in-memory rate limiter for authentication routes
const authAttempts = new Map<string, { count: number; resetAt: number }>();
function rateLimitAuth(req: Request, res: Response, next: NextFunction): void {
  const key = `${req.ip || 'unknown'}:${req.path}`;
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    authAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    next();
    return;
  }
  if (entry.count >= 40) {
    res.status(429).json({ error: 'Too many authentication attempts. Please try again later.' });
    return;
  }
  entry.count += 1;
  next();
}

// ---------- Validation Schemas ----------
const phoneRegex = /^\+?[0-9\s\-]{9,20}$/;
const mpesaCodeRegex = /^[A-Z0-9]{8,16}$/;
const safeImageUrl = (val: string) =>
  val.startsWith('/src/assets/') ||
  val.startsWith('/api/uploads/') ||
  val.startsWith('https://') ||
  val.startsWith('http://');

const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required').max(120),
    email: z.string().trim().toLowerCase().email('Enter a valid email address').max(180),
    phone: z.string().trim().regex(phoneRegex, 'Enter a valid telephone number (e.g., +254712345678)'),
    nationality: z.string().trim().min(2, 'Nationality is required').max(80),
    idNumber: z.string().trim().max(64).optional().default(''),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    confirmPassword: z.string().min(8).max(128),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required').max(128),
});

const adminBootstrapSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Enter a valid administrator email'),
    password: z.string().min(10, 'Administrator password must be at least 10 characters').max(128),
    confirmPassword: z.string().min(10).max(128),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(128),
    newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
    confirmPassword: z.string().min(8).max(128),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'New passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: 'New password must be different from your current password',
    path: ['newPassword'],
  });

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(phoneRegex, 'Enter a valid telephone number'),
  nationality: z.string().trim().min(2).max(80),
  idNumber: z.string().trim().max(64).optional().default(''),
});

const requestResetSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  accountType: z.enum(['CUSTOMER', 'ADMIN']).default('CUSTOMER'),
});

const confirmResetSchema = z
  .object({
    token: z.string().trim().min(16, 'Invalid reset token').max(128),
    newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
    confirmPassword: z.string().min(8).max(128),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

const createBookingSchema = z.object({
  vehicleId: z.string().trim().min(1).max(128),
  pickupDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid pickup date'),
  returnDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid return date'),
  pickupLocation: z.string().trim().min(2, 'Select a pickup location').max(160),
  notes: z.string().trim().max(500).optional().default(''),
});

const submitPaymentSchema = z.object({
  bookingId: z.string().trim().min(1).max(128),
  tillNumber: z.string().trim().optional(),
  mpesaCode: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => mpesaCodeRegex.test(v), 'M-Pesa code must be 8 to 16 letters/numbers (e.g., TJK98A1B2C)'),
  amountPaidKes: z.coerce.number().positive('Enter a valid payment amount'),
  mpesaPhone: z.string().trim().regex(phoneRegex, 'Enter the M-Pesa phone number used to pay'),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid payment date').optional(),
});

const verifyPaymentSchema = z.object({
  decision: z.enum(['VERIFIED', 'REJECTED']),
  notes: z.string().trim().max(1000).optional().default(''),
});

const vehicleInputSchema = z.object({
  categoryId: z.string().trim().min(1).max(128),
  name: z.string().trim().min(2).max(120),
  make: z.string().trim().min(1).max(60),
  model: z.string().trim().min(1).max(60),
  year: z.coerce.number().int().min(1995).max(2035),
  plateNumber: z.string().trim().min(3).max(24),
  dailyRateKes: z.coerce.number().positive().max(500000),
  seats: z.coerce.number().int().min(1).max(30),
  transmission: z.enum(['Automatic', 'Manual']),
  fuelType: z.enum(['Petrol', 'Diesel', 'Hybrid']),
  availabilityStatus: z.enum(['AVAILABLE', 'BOOKED', 'MAINTENANCE']).default('AVAILABLE'),
  primaryImageUrl: z.string().trim().refine(safeImageUrl, 'Image URL must be https://, http://, or a bundled /src/assets/ path'),
  description: z.string().trim().min(5).max(1000),
  features: z.array(z.string().trim().min(1).max(60)).max(12).optional().default([]),
});

const settingsSchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  mpesaBusinessName: z.string().trim().min(2).max(120),
  supportEmail: z.string().trim().email().max(180),
  supportPhone: z.string().trim().regex(phoneRegex, 'Enter a valid support phone number'),
  officeAddress: z.string().trim().min(4).max(240),
  pickupLocations: z.array(z.string().trim().min(2).max(120)).min(1).max(15),
});

// ---------- Helper Functions ----------
function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length >= 20 ? token : null;
}

function createSession(accountType: 'CUSTOMER' | 'ADMIN', accountId: string, req: Request): string {
  const db = getDb();
  const rawToken = createRawToken();
  const now = Date.now();
  // Clean expired sessions opportunistically
  db.customer_sessions = db.customer_sessions.filter((s) => new Date(s.expiresAt).getTime() > now);
  db.customer_sessions.push({
    id: generateId('ses'),
    tokenHash: hashToken(rawToken),
    accountType,
    accountId,
    expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
    createdAt: new Date(now).toISOString(),
    userAgent: String(req.headers['user-agent'] || '').slice(0, 180),
  });
  saveDb(db);
  return rawToken;
}

interface AuthedCustomerRequest extends Request {
  customer?: StoredCustomer;
  sessionTokenHash?: string;
}

interface AuthedAdminRequest extends Request {
  admin?: StoredAdmin;
  sessionTokenHash?: string;
}

function requireCustomer(req: AuthedCustomerRequest, res: Response, next: NextFunction): void {
  const rawToken = extractBearerToken(req);
  if (!rawToken) {
    res.status(401).json({ error: 'Please sign in to your customer account to continue.' });
    return;
  }
  const db = getDb();
  const tHash = hashToken(rawToken);
  const session = db.customer_sessions.find(
    (s) => s.tokenHash === tHash && s.accountType === 'CUSTOMER' && new Date(s.expiresAt).getTime() > Date.now()
  );
  if (!session) {
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    return;
  }
  const customer = db.customers.find((c) => c.id === session.accountId && c.status === 'ACTIVE');
  if (!customer) {
    res.status(403).json({ error: 'Customer account is unavailable.' });
    return;
  }
  req.customer = customer;
  req.sessionTokenHash = tHash;
  next();
}

function requireAdmin(allowPendingPasswordChange = false) {
  return (req: AuthedAdminRequest, res: Response, next: NextFunction): void => {
    const rawToken = extractBearerToken(req);
    if (!rawToken) {
      res.status(401).json({ error: 'Administrator authentication required.' });
      return;
    }
    const db = getDb();
    const tHash = hashToken(rawToken);
    const session = db.customer_sessions.find(
      (s) => s.tokenHash === tHash && s.accountType === 'ADMIN' && new Date(s.expiresAt).getTime() > Date.now()
    );
    if (!session) {
      res.status(401).json({ error: 'Administrator session expired. Please sign in again.' });
      return;
    }
    const admin = db.administrators.find((a) => a.id === session.accountId && a.status === 'ACTIVE');
    if (!admin) {
      res.status(403).json({ error: 'Administrator account is not authorized.' });
      return;
    }
    if (!allowPendingPasswordChange && admin.mustChangePassword) {
      res.status(403).json({
        error: 'You must change your initial administrator password before accessing the dashboard.',
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
      return;
    }
    req.admin = admin;
    req.sessionTokenHash = tHash;
    next();
  };
}

function enrichVehicle(v: Vehicle): Vehicle {
  const db = getDb();
  const cat = db.vehicle_categories.find((c) => c.id === v.categoryId);
  const images = db.vehicle_images.filter((i) => i.vehicleId === v.id);
  return { ...v, categoryName: cat?.name || 'Fleet', images };
}

function enrichBooking(b: BookingRecord, includeCustomer = false): BookingRecord {
  const db = getDb();
  const vehicle = db.vehicles.find((v) => v.id === b.vehicleId);
  const payments = db.payments
    .filter((p) => p.bookingId === b.id)
    .sort((a, z) => z.submittedAt.localeCompare(a.submittedAt));
  const latestPayment = payments[0];
  const latestVerification = latestPayment
    ? db.payment_verifications
        .filter((pv) => pv.paymentId === latestPayment.id)
        .sort((a, z) => z.verifiedAt.localeCompare(a.verifiedAt))[0] || null
    : null;
  const customer = includeCustomer ? db.customers.find((c) => c.id === b.customerId) : undefined;
  return {
    ...b,
    vehicle: vehicle ? enrichVehicle(vehicle) : undefined,
    customer: customer ? sanitizeCustomer(customer) : undefined,
    payments,
    latestVerification,
  };
}

function enrichPayment(p: PaymentRecord): PaymentRecord {
  const db = getDb();
  const booking = db.bookings.find((b) => b.id === p.bookingId);
  const customer = db.customers.find((c) => c.id === p.customerId);
  const vehicle = booking ? db.vehicles.find((v) => v.id === booking.vehicleId) : undefined;
  return {
    ...p,
    booking,
    customer: customer ? sanitizeCustomer(customer) : undefined,
    vehicle: vehicle ? enrichVehicle(vehicle) : undefined,
  };
}

function calcDaysBetween(pickupDate: string, returnDate: string): number {
  const start = new Date(`${pickupDate}T00:00:00Z`).getTime();
  const end = new Date(`${returnDate}T00:00:00Z`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 0;
  return Math.round((end - start) / (1000 * 60 * 60 * 24));
}

function generateBookingReference(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `GRC-${suffix}`;
}

function generateReceiptNumber(): string {
  const d = new Date();
  const stamp = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `RCP-GRC-${stamp}-${rand}`;
}

function handleZodError(res: Response, err: z.ZodError): void {
  const message = err.issues[0]?.message || 'Please check the submitted information.';
  res.status(400).json({ error: message });
}

// ============================================================
// PUBLIC CATALOG & SETTINGS ROUTES (No sensitive data exposed)
// ============================================================
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'g-rental-cars-limited',
    emailConfigured: isEmailConfigured(),
    emailProvider: getEmailProvider(),
  });
});

app.get('/api/public/bootstrap', (_req, res) => {
  const db = getDb();
  res.json({
    settings: db.website_settings[0],
    categories: db.vehicle_categories,
    vehicles: db.vehicles.map(enrichVehicle),
    officialTillNumber: OFFICIAL_MPESA_TILL,
  });
});

app.get('/api/vehicles', (req, res) => {
  const db = getDb();
  const category = String(req.query.category || '').trim();
  const availableOnly = req.query.available === 'true';
  let items = db.vehicles.map(enrichVehicle);
  if (category && category !== 'all') {
    items = items.filter((v) => v.categoryId === category);
  }
  if (availableOnly) {
    items = items.filter((v) => v.availabilityStatus === 'AVAILABLE');
  }
  res.json({ vehicles: items });
});

app.get('/api/vehicles/:id', (req, res) => {
  const db = getDb();
  const vehicle = db.vehicles.find((v) => v.id === req.params.id);
  if (!vehicle) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }
  res.json({ vehicle: enrichVehicle(vehicle) });
});

// ============================================================
// CUSTOMER AUTHENTICATION ROUTES
// ============================================================
app.post('/api/auth/register', rateLimitAuth, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  const db = getDb();
  const { fullName, email, phone, nationality, idNumber, password } = parsed.data;
  if (db.customers.some((c) => c.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'An account with this email address already exists.' });
    return;
  }
  if (db.administrators.some((a) => a.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'This email address cannot be used for customer registration.' });
    return;
  }

  const verificationCode = `GRC-${Math.floor(100000 + Math.random() * 900000)}`;
  const customerId = generateId('cus');
  const now = new Date().toISOString();
  const newCustomer: StoredCustomer = {
    id: customerId,
    fullName,
    email,
    phone,
    nationality,
    idNumber: idNumber || '',
    emailVerified: false,
    status: 'ACTIVE',
    passwordHash: hashPassword(password),
    verificationTokenHash: hashToken(verificationCode),
    verificationCodePreview: verificationCode,
    createdAt: now,
  };

  db.customers.push(newCustomer);
  const emailResult = await sendWelcomeVerificationEmail({
    to: email,
    customerName: fullName,
    verificationCode,
  });
  db.notifications.unshift({
    id: generateId('ntf'),
    recipientId: customerId,
    recipientRole: 'CUSTOMER',
    title: 'Welcome to G Rental Cars Limited',
    message: `Please verify your email address (${email}) using code ${verificationCode} inside your dashboard to activate full booking confirmations.`,
    channel: emailResult.status === 'SENT' ? 'EMAIL' : 'IN_APP',
    emailStatus: emailResult.status,
    isRead: false,
    createdAt: now,
  });
  appendAuditLog(db, {
    actorRole: 'CUSTOMER',
    actorId: customerId,
    actorEmail: email,
    action: 'CUSTOMER_REGISTERED',
    entityType: 'customer',
    entityId: customerId,
    summary: `New customer account registered (${fullName}).`,
  });
  saveDb(db);

  const token = createSession('CUSTOMER', customerId, req);
  res.status(201).json({
    token,
    customer: sanitizeCustomer(newCustomer),
    verificationPending: true,
    verificationCode: emailResult.status === 'SENT' ? undefined : verificationCode,
    emailDelivery: emailResult,
  });
});

app.post('/api/auth/login', rateLimitAuth, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  const db = getDb();
  const { email, password } = parsed.data;
  const customer = db.customers.find((c) => c.email.toLowerCase() === email);
  if (!customer || !verifyPassword(password, customer.passwordHash)) {
    res.status(401).json({ error: 'Invalid email address or password.' });
    return;
  }
  if (customer.status !== 'ACTIVE') {
    res.status(403).json({ error: 'Your account has been suspended. Please contact support.' });
    return;
  }
  const token = createSession('CUSTOMER', customer.id, req);
  appendAuditLog(db, {
    actorRole: 'CUSTOMER',
    actorId: customer.id,
    actorEmail: customer.email,
    action: 'CUSTOMER_LOGIN',
    entityType: 'customer',
    entityId: customer.id,
    summary: `Customer signed in (${customer.email}).`,
  });
  saveDb(db);
  res.json({
    token,
    customer: sanitizeCustomer(customer),
    verificationCode: !customer.emailVerified ? customer.verificationCodePreview || undefined : undefined,
  });
});

app.post('/api/auth/logout', requireCustomer, (req: AuthedCustomerRequest, res) => {
  const db = getDb();
  db.customer_sessions = db.customer_sessions.filter((s) => s.tokenHash !== req.sessionTokenHash);
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/auth/verify-email', requireCustomer, (req: AuthedCustomerRequest, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  if (!code) {
    res.status(400).json({ error: 'Enter your email verification code.' });
    return;
  }
  const db = getDb();
  const customer = db.customers.find((c) => c.id === req.customer!.id);
  if (!customer) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }
  if (customer.emailVerified) {
    res.json({ customer: sanitizeCustomer(customer) });
    return;
  }
  if (!customer.verificationTokenHash || hashToken(code) !== customer.verificationTokenHash) {
    res.status(400).json({ error: 'Invalid verification code. Please check your notification inbox.' });
    return;
  }
  customer.emailVerified = true;
  customer.verificationTokenHash = null;
  customer.verificationCodePreview = null;
  appendAuditLog(db, {
    actorRole: 'CUSTOMER',
    actorId: customer.id,
    actorEmail: customer.email,
    action: 'CUSTOMER_EMAIL_VERIFIED',
    entityType: 'customer',
    entityId: customer.id,
    summary: `Customer verified email address (${customer.email}).`,
  });
  saveDb(db);
  res.json({ customer: sanitizeCustomer(customer) });
});

app.post('/api/auth/request-reset', rateLimitAuth, async (req, res) => {
  const parsed = requestResetSchema.safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  const db = getDb();
  const { email, accountType } = parsed.data;
  const now = Date.now();
  let accountId: string | null = null;
  if (accountType === 'CUSTOMER') {
    const c = db.customers.find((item) => item.email.toLowerCase() === email);
    accountId = c?.id || null;
  } else {
    const a = db.administrators.find((item) => item.email.toLowerCase() === email);
    accountId = a?.id || null;
  }

  // Always respond generically to prevent email enumeration
  if (!accountId) {
    res.json({
      message: 'If an account matches that email, a password reset link/token has been issued.',
    });
    return;
  }

  const rawResetToken = createRawToken();
  db.password_resets.push({
    id: generateId('rst'),
    tokenHash: hashToken(rawResetToken),
    accountType,
    accountId,
    email,
    expiresAt: new Date(now + RESET_TTL_MS).toISOString(),
    used: false,
    createdAt: new Date(now).toISOString(),
  });
  const emailResult = await sendPasswordResetEmail({ to: email, resetToken: rawResetToken });
  if (accountType === 'CUSTOMER') {
    db.notifications.unshift({
      id: generateId('ntf'),
      recipientId: accountId,
      recipientRole: 'CUSTOMER',
      title: 'Password Reset Requested',
      message: 'A password reset request was recorded for your account. The token expires in 30 minutes.',
      channel: emailResult.status === 'SENT' ? 'EMAIL' : 'IN_APP',
      emailStatus: emailResult.status,
      isRead: false,
      createdAt: new Date(now).toISOString(),
    });
  }
  appendAuditLog(db, {
    actorRole: 'SYSTEM',
    actorId: 'system',
    action: 'PASSWORD_RESET_REQUESTED',
    entityType: accountType.toLowerCase(),
    entityId: accountId,
    summary: `Password reset token generated for ${accountType.toLowerCase()} account.`,
  });
  saveDb(db);

  res.json({
    message:
      emailResult.status === 'SENT'
        ? 'If an account matches that email, a password reset token has been sent to your email address (valid for 30 minutes).'
        : 'If an account matches that email, a password reset token has been generated (valid for 30 minutes).',
    // Only expose preview token when HTTPS email delivery is not configured
    previewResetToken: emailResult.status === 'SENT' ? undefined : rawResetToken,
  });
});

app.post('/api/auth/confirm-reset', rateLimitAuth, (req, res) => {
  const parsed = confirmResetSchema.safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  const db = getDb();
  const tHash = hashToken(parsed.data.token);
  const reset = db.password_resets.find(
    (r) => r.tokenHash === tHash && !r.used && new Date(r.expiresAt).getTime() > Date.now()
  );
  if (!reset) {
    res.status(400).json({ error: 'Invalid or expired password reset token.' });
    return;
  }

  if (reset.accountType === 'CUSTOMER') {
    const customer = db.customers.find((c) => c.id === reset.accountId);
    if (!customer) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    customer.passwordHash = hashPassword(parsed.data.newPassword);
  } else {
    const admin = db.administrators.find((a) => a.id === reset.accountId);
    if (!admin) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    admin.passwordHash = hashPassword(parsed.data.newPassword);
    admin.mustChangePassword = false;
    admin.updatedAt = new Date().toISOString();
  }

  reset.used = true;
  // Invalidate existing sessions after password reset
  db.customer_sessions = db.customer_sessions.filter(
    (s) => !(s.accountType === reset.accountType && s.accountId === reset.accountId)
  );
  appendAuditLog(db, {
    actorRole: reset.accountType,
    actorId: reset.accountId,
    action: 'PASSWORD_RESET_COMPLETED',
    entityType: reset.accountType.toLowerCase(),
    entityId: reset.accountId,
    summary: `Password reset completed and active sessions revoked.`,
  });
  saveDb(db);
  res.json({ message: 'Your password has been updated. Please sign in with your new password.' });
});

// ============================================================
// CUSTOMER PROTECTED DASHBOARD ROUTES
// ============================================================
app.get('/api/customer/dashboard', requireCustomer, (req: AuthedCustomerRequest, res) => {
  const db = getDb();
  const cid = req.customer!.id;
  const bookings = db.bookings
    .filter((b) => b.customerId === cid)
    .sort((a, z) => z.createdAt.localeCompare(a.createdAt))
    .map((b) => enrichBooking(b, false));
  const payments = db.payments
    .filter((p) => p.customerId === cid)
    .sort((a, z) => z.submittedAt.localeCompare(a.submittedAt))
    .map((p) => enrichPayment(p));
  const notifications = db.notifications
    .filter((n) => n.recipientRole === 'CUSTOMER' && n.recipientId === cid)
    .sort((a, z) => z.createdAt.localeCompare(a.createdAt))
    .slice(0, 50);

  res.json({
    customer: sanitizeCustomer(req.customer!),
    bookings,
    payments,
    notifications,
    availableVehicles: db.vehicles.filter((v) => v.availabilityStatus === 'AVAILABLE').map(enrichVehicle),
    verificationCode: !req.customer!.emailVerified ? req.customer!.verificationCodePreview || undefined : undefined,
  });
});

app.put('/api/customer/profile', requireCustomer, (req: AuthedCustomerRequest, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  const db = getDb();
  const customer = db.customers.find((c) => c.id === req.customer!.id);
  if (!customer) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  customer.fullName = parsed.data.fullName;
  customer.phone = parsed.data.phone;
  customer.nationality = parsed.data.nationality;
  customer.idNumber = parsed.data.idNumber || '';
  saveDb(db);
  res.json({ customer: sanitizeCustomer(customer) });
});

app.post('/api/customer/change-password', requireCustomer, (req: AuthedCustomerRequest, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  const db = getDb();
  const customer = db.customers.find((c) => c.id === req.customer!.id);
  if (!customer || !verifyPassword(parsed.data.currentPassword, customer.passwordHash)) {
    res.status(400).json({ error: 'Your current password is incorrect.' });
    return;
  }
  customer.passwordHash = hashPassword(parsed.data.newPassword);
  appendAuditLog(db, {
    actorRole: 'CUSTOMER',
    actorId: customer.id,
    actorEmail: customer.email,
    action: 'CUSTOMER_PASSWORD_CHANGED',
    entityType: 'customer',
    entityId: customer.id,
    summary: 'Customer changed their account password.',
  });
  saveDb(db);
  res.json({ message: 'Password updated successfully.' });
});

app.post('/api/customer/notifications/:id/read', requireCustomer, (req: AuthedCustomerRequest, res) => {
  const db = getDb();
  const notification = db.notifications.find(
    (n) => n.id === req.params.id && n.recipientId === req.customer!.id && n.recipientRole === 'CUSTOMER'
  );
  if (!notification) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  notification.isRead = true;
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/bookings', requireCustomer, async (req: AuthedCustomerRequest, res) => {
  const parsed = createBookingSchema.safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  const db = getDb();
  const vehicle = db.vehicles.find((v) => v.id === parsed.data.vehicleId);
  if (!vehicle) {
    res.status(404).json({ error: 'Selected vehicle was not found.' });
    return;
  }
  if (vehicle.availabilityStatus !== 'AVAILABLE') {
    res.status(409).json({ error: 'This vehicle is currently unavailable for booking.' });
    return;
  }
  const days = calcDaysBetween(parsed.data.pickupDate, parsed.data.returnDate);
  if (days < 1 || days > 180) {
    res.status(400).json({ error: 'Return date must be at least 1 day after pickup date (max 180 days).' });
    return;
  }
  const todayStr = new Date().toISOString().slice(0, 10);
  if (parsed.data.pickupDate < todayStr) {
    res.status(400).json({ error: 'Pickup date cannot be in the past.' });
    return;
  }

  // Authoritative server-side rental total calculation
  const totalAmountKes = vehicle.dailyRateKes * days;
  const now = new Date().toISOString();
  const bookingId = generateId('bkg');
  let reference = generateBookingReference();
  while (db.bookings.some((b) => b.reference === reference)) {
    reference = generateBookingReference();
  }

  const booking: BookingRecord = {
    id: bookingId,
    reference,
    customerId: req.customer!.id,
    vehicleId: vehicle.id,
    pickupDate: parsed.data.pickupDate,
    returnDate: parsed.data.returnDate,
    pickupLocation: parsed.data.pickupLocation,
    days,
    dailyRateKes: vehicle.dailyRateKes,
    totalAmountKes,
    status: 'AWAITING_PAYMENT',
    notes: parsed.data.notes || '',
    createdAt: now,
    updatedAt: now,
  };

  db.bookings.unshift(booking);
  const emailResult = await sendBookingCreatedEmail({
    to: req.customer!.email,
    customerName: req.customer!.fullName,
    booking,
    vehicle,
  });
  db.notifications.unshift({
    id: generateId('ntf'),
    recipientId: req.customer!.id,
    recipientRole: 'CUSTOMER',
    title: `Booking Created: ${reference}`,
    message: `Please pay KES ${totalAmountKes.toLocaleString()} via M-Pesa Till Number ${OFFICIAL_MPESA_TILL} and submit your M-Pesa transaction code for verification.`,
    channel: emailResult.status === 'SENT' ? 'EMAIL' : 'IN_APP',
    emailStatus: emailResult.status,
    isRead: false,
    createdAt: now,
  });
  appendAuditLog(db, {
    actorRole: 'CUSTOMER',
    actorId: req.customer!.id,
    actorEmail: req.customer!.email,
    action: 'BOOKING_CREATED',
    entityType: 'booking',
    entityId: bookingId,
    summary: `Booking ${reference} created for ${vehicle.name} (${days} days, KES ${totalAmountKes.toLocaleString()}).`,
  });
  saveDb(db);
  res.status(201).json({ booking: enrichBooking(booking, false), emailDelivery: emailResult });
});

app.post('/api/bookings/:id/cancel', requireCustomer, (req: AuthedCustomerRequest, res) => {
  const db = getDb();
  const booking = db.bookings.find((b) => b.id === req.params.id && b.customerId === req.customer!.id);
  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (booking.status !== 'AWAITING_PAYMENT' && booking.status !== 'REJECTED') {
    res.status(409).json({ error: 'Only unpaid or rejected bookings can be cancelled.' });
    return;
  }
  booking.status = 'CANCELLED';
  booking.updatedAt = new Date().toISOString();
  saveDb(db);
  res.json({ booking: enrichBooking(booking, false) });
});

// Direct M-Pesa Till 8198458 Payment Submission
app.post('/api/payments/submit', requireCustomer, async (req: AuthedCustomerRequest, res) => {
  const parsed = submitPaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  if (parsed.data.tillNumber && parsed.data.tillNumber !== OFFICIAL_MPESA_TILL) {
    res.status(400).json({
      error: `Only official M-Pesa Till Number ${OFFICIAL_MPESA_TILL} is accepted.`,
    });
    return;
  }

  const db = getDb();
  const booking = db.bookings.find(
    (b) => b.id === parsed.data.bookingId && b.customerId === req.customer!.id
  );
  if (!booking) {
    res.status(404).json({ error: 'Booking not found for your account.' });
    return;
  }
  if (booking.status === 'CONFIRMED' || booking.status === 'COMPLETED' || booking.status === 'CANCELLED') {
    res.status(409).json({ error: 'Payment cannot be submitted for this booking status.' });
    return;
  }
  if (booking.status === 'PAYMENT_SUBMITTED') {
    res.status(409).json({
      error: 'A payment for this booking is already pending administrator verification.',
    });
    return;
  }

  // Strictly prevent duplicate M-Pesa transaction codes across the entire system
  const normalizedCode = parsed.data.mpesaCode;
  if (db.payments.some((p) => p.mpesaCode.toUpperCase() === normalizedCode)) {
    res.status(409).json({
      error: `M-Pesa transaction code ${normalizedCode} has already been submitted and cannot be reused.`,
    });
    return;
  }

  const now = new Date().toISOString();
  const paymentId = generateId('pay');
  const payment: PaymentRecord = {
    id: paymentId,
    bookingId: booking.id,
    customerId: req.customer!.id,
    tillNumber: OFFICIAL_MPESA_TILL,
    mpesaCode: normalizedCode,
    amountExpectedKes: booking.totalAmountKes,
    amountSubmittedKes: parsed.data.amountPaidKes,
    mpesaPhone: parsed.data.mpesaPhone,
    status: 'PENDING_VERIFICATION',
    submittedAt: parsed.data.paymentDate ? `${parsed.data.paymentDate}T${now.slice(11)}` : now,
  };

  db.payments.unshift(payment);
  booking.status = 'PAYMENT_SUBMITTED';
  booking.updatedAt = now;

  const emailResult = await sendPaymentSubmittedEmail({
    to: req.customer!.email,
    customerName: req.customer!.fullName,
    booking,
    payment,
  });

  db.notifications.unshift({
    id: generateId('ntf'),
    recipientId: req.customer!.id,
    recipientRole: 'CUSTOMER',
    title: `M-Pesa Code Submitted (${booking.reference})`,
    message: `Code ${normalizedCode} for KES ${parsed.data.amountPaidKes.toLocaleString()} to Till ${OFFICIAL_MPESA_TILL} has been recorded as pending verification. Our team will verify and confirm shortly.`,
    channel: emailResult.status === 'SENT' ? 'EMAIL' : 'IN_APP',
    emailStatus: emailResult.status,
    isRead: false,
    createdAt: now,
  });

  // Notify administrators
  for (const admin of db.administrators.filter((a) => a.status === 'ACTIVE')) {
    db.notifications.unshift({
      id: generateId('ntf'),
      recipientId: admin.id,
      recipientRole: 'ADMIN',
      title: `Payment Pending Verification: ${booking.reference}`,
      message: `${req.customer!.fullName} submitted M-Pesa code ${normalizedCode} (KES ${parsed.data.amountPaidKes.toLocaleString()}).`,
      channel: 'IN_APP',
      isRead: false,
      createdAt: now,
    });
  }

  appendAuditLog(db, {
    actorRole: 'CUSTOMER',
    actorId: req.customer!.id,
    actorEmail: req.customer!.email,
    action: 'MPESA_PAYMENT_SUBMITTED',
    entityType: 'payment',
    entityId: paymentId,
    summary: `Submitted M-Pesa code ${normalizedCode} (KES ${parsed.data.amountPaidKes.toLocaleString()}) to Till ${OFFICIAL_MPESA_TILL} for booking ${booking.reference}.`,
  });
  saveDb(db);

  res.status(201).json({
    payment: enrichPayment(payment),
    booking: enrichBooking(booking, false),
    emailDelivery: emailResult,
  });
});

// ============================================================
// ADMINISTRATOR AUTH & FIRST-RUN SETUP (No public registration)
// ============================================================
app.get('/api/admin/bootstrap-status', (_req, res) => {
  const db = getDb();
  const superAdmin = db.administrators.find(
    (a) => a.email.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase()
  );
  const envConfigured = Boolean((process.env.INITIAL_ADMIN_PASSWORD || '').trim());
  // Never leak the admin email address publicly
  res.json({
    needsSetup: Boolean(superAdmin && !superAdmin.passwordHash && !envConfigured),
  });
});

app.post('/api/admin/bootstrap', rateLimitAuth, (req, res) => {
  const parsed = adminBootstrapSchema.safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  const db = getDb();
  const envConfigured = Boolean((process.env.INITIAL_ADMIN_PASSWORD || '').trim());
  const superAdmin = db.administrators.find(
    (a) => a.email.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase()
  );

  if (!superAdmin || superAdmin.passwordHash || envConfigured) {
    res.status(403).json({
      error: 'Administrator setup is already locked.',
    });
    return;
  }

  if (parsed.data.email.toLowerCase() !== INITIAL_ADMIN_EMAIL.toLowerCase()) {
    res.status(403).json({
      error: 'Only the authorized Super Administrator email can complete initial setup.',
    });
    return;
  }

  superAdmin.passwordHash = hashPassword(parsed.data.password);
  superAdmin.mustChangePassword = false;
  superAdmin.updatedAt = new Date().toISOString();

  appendAuditLog(db, {
    actorRole: 'ADMIN',
    actorId: superAdmin.id,
    actorEmail: superAdmin.email,
    action: 'ADMIN_INITIAL_SETUP_CLAIMED',
    entityType: 'administrator',
    entityId: superAdmin.id,
    summary: 'Initial Super Administrator password configured and one-time setup locked.',
  });
  saveDb(db);

  const token = createSession('ADMIN', superAdmin.id, req);
  res.json({ token, admin: sanitizeAdmin(superAdmin) });
});

app.post('/api/admin/login', rateLimitAuth, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  const db = getDb();
  const admin = db.administrators.find(
    (a) => a.email.toLowerCase() === parsed.data.email.toLowerCase()
  );
  if (!admin || !admin.passwordHash || !verifyPassword(parsed.data.password, admin.passwordHash)) {
    res.status(401).json({ error: 'Invalid administrator credentials.' });
    return;
  }
  if (admin.status !== 'ACTIVE') {
    res.status(403).json({ error: 'Administrator account is inactive.' });
    return;
  }
  const token = createSession('ADMIN', admin.id, req);
  appendAuditLog(db, {
    actorRole: 'ADMIN',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'ADMIN_LOGIN',
    entityType: 'administrator',
    entityId: admin.id,
    summary: `Administrator signed in (${admin.role}).`,
  });
  saveDb(db);
  res.json({ token, admin: sanitizeAdmin(admin) });
});

app.post('/api/admin/logout', requireAdmin(true), (req: AuthedAdminRequest, res) => {
  const db = getDb();
  db.customer_sessions = db.customer_sessions.filter((s) => s.tokenHash !== req.sessionTokenHash);
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/admin/change-password', requireAdmin(true), (req: AuthedAdminRequest, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  const db = getDb();
  const admin = db.administrators.find((a) => a.id === req.admin!.id);
  if (!admin || !admin.passwordHash || !verifyPassword(parsed.data.currentPassword, admin.passwordHash)) {
    res.status(400).json({ error: 'Your current password is incorrect.' });
    return;
  }
  if (parsed.data.newPassword.length < 10) {
    res.status(400).json({ error: 'Administrator password must be at least 10 characters.' });
    return;
  }
  admin.passwordHash = hashPassword(parsed.data.newPassword);
  admin.mustChangePassword = false;
  admin.updatedAt = new Date().toISOString();

  appendAuditLog(db, {
    actorRole: 'ADMIN',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'ADMIN_PASSWORD_CHANGED',
    entityType: 'administrator',
    entityId: admin.id,
    summary: 'Administrator updated password and cleared password rotation requirement.',
  });
  saveDb(db);
  res.json({ admin: sanitizeAdmin(admin), message: 'Administrator password updated.' });
});

// ============================================================
// ADMINISTRATOR PROTECTED OPERATIONS
// ============================================================
app.get('/api/admin/dashboard', requireAdmin(false), (_req, res) => {
  const db = getDb();
  const payments = db.payments
    .slice()
    .sort((a, z) => z.submittedAt.localeCompare(a.submittedAt))
    .map(enrichPayment);
  const bookings = db.bookings
    .slice()
    .sort((a, z) => z.createdAt.localeCompare(a.createdAt))
    .map((b) => enrichBooking(b, true));
  const customers = db.customers.map(sanitizeCustomer);
  const verifiedRevenueKes = db.payments
    .filter((p) => p.status === 'VERIFIED')
    .reduce((sum, p) => sum + p.amountExpectedKes, 0);

  const stats: AdminOverviewStats = {
    totalVehicles: db.vehicles.length,
    availableVehicles: db.vehicles.filter((v) => v.availabilityStatus === 'AVAILABLE').length,
    bookedVehicles: db.vehicles.filter((v) => v.availabilityStatus === 'BOOKED').length,
    totalCustomers: db.customers.length,
    pendingVerifications: db.payments.filter((p) => p.status === 'PENDING_VERIFICATION').length,
    confirmedBookings: db.bookings.filter((b) => b.status === 'CONFIRMED').length,
    verifiedRevenueKes,
    rejectedPayments: db.payments.filter((p) => p.status === 'REJECTED').length,
  };

  res.json({
    stats,
    payments,
    verifications: db.payment_verifications.slice().sort((a, z) => z.verifiedAt.localeCompare(a.verifiedAt)),
    bookings,
    customers,
    vehicles: db.vehicles.map(enrichVehicle),
    categories: db.vehicle_categories,
    settings: db.website_settings[0],
    emailConfigured: isEmailConfigured(),
    emailProvider: getEmailProvider(),
    senderEmail: getSenderEmail(),
    auditLogs: db.audit_logs.slice(0, 120),
    notifications: db.notifications.filter((n) => n.recipientRole === 'ADMIN').slice(0, 40),
  });
});

app.post('/api/admin/payments/:id/verify', requireAdmin(false), async (req: AuthedAdminRequest, res) => {
  const parsed = verifyPaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  const db = getDb();
  const payment = db.payments.find((p) => p.id === req.params.id);
  if (!payment) {
    res.status(404).json({ error: 'Payment record not found.' });
    return;
  }
  if (payment.status !== 'PENDING_VERIFICATION') {
    res.status(409).json({ error: 'This payment has already been processed.' });
    return;
  }
  const booking = db.bookings.find((b) => b.id === payment.bookingId);
  const customer = db.customers.find((c) => c.id === payment.customerId);
  const vehicle = booking ? db.vehicles.find((v) => v.id === booking.vehicleId) : undefined;
  if (!booking || !customer) {
    res.status(404).json({ error: 'Linked booking or customer not found.' });
    return;
  }

  const { decision, notes } = parsed.data;
  if (decision === 'REJECTED' && !notes.trim()) {
    res.status(400).json({ error: 'Provide a clear rejection reason for the customer.' });
    return;
  }
  if (decision === 'VERIFIED' && payment.amountSubmittedKes < payment.amountExpectedKes) {
    res.status(400).json({
      error: 'Full payment is required before confirming this booking. Reject and ask the customer to settle the full balance.',
    });
    return;
  }

  const now = new Date().toISOString();
  payment.status = decision;
  payment.verifiedAt = now;
  payment.verifiedByAdminId = req.admin!.id;
  payment.verifiedByAdminName = req.admin!.fullName;
  payment.verificationNotes = notes;
  if (decision === 'REJECTED') {
    payment.rejectionReason = notes;
  }

  db.payment_verifications.unshift({
    id: generateId('ver'),
    paymentId: payment.id,
    bookingId: booking.id,
    adminId: req.admin!.id,
    adminName: req.admin!.fullName,
    decision,
    notes,
    verifiedAt: now,
  });

  let emailDelivery;
  if (decision === 'VERIFIED') {
    const receiptNumber = generateReceiptNumber();
    booking.status = 'CONFIRMED';
    booking.receiptNumber = receiptNumber;
    booking.receiptIssuedAt = now;
    booking.updatedAt = now;
    if (vehicle) {
      vehicle.availabilityStatus = 'BOOKED';
    }
    emailDelivery = await sendBookingConfirmedEmail({
      to: customer.email,
      customerName: customer.fullName,
      booking,
      payment,
      vehicle,
      verifiedByName: req.admin!.fullName,
      notes,
    });
    db.notifications.unshift({
      id: generateId('ntf'),
      recipientId: customer.id,
      recipientRole: 'CUSTOMER',
      title: `Booking Confirmed: ${booking.reference}`,
      message: `Your M-Pesa payment (${payment.mpesaCode}) of KES ${payment.amountSubmittedKes.toLocaleString()} to Till ${OFFICIAL_MPESA_TILL} has been verified. Receipt ${receiptNumber} is now available in your dashboard under Booking Receipts.${notes ? ` Note: ${notes}` : ''}`,
      channel: emailDelivery.status === 'SENT' ? 'EMAIL' : 'IN_APP',
      emailStatus: emailDelivery.status,
      isRead: false,
      createdAt: now,
    });
    appendAuditLog(db, {
      actorRole: 'ADMIN',
      actorId: req.admin!.id,
      actorEmail: req.admin!.email,
      action: 'PAYMENT_VERIFIED_BOOKING_CONFIRMED',
      entityType: 'payment',
      entityId: payment.id,
      summary: `Verified M-Pesa ${payment.mpesaCode} for ${booking.reference}; receipt ${receiptNumber} issued and vehicle marked BOOKED (email: ${emailDelivery.status}).`,
    });
  } else {
    booking.status = 'REJECTED';
    booking.updatedAt = now;
    emailDelivery = await sendPaymentRejectedEmail({
      to: customer.email,
      customerName: customer.fullName,
      booking,
      payment,
      reason: notes,
    });
    db.notifications.unshift({
      id: generateId('ntf'),
      recipientId: customer.id,
      recipientRole: 'CUSTOMER',
      title: `Payment Rejected: ${booking.reference}`,
      message: `Your M-Pesa submission (${payment.mpesaCode}) could not be verified. Reason: ${notes}. Please check your transaction details and submit the corrected M-Pesa code from your dashboard.`,
      channel: emailDelivery.status === 'SENT' ? 'EMAIL' : 'IN_APP',
      emailStatus: emailDelivery.status,
      isRead: false,
      createdAt: now,
    });
    appendAuditLog(db, {
      actorRole: 'ADMIN',
      actorId: req.admin!.id,
      actorEmail: req.admin!.email,
      action: 'PAYMENT_REJECTED',
      entityType: 'payment',
      entityId: payment.id,
      summary: `Rejected M-Pesa ${payment.mpesaCode} for ${booking.reference}. Reason: ${notes} (email: ${emailDelivery.status}).`,
    });
  }

  saveDb(db);
  res.json({
    payment: enrichPayment(payment),
    booking: enrichBooking(booking, true),
    emailDelivery,
  });
});

app.post('/api/admin/vehicles', requireAdmin(false), (req: AuthedAdminRequest, res) => {
  const parsed = vehicleInputSchema.safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  const db = getDb();
  if (!db.vehicle_categories.some((c) => c.id === parsed.data.categoryId)) {
    res.status(400).json({ error: 'Selected vehicle category does not exist.' });
    return;
  }
  const vehicleId = generateId('veh');
  const vehicle: Vehicle = {
    id: vehicleId,
    ...parsed.data,
  };
  db.vehicles.unshift(vehicle);
  db.vehicle_images.push({
    id: generateId('img'),
    vehicleId,
    imageUrl: vehicle.primaryImageUrl,
    caption: vehicle.name,
    isPrimary: true,
  });
  appendAuditLog(db, {
    actorRole: 'ADMIN',
    actorId: req.admin!.id,
    actorEmail: req.admin!.email,
    action: 'VEHICLE_CREATED',
    entityType: 'vehicle',
    entityId: vehicleId,
    summary: `Added vehicle ${vehicle.name} (${vehicle.plateNumber}) at KES ${vehicle.dailyRateKes.toLocaleString()}/day.`,
  });
  saveDb(db);
  res.status(201).json({ vehicle: enrichVehicle(vehicle) });
});

app.put('/api/admin/vehicles/:id', requireAdmin(false), (req: AuthedAdminRequest, res) => {
  const parsed = vehicleInputSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  const db = getDb();
  const vehicle = db.vehicles.find((v) => v.id === req.params.id);
  if (!vehicle) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }
  Object.assign(vehicle, parsed.data);
  appendAuditLog(db, {
    actorRole: 'ADMIN',
    actorId: req.admin!.id,
    actorEmail: req.admin!.email,
    action: 'VEHICLE_UPDATED',
    entityType: 'vehicle',
    entityId: vehicle.id,
    summary: `Updated vehicle ${vehicle.name} (${vehicle.availabilityStatus}).`,
  });
  saveDb(db);
  res.json({ vehicle: enrichVehicle(vehicle) });
});

app.put('/api/admin/settings', requireAdmin(false), (req: AuthedAdminRequest, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  const db = getDb();
  const current = db.website_settings[0];
  db.website_settings[0] = {
    ...current,
    ...parsed.data,
    // Till number is strictly locked to the official company Till 8198458
    mpesaTillNumber: OFFICIAL_MPESA_TILL,
  };
  appendAuditLog(db, {
    actorRole: 'ADMIN',
    actorId: req.admin!.id,
    actorEmail: req.admin!.email,
    action: 'SETTINGS_UPDATED',
    entityType: 'website_settings',
    entityId: 'default',
    summary: `Updated website contact and pickup location settings (Till ${OFFICIAL_MPESA_TILL} locked).`,
  });
  saveDb(db);
  res.json({ settings: db.website_settings[0] });
});

app.post('/api/admin/customers/:id/status', requireAdmin(false), (req: AuthedAdminRequest, res) => {
  const status = req.body?.status;
  if (status !== 'ACTIVE' && status !== 'SUSPENDED') {
    res.status(400).json({ error: 'Invalid account status.' });
    return;
  }
  const db = getDb();
  const customer = db.customers.find((c) => c.id === req.params.id);
  if (!customer) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }
  customer.status = status;
  if (status === 'SUSPENDED') {
    db.customer_sessions = db.customer_sessions.filter(
      (s) => !(s.accountType === 'CUSTOMER' && s.accountId === customer.id)
    );
  }
  appendAuditLog(db, {
    actorRole: 'ADMIN',
    actorId: req.admin!.id,
    actorEmail: req.admin!.email,
    action: 'CUSTOMER_STATUS_UPDATED',
    entityType: 'customer',
    entityId: customer.id,
    summary: `Customer ${customer.email} set to ${status}.`,
  });
  saveDb(db);
  res.json({ customer: sanitizeCustomer(customer) });
});

app.post('/api/admin/bookings/:id/complete', requireAdmin(false), async (req: AuthedAdminRequest, res) => {
  const db = getDb();
  const booking = db.bookings.find((b) => b.id === req.params.id);
  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (booking.status !== 'CONFIRMED') {
    res.status(409).json({ error: 'Only confirmed bookings can be marked completed.' });
    return;
  }
  const now = new Date().toISOString();
  booking.status = 'COMPLETED';
  booking.updatedAt = now;
  const vehicle = db.vehicles.find((v) => v.id === booking.vehicleId);
  if (vehicle) {
    vehicle.availabilityStatus = 'AVAILABLE';
  }
  const customer = db.customers.find((c) => c.id === booking.customerId);
  let emailDelivery;
  if (customer) {
    emailDelivery = await sendBookingCompletedEmail({
      to: customer.email,
      customerName: customer.fullName,
      booking,
      vehicle,
    });
    db.notifications.unshift({
      id: generateId('ntf'),
      recipientId: customer.id,
      recipientRole: 'CUSTOMER',
      title: `Booking Completed: ${booking.reference}`,
      message: `Thank you for returning ${vehicle?.name || 'your rental vehicle'}. We look forward to serving you again.`,
      channel: emailDelivery.status === 'SENT' ? 'EMAIL' : 'IN_APP',
      emailStatus: emailDelivery.status,
      isRead: false,
      createdAt: now,
    });
  }
  appendAuditLog(db, {
    actorRole: 'ADMIN',
    actorId: req.admin!.id,
    actorEmail: req.admin!.email,
    action: 'BOOKING_COMPLETED',
    entityType: 'booking',
    entityId: booking.id,
    summary: `Booking ${booking.reference} marked completed and vehicle released back to AVAILABLE.`,
  });
  saveDb(db);
  res.json({ booking: enrichBooking(booking, true), emailDelivery });
});

app.post('/api/admin/bookings/:id/resend-email', requireAdmin(false), async (req: AuthedAdminRequest, res) => {
  const db = getDb();
  const booking = db.bookings.find((b) => b.id === req.params.id);
  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  const customer = db.customers.find((c) => c.id === booking.customerId);
  const payment = db.payments.find((p) => p.bookingId === booking.id && p.status === 'VERIFIED');
  const vehicle = db.vehicles.find((v) => v.id === booking.vehicleId);
  if (!customer || !payment || !booking.receiptNumber) {
    res.status(400).json({ error: 'A verified payment and issued receipt are required before emailing the receipt.' });
    return;
  }
  const emailDelivery = await sendBookingConfirmedEmail({
    to: customer.email,
    customerName: customer.fullName,
    booking,
    payment,
    vehicle,
    verifiedByName: payment.verifiedByAdminName || req.admin!.fullName,
    notes: payment.verificationNotes,
  });
  db.notifications.unshift({
    id: generateId('ntf'),
    recipientId: customer.id,
    recipientRole: 'CUSTOMER',
    title: `Receipt Sent: ${booking.reference}`,
    message: `Booking confirmation receipt ${booking.receiptNumber} was re-sent to ${customer.email}.`,
    channel: emailDelivery.status === 'SENT' ? 'EMAIL' : 'IN_APP',
    emailStatus: emailDelivery.status,
    isRead: false,
    createdAt: new Date().toISOString(),
  });
  saveDb(db);
  res.json({ emailDelivery });
});

app.post('/api/admin/email/test', requireAdmin(false), async (req: AuthedAdminRequest, res) => {
  const targetSchema = z.object({ to: z.string().trim().email('Enter a valid recipient email address') });
  const parsed = targetSchema.safeParse(req.body);
  if (!parsed.success) {
    handleZodError(res, parsed.error);
    return;
  }
  const emailDelivery = await sendTestEmail(parsed.data.to);
  const db = getDb();
  appendAuditLog(db, {
    actorRole: 'ADMIN',
    actorId: req.admin!.id,
    actorEmail: req.admin!.email,
    action: 'EMAIL_TEST_SENT',
    entityType: 'system',
    entityId: 'email',
    summary: `Sent test email to ${parsed.data.to} (status: ${emailDelivery.status}).`,
  });
  saveDb(db);
  res.json({ emailDelivery });
});

// Serve managed logo uploads safely
app.get('/api/uploads/:filename', (req, res) => {
  const filename = String(req.params.filename || '');
  if (!SAFE_LOGO_FILENAME.test(filename)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  const ext = path.extname(filename).slice(1).toLowerCase();
  res.setHeader('Content-Type', EXT_TO_MIME[ext] || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(resolved);
});

// Upload or set brand logo (raster image file up to 2MB or safe URL)
app.post(
  '/api/admin/logo',
  express.json({ limit: '4mb' }),
  requireAdmin(false),
  (req: AuthedAdminRequest, res) => {
    const db = getDb();
    const current = db.website_settings[0];
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';
    const externalUrl = typeof req.body?.logoUrl === 'string' ? req.body.logoUrl.trim() : '';

    if (dataUrl) {
      const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
      if (!match) {
        res.status(400).json({
          error: 'Only PNG, JPG, WebP, or GIF logo images are supported.',
        });
        return;
      }
      const mime = match[1];
      const ext = MIME_TO_EXT[mime];
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length === 0 || buffer.length > MAX_LOGO_BYTES) {
        res.status(400).json({ error: 'Logo image must be smaller than 2 MB.' });
        return;
      }

      if (!fs.existsSync(UPLOADS_DIR)) {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true, mode: 0o700 });
      }
      const filename = `logo_${crypto.randomBytes(8).toString('hex')}.${ext}`;
      const dest = path.resolve(UPLOADS_DIR, filename);
      if (!dest.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload destination.' });
        return;
      }

      fs.writeFileSync(dest, buffer, { mode: 0o600 });
      removeManagedLogoFile(current.logoUrl);

      const newLogoUrl = `/api/uploads/${filename}`;
      current.logoUrl = newLogoUrl;
      appendAuditLog(db, {
        actorRole: 'ADMIN',
        actorId: req.admin!.id,
        actorEmail: req.admin!.email,
        action: 'LOGO_UPDATED',
        entityType: 'website_settings',
        entityId: 'default',
        summary: 'Administrator uploaded a new company logo image.',
      });
      saveDb(db);
      res.json({ settings: current });
      return;
    }

    if (externalUrl) {
      if (!safeImageUrl(externalUrl) || externalUrl.length > 500) {
        res.status(400).json({
          error: 'Logo URL must start with https://, http://, or /src/assets/.',
        });
        return;
      }
      removeManagedLogoFile(current.logoUrl);
      current.logoUrl = externalUrl;
      appendAuditLog(db, {
        actorRole: 'ADMIN',
        actorId: req.admin!.id,
        actorEmail: req.admin!.email,
        action: 'LOGO_UPDATED',
        entityType: 'website_settings',
        entityId: 'default',
        summary: 'Administrator updated company logo URL.',
      });
      saveDb(db);
      res.json({ settings: current });
      return;
    }

    res.status(400).json({ error: 'Provide a logo image file or a valid image URL.' });
  }
);

app.delete('/api/admin/logo', requireAdmin(false), (req: AuthedAdminRequest, res) => {
  const db = getDb();
  const current = db.website_settings[0];
  removeManagedLogoFile(current.logoUrl);
  current.logoUrl = '';
  appendAuditLog(db, {
    actorRole: 'ADMIN',
    actorId: req.admin!.id,
    actorEmail: req.admin!.email,
    action: 'LOGO_REMOVED',
    entityType: 'website_settings',
    entityId: 'default',
    summary: 'Administrator removed custom logo and restored default wordmark.',
  });
  saveDb(db);
  res.json({ settings: current });
});

// Unknown API route handler
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Error handler (sanitized messages)
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[server error]', err.message);
  res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
});

async function startServer(): Promise<void> {
  // Initialize DB store on startup
  getDb();

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`G Rental Cars Limited server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
