import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  DoorOpen,
  ShoppingBag,
  Wrench,
  X,
} from 'lucide-react';
import { formatCurrency, formatShortDate, shortBookingCode } from '../lib/format';
import { BookingRecord, FoodOrderRecord, RoomRecord } from '../types/models';

interface BookingQuickViewDrawerProps {
  booking: BookingRecord | null;
  rooms: RoomRecord[];
  foodOrders: FoodOrderRecord[];
  onClose: () => void;
  onApprove: (booking: BookingRecord) => Promise<void>;
  onToggleDiscount: (bookingId: string, enabled: boolean) => Promise<void>;
  onCheckOut: (booking: BookingRecord) => Promise<void>;
  onCancel: (booking: BookingRecord) => Promise<void>;
  onChargeFood: (booking: BookingRecord) => void;
  onManageRoom: (roomId: string) => void;
}

export function BookingQuickViewDrawer({
  booking,
  rooms,
  foodOrders,
  onClose,
  onApprove,
  onToggleDiscount,
  onCheckOut,
  onCancel,
  onChargeFood,
  onManageRoom,
}: BookingQuickViewDrawerProps) {
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!booking) return null;

  const targetRoom = rooms.find((r) => r.id === booking.roomId);
  const sameFloorRooms = targetRoom
    ? rooms.filter((r) => r.floor === targetRoom.floor).slice(0, 6)
    : rooms.slice(0, 6);
  const folioOrders = foodOrders.filter((o) => o.bookingId === booking.id);
  const total = booking.roomTotal + booking.foodTotal;

  // 4-step timeline state: Requested -> Verified -> Assigned -> Confirmed
  const stepIndex =
    booking.status === 'pending'
      ? 1
      : booking.status === 'active'
      ? 3
      : booking.status === 'checked_out'
      ? 4
      : 0;
  const steps = ['Requested', 'Verified', 'Assigned', 'Confirmed'];

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setConfirmCancel(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update booking.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/40 backdrop-blur-[2px] lg:pointer-events-none lg:bg-transparent lg:backdrop-blur-none">
      <div
        className="absolute inset-0 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Booking Quick View"
        className="glass-panel-strong pointer-events-auto relative m-3 flex h-[calc(100%-24px)] w-full max-w-[360px] flex-col rounded-2xl shadow-2xl shadow-black/60"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-white/10 px-5 py-4">
          <div>
            <p className="text-xs font-medium text-violet-300">Booking Quick View</p>
            <h2 className="mt-0.5 font-mono text-lg font-semibold text-white tabular-nums">
              {shortBookingCode(booking.id)}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick view"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="thin-scroll flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {error ? (
            <div className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          ) : null}

          {/* Key-value summary grid */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3.5 text-xs">
            <div>
              <p className="text-slate-400">Guest</p>
              <p className="mt-0.5 font-semibold text-white">{booking.guestName}</p>
            </div>
            <div>
              <p className="text-slate-400">Amount</p>
              <p className="mt-0.5 font-mono font-semibold text-emerald-300 tabular-nums">
                {formatCurrency(total)}
              </p>
              {booking.seniorPwdDiscount ? (
                <p className="mt-0.5 text-[10px] font-medium text-emerald-300">
                  SC/PWD -20% (-{formatCurrency(booking.discountAmount ?? 0)})
                </p>
              ) : null}
            </div>
            <div>
              <p className="text-slate-400">Service / Room</p>
              <p className="mt-0.5 font-medium text-slate-100">
                Room {booking.roomNumber} · {targetRoom?.roomType ?? 'Standard'}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Location</p>
              <p className="mt-0.5 font-medium text-slate-100">
                Floor {targetRoom?.floor ?? 1}
              </p>
            </div>
            <div className="col-span-2 border-t border-white/10 pt-2.5 flex items-center justify-between text-slate-300">
              <span className="tabular-nums">
                {formatShortDate(booking.checkInDate)} – {formatShortDate(booking.checkOutDate)}
              </span>
              <span className="font-mono text-slate-400 tabular-nums">
                {booking.nights} {booking.nights === 1 ? 'night' : 'nights'} · {booking.guestCount} guests
              </span>
            </div>
          </div>

          {booking.status === 'pending' || booking.status === 'active' ? (
            <label
              className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 transition-colors ${
                booking.seniorPwdDiscount
                  ? 'border-emerald-400/45 bg-emerald-500/15'
                  : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.07]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={Boolean(booking.seniorPwdDiscount)}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    void run(() => onToggleDiscount(booking.id, checked));
                  }}
                  className="h-4 w-4 rounded border-white/25 bg-slate-900 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-semibold text-white">
                    Senior Citizen / PWD
                  </span>
                  <span className="block text-[10px] text-slate-400">
                    20% room rate discount
                  </span>
                </span>
              </span>
              <span
                className={`font-mono text-xs font-semibold tabular-nums ${
                  booking.seniorPwdDiscount ? 'text-emerald-300' : 'text-slate-400'
                }`}
              >
                -20%
              </span>
            </label>
          ) : null}

          {/* Mini embedded floor map */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">
                Floor {targetRoom?.floor ?? 1} layout
              </span>
              <span className="text-slate-400 tabular-nums">
                {sameFloorRooms.length} rooms
              </span>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-950/60 p-3">
              <div className="grid grid-cols-3 gap-2">
                {sameFloorRooms.map((r) => {
                  const isTarget = r.id === booking.roomId;
                  const lining =
                    r.status === 'booked'
                      ? 'border-rose-500 bg-rose-500/15 text-rose-100'
                      : r.status === 'maintenance'
                      ? 'border-orange-400 bg-orange-500/15 text-orange-100'
                      : 'border-emerald-400 bg-emerald-500/10 text-emerald-100';

                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onManageRoom(r.id)}
                      className={`rounded-lg border-2 px-2 py-2.5 text-center transition-transform ${lining} ${
                        isTarget ? 'ring-2 ring-violet-400/80 ring-offset-1 ring-offset-slate-950' : 'opacity-70 hover:opacity-100'
                      }`}
                    >
                      <span className="block font-mono text-xs font-semibold tabular-nums">
                        {r.roomNumber}
                      </span>
                      <span className="mt-0.5 block truncate text-[10px] opacity-80">
                        {r.status === 'booked'
                          ? 'Booked'
                          : r.status === 'maintenance'
                          ? 'Maint.'
                          : 'Free'}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-2.5 flex items-center justify-center rounded border border-dashed border-white/15 py-1 text-[10px] text-slate-400">
                Main Corridor &amp; Service Elevator
              </div>
            </div>
          </div>

          {/* Horizontal 4-step Timeline */}
          <div>
            <p className="mb-2.5 text-xs font-medium text-slate-300">Booking Timeline</p>
            <div className="grid grid-cols-4 gap-1">
              {steps.map((step, i) => {
                const done = i < stepIndex;
                const current = i === stepIndex;
                return (
                  <div key={step} className="text-center">
                    <div className="relative flex items-center justify-center">
                      {i > 0 ? (
                        <div
                          className={`absolute left-0 right-1/2 top-1/2 h-0.5 -translate-y-1/2 ${
                            done || current ? 'bg-violet-400' : 'bg-white/15'
                          }`}
                        />
                      ) : null}
                      {i < steps.length - 1 ? (
                        <div
                          className={`absolute left-1/2 right-0 top-1/2 h-0.5 -translate-y-1/2 ${
                            done ? 'bg-violet-400' : 'bg-white/15'
                          }`}
                        />
                      ) : null}
                      <span
                        className={`relative z-10 flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-semibold ${
                          done
                            ? 'border-violet-300 bg-violet-500 text-white shadow-sm shadow-violet-500/40'
                            : current
                            ? 'border-emerald-300/80 bg-emerald-500/25 text-emerald-200'
                            : 'border-white/20 bg-slate-900 text-slate-500'
                        }`}
                      >
                        {done ? <Check className="h-3 w-3" /> : i + 1}
                      </span>
                    </div>
                    <p
                      className={`mt-1.5 text-[10px] font-medium ${
                        done || current ? 'text-slate-100' : 'text-slate-500'
                      }`}
                    >
                      {step}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Folio food charges */}
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">
                Room food charges ({folioOrders.length})
              </span>
              <span className="font-mono text-slate-200 tabular-nums">
                {formatCurrency(booking.foodTotal)}
              </span>
            </div>
            {folioOrders.length === 0 ? (
              <p className="mt-1.5 text-xs text-slate-500">
                No food orders billed to this booking yet.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-white/[0.06] rounded-xl border border-white/10 bg-white/[0.03]">
                {folioOrders.map((o) => (
                  <li key={o.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <span className="truncate text-slate-200">
                      <span className="font-mono font-semibold text-violet-300">{o.quantity}×</span>{' '}
                      {o.foodItemName}
                    </span>
                    <span className="font-mono text-slate-100 tabular-nums">
                      {formatCurrency(o.totalAmount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Stacked action buttons at bottom */}
        <div className="space-y-2 border-t border-white/10 p-5">
          {booking.status === 'pending' ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => onApprove(booking))}
              className="btn-glow-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {busy ? 'Confirming…' : 'Confirm Booking'}
            </button>
          ) : booking.status === 'active' ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => onCheckOut(booking))}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {busy ? 'Checking out…' : 'Check Out & Release Room'}
            </button>
          ) : null}

          {booking.status === 'active' ? (
            <button
              type="button"
              onClick={() => onChargeFood(booking)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-white/10"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-cyan-300" />
              Charge Food to Room
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => onManageRoom(booking.roomId)}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
          >
            {targetRoom?.status === 'maintenance' ? (
              <Wrench className="h-3.5 w-3.5 text-orange-300" />
            ) : (
              <DoorOpen className="h-3.5 w-3.5 text-violet-300" />
            )}
            Manage Room &amp; Stay
          </button>

          {booking.status === 'pending' || booking.status === 'active' ? (
            confirmCancel ? (
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmCancel(false)}
                  className="flex-1 rounded-xl border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10"
                >
                  Keep
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => onCancel(booking))}
                  className="flex-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50"
                >
                  Confirm cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmCancel(true)}
                className="w-full rounded-xl py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/10"
              >
                Cancel booking
              </button>
            )
          ) : null}
        </div>
      </aside>
    </div>
  );
}
