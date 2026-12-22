import React, { useMemo, useState } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  Activity,
  Download,
  FileEdit,
  LogIn,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { initials } from '../lib/format';
import { AuditEntityType, AuditEventType, AuditLogRecord } from '../types/models';
import { KpiCard } from './KpiCard';

interface HistoryViewProps {
  logs: AuditLogRecord[];
  loading: boolean;
  onOpenBackup?: () => void;
}

const EVENT_BADGE: Record<AuditEventType, { label: string; cls: string }> = {
  login: {
    label: 'Login',
    cls: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200',
  },
  logout: {
    label: 'Sign out',
    cls: 'border-slate-400/35 bg-slate-500/15 text-slate-200',
  },
  create: {
    label: 'Created',
    cls: 'border-sky-400/35 bg-sky-500/15 text-sky-200',
  },
  update: {
    label: 'Edited',
    cls: 'border-violet-400/35 bg-violet-500/15 text-violet-200',
  },
  delete: {
    label: 'Deleted',
    cls: 'border-rose-400/35 bg-rose-500/15 text-rose-200',
  },
  status_change: {
    label: 'Status',
    cls: 'border-orange-400/35 bg-orange-500/15 text-orange-200',
  },
  discount: {
    label: 'Discount',
    cls: 'border-cyan-400/35 bg-cyan-500/15 text-cyan-200',
  },
  sale: {
    label: 'Sale',
    cls: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
  },
  sync: {
    label: 'Sheets Sync',
    cls: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200',
  },
  setup: {
    label: 'Setup',
    cls: 'border-indigo-400/35 bg-indigo-500/15 text-indigo-200',
  },
};

const ENTITY_LABEL: Record<AuditEntityType, string> = {
  auth: 'Account',
  room: 'Room',
  booking: 'Booking',
  foodItem: 'Snacks & Drinks',
  foodOrder: 'Sales Order',
  sheets: 'Google Sheets',
  duty: 'Staff Duty',
  system: 'System',
};

function formatExactTimestamp(ts: Timestamp | null): string {
  if (!ts) return 'Pending server time…';
  const d = ts.toDate();
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function toIsoDate(ts: Timestamp | null): string {
  if (!ts) return '';
  const d = ts.toDate();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function HistoryView({ logs, loading, onOpenBackup }: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [sectionFilter, setSectionFilter] = useState<'all' | 'logins' | 'edits' | AuditEntityType>('all');
  const [dateFilter, setDateFilter] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (sectionFilter === 'logins' && log.eventType !== 'login' && log.eventType !== 'logout') {
        return false;
      }
      if (
        sectionFilter === 'edits' &&
        (log.eventType === 'login' || log.eventType === 'logout' || log.eventType === 'sync')
      ) {
        return false;
      }
      if (
        sectionFilter !== 'all' &&
        sectionFilter !== 'logins' &&
        sectionFilter !== 'edits' &&
        log.entityType !== sectionFilter
      ) {
        return false;
      }
      if (dateFilter && toIsoDate(log.createdAt) !== dateFilter) {
        return false;
      }
      if (!q) return true;
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.actorEmail.toLowerCase().includes(q) ||
        log.entityLabel.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        log.eventType.toLowerCase().includes(q)
      );
    });
  }, [logs, search, sectionFilter, dateFilter]);

  const stats = useMemo(() => {
    const logins = logs.filter((l) => l.eventType === 'login').length;
    const edits = logs.filter(
      (l) => l.eventType !== 'login' && l.eventType !== 'logout' && l.eventType !== 'sync'
    ).length;
    const uniqueUsers = new Set(logs.map((l) => l.actorEmail.toLowerCase())).size;
    return { total: logs.length, logins, edits, uniqueUsers };
  }, [logs]);

  function handleExportCsv() {
    const header = [
      'Exact Timestamp',
      'ISO Timestamp',
      'User Name',
      'User Email',
      'Role',
      'Event',
      'Section',
      'Target',
      'Change Summary',
    ];
    const escapeCell = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [
      header.join(','),
      ...filtered.map((l) =>
        [
          formatExactTimestamp(l.createdAt),
          l.createdAt ? l.createdAt.toDate().toISOString() : '',
          l.actorName,
          l.actorEmail,
          l.actorRole === 'head_admin' ? 'Head Admin' : 'Staff',
          EVENT_BADGE[l.eventType]?.label ?? l.eventType,
          ENTITY_LABEL[l.entityType] ?? l.entityType,
          l.entityLabel,
          l.summary,
        ]
          .map((cell) => escapeCell(String(cell)))
          .join(',')
      ),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bookify-audit-history-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Head Admin KPI Overview */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Logged Events"
          value={stats.total.toLocaleString()}
          sublabel="Immutable audit trail"
          icon={Activity}
          cornerIcon={ShieldCheck}
          accent="blue"
          sparkline={[4, 7, 5, 11, 9, Math.max(4, stats.total)]}
        />
        <KpiCard
          label="User Logins"
          value={stats.logins}
          sublabel="Exact sign-in times"
          icon={LogIn}
          accent="emerald"
          sparkline={[1, 2, 2, 3, 2, Math.max(1, stats.logins)]}
        />
        <KpiCard
          label="CRM Edits & Sales"
          value={stats.edits}
          sublabel="Rooms, bookings & stock"
          icon={FileEdit}
          accent="purple"
          sparkline={[2, 4, 3, 7, 6, Math.max(2, stats.edits)]}
        />
        <KpiCard
          label="Distinct Accounts"
          value={stats.uniqueUsers}
          sublabel="Recorded actors"
          icon={Users}
          accent="amber"
          sparkline={[1, 1, 2, 2, 2, Math.max(1, stats.uniqueUsers)]}
        />
      </div>

      {/* Filter Toolbar */}
      <div className="glass-panel flex flex-col gap-3 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user, email, room, action…"
              className="glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
            />
          </div>

          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value as typeof sectionFilter)}
            aria-label="Filter history section"
            className="glass-input rounded-xl px-3 py-2 text-xs font-medium"
          >
            <option value="all" className="bg-slate-900">All activity</option>
            <option value="logins" className="bg-slate-900">Logins &amp; Sign-outs</option>
            <option value="edits" className="bg-slate-900">All CRM Edits &amp; Sales</option>
            <option value="room" className="bg-slate-900">Rooms only</option>
            <option value="booking" className="bg-slate-900">Bookings only</option>
            <option value="foodItem" className="bg-slate-900">Snacks &amp; Drinks</option>
            <option value="foodOrder" className="bg-slate-900">Sales Orders</option>
            <option value="sheets" className="bg-slate-900">Google Sheets Sync</option>
            <option value="duty" className="bg-slate-900">Staff Duty</option>
          </select>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter history by date"
            className="glass-input rounded-xl px-3 py-1.5 font-mono text-xs"
          />

          {dateFilter ? (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="text-xs text-slate-400 underline hover:text-white"
            >
              Clear date
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenBackup ? (
            <button
              type="button"
              onClick={onOpenBackup}
              className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap"
            >
              Google Sheets Backup
            </button>
          ) : null}
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="glass-panel overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Head Admin Login &amp; Edit History ({filtered.length})
            </h2>
            <p className="text-[11px] text-slate-400">
              Append-only server-timestamped trail. Past entries cannot be edited or deleted.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/35 bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-medium text-violet-200">
            <ShieldCheck className="h-3 w-3" />
            Head Admin Only
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading history…</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No login or edit records match the current filters.
          </div>
        ) : (
          <div className="thin-scroll overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.03] font-medium text-slate-400">
                  <th className="px-5 py-3">Exact Timestamp</th>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Section / Target</th>
                  <th className="px-5 py-3">Change Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filtered.map((log) => {
                  const badge = EVENT_BADGE[log.eventType] ?? {
                    label: log.eventType,
                    cls: 'border-white/15 bg-white/[0.05] text-slate-200',
                  };
                  return (
                    <tr key={log.id} className="hover:bg-white/[0.04]">
                      <td className="px-5 py-3 font-mono text-[11px] text-slate-200 tabular-nums whitespace-nowrap">
                        {formatExactTimestamp(log.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="keep-white flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-500 text-[10px] font-semibold text-white">
                            {initials(log.actorName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-white">
                              {log.actorName}{' '}
                              <span className="ml-1 rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                                {log.actorRole === 'head_admin' ? 'Head Admin' : 'Staff'}
                              </span>
                            </p>
                            <p className="truncate text-[11px] text-slate-400">{log.actorEmail}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-medium text-slate-200">
                          {ENTITY_LABEL[log.entityType] ?? log.entityType}
                        </p>
                        {log.entityLabel ? (
                          <p className="max-w-[160px] truncate text-[11px] text-slate-400">
                            {log.entityLabel}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-5 py-3 text-slate-200 leading-relaxed max-w-[360px]">
                        {log.summary}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
