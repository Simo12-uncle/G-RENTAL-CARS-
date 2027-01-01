import { Printer, X, CheckCircle2 } from 'lucide-react';
import { COMPANY_NAME, OFFICIAL_MPESA_TILL, type BookingRecord, type CustomerProfile, type WebsiteSettings } from '../types.ts';
import { formatDate, formatDateTime, formatKes } from '../lib/api.ts';
import { BrandLogo } from './BrandLogo.tsx';

interface ReceiptModalProps {
  booking: BookingRecord;
  customer?: CustomerProfile;
  settings?: WebsiteSettings | null;
  onClose: () => void;
}

export function ReceiptModal({ booking, customer, settings, onClose }: ReceiptModalProps) {
  const verifiedPayment = booking.payments?.find((p) => p.status === 'VERIFIED');
  const displayCustomer = booking.customer || customer;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-xl">
        <div className="no-print flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h3 id="receipt-modal-title" className="text-base font-semibold text-slate-900">
            Booking Confirmation Receipt
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Receipt
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-200">
            <div>
              <BrandLogo
                logoUrl={settings?.logoUrl}
                companyName={settings?.companyName || COMPANY_NAME}
                variant="light"
                size="md"
              />
              {settings?.logoUrl && (
                <p className="text-xs font-semibold text-slate-800 mt-1">
                  {settings.companyName || COMPANY_NAME}
                </p>
              )}
              <p className="text-xs text-slate-500 mt-1">
                {settings?.officeAddress || 'Waiyaki Way, Westlands, Nairobi, Kenya'}
              </p>
              <p className="text-xs text-slate-500">
                {settings?.supportPhone || '+254 700 412 890'} · {settings?.supportEmail || 'bookingsgrentalcars@gmail.com'}
              </p>
            </div>
            <div className="sm:text-right">
              <div className="inline-flex items-center gap-1.5 text-emerald-700 text-xs font-semibold mb-1">
                <CheckCircle2 className="w-4 h-4" />
                Payment Verified
              </div>
              <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {booking.receiptNumber || 'PENDING'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Issued {formatDateTime(booking.receiptIssuedAt || booking.updatedAt)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
            <div>
              <p className="text-xs text-slate-500 mb-1">Customer Details</p>
              <p className="font-semibold text-slate-900">{displayCustomer?.fullName || '—'}</p>
              <p className="text-slate-600">{displayCustomer?.email || '—'}</p>
              <p className="text-slate-600 tabular-nums">{displayCustomer?.phone || '—'}</p>
              {displayCustomer?.nationality && (
                <p className="text-slate-500 text-xs mt-1">Nationality: {displayCustomer.nationality}</p>
              )}
            </div>
            <div>
              <p className="text-xs text-slate-500 mb-1">Reservation Reference</p>
              <p className="font-mono font-semibold text-slate-900 tabular-nums">{booking.reference}</p>
              <p className="text-slate-700 mt-1">{booking.vehicle?.name || 'Vehicle'}</p>
              <p className="text-slate-500 text-xs">Plate: {booking.vehicle?.plateNumber || '—'}</p>
              <p className="text-slate-500 text-xs mt-1">{booking.pickupLocation}</p>
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs text-slate-500">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Description</th>
                  <th className="py-2.5 px-4 font-medium text-right">Duration</th>
                  <th className="py-2.5 px-4 font-medium text-right">Daily Rate</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="py-3.5 px-4 text-slate-900">
                    <div className="font-medium">{booking.vehicle?.name || 'Vehicle Rental'}</div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {formatDate(booking.pickupDate)} — {formatDate(booking.returnDate)}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                    {booking.days} {booking.days === 1 ? 'day' : 'days'}
                  </td>
                  <td className="py-3.5 px-4 text-right text-slate-700 font-mono tabular-nums">
                    {formatKes(booking.dailyRateKes)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-semibold text-slate-900 font-mono tabular-nums">
                    {formatKes(booking.totalAmountKes)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <p className="text-slate-500">Payment Method</p>
              <p className="font-semibold text-slate-900 mt-0.5 font-mono tabular-nums">
                M-Pesa Till {OFFICIAL_MPESA_TILL}
              </p>
            </div>
            <div>
              <p className="text-slate-500">M-Pesa Transaction Code</p>
              <p className="font-semibold text-slate-900 mt-0.5 font-mono tabular-nums">
                {verifiedPayment?.mpesaCode || '—'}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Amount Verified</p>
              <p className="font-semibold text-emerald-700 mt-0.5 font-mono tabular-nums">
                {verifiedPayment ? formatKes(verifiedPayment.amountSubmittedKes) : formatKes(booking.totalAmountKes)}
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Verified by: {verifiedPayment?.verifiedByAdminName || 'Authorized Administrator'}
            </span>
            <span>Thank you for choosing {settings?.companyName || COMPANY_NAME}.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
