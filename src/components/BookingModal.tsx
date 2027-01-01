import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { apiRequest, formatKes } from '../lib/api.ts';
import { OFFICIAL_MPESA_TILL, type BookingRecord, type Vehicle, type WebsiteSettings } from '../types.ts';
import { VehicleImageFrame } from './VehicleImageFrame.tsx';

interface BookingModalProps {
  vehicle: Vehicle;
  settings: WebsiteSettings | null;
  token: string;
  onClose: () => void;
  onBookingCreated: (booking: BookingRecord) => void;
}

export function BookingModal({
  vehicle,
  settings,
  token,
  onClose,
  onBookingCreated,
}: BookingModalProps) {
  const today = new Date().toISOString().slice(0, 10);
  const tomorrowDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const threeDaysDate = new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10);

  const [pickupDate, setPickupDate] = useState(tomorrowDate);
  const [returnDate, setReturnDate] = useState(threeDaysDate);
  const [pickupLocation, setPickupLocation] = useState(
    settings?.pickupLocations[0] || 'Westlands Head Office (Waiyaki Way)'
  );
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const days = useMemo(() => {
    const s = new Date(`${pickupDate}T00:00:00Z`).getTime();
    const e = new Date(`${returnDate}T00:00:00Z`).getTime();
    if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 0;
    return Math.round((e - s) / 86400000);
  }, [pickupDate, returnDate]);

  const estimatedTotal = days * vehicle.dailyRateKes;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (days < 1) {
      setError('Return date must be at least 1 day after pickup date.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ booking: BookingRecord }>('/api/bookings', {
        method: 'POST',
        token,
        body: {
          vehicleId: vehicle.id,
          pickupDate,
          returnDate,
          pickupLocation,
          notes,
        },
      });
      onBookingCreated(res.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create booking.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="booking-modal-title" className="text-base font-bold text-slate-900">
            Reserve {vehicle.name}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close booking dialog"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center pb-5 border-b border-slate-100">
            <div className="sm:col-span-5">
              <VehicleImageFrame
                src={vehicle.primaryImageUrl}
                alt={vehicle.name}
                className="rounded-lg"
              />
            </div>
            <div className="sm:col-span-7 space-y-1.5">
              <p className="text-xs text-slate-500">
                {vehicle.categoryName} · {vehicle.year} · {vehicle.plateNumber}
              </p>
              <h3 className="text-lg font-bold text-slate-900">{vehicle.name}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{vehicle.description}</p>
              <p className="text-sm font-mono font-semibold text-slate-900 pt-1 tabular-nums">
                {formatKes(vehicle.dailyRateKes)}{' '}
                <span className="font-sans text-xs font-normal text-slate-500">per day</span>
              </p>
            </div>
          </div>

          {error && (
            <div className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bk-pickup" className="block text-xs font-medium text-slate-700 mb-1.5">
                Pickup Date
              </label>
              <input
                id="bk-pickup"
                type="date"
                required
                min={today}
                value={pickupDate}
                onChange={(e) => setPickupDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-slate-300 rounded-lg focus:border-emerald-700 outline-none"
              />
            </div>
            <div>
              <label htmlFor="bk-return" className="block text-xs font-medium text-slate-700 mb-1.5">
                Return Date
              </label>
              <input
                id="bk-return"
                type="date"
                required
                min={pickupDate || today}
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-slate-300 rounded-lg focus:border-emerald-700 outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="bk-loc" className="block text-xs font-medium text-slate-700 mb-1.5">
              Pickup Location
            </label>
            <select
              id="bk-loc"
              value={pickupLocation}
              onChange={(e) => setPickupLocation(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-emerald-700 outline-none"
            >
              {(settings?.pickupLocations || ['Westlands Head Office (Waiyaki Way)']).map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="bk-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
              Pickup Notes (Optional)
            </label>
            <textarea
              id="bk-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Flight number, preferred pickup time, or chauffeur request..."
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:border-emerald-700 outline-none"
            />
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-sm">
            <div className="flex justify-between text-xs text-slate-600">
              <span>Rental Duration</span>
              <span className="font-mono tabular-nums">
                {days} {days === 1 ? 'day' : 'days'} × {formatKes(vehicle.dailyRateKes)}
              </span>
            </div>
            <div className="flex justify-between font-bold text-slate-900 pt-2 border-t border-slate-200">
              <span>Total Payable via M-Pesa Till {OFFICIAL_MPESA_TILL}</span>
              <span className="font-mono text-emerald-700 tabular-nums">
                {formatKes(estimatedTotal)}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Full payment is required via M-Pesa Till {OFFICIAL_MPESA_TILL} and manually verified by
              our team before booking confirmation.
            </p>
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || days < 1}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {loading ? 'Creating Booking...' : 'Proceed to M-Pesa Checkout'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
