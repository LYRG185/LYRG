import React, { useMemo, useState } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  BedDouble,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Percent,
  ReceiptText,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import { formatCurrency, formatShortDate, todayIso } from '../lib/format';
import { BookingRecord, FoodOrderRecord, RoomRecord } from '../types/models';
import { KpiCard } from './KpiCard';

interface ChargesCalendarViewProps {
  bookings: BookingRecord[];
  rooms: RoomRecord[];
  foodOrders: FoodOrderRecord[];
  onSelectBooking?: (booking: BookingRecord) => void;
  onOpenRoom?: (roomId: string) => void;
}

type PresetKey = 'today' | 'week' | 'month' | 'all' | 'custom';
type ChargeMode = 'overlap' | 'full';

function timestampToIso(ts: Timestamp | null): string {
  if (!ts) return '';
  const d = ts.toDate();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isoToDayIndex(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return 0;
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

function toIsoDate(year: number, monthZero: number, day: number): string {
  return `${year}-${String(monthZero + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function monthBounds(year: number, monthZero: number): { start: string; end: string } {
  const lastDay = new Date(year, monthZero + 1, 0).getDate();
  return {
    start: toIsoDate(year, monthZero, 1),
    end: toIsoDate(year, monthZero, lastDay),
  };
}

function addDays(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + delta);
  return toIsoDate(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

function formatLongDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatOrderTime(ts: Timestamp | null): string {
  if (!ts) return '—';
  return ts.toDate().toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function ChargesCalendarView({
  bookings,
  rooms,
  foodOrders,
  onSelectBooking,
  onOpenRoom,
}: ChargesCalendarViewProps) {
  const today = useMemo(() => todayIso(), []);
  const [todayYear, todayMonthZero] = useMemo(() => {
    const [y, m] = today.split('-').map(Number);
    return [y, (m || 1) - 1];
  }, [today]);

  const defaultMonth = useMemo(
    () => monthBounds(todayYear, todayMonthZero),
    [todayYear, todayMonthZero]
  );

  const [preset, setPreset] = useState<PresetKey>('month');
  const [startDate, setStartDate] = useState<string>(defaultMonth.start);
  const [endDate, setEndDate] = useState<string>(defaultMonth.end);
  const [chargeMode, setChargeMode] = useState<ChargeMode>('overlap');
  const [calendarYear, setCalendarYear] = useState<number>(todayYear);
  const [calendarMonth, setCalendarMonth] = useState<number>(todayMonthZero);
  const [rangeAnchor, setRangeAnchor] = useState<string | null>(null);

  const roomById = useMemo(() => {
    const map = new Map<string, RoomRecord>();
    for (const r of rooms) map.set(r.id, r);
    return map;
  }, [rooms]);

  const activeOrValidBookings = useMemo(
    () => bookings.filter((b) => b.status !== 'cancelled'),
    [bookings]
  );

  const isAllDates = preset === 'all';
  const effectiveStart = startDate <= endDate ? startDate : endDate;
  const effectiveEnd = startDate <= endDate ? endDate : startDate;

  function applyPreset(next: PresetKey) {
    setPreset(next);
    setRangeAnchor(null);
    if (next === 'today') {
      setStartDate(today);
      setEndDate(today);
      setCalendarYear(todayYear);
      setCalendarMonth(todayMonthZero);
    } else if (next === 'week') {
      setStartDate(addDays(today, -6));
      setEndDate(today);
      setCalendarYear(todayYear);
      setCalendarMonth(todayMonthZero);
    } else if (next === 'month') {
      const b = monthBounds(todayYear, todayMonthZero);
      setStartDate(b.start);
      setEndDate(b.end);
      setCalendarYear(todayYear);
      setCalendarMonth(todayMonthZero);
    }
  }

  function shiftMonth(delta: number) {
    const next = new Date(calendarYear, calendarMonth + delta, 1);
    const y = next.getFullYear();
    const m = next.getMonth();
    setCalendarYear(y);
    setCalendarMonth(m);
    if (preset === 'month') {
      const b = monthBounds(y, m);
      setStartDate(b.start);
      setEndDate(b.end);
    }
  }

  function handleDayClick(iso: string) {
    setPreset('custom');
    if (!rangeAnchor) {
      setRangeAnchor(iso);
      setStartDate(iso);
      setEndDate(iso);
    } else if (rangeAnchor === iso) {
      setRangeAnchor(null);
      setStartDate(iso);
      setEndDate(iso);
    } else {
      const s = rangeAnchor < iso ? rangeAnchor : iso;
      const e = rangeAnchor < iso ? iso : rangeAnchor;
      setStartDate(s);
      setEndDate(e);
      setRangeAnchor(null);
    }
  }

  // Per-booking coverage math
  const coverage = useMemo(() => {
    const covStartIdx = isoToDayIndex(effectiveStart);
    const covEndExclIdx = isoToDayIndex(effectiveEnd) + 1;

    const ordersInRange = isAllDates
      ? foodOrders
      : foodOrders.filter((o) => {
          const d = timestampToIso(o.createdAt);
          return d !== '' && d >= effectiveStart && d <= effectiveEnd;
        });

    const ordersByBookingAll = new Map<string, FoodOrderRecord[]>();
    const ordersByBookingInRange = new Map<string, FoodOrderRecord[]>();
    for (const o of foodOrders) {
      if (o.bookingId) {
        const arr = ordersByBookingAll.get(o.bookingId) ?? [];
        arr.push(o);
        ordersByBookingAll.set(o.bookingId, arr);
      }
    }
    for (const o of ordersInRange) {
      if (o.bookingId) {
        const arr = ordersByBookingInRange.get(o.bookingId) ?? [];
        arr.push(o);
        ordersByBookingInRange.set(o.bookingId, arr);
      }
    }

    const bookingRows = activeOrValidBookings
      .map((b) => {
        const totalNights = Math.max(1, b.nights || 1);
        const bStartIdx = isoToDayIndex(b.checkInDate);
        const bEndExclIdx = Math.max(bStartIdx + 1, isoToDayIndex(b.checkOutDate));
        const grossFull = Math.round((b.roomTotal + (b.discountAmount ?? 0)) * 100) / 100;
        const discountFull = Math.round((b.discountAmount ?? 0) * 100) / 100;

        let coveredNights = totalNights;
        let included = true;

        if (!isAllDates) {
          const overlapNights = Math.max(
            0,
            Math.min(bEndExclIdx, covEndExclIdx) - Math.max(bStartIdx, covStartIdx)
          );
          if (chargeMode === 'overlap') {
            included = overlapNights > 0;
            coveredNights = overlapNights;
          } else {
            // Full stay mode includes any booking overlapping [effectiveStart, effectiveEnd]
            included = b.checkInDate <= effectiveEnd && b.checkOutDate >= effectiveStart;
            coveredNights = totalNights;
          }
        }

        if (!included) return null;

        const ratio =
          isAllDates || chargeMode === 'full' ? 1 : Math.min(1, coveredNights / totalNights);
        const roomGross = Math.round(grossFull * ratio * 100) / 100;
        const roomDiscount = Math.round(discountFull * ratio * 100) / 100;
        const roomNet = Math.round(b.roomTotal * ratio * 100) / 100;

        const linkedOrders =
          isAllDates || chargeMode === 'full'
            ? ordersByBookingAll.get(b.id) ?? []
            : ordersByBookingInRange.get(b.id) ?? [];

        const snacksTotal = Math.round(linkedOrders.reduce((s, o) => s + o.totalAmount, 0) * 100) / 100;
        const snacksQty = linkedOrders.reduce((s, o) => s + o.quantity, 0);

        return {
          booking: b,
          room: roomById.get(b.roomId),
          coveredNights,
          totalNights,
          isProrated: !isAllDates && chargeMode === 'overlap' && coveredNights < totalNights,
          roomGross,
          roomDiscount,
          roomNet,
          snacksTotal,
          snacksQty,
          snackOrders: linkedOrders,
          combinedTotal: Math.round((roomNet + snacksTotal) * 100) / 100,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort((a, b) => b.combinedTotal - a.combinedTotal);

    const counterOrders = ordersInRange.filter((o) => o.chargeType === 'counter' || !o.bookingId);

    const totalRoomGross = Math.round(bookingRows.reduce((s, r) => s + r.roomGross, 0) * 100) / 100;
    const totalDiscounts = Math.round(bookingRows.reduce((s, r) => s + r.roomDiscount, 0) * 100) / 100;
    const totalRoomNet = Math.round(bookingRows.reduce((s, r) => s + r.roomNet, 0) * 100) / 100;
    const totalRoomSnacks = Math.round(bookingRows.reduce((s, r) => s + r.snacksTotal, 0) * 100) / 100;
    const totalCounterSnacks = Math.round(counterOrders.reduce((s, o) => s + o.totalAmount, 0) * 100) / 100;
    const totalSnacksAll = Math.round((totalRoomSnacks + totalCounterSnacks) * 100) / 100;
    const grandTotal = Math.round((totalRoomNet + totalSnacksAll) * 100) / 100;

    return {
      bookingRows,
      counterOrders,
      totalRoomGross,
      totalDiscounts,
      totalRoomNet,
      totalRoomSnacks,
      totalCounterSnacks,
      totalSnacksAll,
      grandTotal,
    };
  }, [activeOrValidBookings, foodOrders, roomById, isAllDates, effectiveStart, effectiveEnd, chargeMode]);

  // Daily aggregates for calendar cells of the currently visible month
  const calendarDays = useMemo(() => {
    const firstWeekday = new Date(calendarYear, calendarMonth, 1).getDay();
    const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
    const cells: Array<{
      iso: string | null;
      day: number;
      staysCount: number;
      roomDaily: number;
      snackDaily: number;
      snackOrdersCount: number;
    }> = [];

    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push({
        iso: null,
        day: 0,
        staysCount: 0,
        roomDaily: 0,
        snackDaily: 0,
        snackOrdersCount: 0,
      });
    }

    const snackByDay = new Map<string, { total: number; count: number }>();
    for (const o of foodOrders) {
      const iso = timestampToIso(o.createdAt);
      if (!iso) continue;
      const prev = snackByDay.get(iso) ?? { total: 0, count: 0 };
      prev.total += o.totalAmount;
      prev.count += 1;
      snackByDay.set(iso, prev);
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = toIsoDate(calendarYear, calendarMonth, day);
      const dayIdx = isoToDayIndex(iso);
      let staysCount = 0;
      let roomDaily = 0;

      for (const b of activeOrValidBookings) {
        const bStart = isoToDayIndex(b.checkInDate);
        const bEndExcl = Math.max(bStart + 1, isoToDayIndex(b.checkOutDate));
        if (dayIdx >= bStart && dayIdx < bEndExcl) {
          staysCount += 1;
          roomDaily += b.roomTotal / Math.max(1, b.nights || 1);
        }
      }

      const snacks = snackByDay.get(iso);
      cells.push({
        iso,
        day,
        staysCount,
        roomDaily: Math.round(roomDaily * 100) / 100,
        snackDaily: Math.round((snacks?.total ?? 0) * 100) / 100,
        snackOrdersCount: snacks?.count ?? 0,
      });
    }

    return cells;
  }, [calendarYear, calendarMonth, activeOrValidBookings, foodOrders]);

  const monthLabel = new Date(calendarYear, calendarMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const coverageLabel = isAllDates
    ? 'All dates'
    : effectiveStart === effectiveEnd
    ? formatLongDate(effectiveStart)
    : `${formatShortDate(effectiveStart)} – ${formatLongDate(effectiveEnd)}`;

  return (
    <div className="space-y-6">
      {/* Coverage Filter Toolbar */}
      <div className="glass-panel flex flex-col gap-3 rounded-2xl p-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center rounded-xl border border-white/10 bg-white/[0.04] p-0.5">
            {(
              [
                ['today', 'Today'],
                ['week', 'Last 7 days'],
                ['month', 'This month'],
                ['all', 'All dates'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  preset === key
                    ? 'border border-violet-400/40 bg-violet-500/30 text-white'
                    : 'border border-transparent text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-slate-400">
              <span>From</span>
              <input
                type="date"
                value={effectiveStart}
                onChange={(e) => {
                  if (!e.target.value) return;
                  setPreset('custom');
                  setRangeAnchor(null);
                  setStartDate(e.target.value);
                  const [y, m] = e.target.value.split('-').map(Number);
                  if (y && m) {
                    setCalendarYear(y);
                    setCalendarMonth(m - 1);
                  }
                }}
                aria-label="Coverage start date"
                className="glass-input rounded-xl px-2.5 py-1.5 font-mono text-xs"
              />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-400">
              <span>To</span>
              <input
                type="date"
                value={effectiveEnd}
                onChange={(e) => {
                  if (!e.target.value) return;
                  setPreset('custom');
                  setRangeAnchor(null);
                  setEndDate(e.target.value);
                }}
                aria-label="Coverage end date"
                className="glass-input rounded-xl px-2.5 py-1.5 font-mono text-xs"
              />
            </label>
          </div>
        </div>

        <div className="inline-flex self-start rounded-xl border border-white/10 bg-white/[0.04] p-0.5 xl:self-auto">
          <button
            type="button"
            onClick={() => setChargeMode('overlap')}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              chargeMode === 'overlap'
                ? 'border border-sky-400/35 bg-sky-500/20 text-sky-200'
                : 'border border-transparent text-slate-400 hover:text-white'
            }`}
          >
            By Covered Nights
          </button>
          <button
            type="button"
            onClick={() => setChargeMode('full')}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              chargeMode === 'full'
                ? 'border border-sky-400/35 bg-sky-500/20 text-sky-200'
                : 'border border-transparent text-slate-400 hover:text-white'
            }`}
          >
            Full Stay Total
          </button>
        </div>
      </div>

      {/* 4 Summary Charge KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Room Rate Charges"
          value={formatCurrency(coverage.totalRoomNet)}
          sublabel={`${coverage.bookingRows.length} stay${coverage.bookingRows.length === 1 ? '' : 's'} covered`}
          icon={BedDouble}
          cornerIcon={CalendarDays}
          accent="blue"
          sparkline={[40, 58, 52, 74, 68, Math.max(40, Math.round(coverage.totalRoomNet / 10))]}
        />
        <KpiCard
          label="Snacks & Drinks Bought"
          value={formatCurrency(coverage.totalSnacksAll)}
          sublabel={`Room ${formatCurrency(coverage.totalRoomSnacks)} · Counter ${formatCurrency(coverage.totalCounterSnacks)}`}
          icon={ShoppingBag}
          cornerIcon={TrendingUp}
          accent="amber"
          sparkline={[12, 18, 15, 22, 20, Math.max(12, Math.round(coverage.totalSnacksAll / 4))]}
        />
        <KpiCard
          label="SC / PWD Discounts (20%)"
          value={formatCurrency(coverage.totalDiscounts)}
          sublabel="Applied to room rates"
          icon={Percent}
          accent="emerald"
          sparkline={[4, 6, 5, 9, 8, Math.max(4, Math.round(coverage.totalDiscounts / 4))]}
        />
        <KpiCard
          label="Total Charge"
          value={formatCurrency(coverage.grandTotal)}
          sublabel={coverageLabel}
          icon={ReceiptText}
          cornerIcon={TrendingUp}
          accent="purple"
          sparkline={[52, 70, 66, 94, 86, Math.max(52, Math.round(coverage.grandTotal / 10))]}
        />
      </div>

      {/* Interactive Coverage Calendar + Total Charge Receipt */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="glass-panel rounded-2xl p-4 sm:p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">Coverage Calendar</h2>
              <p className="text-[11px] text-slate-400">
                Click a day to inspect, or click two days to select a range.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[128px] text-center text-xs font-semibold text-white">
                {monthLabel}
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-slate-400">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-1">
                {day}
              </div>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-1.5">
            {calendarDays.map((cell, idx) => {
              if (!cell.iso) {
                return <div key={`empty-${idx}`} className="h-14 sm:h-16" aria-hidden="true" />;
              }
              const isToday = cell.iso === today;
              const isInRange =
                !isAllDates && cell.iso >= effectiveStart && cell.iso <= effectiveEnd;
              const isEndpoint =
                !isAllDates && (cell.iso === effectiveStart || cell.iso === effectiveEnd);
              const isAnchor = rangeAnchor === cell.iso;
              const dayTotal = Math.round((cell.roomDaily + cell.snackDaily) * 100) / 100;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => handleDayClick(cell.iso!)}
                  className={`flex h-14 flex-col items-start justify-between rounded-xl border p-1.5 text-left transition-colors sm:h-16 sm:p-2 ${
                    isEndpoint || isAnchor
                      ? 'border-violet-400 bg-violet-500/30 text-white'
                      : isInRange
                      ? 'border-violet-400/30 bg-violet-500/12 text-slate-100'
                      : 'border-white/10 bg-white/[0.03] text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span
                      className={`font-mono text-[11px] font-semibold tabular-nums ${
                        isToday ? 'text-cyan-300 underline underline-offset-2' : ''
                      }`}
                    >
                      {cell.day}
                    </span>
                    <div className="flex items-center gap-0.5">
                      {cell.staysCount > 0 ? (
                        <span
                          title={`${cell.staysCount} room stay(s)`}
                          className="h-1.5 w-1.5 rounded-full bg-rose-400"
                        />
                      ) : null}
                      {cell.snackOrdersCount > 0 ? (
                        <span
                          title={`${cell.snackOrdersCount} snack/drink order(s)`}
                          className="h-1.5 w-1.5 rounded-full bg-amber-400"
                        />
                      ) : null}
                    </div>
                  </div>
                  {dayTotal > 0 ? (
                    <span className="max-w-full truncate font-mono text-[10px] font-medium text-emerald-300 tabular-nums">
                      ${dayTotal >= 1000 ? `${(dayTotal / 1000).toFixed(1)}k` : Math.round(dayTotal)}
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500">—</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-white/10 pt-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-rose-400" />
              Room stay
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              Snacks &amp; drinks sale
            </span>
            {rangeAnchor ? (
              <span className="font-medium text-violet-300">
                Select end date to complete range
              </span>
            ) : null}
          </div>
        </div>

        {/* Receipt Summary Card */}
        <div className="glass-panel flex flex-col justify-between rounded-2xl p-5 lg:col-span-5">
          <div>
            <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3.5">
              <div>
                <h2 className="text-sm font-semibold text-white">Total Charge Summary</h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Coverage: <span className="font-medium text-slate-200">{coverageLabel}</span>
                </p>
              </div>
              <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-medium text-violet-200 whitespace-nowrap">
                {chargeMode === 'overlap' && !isAllDates ? 'Prorated' : 'Full stay'}
              </span>
            </div>

            <dl className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Room rates (before discount)</dt>
                <dd className="font-mono font-medium text-slate-200 tabular-nums">
                  {formatCurrency(coverage.totalRoomGross)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Senior Citizen / PWD (20%)</dt>
                <dd className="font-mono font-medium text-emerald-300 tabular-nums">
                  -{formatCurrency(coverage.totalDiscounts)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                <dt className="font-medium text-slate-200">Net room charges</dt>
                <dd className="font-mono font-semibold text-white tabular-nums">
                  {formatCurrency(coverage.totalRoomNet)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Snacks &amp; drinks (charged to rooms)</dt>
                <dd className="font-mono font-medium text-amber-200 tabular-nums">
                  {formatCurrency(coverage.totalRoomSnacks)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Snacks &amp; drinks (counter / walk-in)</dt>
                <dd className="font-mono font-medium text-amber-200 tabular-nums">
                  {formatCurrency(coverage.totalCounterSnacks)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-6 space-y-3 border-t border-white/15 pt-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-semibold text-white">Grand Total Charge</span>
              <span className="font-mono text-2xl font-bold text-white tabular-nums">
                {formatCurrency(coverage.grandTotal)}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyPreset('month')}
                className="rounded-xl border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
              >
                Reset to this month
              </button>
              <button
                type="button"
                onClick={() => applyPreset('all')}
                className="rounded-xl border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
              >
                Show all dates
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Itemized Room Rate + Snacks Bought Table */}
      <div className="glass-panel overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-white">
            Room Rate &amp; Snacks Breakdown ({coverage.bookingRows.length})
          </h2>
          <span className="text-xs text-slate-400">{coverageLabel}</span>
        </div>

        {coverage.bookingRows.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-400">
            No room stays fall within this date coverage. Try another date range or select All dates.
          </div>
        ) : (
          <div className="thin-scroll overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.03] text-xs font-medium text-slate-400">
                  <th className="px-5 py-3">Guest</th>
                  <th className="px-4 py-3">Room</th>
                  <th className="px-4 py-3">Stay &amp; Nights</th>
                  <th className="px-4 py-3 text-right">Room Charge</th>
                  <th className="px-4 py-3 text-right">Snacks Bought</th>
                  <th className="px-5 py-3 text-right">Total Charge</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {coverage.bookingRows.map((row) => (
                  <tr
                    key={row.booking.id}
                    onClick={() => onSelectBooking?.(row.booking)}
                    className={`transition-colors ${
                      onSelectBooking ? 'cursor-pointer hover:bg-white/[0.04]' : ''
                    }`}
                  >
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-white">{row.booking.guestName}</p>
                      <p className="text-[11px] text-slate-400 capitalize">
                        {row.booking.status === 'checked_out' ? 'Completed' : row.booking.status}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenRoom?.(row.booking.roomId);
                        }}
                        className="font-medium text-indigo-200 hover:underline"
                      >
                        Room {row.booking.roomNumber} · {row.room?.roomType ?? 'Standard'}
                      </button>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-300 tabular-nums whitespace-nowrap">
                      <div>
                        {formatShortDate(row.booking.checkInDate)} – {formatShortDate(row.booking.checkOutDate)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {row.isProrated
                          ? `${row.coveredNights} of ${row.totalNights} nt covered`
                          : `${row.totalNights} nt`}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <div className="font-medium text-white">{formatCurrency(row.roomNet)}</div>
                      {row.booking.seniorPwdDiscount ? (
                        <div className="text-[10px] font-medium text-emerald-300">
                          SC/PWD -20% (-{formatCurrency(row.roomDiscount)})
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <div className="font-medium text-amber-200">
                        {formatCurrency(row.snacksTotal)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {row.snacksQty > 0 ? `${row.snacksQty} item${row.snacksQty === 1 ? '' : 's'}` : 'None'}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-emerald-300 tabular-nums whitespace-nowrap">
                      {formatCurrency(row.combinedTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-white/15 bg-white/[0.03] font-mono text-xs font-semibold">
                  <td colSpan={3} className="px-5 py-3 font-sans text-slate-300">
                    Room stays subtotal
                  </td>
                  <td className="px-4 py-3 text-right text-white tabular-nums">
                    {formatCurrency(coverage.totalRoomNet)}
                  </td>
                  <td className="px-4 py-3 text-right text-amber-200 tabular-nums">
                    {formatCurrency(coverage.totalRoomSnacks)}
                  </td>
                  <td className="px-5 py-3 text-right text-emerald-300 tabular-nums">
                    {formatCurrency(coverage.totalRoomNet + coverage.totalRoomSnacks)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Walk-in / Counter Snacks & Drinks in Coverage */}
      <div className="glass-panel overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-white">
            Counter / Walk-in Snacks &amp; Drinks ({coverage.counterOrders.length})
          </h2>
          <span className="font-mono text-xs font-semibold text-amber-200 tabular-nums">
            {formatCurrency(coverage.totalCounterSnacks)}
          </span>
        </div>

        {coverage.counterOrders.length === 0 ? (
          <p className="px-5 py-6 text-xs text-slate-400">
            No walk-in counter snack or drink sales recorded in this date coverage.
          </p>
        ) : (
          <div className="thin-scroll overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.03] font-medium text-slate-400">
                  <th className="px-5 py-2.5">Item</th>
                  <th className="px-4 py-2.5">Date &amp; Time</th>
                  <th className="px-4 py-2.5 text-right">Qty</th>
                  <th className="px-4 py-2.5 text-right">Unit Price</th>
                  <th className="px-5 py-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {coverage.counterOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-white/[0.04]">
                    <td className="px-5 py-2.5 font-medium text-white">{order.foodItemName}</td>
                    <td className="px-4 py-2.5 text-slate-300 tabular-nums">
                      {formatOrderTime(order.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-200 tabular-nums">
                      {order.quantity}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-300 tabular-nums">
                      {formatCurrency(order.unitPrice)}
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono font-semibold text-amber-200 tabular-nums">
                      {formatCurrency(order.totalAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
