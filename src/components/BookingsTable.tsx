import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  LogOut,
  MoreHorizontal,
  Plus,
  Search,
} from 'lucide-react';
import {
  formatCurrency,
  formatShortDate,
  initials,
  shortBookingCode,
} from '../lib/format';
import {
  BookingRecord,
  BookingStatus,
  ROOM_TYPES,
  RoomRecord,
  RoomType,
} from '../types/models';

interface BookingsTableProps {
  bookings: BookingRecord[];
  rooms: RoomRecord[];
  globalSearch: string;
  selectedBookingId: string | null;
  onSelectBooking: (booking: BookingRecord) => void;
  onApproveBooking: (booking: BookingRecord) => Promise<void>;
  onCheckOutBooking: (booking: BookingRecord) => Promise<void>;
  onCancelBooking: (booking: BookingRecord) => Promise<void>;
  onOpenRoomById: (roomId: string) => void;
  onAddBooking: () => void;
}

const PAGE_SIZE = 6;

const STATUS_BADGE: Record<BookingStatus, { label: string; cls: string }> = {
  pending: {
    label: 'Pending',
    cls: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
  },
  active: {
    label: 'Confirmed',
    cls: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200',
  },
  checked_out: {
    label: 'Completed',
    cls: 'border-sky-400/35 bg-sky-500/15 text-sky-200',
  },
  cancelled: {
    label: 'Cancelled',
    cls: 'border-rose-400/35 bg-rose-500/15 text-rose-200',
  },
};

export function BookingsTable({
  bookings,
  rooms,
  globalSearch,
  selectedBookingId,
  onSelectBooking,
  onApproveBooking,
  onCheckOutBooking,
  onCancelBooking,
  onOpenRoomById,
  onAddBooking,
}: BookingsTableProps) {
  const [localSearch, setLocalSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | BookingStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | RoomType>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const roomById = useMemo(() => {
    const map = new Map<string, RoomRecord>();
    for (const r of rooms) map.set(r.id, r);
    return map;
  }, [rooms]);

  const filtered = useMemo(() => {
    const q = (localSearch || globalSearch).trim().toLowerCase();
    return bookings
      .filter((b) => {
        if (statusFilter !== 'all' && b.status !== statusFilter) return false;
        const room = roomById.get(b.roomId);
        if (typeFilter !== 'all' && room?.roomType !== typeFilter) return false;
        if (dateFilter && b.checkInDate > dateFilter) return false;
        if (dateFilter && b.checkOutDate < dateFilter) return false;
        if (!q) return true;
        return (
          b.guestName.toLowerCase().includes(q) ||
          b.roomNumber.toLowerCase().includes(q) ||
          shortBookingCode(b.id).toLowerCase().includes(q) ||
          (room?.name.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        const order: Record<BookingStatus, number> = {
          pending: 0,
          active: 1,
          checked_out: 2,
          cancelled: 3,
        };
        if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
        return (b.checkInDate || '').localeCompare(a.checkInDate || '');
      });
  }, [bookings, localSearch, globalSearch, statusFilter, typeFilter, dateFilter, roomById]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  async function runBusy(id: string, fn: () => Promise<void>) {
    setBusyId(id);
    setOpenMenuId(null);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Inline filter toolbar */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => {
                setLocalSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Filter table…"
              className="glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | BookingStatus);
              setPage(1);
            }}
            aria-label="Filter by status"
            className="glass-input rounded-xl px-3 py-2 text-xs font-medium text-slate-100"
          >
            <option value="all" className="bg-slate-900">Status: All</option>
            <option value="pending" className="bg-slate-900">Status: Pending</option>
            <option value="active" className="bg-slate-900">Status: Confirmed</option>
            <option value="checked_out" className="bg-slate-900">Status: Completed</option>
            <option value="cancelled" className="bg-slate-900">Status: Cancelled</option>
          </select>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by stay date"
            className="glass-input rounded-xl px-3 py-1.5 font-mono text-xs text-slate-100"
          />

          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as 'all' | RoomType);
              setPage(1);
            }}
            aria-label="Filter by room tier"
            className="glass-input rounded-xl px-3 py-2 text-xs font-medium text-slate-100"
          >
            <option value="all" className="bg-slate-900">Service: All Tiers</option>
            {ROOM_TYPES.map((t) => (
              <option key={t} value={t} className="bg-slate-900">
                Service: {t}
              </option>
            ))}
          </select>

          {dateFilter ? (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="text-xs text-slate-400 hover:text-white underline"
            >
              Clear date
            </button>
          ) : null}
        </div>

        <button
          type="button"
          onClick={onAddBooking}
          className="btn-glow-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-95 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Booking
        </button>
      </div>

      {/* Frosted glass bookings table */}
      <div className="glass-panel overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-white">
            Bookings Table
          </h2>
          <span className="text-xs text-slate-400 tabular-nums">
            {filtered.length} records
          </span>
        </div>

        {pageItems.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-200">No bookings match your filters</p>
            <p className="mt-1 text-xs text-slate-400">
              Add a reservation using the purple button above or clear your filters.
            </p>
          </div>
        ) : (
          <div className="thin-scroll overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.03] text-xs font-medium text-slate-400">
                  <th className="px-5 py-3">Booking ID</th>
                  <th className="px-4 py-3">Guest</th>
                  <th className="px-4 py-3">Room / Tier</th>
                  <th className="px-4 py-3">Date Range</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {pageItems.map((b) => {
                  const room = roomById.get(b.roomId);
                  const badge = STATUS_BADGE[b.status];
                  const isSelected = selectedBookingId === b.id;
                  const total = b.roomTotal + b.foodTotal;
                  const isBusy = busyId === b.id;

                  return (
                    <tr
                      key={b.id}
                      onClick={() => onSelectBooking(b)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-violet-500/15'
                          : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <td className="px-5 py-3.5 font-mono text-xs font-medium text-indigo-200 tabular-nums whitespace-nowrap">
                        {shortBookingCode(b.id)}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-gradient-to-br from-violet-500/30 to-cyan-500/20 text-[11px] font-semibold text-white">
                            {initials(b.guestName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-white">
                              {b.guestName}
                            </p>
                            <p className="truncate text-xs text-slate-400">
                              {b.guestContact || `${b.guestCount} guests`}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <p className="font-medium text-slate-100">
                          Room {b.roomNumber} · {room?.roomType ?? 'Standard'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-300 tabular-nums whitespace-nowrap">
                        {formatShortDate(b.checkInDate)} – {formatShortDate(b.checkOutDate)}
                        <span className="ml-1.5 text-slate-500">({b.nights} nt)</span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-white tabular-nums whitespace-nowrap">
                        <div>{formatCurrency(total)}</div>
                        {b.seniorPwdDiscount ? (
                          <div className="text-[10px] font-medium text-emerald-300">
                            SC/PWD -20%
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td
                        className="relative px-5 py-3.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {b.status === 'pending' ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => runBusy(b.id, () => onApproveBooking(b))}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:opacity-50"
                            >
                              <Check className="h-3 w-3" />
                              Approve
                            </button>
                          ) : b.status === 'active' ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => runBusy(b.id, () => onCheckOutBooking(b))}
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 py-1 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500/25 disabled:opacity-50"
                            >
                              <LogOut className="h-3 w-3" />
                              Check out
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => onSelectBooking(b)}
                            className="rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
                          >
                            View
                          </button>

                          <button
                            type="button"
                            aria-label="More booking actions"
                            onClick={() => setOpenMenuId(openMenuId === b.id ? null : b.id)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/10"
                          >
                            <MoreHorizontal className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {openMenuId === b.id ? (
                          <div className="glass-panel-strong absolute right-5 top-12 z-20 w-36 rounded-xl p-1 text-left shadow-xl">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                onOpenRoomById(b.roomId);
                              }}
                              className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-white/10"
                            >
                              Open Room {b.roomNumber}
                            </button>
                            {b.status === 'pending' || b.status === 'active' ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => runBusy(b.id, () => onCancelBooking(b))}
                                className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-rose-300 hover:bg-rose-500/15"
                              >
                                Cancel booking
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination footer */}
        <div className="flex items-center justify-between border-t border-white/10 px-5 py-3 text-xs text-slate-400">
          <span className="tabular-nums">
            Showing {filtered.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–
            {Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10 disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 font-mono text-slate-200 tabular-nums">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10 disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
