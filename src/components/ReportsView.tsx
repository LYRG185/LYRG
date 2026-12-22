import React from 'react';
import { formatCurrency } from '../lib/format';
import {
  BookingRecord,
  FoodItemRecord,
  FoodOrderRecord,
  RoomRecord,
} from '../types/models';

interface ReportsViewProps {
  rooms: RoomRecord[];
  bookings: BookingRecord[];
  foodItems: FoodItemRecord[];
  foodOrders: FoodOrderRecord[];
  isHeadAdmin: boolean;
  onEditFoodItem: (item: FoodItemRecord) => void;
  onOpenRoom: (room: RoomRecord) => void;
}

export function ReportsView({
  rooms,
  bookings,
  foodItems,
  foodOrders,
  isHeadAdmin,
  onEditFoodItem,
  onOpenRoom,
}: ReportsViewProps) {
  const totalRooms = rooms.length;
  const availableCount = rooms.filter((r) => r.status === 'available').length;
  const bookedCount = rooms.filter((r) => r.status === 'booked').length;
  const maintenanceCount = rooms.filter((r) => r.status === 'maintenance').length;
  const occupancyPct = totalRooms > 0 ? Math.round((bookedCount / totalRooms) * 100) : 0;

  const activeRoomRev = bookings
    .filter((b) => b.status === 'active')
    .reduce((sum, b) => sum + b.roomTotal, 0);
  const settledRoomRev = bookings
    .filter((b) => b.status === 'checked_out')
    .reduce((sum, b) => sum + b.roomTotal, 0);
  const totalFoodRev = foodOrders.reduce((sum, o) => sum + o.totalAmount, 0);

  const lowStockItems = foodItems
    .filter((i) => i.stock <= i.lowStockThreshold)
    .sort((a, b) => a.stock - b.stock);
  const maintenanceRooms = rooms.filter((r) => r.status === 'maintenance');

  const availableWidth = totalRooms > 0 ? (availableCount / totalRooms) * 100 : 0;
  const bookedWidth = totalRooms > 0 ? (bookedCount / totalRooms) * 100 : 0;
  const maintWidth = totalRooms > 0 ? (maintenanceCount / totalRooms) * 100 : 0;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-white">Analytics &amp; Status Overview</h2>
        <p className="text-xs text-slate-400">
          Calculated live from Firestore rooms, reservations, and food sales records.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs text-slate-400">Occupancy rate</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-white tabular-nums">
            {occupancyPct}%
          </p>
          <p className="mt-1 text-xs text-slate-400 tabular-nums">
            {bookedCount} of {totalRooms} rooms booked
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs text-slate-400">Active room folios</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-violet-200 tabular-nums">
            {formatCurrency(activeRoomRev)}
          </p>
          <p className="mt-1 text-xs text-slate-400">Checked-in stays</p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs text-slate-400">Settled stays</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-emerald-300 tabular-nums">
            {formatCurrency(settledRoomRev)}
          </p>
          <p className="mt-1 text-xs text-slate-400">Checked-out bookings</p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs text-slate-400">Snacks &amp; drinks revenue</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-cyan-300 tabular-nums">
            {formatCurrency(totalFoodRev)}
          </p>
          <p className="mt-1 text-xs text-slate-400 tabular-nums">
            {foodOrders.length} orders logged
          </p>
        </div>
      </div>

      {/* Distribution bar */}
      <div className="glass-panel rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-white">Room status distribution</h3>
        <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-white/10">
          <div style={{ width: `${availableWidth}%` }} className="bg-emerald-400" />
          <div style={{ width: `${bookedWidth}%` }} className="bg-rose-500" />
          <div style={{ width: `${maintWidth}%` }} className="bg-orange-400" />
        </div>
        <div className="mt-3 flex flex-wrap gap-6 text-xs text-slate-300 tabular-nums">
          <span>
            <strong className="text-emerald-300">{availableCount}</strong> Available
          </span>
          <span>
            <strong className="text-rose-300">{bookedCount}</strong> Booked
          </span>
          <span>
            <strong className="text-orange-300">{maintenanceCount}</strong> Under Maintenance
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="border-b border-white/10 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-white">
              Low-stock reorder list ({lowStockItems.length})
            </h3>
          </div>
          {lowStockItems.length === 0 ? (
            <p className="p-6 text-xs text-slate-400">All food items are above alert thresholds.</p>
          ) : (
            <ul className="divide-y divide-white/[0.06]">
              {lowStockItems.map((item) => (
                <li key={item.id} className="flex items-center justify-between px-5 py-3 text-sm">
                  <div>
                    <p className="font-medium text-white">{item.name}</p>
                    <p className="text-xs text-slate-400">Alert at {item.lowStockThreshold} {item.unit}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        item.stock === 0 ? 'text-rose-300' : 'text-amber-300'
                      }`}
                    >
                      {item.stock} left
                    </span>
                    {isHeadAdmin ? (
                      <button
                        type="button"
                        onClick={() => onEditFoodItem(item)}
                        className="text-xs font-medium text-violet-300 hover:underline"
                      >
                        Restock
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="border-b border-white/10 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-white">
              Rooms under maintenance ({maintenanceRooms.length})
            </h3>
          </div>
          {maintenanceRooms.length === 0 ? (
            <p className="p-6 text-xs text-slate-400">No rooms flagged for maintenance.</p>
          ) : (
            <ul className="divide-y divide-white/[0.06]">
              {maintenanceRooms.map((room) => (
                <li key={room.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-white">
                      Room {room.roomNumber} · {room.roomType}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-orange-200">
                      {room.maintenanceNote || 'Scheduled maintenance'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenRoom(room)}
                    className="shrink-0 text-xs font-medium text-violet-300 hover:underline"
                  >
                    Manage
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
