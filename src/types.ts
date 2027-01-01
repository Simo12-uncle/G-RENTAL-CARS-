export const OFFICIAL_MPESA_TILL = '8198458';
export const COMPANY_NAME = 'G Rental Cars Limited';

export type AdminRole = 'SUPER_ADMIN' | 'ADMIN' | 'VERIFICATION_OFFICER';
export type AccountStatus = 'ACTIVE' | 'SUSPENDED';
export type VehicleAvailability = 'AVAILABLE' | 'BOOKED' | 'MAINTENANCE';
export type BookingStatus =
  | 'AWAITING_PAYMENT'
  | 'PAYMENT_SUBMITTED'
  | 'CONFIRMED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'COMPLETED';
export type PaymentStatus = 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED';

export interface VehicleCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
}

export interface VehicleImage {
  id: string;
  vehicleId: string;
  imageUrl: string;
  caption: string;
  isPrimary: boolean;
}

export interface Vehicle {
  id: string;
  categoryId: string;
  categoryName?: string;
  name: string;
  make: string;
  model: string;
  year: number;
  plateNumber: string;
  dailyRateKes: number;
  seats: number;
  transmission: 'Automatic' | 'Manual';
  fuelType: 'Petrol' | 'Diesel' | 'Hybrid';
  availabilityStatus: VehicleAvailability;
  primaryImageUrl: string;
  description: string;
  features: string[];
  images?: VehicleImage[];
}

export interface WebsiteSettings {
  id: string;
  companyName: string;
  logoUrl?: string;
  mpesaTillNumber: string;
  mpesaBusinessName: string;
  supportEmail: string;
  supportPhone: string;
  officeAddress: string;
  pickupLocations: string[];
}

export interface CustomerProfile {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  nationality: string;
  idNumber: string;
  emailVerified: boolean;
  status: AccountStatus;
  createdAt: string;
}

export interface AdminProfile {
  id: string;
  fullName: string;
  email: string;
  role: AdminRole;
  status: AccountStatus;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BookingRecord {
  id: string;
  reference: string;
  customerId: string;
  vehicleId: string;
  pickupDate: string;
  returnDate: string;
  pickupLocation: string;
  days: number;
  dailyRateKes: number;
  totalAmountKes: number;
  status: BookingStatus;
  receiptNumber?: string;
  receiptIssuedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  vehicle?: Vehicle;
  customer?: CustomerProfile;
  payments?: PaymentRecord[];
  latestVerification?: PaymentVerificationRecord | null;
}

export interface PaymentRecord {
  id: string;
  bookingId: string;
  customerId: string;
  tillNumber: string;
  mpesaCode: string;
  amountExpectedKes: number;
  amountSubmittedKes: number;
  mpesaPhone: string;
  status: PaymentStatus;
  submittedAt: string;
  verifiedAt?: string;
  verifiedByAdminId?: string;
  verifiedByAdminName?: string;
  rejectionReason?: string;
  verificationNotes?: string;
  booking?: BookingRecord;
  customer?: CustomerProfile;
  vehicle?: Vehicle;
}

export interface PaymentVerificationRecord {
  id: string;
  paymentId: string;
  bookingId: string;
  adminId: string;
  adminName?: string;
  decision: 'VERIFIED' | 'REJECTED';
  notes: string;
  verifiedAt: string;
}

export interface NotificationRecord {
  id: string;
  recipientId: string;
  recipientRole: 'CUSTOMER' | 'ADMIN';
  title: string;
  message: string;
  channel: 'IN_APP' | 'EMAIL';
  emailStatus?: 'SENT' | 'NOT_CONFIGURED' | 'FAILED';
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorRole: 'ADMIN' | 'CUSTOMER' | 'SYSTEM';
  actorId: string;
  actorEmail?: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface AdminOverviewStats {
  totalVehicles: number;
  availableVehicles: number;
  bookedVehicles: number;
  totalCustomers: number;
  pendingVerifications: number;
  confirmedBookings: number;
  verifiedRevenueKes: number;
  rejectedPayments: number;
}
