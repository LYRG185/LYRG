import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  normalizeRoomType,
  ROOM_TYPES,
  RoomFormInput,
  RoomRecord,
  RoomType,
} from '../types/models';

interface RoomFormModalProps {
  open: boolean;
  editingRoom: RoomRecord | null;
  isHeadAdmin: boolean;
  onClose: () => void;
  onSubmit: (input: RoomFormInput, existingId?: string) => Promise<void>;
}

export function RoomFormModal({
  open,
  editingRoom,
  isHeadAdmin,
  onClose,
  onSubmit,
}: RoomFormModalProps) {
  const [roomNumber, setRoomNumber] = useState('');
  const [floor, setFloor] = useState(1);
  const [roomType, setRoomType] = useState<RoomType>('Standard');
  const [ratePerNight, setRatePerNight] = useState(120);
  const [capacity, setCapacity] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingRoom) {
      setRoomNumber(editingRoom.roomNumber);
      setFloor(editingRoom.floor);
      setRoomType(normalizeRoomType(editingRoom.roomType));
      setRatePerNight(editingRoom.ratePerNight);
      setCapacity(editingRoom.capacity);
    } else {
      setRoomNumber('');
      setFloor(1);
      setRoomType('Standard');
      setRatePerNight(120);
      setCapacity(2);
    }
  }, [open, editingRoom]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isHeadAdmin) {
      setError('Only the Head Admin can change room details or prices.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const cleanedNum = roomNumber.trim();
      await onSubmit(
        {
          roomNumber: cleanedNum,
          name: `${roomType} ${cleanedNum}`,
          floor,
          roomType,
          ratePerNight,
          capacity,
          maintenanceNote: editingRoom?.maintenanceNote ?? '',
        },
        editingRoom?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save room.');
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
        aria-label={editingRoom ? 'Edit room' : 'Add room'}
        className="glass-panel-strong relative w-full max-w-md rounded-2xl p-6 shadow-2xl shadow-black/60"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">
            {editingRoom ? `Edit Room ${editingRoom.roomNumber}` : 'Add new room'}
          </h2>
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

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300">Room no.</label>
              <input
                required
                type="text"
                maxLength={16}
                value={roomNumber}
                onChange={(e) => setRoomNumber(e.target.value)}
                placeholder="301"
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Room type</label>
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value as RoomType)}
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm text-white"
              >
                {ROOM_TYPES.map((t) => (
                  <option key={t} value={t} className="bg-slate-900">
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300">Floor</label>
              <input
                type="number"
                min={1}
                max={50}
                value={floor}
                onChange={(e) => setFloor(Number(e.target.value))}
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Max guests</label>
              <input
                type="number"
                min={1}
                max={20}
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value))}
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-slate-300">Rate / night ($)</label>
              <span className="text-[11px] text-violet-300">Head Admin only</span>
            </div>
            <input
              type="number"
              step="0.01"
              min={0}
              max={1000000}
              disabled={!isHeadAdmin}
              value={ratePerNight}
              onChange={(e) => setRatePerNight(Number(e.target.value))}
              className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-sm tabular-nums disabled:opacity-50"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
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
              {busy ? 'Saving…' : editingRoom ? 'Save Room' : 'Add Room'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
