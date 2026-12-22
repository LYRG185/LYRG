import React, { useEffect, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { formatCurrency } from '../lib/format';
import {
  BookingRecord,
  ChargeType,
  FoodItemRecord,
  FoodSaleInput,
} from '../types/models';
import { FoodThumbnail } from './FoodThumbnail';

interface SellFoodModalProps {
  open: boolean;
  preselectedItem: FoodItemRecord | null;
  preselectedBooking: BookingRecord | null;
  foodItems: FoodItemRecord[];
  activeBookings: BookingRecord[];
  onClose: () => void;
  onSell: (input: FoodSaleInput) => Promise<void>;
}

export function SellFoodModal({
  open,
  preselectedItem,
  preselectedBooking,
  foodItems,
  activeBookings,
  onClose,
  onSell,
}: SellFoodModalProps) {
  const inStockItems = foodItems.filter((i) => i.stock > 0);
  const [foodItemId, setFoodItemId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [chargeType, setChargeType] = useState<ChargeType>('counter');
  const [bookingId, setBookingId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const chosenItem = preselectedItem ?? inStockItems[0] ?? null;
    setFoodItemId(chosenItem?.id ?? '');
    setQuantity(1);
    if (preselectedBooking) {
      setChargeType('room');
      setBookingId(preselectedBooking.id);
    } else if (activeBookings.length > 0) {
      setChargeType('counter');
      setBookingId(activeBookings[0].id);
    } else {
      setChargeType('counter');
      setBookingId('');
    }
  }, [open, preselectedItem, preselectedBooking, activeBookings.length]);

  if (!open) return null;

  const selectedItem = foodItems.find((i) => i.id === foodItemId) ?? null;
  const maxQty = selectedItem ? Math.max(1, selectedItem.stock) : 1;
  const safeQty = Math.min(quantity, maxQty);
  const total = selectedItem ? safeQty * selectedItem.price : 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedItem) {
      setError('Choose an item in stock.');
      return;
    }
    if (chargeType === 'room' && !bookingId) {
      setError('Select an active booked room to charge.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSell({
        foodItemId: selectedItem.id,
        quantity: safeQty,
        chargeType,
        bookingId: chargeType === 'room' ? bookingId : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete sale.');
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
        aria-label="Record food sale"
        className="glass-panel-strong relative w-full max-w-md rounded-2xl p-6 shadow-2xl shadow-black/60"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">Record food sale</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Stock deducts automatically on confirmation.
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

        {inStockItems.length === 0 ? (
          <div className="mt-6 rounded-xl border border-white/10 bg-white/[0.04] p-6 text-center">
            <p className="text-sm font-medium text-white">All food items are out of stock</p>
            <p className="mt-1 text-xs text-slate-400">Restock an item in the sidebar before recording a sale.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {selectedItem ? (
              <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3">
                <FoodThumbnail
                  src={selectedItem.imageUrl}
                  alt={selectedItem.name}
                  category={selectedItem.category}
                  className="h-12 w-12"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">
                    {selectedItem.name}
                  </p>
                  <p className="text-xs text-slate-400 tabular-nums">
                    {formatCurrency(selectedItem.price)} / {selectedItem.unit} · {selectedItem.stock} in stock
                  </p>
                </div>
              </div>
            ) : null}

            {!preselectedItem ? (
              <div>
                <label className="block text-xs font-medium text-slate-300">Menu item</label>
                <select
                  value={foodItemId}
                  onChange={(e) => {
                    setFoodItemId(e.target.value);
                    setQuantity(1);
                  }}
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm text-white"
                >
                  {inStockItems.map((i) => (
                    <option key={i.id} value={i.id} className="bg-slate-900">
                      {i.name} — {formatCurrency(i.price)} ({i.stock} left)
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">Quantity</label>
              <div className="inline-flex items-center rounded-xl border border-white/15 bg-white/[0.05]">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="flex h-9 w-9 items-center justify-center text-slate-200 hover:bg-white/10"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="min-w-[2.5rem] text-center font-mono text-sm font-semibold text-white tabular-nums">
                  {safeQty}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                  className="flex h-9 w-9 items-center justify-center text-slate-200 hover:bg-white/10"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Charge destination</label>
              <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1">
                <button
                  type="button"
                  onClick={() => setChargeType('counter')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    chargeType === 'counter'
                      ? 'bg-violet-500/30 text-white border border-violet-400/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Walk-in / Counter
                </button>
                <button
                  type="button"
                  disabled={activeBookings.length === 0}
                  onClick={() => {
                    setChargeType('room');
                    if (!bookingId && activeBookings[0]) setBookingId(activeBookings[0].id);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                    chargeType === 'room'
                      ? 'bg-violet-500/30 text-white border border-violet-400/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Charge to room
                </button>
              </div>
            </div>

            {chargeType === 'room' ? (
              <div>
                <label className="block text-xs font-medium text-slate-300">Booked room</label>
                <select
                  required
                  value={bookingId}
                  onChange={(e) => setBookingId(e.target.value)}
                  className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm text-white"
                >
                  {activeBookings.map((b) => (
                    <option key={b.id} value={b.id} className="bg-slate-900">
                      Room {b.roomNumber} — {b.guestName}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm">
              <span className="text-slate-300">Total charge</span>
              <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                {formatCurrency(total)}
              </span>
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
                {busy ? 'Recording…' : 'Confirm Sale'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
