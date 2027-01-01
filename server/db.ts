import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AccountStatus,
  AdminRole,
  AuditLogRecord,
  BookingRecord,
  CustomerProfile,
  NotificationRecord,
  PaymentRecord,
  PaymentVerificationRecord,
  Vehicle,
  VehicleCategory,
  VehicleImage,
  WebsiteSettings,
} from '../src/types.ts';

export const OFFICIAL_MPESA_TILL = '8198458';
export const INITIAL_ADMIN_EMAIL = 'loporkoutech@gmail.com';
export const DEFAULT_SUPPORT_EMAIL = 'bookingsgrentalcars@gmail.com';

export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
const DB_FILE = path.join(DATA_DIR, 'grental_store.json');

export interface StoredAdmin {
  id: string;
  fullName: string;
  email: string;
  role: AdminRole;
  status: AccountStatus;
  passwordHash: string | null;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StoredCustomer extends CustomerProfile {
  passwordHash: string;
  verificationTokenHash: string | null;
  verificationCodePreview?: string | null;
}

export interface StoredSession {
  id: string;
  tokenHash: string;
  accountType: 'CUSTOMER' | 'ADMIN';
  accountId: string;
  expiresAt: string;
  createdAt: string;
  userAgent: string;
}

export interface StoredPasswordReset {
  id: string;
  tokenHash: string;
  accountType: 'CUSTOMER' | 'ADMIN';
  accountId: string;
  email: string;
  expiresAt: string;
  used: boolean;
  createdAt: string;
}

export interface DatabaseSchema {
  administrators: StoredAdmin[];
  customers: StoredCustomer[];
  customer_sessions: StoredSession[];
  vehicle_categories: VehicleCategory[];
  vehicles: Vehicle[];
  vehicle_images: VehicleImage[];
  bookings: BookingRecord[];
  payments: PaymentRecord[];
  payment_verifications: PaymentVerificationRecord[];
  website_settings: WebsiteSettings[];
  notifications: NotificationRecord[];
  password_resets: StoredPasswordReset[];
  audit_logs: AuditLogRecord[];
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function hashPassword(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(plainPassword: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt$')) {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(plainPassword, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createRawToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

function buildSeedData(): DatabaseSchema {
  const now = new Date().toISOString();
  const initialEnvPassword = (process.env.INITIAL_ADMIN_PASSWORD || '').trim();

  const categories: VehicleCategory[] = [
    {
      id: 'cat_suv',
      name: 'Luxury SUV',
      slug: 'luxury-suv',
      description: 'Executive 4x4 SUVs ideal for Nairobi business travel, upcountry roads, and family trips.',
    },
    {
      id: 'cat_sedan',
      name: 'Executive Sedan',
      slug: 'executive-sedan',
      description: 'Refined midsize and flagship sedans for airport transfers and corporate engagements.',
    },
    {
      id: 'cat_compact',
      name: 'Compact City',
      slug: 'compact-city',
      description: 'Fuel-efficient hatchbacks built for agile urban driving and daily errands.',
    },
    {
      id: 'cat_van',
      name: 'Executive Van',
      slug: 'executive-van',
      description: 'Spacious multi-passenger vans for delegations, events, and coastal transfers.',
    },
    {
      id: 'cat_safari',
      name: 'Safari 4x4',
      slug: 'safari-4x4',
      description: 'Expedition-equipped Land Cruisers prepared for Maasai Mara, Amboseli, and rugged terrain.',
    },
  ];

  const vehicles: Vehicle[] = [
    {
      id: 'veh_prado_txl',
      categoryId: 'cat_suv',
      name: 'Toyota Land Cruiser Prado TXL',
      make: 'Toyota',
      model: 'Land Cruiser Prado TXL',
      year: 2024,
      plateNumber: 'KDN 482P',
      dailyRateKes: 15000,
      seats: 7,
      transmission: 'Automatic',
      fuelType: 'Diesel',
      availabilityStatus: 'AVAILABLE',
      primaryImageUrl: '/src/assets/images/fleet_suv_prado_1798724977936.jpg',
      description:
        'Full-time 4WD executive SUV with leather cabin, dual-zone climate control, and elevated ground clearance for both city highways and upcountry estates.',
      features: ['Full-time 4WD', '7 Leather Seats', 'Dual-Zone Climate', 'Apple CarPlay', 'Comprehensive Cover'],
    },
    {
      id: 'veh_eclass_sedan',
      categoryId: 'cat_sedan',
      name: 'Mercedes-Benz E250 Executive',
      make: 'Mercedes-Benz',
      model: 'E250',
      year: 2023,
      plateNumber: 'KDL 917M',
      dailyRateKes: 18500,
      seats: 5,
      transmission: 'Automatic',
      fuelType: 'Petrol',
      availabilityStatus: 'AVAILABLE',
      primaryImageUrl: '/src/assets/images/fleet_sedan_executive_1798724979365.jpg',
      description:
        'Pearl-white executive saloon tailored for diplomatic meetings, JKIA VIP pickups, and wedding convoys with quiet cabin acoustics.',
      features: ['Chauffeur Ready', 'Panoramic Roof', 'Rear Climate Control', 'Burmester Audio', 'Ambient Cabin'],
    },
    {
      id: 'veh_compact_hatch',
      categoryId: 'cat_compact',
      name: 'Audi A1 Sportback',
      make: 'Audi',
      model: 'A1 Sportback',
      year: 2023,
      plateNumber: 'KDJ 304R',
      dailyRateKes: 5500,
      seats: 5,
      transmission: 'Automatic',
      fuelType: 'Petrol',
      availabilityStatus: 'AVAILABLE',
      primaryImageUrl: '/src/assets/images/fleet_compact_hatch_1798724979280.jpg',
      description:
        'Nimble graphite hatchback combining effortless parking in Westlands and Upper Hill with impressive fuel economy.',
      features: ['High Fuel Economy', 'Reverse Camera', 'Bluetooth Audio', 'Keyless Entry', 'Airbags & ABS'],
    },
    {
      id: 'veh_vclass_van',
      categoryId: 'cat_van',
      name: 'Mercedes-Benz V-Class Executive',
      make: 'Mercedes-Benz',
      model: 'V250d',
      year: 2024,
      plateNumber: 'KDP 612G',
      dailyRateKes: 22000,
      seats: 8,
      transmission: 'Automatic',
      fuelType: 'Diesel',
      availabilityStatus: 'AVAILABLE',
      primaryImageUrl: '/src/assets/images/fleet_executive_van_1798724979022.jpg',
      description:
        'Obsidian-black luxury MPV with captain seating, conference table setup, and generous luggage capacity for corporate teams.',
      features: ['Captain Seats', 'Luggage Bay', 'Dual Sliding Doors', 'USB-C Power', 'Privacy Glass'],
    },
    {
      id: 'veh_safari_cruiser',
      categoryId: 'cat_safari',
      name: 'Toyota Land Cruiser 78 Safari',
      make: 'Toyota',
      model: 'Land Cruiser 78',
      year: 2022,
      plateNumber: 'KDK 745S',
      dailyRateKes: 24000,
      seats: 6,
      transmission: 'Manual',
      fuelType: 'Diesel',
      availabilityStatus: 'AVAILABLE',
      primaryImageUrl: '/src/assets/images/fleet_safari_cruiser_1798724983345.jpg',
      description:
        'Expedition-ready 4x4 safari cruiser equipped with pop-up roof tent, snorkel, heavy-duty suspension, and dual fuel tanks for national parks.',
      features: ['Pop-Up Expedition Roof', 'Dual Fuel Tanks', 'Snorkel & Winch', 'All-Terrain Tires', 'Cooler Box'],
    },
    {
      id: 'veh_prado_hero',
      categoryId: 'cat_suv',
      name: 'Toyota Land Cruiser Prado VXL',
      make: 'Toyota',
      model: 'Prado VXL',
      year: 2024,
      plateNumber: 'KDN 880K',
      dailyRateKes: 16500,
      seats: 7,
      transmission: 'Automatic',
      fuelType: 'Diesel',
      availabilityStatus: 'AVAILABLE',
      primaryImageUrl: '/src/assets/images/hero_landcruiser_nairobi_1798724978876.jpg',
      description:
        'Flagship pearl-white Land Cruiser Prado VXL featuring adaptive suspension, premium surround sound, and seamless highway comfort.',
      features: ['Adaptive Suspension', 'Sunroof', '360° Camera', 'Cool Box', 'Roadside Assistance'],
    },
  ];

  const vehicleImages: VehicleImage[] = vehicles.map((v) => ({
    id: `img_${v.id}_primary`,
    vehicleId: v.id,
    imageUrl: v.primaryImageUrl,
    caption: v.name,
    isPrimary: true,
  }));

  const administrators: StoredAdmin[] = [
    {
      id: 'adm_super_01',
      fullName: 'Super Administrator',
      email: INITIAL_ADMIN_EMAIL,
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      passwordHash: initialEnvPassword ? hashPassword(initialEnvPassword) : null,
      mustChangePassword: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const websiteSettings: WebsiteSettings[] = [
    {
      id: 'default',
      companyName: 'G Rental Cars Limited',
      mpesaTillNumber: OFFICIAL_MPESA_TILL,
      mpesaBusinessName: 'G RENTAL CARS LIMITED',
      supportEmail: DEFAULT_SUPPORT_EMAIL,
      supportPhone: '+254 700 412 890',
      officeAddress: 'Waiyaki Way, Westlands, Nairobi, Kenya',
      pickupLocations: [
        'Westlands Head Office (Waiyaki Way)',
        'Jomo Kenyatta International Airport (JKIA)',
        'Wilson Airport Terminal',
        'Upper Hill Business District',
        'Mombasa Moi International Airport',
      ],
    },
  ];

  const auditLogs: AuditLogRecord[] = [
    {
      id: generateId('aud'),
      actorRole: 'SYSTEM',
      actorId: 'system',
      action: 'DATABASE_INITIALIZED',
      entityType: 'system',
      entityId: 'default',
      summary: initialEnvPassword
        ? 'Initial Super Administrator seeded from environment configuration (password rotation required on first login).'
        : 'Initial Super Administrator slot provisioned; awaiting one-time first-run password setup.',
      createdAt: now,
    },
  ];

  return {
    administrators,
    customers: [],
    customer_sessions: [],
    vehicle_categories: categories,
    vehicles,
    vehicle_images: vehicleImages,
    bookings: [],
    payments: [],
    payment_verifications: [],
    website_settings: websiteSettings,
    notifications: [],
    password_resets: [],
    audit_logs: auditLogs,
  };
}

let cachedDb: DatabaseSchema | null = null;

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

export function getDb(): DatabaseSchema {
  if (cachedDb) {
    syncEnvAdminPasswordIfSet(cachedDb);
    return cachedDb;
  }
  ensureDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      cachedDb = JSON.parse(raw) as DatabaseSchema;
      syncEnvAdminPasswordIfSet(cachedDb);
      return cachedDb;
    } catch {
      // Fallback to fresh seed if corrupted
    }
  }
  cachedDb = buildSeedData();
  saveDb(cachedDb);
  return cachedDb;
}

function syncEnvAdminPasswordIfSet(db: DatabaseSchema): void {
  let dirty = false;
  const envPass = (process.env.INITIAL_ADMIN_PASSWORD || '').trim();
  const superAdmin = db.administrators.find(
    (a) => a.email.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase()
  );
  if (superAdmin && envPass && !superAdmin.passwordHash) {
    superAdmin.passwordHash = hashPassword(envPass);
    superAdmin.mustChangePassword = true;
    superAdmin.updatedAt = new Date().toISOString();
    dirty = true;
  }
  if (
    db.website_settings[0] &&
    db.website_settings[0].supportEmail === 'bookings@grentalcars.co.ke'
  ) {
    db.website_settings[0].supportEmail = DEFAULT_SUPPORT_EMAIL;
    dirty = true;
  }
  if (dirty) {
    saveDb(db);
  }
}

export function saveDb(db: DatabaseSchema): void {
  ensureDir();
  const tempFile = `${DB_FILE}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tempFile, JSON.stringify(db, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tempFile, DB_FILE);
  cachedDb = db;
}

export function appendAuditLog(
  db: DatabaseSchema,
  entry: Omit<AuditLogRecord, 'id' | 'createdAt'>
): void {
  db.audit_logs.unshift({
    id: generateId('aud'),
    ...entry,
    createdAt: new Date().toISOString(),
  });
  if (db.audit_logs.length > 500) {
    db.audit_logs = db.audit_logs.slice(0, 500);
  }
}

export function sanitizeCustomer(customer: StoredCustomer): CustomerProfile {
  return {
    id: customer.id,
    fullName: customer.fullName,
    email: customer.email,
    phone: customer.phone,
    nationality: customer.nationality,
    idNumber: customer.idNumber,
    emailVerified: customer.emailVerified,
    status: customer.status,
    createdAt: customer.createdAt,
  };
}

export function sanitizeAdmin(admin: StoredAdmin) {
  return {
    id: admin.id,
    fullName: admin.fullName,
    email: admin.email,
    role: admin.role,
    status: admin.status,
    mustChangePassword: admin.mustChangePassword,
    createdAt: admin.createdAt,
    updatedAt: admin.updatedAt,
  };
}
