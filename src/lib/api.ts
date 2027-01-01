export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data?.error || 'Request failed. Please try again.',
      res.status,
      data?.code
    );
  }
  return data as T;
}

export function formatKes(amount: number): string {
  return `KES ${Number(amount || 0).toLocaleString('en-KE')}`;
}

export function formatDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-KE', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-KE', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function statusLabel(status: string): string {
  const map: Record<string, string> = {
    AVAILABLE: 'Available',
    BOOKED: 'Booked',
    MAINTENANCE: 'Maintenance',
    AWAITING_PAYMENT: 'Awaiting Payment',
    PAYMENT_SUBMITTED: 'Pending Verification',
    PENDING_VERIFICATION: 'Pending Verification',
    VERIFIED: 'Verified',
    CONFIRMED: 'Confirmed',
    REJECTED: 'Rejected',
    CANCELLED: 'Cancelled',
    COMPLETED: 'Completed',
    ACTIVE: 'Active',
    SUSPENDED: 'Suspended',
  };
  return map[status] || status;
}

export function statusTextColor(status: string): string {
  switch (status) {
    case 'AVAILABLE':
    case 'VERIFIED':
    case 'CONFIRMED':
    case 'COMPLETED':
    case 'ACTIVE':
      return 'text-emerald-700';
    case 'PENDING_VERIFICATION':
    case 'PAYMENT_SUBMITTED':
    case 'AWAITING_PAYMENT':
      return 'text-amber-700';
    case 'REJECTED':
    case 'CANCELLED':
    case 'SUSPENDED':
      return 'text-red-700';
    default:
      return 'text-slate-600';
  }
}
