import React, { useEffect, useState } from 'react';
import {
  BedDouble,
  CheckCircle2,
  Pencil,
  ShoppingBag,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  addDaysIso,
  calculateNights,
  calculateRoomPricing,
  formatCurrency,
  formatShortDate,
  todayIso,
} from '../lib/format';
import {
  BookingRecord,
  FoodOrderRecord,
  RoomRecord,
} from '../types/models';

interface RoomDrawerProps {
  room: RoomRecord | null;
  activeBooking?: BookingRecord;
  roomFoodOrders: FoodOrderRecord[];
  isHeadAdmin: boolean;
  onClose: () => void;
  onBookRoom: (input: {
    roomId: string;
    guestName: string;
    guestContact: string;
    checkInDate: string;
    checkOutDate: string;
    guestCount: number;
    seniorPwdDiscount: boolean;
    notes: string;
  }) => Promise<void>;
  onUpdateBooking: (
    bookingId: string,
    roomId: string,
    updates: {
      guestName: string;
      guestContact: string;
      checkInDate: string;
      checkOutDate: string;
      guestCount: number;
      seniorPwdDiscount: boolean;
      notes: string;
    }
  ) => Promise<void>;
  onToggleDiscount: (bookingId: string, enabled: boolean) => Promise<void>;
  onCloseBooking: (
    bookingId: string,
    roomId: string,
    status: 'checked_out' | 'cancelled'
  ) => Promise<void>;
  onSetMaintenance: (room: RoomRecord, note: string) => Promise<void>;
  onMarkAvailable: (roomId: string) => Promise<void>;
  onEditRoom: (room: RoomRecord) => void;
  onDeleteRoom: (roomId: string) => Promise<void>;
  onChargeFoodToRoom: (booking: BookingRecord) => void;
}

export function RoomDrawer({
  room,
  activeBooking,
  roomFoodOrders,
  isHeadAdmin,
  onClose,
  onBookRoom,
  onUpdateBooking,
  onToggleDiscount,
  onCloseBooking,
  onSetMaintenance,
  onMarkAvailable,
  onEditRoom,
  onDeleteRoom,
  onChargeFoodToRoom,
}: RoomDrawerProps) {
  const [guestName, setGuestName] = useState('');
  const [guestContact, setGuestContact] = useState('');
  const [checkInDate, setCheckInDate] = useState(todayIso());
  const [checkOutDate, setCheckOutDate] = useState(addDaysIso(todayIso(), 2));
  const [guestCount, setGuestCount] = useState(1);
  const [seniorPwdDiscount, setSeniorPwdDiscount] = useState(false);
  const [notes, setNotes] = useState('');
  const [maintenanceNote, setMaintenanceNote] = useState('');
  const [showMaintForm, setShowMaintForm] = useState(false);
  const [editingStay, setEditingStay] = useState(false);
  const [confirmAction, setConfirmAction] = useState<null | 'cancel' | 'delete'>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!room) return;
    setError(null);
    setConfirmAction(null);
    setShowMaintForm(false);
    setEditingStay(false);
    setMaintenanceNote(room.maintenanceNote || '');
    if (room.status === 'booked' && activeBooking) {
      setGuestName(activeBooking.guestName);
      setGuestContact(activeBooking.guestContact);
      setCheckInDate(activeBooking.checkInDate);
      setCheckOutDate(activeBooking.checkOutDate);
      setGuestCount(activeBooking.guestCount);
      setSeniorPwdDiscount(Boolean(activeBooking.seniorPwdDiscount));
      setNotes(activeBooking.notes);
    } else {
      const t = todayIso();
      setGuestName('');
      setGuestContact('');
      setCheckInDate(t);
      setCheckOutDate(addDaysIso(t, 2));
      setGuestCount(Math.min(2, room.capacity));
      setSeniorPwdDiscount(false);
      setNotes('');
    }
  }, [room, activeBooking]);

  if (!room) return null;

  const isBooked = room.status === 'booked';
  const isMaintenance = room.status === 'maintenance';

  const liningClass = isBooked
    ? 'border-rose-500 bg-rose-500/15 text-rose-200'
    : isMaintenance
    ? 'border-orange-400 bg-orange-500/15 text-orange-200'
    : 'border-emerald-400 bg-emerald-500/15 text-emerald-200';

  const StatusIcon = isBooked ? BedDouble : isMaintenance ? Wrench : CheckCircle2;
  const statusLabel = isBooked
    ? 'Booked'
    : isMaintenance
    ? 'Under Maintenance'
    : 'Available';

  const draftNights = calculateNights(checkInDate, checkOutDate);
  const draftPricing = calculateRoomPricing(
    activeBooking && isBooked ? activeBooking.ratePerNight : room.ratePerNight,
    draftNights,
    seniorPwdDiscount
  );

  async function runAction(fn: () => Promise<void>, closeOnSuccess = false) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      if (closeOnSuccess) onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save changes.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Room ${room.roomNumber} details`}
        className="glass-panel-strong relative m-3 flex h-[calc(100%-24px)] w-full max-w-md flex-col overflow-hidden rounded-2xl shadow-2xl shadow-black/60"
      >
        <div className={`border-b-2 px-6 py-5 ${liningClass}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <StatusIcon className="h-3.5 w-3.5" />
                {statusLabel}
              </div>
              <h2 className="mt-1 font-mono text-2xl font-semibold tracking-tight text-white tabular-nums">
                Room {room.roomNumber}
              </h2>
              <p className="text-sm text-slate-300">
                Floor {room.floor} · {room.roomType}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close room drawer"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/25 text-slate-200 hover:bg-black/40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-slate-300">
            <span className="tabular-nums">Up to {room.capacity} guests</span>
            <span className="font-mono font-semibold text-white tabular-nums">
              {formatCurrency(room.ratePerNight)} / night
            </span>
          </div>
        </div>

        <div className="thin-scroll flex-1 overflow-y-auto px-6 py-5">
          {error ? (
            <div className="mb-4 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-200">
              {error}
            </div>
          ) : null}

          {!isBooked && !isMaintenance ? (
            <div className="space-y-6">
              {!showMaintForm ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(
                      () =>
                        onBookRoom({
                          roomId: room.id,
                          guestName,
                          guestContact,
                          checkInDate,
                          checkOutDate,
                          guestCount,
                          seniorPwdDiscount,
                          notes,
                        }),
                      true
                    );
                  }}
                  className="space-y-4"
                >
                  <div>
                    <h3 className="text-sm font-semibold text-white">Book this room</h3>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Confirming will turn Room {room.roomNumber} red on the status board.
                    </p>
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
                        placeholder="Optional"
                        className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300">Guests</label>
                      <input
                        type="number"
                        min={1}
                        max={room.capacity}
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
                    <label className="block text-xs font-medium text-slate-300">Notes</label>
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Arrival time, requests…"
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
                          20% off room rate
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

                  <div className="space-y-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm">
                    <div className="flex items-center justify-between text-xs text-slate-300">
                      <span className="tabular-nums">
                        {draftNights} {draftNights === 1 ? 'night' : 'nights'} × {formatCurrency(room.ratePerNight)}
                      </span>
                      <span className="font-mono tabular-nums">{formatCurrency(draftPricing.grossTotal)}</span>
                    </div>
                    {seniorPwdDiscount ? (
                      <div className="flex items-center justify-between text-xs text-emerald-300">
                        <span>Senior Citizen / PWD (20%)</span>
                        <span className="font-mono tabular-nums">
                          -{formatCurrency(draftPricing.discountAmount)}
                        </span>
                      </div>
                    ) : null}
                    <div className="flex items-center justify-between border-t border-white/10 pt-1.5 font-semibold text-white">
                      <span>Total</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(draftPricing.roomTotal)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {busy ? 'Saving booking…' : 'Confirm Booking'}
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Place under maintenance</h3>
                    <p className="mt-0.5 text-xs text-slate-400">
                      This turns Room {room.roomNumber} orange and blocks new bookings until cleared.
                    </p>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={240}
                    value={maintenanceNote}
                    onChange={(e) => setMaintenanceNote(e.target.value)}
                    placeholder="e.g., AC servicing, plumbing check…"
                    className="glass-input w-full rounded-xl px-3 py-2 text-sm"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowMaintForm(false)}
                      className="flex-1 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-sm font-medium text-slate-200 hover:bg-white/10"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runAction(() => onSetMaintenance(room, maintenanceNote), true)}
                      className="flex-1 rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-500 disabled:opacity-60"
                    >
                      {busy ? 'Updating…' : 'Set Maintenance'}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
                {!showMaintForm ? (
                  <button
                    type="button"
                    onClick={() => setShowMaintForm(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-orange-400/35 bg-orange-500/15 px-3 py-1.5 text-xs font-medium text-orange-200 hover:bg-orange-500/25"
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    Mark maintenance
                  </button>
                ) : (
                  <span />
                )}

                {isHeadAdmin ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onEditRoom(room)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit
                    </button>
                    {confirmAction === 'delete' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runAction(() => onDeleteRoom(room.id), true)}
                        className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-rose-500"
                      >
                        Confirm delete
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmAction('delete')}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {isMaintenance ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-orange-400/30 bg-orange-500/10 p-4">
                <p className="text-xs font-semibold text-orange-300">Active maintenance note</p>
                <p className="mt-1 text-sm text-orange-100">
                  {room.maintenanceNote || 'Routine maintenance scheduled.'}
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300">Update note</label>
                <textarea
                  rows={3}
                  maxLength={240}
                  value={maintenanceNote}
                  onChange={(e) => setMaintenanceNote(e.target.value)}
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction(() => onSetMaintenance(room, maintenanceNote))}
                  className="mt-2 rounded-lg border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
                >
                  Save note
                </button>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => runAction(() => onMarkAvailable(room.id), true)}
                className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                {busy ? 'Updating…' : 'Complete Maintenance (Set Available)'}
              </button>
              {isHeadAdmin ? (
                <div className="flex items-center justify-end gap-2 border-t border-white/10 pt-4">
                  <button
                    type="button"
                    onClick={() => onEditRoom(room)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
                  >
                    <Pencil className="h-3 w-3" />
                    Edit room
                  </button>
                  {confirmAction === 'delete' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runAction(() => onDeleteRoom(room.id), true)}
                      className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-rose-500"
                    >
                      Confirm delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmAction('delete')}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}

          {isBooked ? (
            <div className="space-y-5">
              {activeBooking && !editingStay ? (
                <>
                  <div className="space-y-3 border-b border-white/10 pb-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-base font-semibold text-white">{activeBooking.guestName}</p>
                        <p className="text-xs text-slate-400">
                          {activeBooking.guestContact || 'No contact on file'} · {activeBooking.guestCount} guests
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingStay(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-white/10"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit stay
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <p className="text-slate-400">Check-in</p>
                        <p className="mt-0.5 font-mono font-medium text-white tabular-nums">
                          {formatShortDate(activeBooking.checkInDate)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">Check-out</p>
                        <p className="mt-0.5 font-mono font-medium text-white tabular-nums">
                          {formatShortDate(activeBooking.checkOutDate)} ({activeBooking.nights} nt)
                        </p>
                      </div>
                    </div>
                    {activeBooking.notes ? (
                      <p className="rounded-xl bg-white/[0.05] px-3 py-2 text-xs text-slate-300">
                        {activeBooking.notes}
                      </p>
                    ) : null}
                  </div>

                  <label
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                      activeBooking.seniorPwdDiscount
                        ? 'border-emerald-400/45 bg-emerald-500/15'
                        : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.07]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={Boolean(activeBooking.seniorPwdDiscount)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          void runAction(() => onToggleDiscount(activeBooking.id, checked));
                        }}
                        className="h-4 w-4 rounded border-white/25 bg-slate-900 accent-emerald-500"
                      />
                      <span>
                        <span className="block text-xs font-semibold text-white">
                          Senior Citizen / PWD Discount
                        </span>
                        <span className="block text-[11px] text-slate-400">
                          20% off room rate
                        </span>
                      </span>
                    </span>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        activeBooking.seniorPwdDiscount ? 'text-emerald-300' : 'text-slate-400'
                      }`}
                    >
                      -20%
                    </span>
                  </label>

                  <div className="space-y-2 border-b border-white/10 pb-4 text-sm">
                    <div className="flex justify-between text-slate-300">
                      <span>Room ({activeBooking.nights} nt)</span>
                      <span className="font-mono tabular-nums text-white">
                        {formatCurrency(activeBooking.ratePerNight * activeBooking.nights)}
                      </span>
                    </div>
                    {activeBooking.seniorPwdDiscount && (activeBooking.discountAmount ?? 0) > 0 ? (
                      <div className="flex justify-between text-emerald-300">
                        <span>Senior / PWD discount (20%)</span>
                        <span className="font-mono tabular-nums">
                          -{formatCurrency(activeBooking.discountAmount ?? 0)}
                        </span>
                      </div>
                    ) : null}
                    <div className="flex justify-between text-slate-300">
                      <span>Food charges</span>
                      <span className="font-mono tabular-nums text-white">{formatCurrency(activeBooking.foodTotal)}</span>
                    </div>
                    <div className="flex justify-between border-t border-white/10 pt-2 font-semibold text-white">
                      <span>Current folio</span>
                      <span className="font-mono tabular-nums text-emerald-300">
                        {formatCurrency(activeBooking.roomTotal + activeBooking.foodTotal)}
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-slate-200">
                        Room food orders ({roomFoodOrders.length})
                      </h3>
                      <button
                        type="button"
                        onClick={() => onChargeFoodToRoom(activeBooking)}
                        className="inline-flex items-center gap-1 rounded-lg border border-violet-400/35 bg-violet-500/20 px-2.5 py-1 text-xs font-medium text-violet-100 hover:bg-violet-500/30"
                      >
                        <ShoppingBag className="h-3 w-3" />
                        Charge food
                      </button>
                    </div>
                    {roomFoodOrders.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">No food charges yet.</p>
                    ) : (
                      <ul className="mt-2 divide-y divide-white/[0.06] rounded-xl border border-white/10 bg-white/[0.03]">
                        {roomFoodOrders.map((ord) => (
                          <li key={ord.id} className="flex justify-between px-3 py-2 text-xs">
                            <span className="text-slate-200">
                              <span className="font-mono font-semibold text-violet-300">{ord.quantity}×</span> {ord.foodItemName}
                            </span>
                            <span className="font-mono text-white tabular-nums">{formatCurrency(ord.totalAmount)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="space-y-2 pt-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(() => onCloseBooking(activeBooking.id, room.id, 'checked_out'), true)
                      }
                      className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                    >
                      {busy ? 'Checking out…' : 'Check Out & Release Room'}
                    </button>
                    {confirmAction === 'cancel' ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmAction(null)}
                          className="flex-1 rounded-xl border border-white/15 px-3 py-2 text-xs text-slate-200 hover:bg-white/10"
                        >
                          Keep
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            runAction(() => onCloseBooking(activeBooking.id, room.id, 'cancelled'), true)
                          }
                          className="flex-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500"
                        >
                          Confirm cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmAction('cancel')}
                        className="w-full rounded-xl border border-white/10 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/10"
                      >
                        Cancel reservation
                      </button>
                    )}
                  </div>
                </>
              ) : activeBooking && editingStay ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(async () => {
                      await onUpdateBooking(activeBooking.id, room.id, {
                        guestName,
                        guestContact,
                        checkInDate,
                        checkOutDate,
                        guestCount,
                        seniorPwdDiscount,
                        notes,
                      });
                      setEditingStay(false);
                    });
                  }}
                  className="space-y-4"
                >
                  <h3 className="text-sm font-semibold text-white">Edit active reservation</h3>
                  <input
                    required
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    className="glass-input w-full rounded-xl px-3 py-2 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={guestContact}
                      onChange={(e) => setGuestContact(e.target.value)}
                      placeholder="Contact"
                      className="glass-input w-full rounded-xl px-3 py-2 text-sm"
                    />
                    <input
                      type="number"
                      min={1}
                      max={room.capacity}
                      value={guestCount}
                      onChange={(e) => setGuestCount(Number(e.target.value))}
                      className="glass-input w-full rounded-xl px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      required
                      type="date"
                      value={checkInDate}
                      onChange={(e) => setCheckInDate(e.target.value)}
                      className="glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                    />
                    <input
                      required
                      type="date"
                      value={checkOutDate}
                      onChange={(e) => setCheckOutDate(e.target.value)}
                      className="glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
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
                      <span className="text-xs font-semibold text-white">
                        Senior Citizen / PWD (20%)
                      </span>
                    </span>
                    <span className="font-mono text-xs text-emerald-300 tabular-nums">
                      -{formatCurrency(draftPricing.discountAmount)}
                    </span>
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="glass-input w-full rounded-xl px-3 py-2 text-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingStay(false)}
                      className="flex-1 rounded-xl border border-white/15 px-4 py-2 text-sm text-slate-200 hover:bg-white/10"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="flex-1 rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500"
                    >
                      Save
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction(() => onMarkAvailable(room.id), true)}
                  className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
                >
                  Release Room (Set Available)
                </button>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
