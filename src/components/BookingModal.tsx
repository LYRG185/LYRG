import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  addDaysIso,
  calculateNights,
  calculateRoomPricing,
  formatCurrency,
  todayIso,
} from '../lib/format';
import { BookingFormInput, RoomRecord } from '../types/models';

interface BookingModalProps {
  open: boolean;
  availableRooms: RoomRecord[];
  onClose: () => void;
  onSubmit: (input: BookingFormInput) => Promise<void>;
}

export function BookingModal({ open, availableRooms, onClose, onSubmit }: BookingModalProps) {
  const [roomId, setRoomId] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestContact, setGuestContact] = useState('');
  const [checkInDate, setCheckInDate] = useState(todayIso());
  const [checkOutDate, setCheckOutDate] = useState(addDaysIso(todayIso(), 2));
  const [guestCount, setGuestCount] = useState(2);
  const [initialStatus, setInitialStatus] = useState<'active' | 'pending'>('active');
  const [seniorPwdDiscount, setSeniorPwdDiscount] = useState(false);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = todayIso();
    setRoomId(availableRooms[0]?.id ?? '');
    setGuestName('');
    setGuestContact('');
    setCheckInDate(t);
    setCheckOutDate(addDaysIso(t, 2));
    setGuestCount(2);
    setInitialStatus('active');
    setSeniorPwdDiscount(false);
    setNotes('');
    setError(null);
  }, [open, availableRooms]);

  if (!open) return null;

  const selectedRoom = availableRooms.find((r) => r.id === roomId);
  const nights = calculateNights(checkInDate, checkOutDate);
  const { grossTotal, discountAmount, roomTotal: total } = calculateRoomPricing(
    selectedRoom?.ratePerNight ?? 0,
    nights,
    seniorPwdDiscount
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!roomId) {
      setError('Select an available room.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        roomId,
        guestName,
        guestContact,
        checkInDate,
        checkOutDate,
        guestCount,
        notes,
        seniorPwdDiscount,
        initialStatus,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create booking.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add booking reservation"
        className="glass-panel-strong relative w-full max-w-lg rounded-2xl p-6 shadow-2xl shadow-black/60"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">Add Booking</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Confirm immediately (turns room red) or save as pending approval.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-200">
            {error}
          </div>
        ) : null}

        {availableRooms.length === 0 ? (
          <div className="mt-6 rounded-xl border border-white/10 bg-white/[0.04] p-6 text-center">
            <p className="text-sm font-medium text-white">No rooms available right now</p>
            <p className="mt-1 text-xs text-slate-400">
              Check out a booked room or finish maintenance on an orange room first.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-4 rounded-xl bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500"
            >
              Close
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300">Available room</label>
              <select
                required
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm text-white"
              >
                {availableRooms.map((r) => (
                  <option key={r.id} value={r.id} className="bg-slate-900">
                    Room {r.roomNumber} — {r.roomType} ({formatCurrency(r.ratePerNight)}/nt)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Guest name</label>
              <input
                required
                type="text"
                maxLength={100}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Full name"
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300">Contact</label>
                <input
                  type="text"
                  maxLength={100}
                  value={guestContact}
                  onChange={(e) => setGuestContact(e.target.value)}
                  placeholder="Phone or email"
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300">Guests</label>
                <input
                  type="number"
                  min={1}
                  max={selectedRoom?.capacity ?? 20}
                  value={guestCount}
                  onChange={(e) => setGuestCount(Number(e.target.value))}
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300">Check-in</label>
                <input
                  required
                  type="date"
                  value={checkInDate}
                  onChange={(e) => setCheckInDate(e.target.value)}
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300">Check-out</label>
                <input
                  required
                  type="date"
                  value={checkOutDate}
                  onChange={(e) => setCheckOutDate(e.target.value)}
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Initial status</label>
              <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1">
                <button
                  type="button"
                  onClick={() => setInitialStatus('active')}
                  className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                    initialStatus === 'active'
                      ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/35'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Confirm &amp; Book Now
                </button>
                <button
                  type="button"
                  onClick={() => setInitialStatus('pending')}
                  className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                    initialStatus === 'pending'
                      ? 'bg-amber-500/25 text-amber-200 border border-amber-400/35'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Pending Approval
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Notes</label>
              <textarea
                rows={2}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Special requests or arrival time…"
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>

            <label
              className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                seniorPwdDiscount
                  ? 'border-emerald-400/45 bg-emerald-500/15'
                  : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.07]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={seniorPwdDiscount}
                  onChange={(e) => setSeniorPwdDiscount(e.target.checked)}
                  className="h-4 w-4 rounded border-white/25 bg-slate-900 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-semibold text-white">
                    Senior Citizen / PWD Discount
                  </span>
                  <span className="block text-[11px] text-slate-400">
                    Applies 20% off the room rate
                  </span>
                </span>
              </span>
              <span
                className={`font-mono text-xs font-semibold tabular-nums ${
                  seniorPwdDiscount ? 'text-emerald-300' : 'text-slate-400'
                }`}
              >
                -20%
              </span>
            </label>

            <div className="space-y-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="tabular-nums">
                  {nights} {nights === 1 ? 'night' : 'nights'}
                </span>
                <span className="font-mono tabular-nums">{formatCurrency(grossTotal)}</span>
              </div>
              {seniorPwdDiscount ? (
                <div className="flex items-center justify-between text-xs text-emerald-300">
                  <span>Senior Citizen / PWD (20%)</span>
                  <span className="font-mono tabular-nums">-{formatCurrency(discountAmount)}</span>
                </div>
              ) : null}
              <div className="flex items-center justify-between border-t border-white/10 pt-1.5 font-semibold text-white">
                <span>Total</span>
                <span className="font-mono tabular-nums">{formatCurrency(total)}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-sm font-medium text-slate-200 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
              >
                {busy
                  ? 'Saving…'
                  : initialStatus === 'pending'
                  ? 'Save Pending Request'
                  : 'Confirm Booking'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
