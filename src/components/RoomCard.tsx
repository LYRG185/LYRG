import React from 'react';
import { BedDouble, CheckCircle2, Wrench } from 'lucide-react';
import { formatCurrency, formatShortDate } from '../lib/format';
import { BookingRecord, RoomRecord } from '../types/models';

interface RoomCardProps {
  room: RoomRecord;
  activeBooking?: BookingRecord;
  onSelect: (room: RoomRecord) => void;
}

export function RoomCard({ room, activeBooking, onSelect }: RoomCardProps) {
  const isBooked = room.status === 'booked';
  const isMaintenance = room.status === 'maintenance';

  // Signature visual outside lining preserved on dark glassmorphic surfaces:
  // Red = Booked, Orange = Under Maintenance, Green = Available outside lining
  const containerClasses = isBooked
    ? 'border-2 border-rose-500 bg-rose-500/[0.11] hover:bg-rose-500/[0.16] shadow-lg shadow-rose-950/25'
    : isMaintenance
    ? 'border-2 border-orange-400 bg-orange-500/[0.11] hover:bg-orange-500/[0.16] shadow-lg shadow-orange-950/25'
    : 'border-2 border-emerald-400/90 bg-white/[0.045] hover:bg-emerald-500/[0.09] shadow-lg shadow-black/25';

  const statusTextClass = isBooked
    ? 'text-rose-300'
    : isMaintenance
    ? 'text-orange-300'
    : 'text-emerald-300';

  const StatusIcon = isBooked ? BedDouble : isMaintenance ? Wrench : CheckCircle2;
  const statusLabel = isBooked
    ? 'Booked'
    : isMaintenance
    ? 'Under Maintenance'
    : 'Available';

  const folioTotal = activeBooking
    ? activeBooking.roomTotal + activeBooking.foodTotal
    : 0;

  return (
    <button
      type="button"
      onClick={() => onSelect(room)}
      className={`group flex h-full w-full flex-col justify-between rounded-2xl p-4 text-left backdrop-blur-md transition-colors duration-150 ${containerClasses}`}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="font-mono text-2xl font-semibold tracking-tight text-white tabular-nums">
              {room.roomNumber}
            </span>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${statusTextClass}`}
          >
            <StatusIcon className="h-3.5 w-3.5 shrink-0" />
            {statusLabel}
          </span>
        </div>

        <p className="mt-2 text-xs text-slate-400">
          <span>{room.roomType}</span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span className="tabular-nums">Up to {room.capacity}</span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-slate-200">
            {formatCurrency(room.ratePerNight)}/nt
          </span>
        </p>
      </div>

      <div className="mt-4 border-t border-white/10 pt-3">
        {isBooked ? (
          <div className="space-y-1">
            <p className="truncate text-sm font-semibold text-white">
              {room.currentGuestName || activeBooking?.guestName || 'Guest checked in'}
            </p>
            <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
              <span className="truncate tabular-nums">
                {formatShortDate(room.checkInDate)} – {formatShortDate(room.checkOutDate)}
              </span>
              {activeBooking ? (
                <span className="font-mono font-medium text-rose-200 tabular-nums shrink-0">
                  {formatCurrency(folioTotal)}
                </span>
              ) : null}
            </div>
          </div>
        ) : isMaintenance ? (
          <p className="line-clamp-2 text-xs leading-relaxed text-orange-200">
            {room.maintenanceNote || 'Scheduled maintenance in progress'}
          </p>
        ) : (
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Ready for check-in</span>
            <span className="font-medium text-emerald-300 group-hover:underline">
              Book room
            </span>
          </div>
        )}
      </div>
    </button>
  );
}
