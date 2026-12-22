import React from 'react';
import {
  BarChart3,
  BedDouble,
  CalendarClock,
  CalendarRange,
  CreditCard,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Settings,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { AdminView } from '../types/models';

interface SidebarNavProps {
  activeView: AdminView;
  onSelectView: (view: AdminView) => void;
  pendingCount: number;
  maintenanceCount: number;
  isHeadAdmin: boolean;
  onCloseMobile?: () => void;
}

const NAV_ITEMS: {
  key: AdminView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  headAdminOnly?: boolean;
}[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'bookings', label: 'Bookings', icon: CalendarRange },
  { key: 'schedules', label: 'Schedules', icon: CalendarClock },
  { key: 'guests', label: 'Guests', icon: Users },
  { key: 'rooms', label: 'Rooms', icon: BedDouble },
  { key: 'duty', label: 'Staff Duty', icon: UserCheck },
  { key: 'payments', label: 'Payments', icon: CreditCard },
  { key: 'analytics', label: 'Analytics', icon: BarChart3 },
  { key: 'history', label: 'History', icon: History, headAdminOnly: true },
  { key: 'backup', label: 'Sheets Backup', icon: FileSpreadsheet, headAdminOnly: true },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export function SidebarNav({
  activeView,
  onSelectView,
  pendingCount,
  maintenanceCount,
  isHeadAdmin,
  onCloseMobile,
}: SidebarNavProps) {
  const visibleItems = NAV_ITEMS.filter((item) => !item.headAdminOnly || isHeadAdmin);
  return (
    <aside className="sidebar-surface flex h-full w-full flex-col border-r border-white/10 bg-[#1e2538]/45 px-3.5 py-5">
      {/* Brand lockup matching reference */}
      <div className="mb-7 flex items-center justify-between gap-2 px-2">
        <button
          type="button"
          onClick={() => {
            onSelectView('bookings');
            onCloseMobile?.();
          }}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
        >
          <span className="keep-white flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-violet-400 via-indigo-500 to-purple-600 text-white shadow-lg shadow-violet-900/50">
            <BedDouble className="h-4 w-4" />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-white">
            Bookify Admin
          </span>
        </button>

        {onCloseMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/10 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {/* Navigation items — "Rooms" label, NO Room lining key section */}
      <nav className="thin-scroll flex-1 space-y-1.5 overflow-y-auto">
        {visibleItems.map(({ key, label, icon: Icon }) => {
          const isActive = activeView === key;
          const badge =
            key === 'bookings' && pendingCount > 0
              ? {
                  count: pendingCount,
                  cls: 'border border-amber-400/35 bg-amber-500/20 text-amber-200',
                }
              : key === 'rooms' && maintenanceCount > 0
              ? {
                  count: maintenanceCount,
                  cls: 'border border-orange-400/35 bg-orange-500/20 text-orange-200',
                }
              : null;

          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                onSelectView(key);
                onCloseMobile?.();
              }}
              className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all whitespace-nowrap ${
                isActive
                  ? 'border border-white/20 bg-gradient-to-r from-white/18 via-white/10 to-transparent text-white shadow-lg shadow-black/20'
                  : 'border border-transparent text-slate-300/80 hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <span className="flex min-w-0 items-center gap-3">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-white' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{label}</span>
              </span>
              {badge ? (
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${badge.cls}`}
                >
                  {badge.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
