import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Moon,
  Save,
  ShieldAlert,
  Sun,
  Trash2,
  UserCheck,
  UserCog,
  UserX,
  Wrench,
} from 'lucide-react';
import {
  DEFAULT_DAY_SHIFT_HOURS,
  DEFAULT_NIGHT_SHIFT_HOURS,
} from '../lib/dutyService';
import { formatShortDate, todayIso } from '../lib/format';
import {
  bypassDutyShift,
  deleteServerDutyShift,
  DutySlotKey,
  DutyStateResponse,
  ServerDutyShiftItem,
  StaffChoiceItem,
} from '../lib/staffAuthApi';
import {
  DUTY_STATUS_LABELS,
  DutyShiftFormInput,
  DutyShiftRecord,
  DutyStatus,
} from '../types/models';
import { KpiCard } from './KpiCard';
import { RosterAdminPanel } from './RosterAdminPanel';

interface StaffDutyViewProps {
  shifts: DutyShiftRecord[];
  currentUserName: string;
  isHeadAdmin: boolean;
  onSaveShift: (input: DutyShiftFormInput) => Promise<void>;
  onDeleteShift: (date: string) => Promise<void>;
  getAuthToken?: () => Promise<string | null>;
  serverDutyState?: DutyStateResponse | null;
  onRefreshServerDuty?: () => Promise<void>;
}

type DutyTab = 'roster' | 'calendar' | 'attendance' | 'admin';
type AttendancePeriod = 'monthly' | 'yearly';
type RoleFilter = 'all' | 'day' | 'night' | 'utility';

interface MergedDutyShiftRecord extends DutyShiftRecord {
  dayBypassed?: boolean;
  nightBypassed?: boolean;
  utilityBypassed?: boolean;
  serverUpdatedAt?: string;
}

function choiceAllowedForSlot(choice: StaffChoiceItem, slot: DutySlotKey): boolean {
  if (!choice.active) return false;
  if (choice.allowedSlot === slot) return true;
  return choice.allowedSlot === 'front_desk' && (slot === 'day' || slot === 'night');
}

function serverShiftToRecord(s: ServerDutyShiftItem): MergedDutyShiftRecord {
  return {
    id: s.date,
    date: s.date,
    dayFrontDeskName: s.dayFrontDeskName,
    dayFrontDeskHours: s.dayFrontDeskHours || DEFAULT_DAY_SHIFT_HOURS,
    dayFrontDeskStatus: s.dayFrontDeskStatus,
    dayFrontDeskNote: s.dayFrontDeskNote,
    nightFrontDeskName: s.nightFrontDeskName,
    nightFrontDeskHours: s.nightFrontDeskHours || DEFAULT_NIGHT_SHIFT_HOURS,
    nightFrontDeskStatus: s.nightFrontDeskStatus,
    nightFrontDeskNote: s.nightFrontDeskNote,
    utilityName: s.utilityName,
    utilityStatus: s.utilityStatus,
    utilityNote: s.utilityNote,
    createdAt: null,
    updatedAt: null,
    updatedBy: '',
    updatedByName: s.updatedByName,
    dayBypassed: s.dayBypassed,
    nightBypassed: s.nightBypassed,
    utilityBypassed: s.utilityBypassed,
    serverUpdatedAt: s.updatedAt,
  };
}

const STATUS_OPTIONS: DutyStatus[] = ['scheduled', 'on_duty', 'completed', 'absent', 'off'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function shiftBadgeClass(status: DutyStatus): string {
  if (status === 'on_duty') {
    return 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200';
  }
  if (status === 'completed') {
    return 'border-sky-400/35 bg-sky-500/15 text-sky-200';
  }
  if (status === 'absent') {
    return 'border-rose-400/45 bg-rose-500/20 text-rose-200';
  }
  if (status === 'off') {
    return 'border-slate-400/30 bg-white/[0.05] text-slate-300';
  }
  return 'border-amber-400/35 bg-amber-500/15 text-amber-200';
}

function dotColorClass(status: DutyStatus): string {
  if (status === 'on_duty') return 'bg-emerald-400/25 text-emerald-200 border-emerald-400/40';
  if (status === 'completed') return 'bg-sky-400/25 text-sky-200 border-sky-400/40';
  if (status === 'absent') return 'bg-rose-500/30 text-rose-100 border-rose-400/60';
  if (status === 'off') return 'bg-white/[0.06] text-slate-400 border-white/15';
  return 'bg-amber-400/20 text-amber-200 border-amber-400/35';
}

function addDays(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function buildFormFromRecord(date: string, record?: DutyShiftRecord): DutyShiftFormInput {
  return {
    date,
    dayFrontDeskName: record?.dayFrontDeskName ?? '',
    dayFrontDeskHours: record?.dayFrontDeskHours || DEFAULT_DAY_SHIFT_HOURS,
    dayFrontDeskStatus: record?.dayFrontDeskStatus ?? 'scheduled',
    dayFrontDeskNote: record?.dayFrontDeskNote ?? '',
    nightFrontDeskName: record?.nightFrontDeskName ?? '',
    nightFrontDeskHours: record?.nightFrontDeskHours || DEFAULT_NIGHT_SHIFT_HOURS,
    nightFrontDeskStatus: record?.nightFrontDeskStatus ?? 'scheduled',
    nightFrontDeskNote: record?.nightFrontDeskNote ?? '',
    utilityName: record?.utilityName ?? '',
    utilityStatus: record?.utilityStatus ?? 'scheduled',
    utilityNote: record?.utilityNote ?? '',
  };
}

interface StaffAttendanceRow {
  key: string;
  name: string;
  roles: Set<string>;
  total: number;
  present: number;
  absent: number;
  scheduled: number;
  off: number;
  rate: number;
}

interface AbsenceEntry {
  date: string;
  staffName: string;
  roleLabel: string;
  roleKey: 'day' | 'night' | 'utility';
  note: string;
}

export function StaffDutyView({
  shifts,
  currentUserName,
  isHeadAdmin,
  onSaveShift,
  onDeleteShift,
  getAuthToken,
  serverDutyState,
  onRefreshServerDuty,
}: StaffDutyViewProps) {
  const today = todayIso();
  const todayYear = Number(today.slice(0, 4));
  const todayMonth = Number(today.slice(5, 7)) - 1;

  const [activeTab, setActiveTab] = useState<DutyTab>('roster');
  const [selectedDate, setSelectedDate] = useState(today);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [bypassMode, setBypassMode] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeleteDate, setConfirmDeleteDate] = useState<string | null>(null);

  // Calendar month state
  const [calYear, setCalYear] = useState(todayYear);
  const [calMonth, setCalMonth] = useState(todayMonth);

  // Attendance period state
  const [attendancePeriod, setAttendancePeriod] = useState<AttendancePeriod>('monthly');
  const [attYear, setAttYear] = useState(todayYear);
  const [attMonth, setAttMonth] = useState(todayMonth);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');

  const approvedChoices = useMemo(
    () => serverDutyState?.choices ?? [],
    [serverDutyState?.choices]
  );

  // Merge Firestore duty records with server-side Staff Portal check-in records.
  // Server shift wins when both exist and server timestamp is newer (or Firestore record is absent).
  const mergedShifts = useMemo<MergedDutyShiftRecord[]>(() => {
    const map = new Map<string, MergedDutyShiftRecord>();
    for (const s of shifts) {
      map.set(s.date, { ...s });
    }
    for (const s of serverDutyState?.dutyShifts ?? []) {
      const existing = map.get(s.date);
      const serverMs = s.updatedAt ? Date.parse(s.updatedAt) : 0;
      const firestoreMs = existing?.updatedAt?.toMillis() ?? 0;
      if (!existing || serverMs >= firestoreMs) {
        map.set(s.date, {
          ...serverShiftToRecord(s),
          updatedAt: existing?.updatedAt ?? null,
        });
      } else {
        map.set(s.date, {
          ...existing,
          dayBypassed: s.dayBypassed,
          nightBypassed: s.nightBypassed,
          utilityBypassed: s.utilityBypassed,
          serverUpdatedAt: s.updatedAt,
        });
      }
    }
    return Array.from(map.values());
  }, [shifts, serverDutyState?.dutyShifts]);

  const shiftsByDate = useMemo(() => {
    const map = new Map<string, MergedDutyShiftRecord>();
    for (const s of mergedShifts) {
      map.set(s.date, s);
    }
    return map;
  }, [mergedShifts]);

  const currentRecord = shiftsByDate.get(selectedDate);
  const [form, setForm] = useState<DutyShiftFormInput>(() =>
    buildFormFromRecord(selectedDate, currentRecord)
  );

  useEffect(() => {
    if (!dirty) {
      setForm(buildFormFromRecord(selectedDate, shiftsByDate.get(selectedDate)));
    }
  }, [selectedDate, shiftsByDate, dirty]);

  function changeDate(nextDate: string) {
    setSelectedDate(nextDate);
    setDirty(false);
    setActionError(null);
    setForm(buildFormFromRecord(nextDate, shiftsByDate.get(nextDate)));
  }

  function patchForm(patch: Partial<DutyShiftFormInput>) {
    setForm((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setActionError(null);
    const payload: DutyShiftFormInput = { ...form, date: selectedDate };
    try {
      if (isHeadAdmin && getAuthToken) {
        const token = await getAuthToken();
        if (token) {
          await bypassDutyShift(token, { ...payload, bypassFlag: bypassMode });
          if (onRefreshServerDuty) await onRefreshServerDuty();
        }
      }
      await onSaveShift(payload);
      setDirty(false);
      setBypassMode(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save duty roster.');
    } finally {
      setSaving(false);
    }
  }

  function stepCalendarMonth(delta: number) {
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  }

  const calendarDays = useMemo(() => {
    const firstDay = new Date(calYear, calMonth, 1).getDay();
    const totalDays = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: Array<{ date: string; day: number } | null> = [];
    for (let i = 0; i < firstDay; i += 1) cells.push(null);
    for (let d = 1; d <= totalDays; d += 1) {
      cells.push({ date: toIsoDate(calYear, calMonth, d), day: d });
    }
    return cells;
  }, [calYear, calMonth]);

  const calendarMonthStats = useMemo(() => {
    const prefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-`;
    let absenceCount = 0;
    let recordedDays = 0;
    let presentShifts = 0;
    for (const s of mergedShifts) {
      if (!s.date.startsWith(prefix)) continue;
      recordedDays += 1;
      const slots: Array<{ name: string; status: DutyStatus }> = [
        { name: s.dayFrontDeskName, status: s.dayFrontDeskStatus },
        { name: s.nightFrontDeskName, status: s.nightFrontDeskStatus },
        { name: s.utilityName, status: s.utilityStatus },
      ];
      for (const slot of slots) {
        if (!slot.name.trim() && slot.status !== 'absent') continue;
        if (slot.status === 'absent') absenceCount += 1;
        if (slot.status === 'on_duty' || slot.status === 'completed') presentShifts += 1;
      }
    }
    return { absenceCount, recordedDays, presentShifts };
  }, [mergedShifts, calYear, calMonth]);

  const availableYears = useMemo(() => {
    const set = new Set<number>([todayYear, todayYear - 1]);
    for (const s of mergedShifts) {
      const y = Number(s.date.slice(0, 4));
      if (!Number.isNaN(y) && y > 2000) set.add(y);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [mergedShifts, todayYear]);

  const attendanceData = useMemo(() => {
    const prefix =
      attendancePeriod === 'monthly'
        ? `${attYear}-${String(attMonth + 1).padStart(2, '0')}-`
        : `${attYear}-`;

    const staffMap = new Map<string, StaffAttendanceRow>();
    const absences: AbsenceEntry[] = [];
    let totalRecorded = 0;
    let totalPresent = 0;
    let totalAbsent = 0;

    const addSlot = (
      date: string,
      rawName: string,
      status: DutyStatus,
      roleKey: 'day' | 'night' | 'utility',
      roleLabel: string,
      note: string
    ) => {
      if (roleFilter !== 'all' && roleFilter !== roleKey) return;
      const name = rawName.trim();
      if (!name && status !== 'absent') return;

      const displayName = name || `Unassigned (${roleLabel})`;
      if (status === 'absent') {
        absences.push({ date, staffName: displayName, roleLabel, roleKey, note });
      }

      if (!name) return;
      const key = name.toLowerCase();
      const row = staffMap.get(key) ?? {
        key,
        name,
        roles: new Set<string>(),
        total: 0,
        present: 0,
        absent: 0,
        scheduled: 0,
        off: 0,
        rate: 100,
      };
      row.roles.add(roleLabel);

      if (status === 'on_duty' || status === 'completed') {
        row.present += 1;
        row.total += 1;
        totalPresent += 1;
        totalRecorded += 1;
      } else if (status === 'absent') {
        row.absent += 1;
        row.total += 1;
        totalAbsent += 1;
        totalRecorded += 1;
      } else if (status === 'scheduled') {
        row.scheduled += 1;
      } else if (status === 'off') {
        row.off += 1;
      }

      const tracked = row.present + row.absent;
      row.rate = tracked > 0 ? Math.round((row.present / tracked) * 100) : 100;
      staffMap.set(key, row);
    };

    for (const s of mergedShifts) {
      if (!s.date.startsWith(prefix)) continue;
      addSlot(
        s.date,
        s.dayFrontDeskName,
        s.dayFrontDeskStatus,
        'day',
        'Front Desk (Day)',
        s.dayFrontDeskNote
      );
      addSlot(
        s.date,
        s.nightFrontDeskName,
        s.nightFrontDeskStatus,
        'night',
        'Front Desk (Night)',
        s.nightFrontDeskNote
      );
      addSlot(s.date, s.utilityName, s.utilityStatus, 'utility', 'Utility', s.utilityNote);
    }

    const rows = Array.from(staffMap.values()).sort(
      (a, b) => b.absent - a.absent || b.present - a.present || a.name.localeCompare(b.name)
    );
    absences.sort((a, b) => b.date.localeCompare(a.date));

    const overallRate =
      totalPresent + totalAbsent > 0
        ? Math.round((totalPresent / (totalPresent + totalAbsent)) * 100)
        : 100;

    const periodLabel =
      attendancePeriod === 'monthly' ? `${MONTH_NAMES[attMonth]} ${attYear}` : `Year ${attYear}`;

    return { rows, absences, totalRecorded, totalPresent, totalAbsent, overallRate, periodLabel };
  }, [mergedShifts, attendancePeriod, attYear, attMonth, roleFilter]);

  function handleExportAttendanceCsv() {
    const header = [
      'Period',
      'Staff Name',
      'Roles',
      'Present / Completed',
      'Absences',
      'Scheduled',
      'Day Off',
      'Attendance Rate (%)',
    ];
    const escapeCell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      header.join(','),
      ...attendanceData.rows.map((r) =>
        [
          attendanceData.periodLabel,
          r.name,
          Array.from(r.roles).join(' / '),
          r.present,
          r.absent,
          r.scheduled,
          r.off,
          r.rate,
        ]
          .map(escapeCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-${attendancePeriod === 'monthly' ? `${attYear}-${String(attMonth + 1).padStart(2, '0')}` : attYear}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  const sortedHistory = useMemo(
    () => [...mergedShifts].sort((a, b) => b.date.localeCompare(a.date)),
    [mergedShifts]
  );

  const dayChoices = useMemo(
    () => approvedChoices.filter((c) => choiceAllowedForSlot(c, 'day')),
    [approvedChoices]
  );
  const nightChoices = useMemo(
    () => approvedChoices.filter((c) => choiceAllowedForSlot(c, 'night')),
    [approvedChoices]
  );
  const utilityChoices = useMemo(
    () => approvedChoices.filter((c) => choiceAllowedForSlot(c, 'utility')),
    [approvedChoices]
  );

  const onDutyCount = [
    form.dayFrontDeskStatus === 'on_duty' && form.dayFrontDeskName.trim() !== '',
    form.nightFrontDeskStatus === 'on_duty' && form.nightFrontDeskName.trim() !== '',
    form.utilityStatus === 'on_duty' && form.utilityName.trim() !== '',
  ].filter(Boolean).length;

  const isToday = selectedDate === today;

  return (
    <div className="space-y-6">
      {/* Top Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center rounded-xl border border-white/10 bg-white/[0.04] p-1">
          <button
            type="button"
            onClick={() => setActiveTab('roster')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'roster'
                ? 'border border-violet-400/40 bg-violet-500/30 text-white'
                : 'border border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" />
            Daily Roster
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('calendar')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'calendar'
                ? 'border border-violet-400/40 bg-violet-500/30 text-white'
                : 'border border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Absence Calendar
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('attendance')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'attendance'
                ? 'border border-violet-400/40 bg-violet-500/30 text-white'
                : 'border border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Monthly &amp; Yearly Attendance
          </button>
          {isHeadAdmin && getAuthToken ? (
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === 'admin'
                  ? 'border border-emerald-400/40 bg-emerald-500/25 text-white'
                  : 'border border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <UserCog className="h-3.5 w-3.5" />
              Roster &amp; Logins
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isHeadAdmin && activeTab === 'roster' ? (
            <button
              type="button"
              onClick={() => setBypassMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                bypassMode
                  ? 'border-amber-400/60 bg-amber-500/25 text-amber-100'
                  : 'border-white/15 bg-white/[0.05] text-slate-200 hover:bg-white/10'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {bypassMode ? 'Bypass Mode ON' : 'Bypass / Override Attendance'}
            </button>
          ) : null}

          {attendanceData.totalAbsent > 0 && activeTab !== 'attendance' ? (
            <button
              type="button"
              onClick={() => setActiveTab('attendance')}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
            >
              <UserX className="h-3.5 w-3.5" />
              {attendanceData.totalAbsent} absence{attendanceData.totalAbsent === 1 ? '' : 's'} in{' '}
              {attendanceData.periodLabel}
            </button>
          ) : null}
        </div>
      </div>

      {actionError ? (
        <div className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-2.5 text-xs font-medium text-rose-200">
          {actionError}
        </div>
      ) : null}

      {bypassMode && activeTab === 'roster' ? (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2.5 text-xs text-amber-100">
          <strong>Head Admin Bypass Active:</strong> Saving will override any existing staff check-in
          on <strong className="text-white">{formatShortDate(selectedDate)}</strong> and tag the
          shift as bypassed in the audit log.
        </div>
      ) : null}

      {/* TAB 1: DAILY ROSTER */}
      {activeTab === 'roster' ? (
        <>
          <div className="glass-panel rounded-2xl p-5">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-start gap-3">
                <span className="keep-white flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-lg shadow-violet-950/30">
                  <UserCheck className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Front Desk &amp; Utility Duty Roster
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Track 12-hour Front Desk shifts (Daytime &amp; Night Time) and the single Utility
                    person on duty.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => changeDate(addDays(selectedDate, -1))}
                  aria-label="Previous day"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <label className="relative flex items-center">
                  <Calendar className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => {
                      if (e.target.value) changeDate(e.target.value);
                    }}
                    aria-label="Select duty date"
                    className="glass-input h-9 rounded-xl pl-8 pr-3 text-xs font-medium"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => changeDate(addDays(selectedDate, 1))}
                  aria-label="Next day"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>

                {!isToday ? (
                  <button
                    type="button"
                    onClick={() => changeDate(today)}
                    className="h-9 rounded-xl border border-violet-400/35 bg-violet-500/15 px-3 text-xs font-medium text-violet-200 hover:bg-violet-500/25"
                  >
                    Today
                  </button>
                ) : null}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 border-t border-white/10 pt-4 sm:grid-cols-3">
              <div
                className={`rounded-xl border px-3.5 py-2.5 ${
                  form.dayFrontDeskStatus === 'absent'
                    ? 'border-rose-400/45 bg-rose-500/15'
                    : 'border-amber-400/25 bg-amber-500/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-amber-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Sun className="h-3.5 w-3.5" />
                    Daytime (12 hr)
                  </span>
                  <span className={form.dayFrontDeskStatus === 'absent' ? 'text-rose-200' : ''}>
                    {DUTY_STATUS_LABELS[form.dayFrontDeskStatus]}
                  </span>
                </div>
                <p className="mt-1 truncate text-sm font-semibold text-white">
                  {form.dayFrontDeskName.trim() || 'Unassigned'}
                </p>
              </div>

              <div
                className={`rounded-xl border px-3.5 py-2.5 ${
                  form.nightFrontDeskStatus === 'absent'
                    ? 'border-rose-400/45 bg-rose-500/15'
                    : 'border-indigo-400/25 bg-indigo-500/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-indigo-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Moon className="h-3.5 w-3.5" />
                    Night Time (12 hr)
                  </span>
                  <span className={form.nightFrontDeskStatus === 'absent' ? 'text-rose-200' : ''}>
                    {DUTY_STATUS_LABELS[form.nightFrontDeskStatus]}
                  </span>
                </div>
                <p className="mt-1 truncate text-sm font-semibold text-white">
                  {form.nightFrontDeskName.trim() || 'Unassigned'}
                </p>
              </div>

              <div
                className={`rounded-xl border px-3.5 py-2.5 ${
                  form.utilityStatus === 'absent'
                    ? 'border-rose-400/45 bg-rose-500/15'
                    : 'border-emerald-400/25 bg-emerald-500/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-emerald-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Wrench className="h-3.5 w-3.5" />
                    Utility (1 Staff)
                  </span>
                  <span className={form.utilityStatus === 'absent' ? 'text-rose-200' : ''}>
                    {DUTY_STATUS_LABELS[form.utilityStatus]}
                  </span>
                </div>
                <p className="mt-1 truncate text-sm font-semibold text-white">
                  {form.utilityName.trim() || 'Unassigned'}
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Front Desk Daytime */}
              <div className="glass-panel rounded-2xl border border-amber-400/25 p-5 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/15 text-amber-300">
                      <Sun className="h-4 w-4" />
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-white">Front Desk — Daytime</h3>
                      <p className="text-[11px] text-slate-400">12-hour shift</p>
                    </div>
                  </div>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${shiftBadgeClass(
                      form.dayFrontDeskStatus
                    )}`}
                  >
                    {DUTY_STATUS_LABELS[form.dayFrontDeskStatus]}
                  </span>
                </div>

                <div className="space-y-2">
                  <label className="block text-[11px] font-medium text-slate-300">
                    Staff on duty
                    {currentRecord?.dayBypassed ? (
                      <span className="ml-2 rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
                        Bypassed
                      </span>
                    ) : null}
                  </label>
                  {dayChoices.length > 0 ? (
                    <select
                      value={
                        dayChoices.some((c) => c.name === form.dayFrontDeskName)
                          ? form.dayFrontDeskName
                          : ''
                      }
                      onChange={(e) => {
                        if (e.target.value) patchForm({ dayFrontDeskName: e.target.value });
                      }}
                      aria-label="Choose approved daytime staff"
                      className="glass-input w-full rounded-xl px-3 py-2 text-xs"
                    >
                      <option value="" className="bg-slate-900">
                        Select approved staff…
                      </option>
                      {dayChoices.map((c) => (
                        <option key={c.id} value={c.name} className="bg-slate-900">
                          {c.name}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  {(bypassMode || dayChoices.length === 0) ? (
                    <input
                      type="text"
                      maxLength={100}
                      value={form.dayFrontDeskName}
                      onChange={(e) => patchForm({ dayFrontDeskName: e.target.value })}
                      placeholder={
                        bypassMode ? 'Override daytime staff name' : 'Enter front desk name'
                      }
                      className="glass-input w-full rounded-xl px-3 py-2 text-xs"
                    />
                  ) : null}
                </div>

                <div>
                  <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-300">
                    <Clock className="h-3 w-3 text-amber-300" />
                    Shift hours
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={form.dayFrontDeskHours}
                    onChange={(e) => patchForm({ dayFrontDeskHours: e.target.value })}
                    placeholder="6:00 AM – 6:00 PM"
                    className="glass-input w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-300">Status</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {STATUS_OPTIONS.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => patchForm({ dayFrontDeskStatus: st })}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                          form.dayFrontDeskStatus === st
                            ? shiftBadgeClass(st)
                            : 'border-white/10 bg-white/[0.03] text-slate-400 hover:bg-white/10 hover:text-white'
                        } ${st === 'off' ? 'col-span-2' : ''}`}
                      >
                        {DUTY_STATUS_LABELS[st]}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-300">
                    Notes / absence reason
                  </label>
                  <textarea
                    rows={2}
                    maxLength={240}
                    value={form.dayFrontDeskNote}
                    onChange={(e) => patchForm({ dayFrontDeskNote: e.target.value })}
                    placeholder="Handover reminders or absence reason…"
                    className="glass-input w-full resize-none rounded-xl px-3 py-2 text-xs"
                  />
                </div>

                <button
                  type="button"
                  onClick={() =>
                    patchForm({ dayFrontDeskName: currentUserName, dayFrontDeskStatus: 'on_duty' })
                  }
                  className="w-full rounded-xl border border-amber-400/35 bg-amber-500/15 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/25"
                >
                  Take daytime shift ({currentUserName})
                </button>
              </div>

              {/* Front Desk Night Time */}
              <div className="glass-panel rounded-2xl border border-indigo-400/25 p-5 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-400/35 bg-indigo-500/15 text-indigo-300">
                      <Moon className="h-4 w-4" />
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-white">Front Desk — Night Time</h3>
                      <p className="text-[11px] text-slate-400">12-hour shift</p>
                    </div>
                  </div>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${shiftBadgeClass(
                      form.nightFrontDeskStatus
                    )}`}
                  >
                    {DUTY_STATUS_LABELS[form.nightFrontDeskStatus]}
                  </span>
                </div>

                <div className="space-y-2">
                  <label className="block text-[11px] font-medium text-slate-300">
                    Staff on duty
                    {currentRecord?.nightBypassed ? (
                      <span className="ml-2 rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
                        Bypassed
                      </span>
                    ) : null}
                  </label>
                  {nightChoices.length > 0 ? (
                    <select
                      value={
                        nightChoices.some((c) => c.name === form.nightFrontDeskName)
                          ? form.nightFrontDeskName
                          : ''
                      }
                      onChange={(e) => {
                        if (e.target.value) patchForm({ nightFrontDeskName: e.target.value });
                      }}
                      aria-label="Choose approved night time staff"
                      className="glass-input w-full rounded-xl px-3 py-2 text-xs"
                    >
                      <option value="" className="bg-slate-900">
                        Select approved staff…
                      </option>
                      {nightChoices.map((c) => (
                        <option key={c.id} value={c.name} className="bg-slate-900">
                          {c.name}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  {(bypassMode || nightChoices.length === 0) ? (
                    <input
                      type="text"
                      maxLength={100}
                      value={form.nightFrontDeskName}
                      onChange={(e) => patchForm({ nightFrontDeskName: e.target.value })}
                      placeholder={
                        bypassMode ? 'Override night time staff name' : 'Enter front desk name'
                      }
                      className="glass-input w-full rounded-xl px-3 py-2 text-xs"
                    />
                  ) : null}
                </div>

                <div>
                  <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-300">
                    <Clock className="h-3 w-3 text-indigo-300" />
                    Shift hours
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={form.nightFrontDeskHours}
                    onChange={(e) => patchForm({ nightFrontDeskHours: e.target.value })}
                    placeholder="6:00 PM – 6:00 AM"
                    className="glass-input w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-300">Status</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {STATUS_OPTIONS.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => patchForm({ nightFrontDeskStatus: st })}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                          form.nightFrontDeskStatus === st
                            ? shiftBadgeClass(st)
                            : 'border-white/10 bg-white/[0.03] text-slate-400 hover:bg-white/10 hover:text-white'
                        } ${st === 'off' ? 'col-span-2' : ''}`}
                      >
                        {DUTY_STATUS_LABELS[st]}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-300">
                    Notes / absence reason
                  </label>
                  <textarea
                    rows={2}
                    maxLength={240}
                    value={form.nightFrontDeskNote}
                    onChange={(e) => patchForm({ nightFrontDeskNote: e.target.value })}
                    placeholder="Overnight checklist or absence reason…"
                    className="glass-input w-full resize-none rounded-xl px-3 py-2 text-xs"
                  />
                </div>

                <button
                  type="button"
                  onClick={() =>
                    patchForm({
                      nightFrontDeskName: currentUserName,
                      nightFrontDeskStatus: 'on_duty',
                    })
                  }
                  className="w-full rounded-xl border border-indigo-400/35 bg-indigo-500/15 py-2 text-xs font-medium text-indigo-200 hover:bg-indigo-500/25"
                >
                  Take night shift ({currentUserName})
                </button>
              </div>

              {/* Utility (Single Staff Only) */}
              <div className="glass-panel rounded-2xl border border-emerald-400/25 p-5 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
                      <Wrench className="h-4 w-4" />
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-white">Utility</h3>
                      <p className="text-[11px] text-slate-400">Single duty (1 person only)</p>
                    </div>
                  </div>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${shiftBadgeClass(
                      form.utilityStatus
                    )}`}
                  >
                    {DUTY_STATUS_LABELS[form.utilityStatus]}
                  </span>
                </div>

                <div className="space-y-2">
                  <label className="block text-[11px] font-medium text-slate-300">
                    Utility staff on duty
                    {currentRecord?.utilityBypassed ? (
                      <span className="ml-2 rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
                        Bypassed
                      </span>
                    ) : null}
                  </label>
                  {utilityChoices.length > 0 ? (
                    <select
                      value={
                        utilityChoices.some((c) => c.name === form.utilityName)
                          ? form.utilityName
                          : ''
                      }
                      onChange={(e) => {
                        if (e.target.value) patchForm({ utilityName: e.target.value });
                      }}
                      aria-label="Choose approved utility staff"
                      className="glass-input w-full rounded-xl px-3 py-2 text-xs"
                    >
                      <option value="" className="bg-slate-900">
                        Select approved staff…
                      </option>
                      {utilityChoices.map((c) => (
                        <option key={c.id} value={c.name} className="bg-slate-900">
                          {c.name}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  {(bypassMode || utilityChoices.length === 0) ? (
                    <input
                      type="text"
                      maxLength={100}
                      value={form.utilityName}
                      onChange={(e) => patchForm({ utilityName: e.target.value })}
                      placeholder={
                        bypassMode ? 'Override utility staff name' : 'Enter utility staff name'
                      }
                      className="glass-input w-full rounded-xl px-3 py-2 text-xs"
                    />
                  ) : null}
                </div>

                <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] px-3 py-2.5 text-[11px] text-slate-300">
                  One assigned utility staff covers housekeeping, linens, and upkeep for{' '}
                  <strong className="text-white">{formatShortDate(selectedDate)}</strong>.
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-300">Status</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {STATUS_OPTIONS.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => patchForm({ utilityStatus: st })}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                          form.utilityStatus === st
                            ? shiftBadgeClass(st)
                            : 'border-white/10 bg-white/[0.03] text-slate-400 hover:bg-white/10 hover:text-white'
                        } ${st === 'off' ? 'col-span-2' : ''}`}
                      >
                        {DUTY_STATUS_LABELS[st]}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-300">
                    Tasks / absence reason
                  </label>
                  <textarea
                    rows={2}
                    maxLength={240}
                    value={form.utilityNote}
                    onChange={(e) => patchForm({ utilityNote: e.target.value })}
                    placeholder="Room turnover, repairs, or absence reason…"
                    className="glass-input w-full resize-none rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Save Bar */}
            <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <CheckCircle2
                  className={`h-4 w-4 ${onDutyCount > 0 ? 'text-emerald-400' : 'text-slate-400'}`}
                />
                <span>
                  <strong className="text-white">{onDutyCount}</strong> currently marked on duty for{' '}
                  <strong className="text-white">{formatShortDate(selectedDate)}</strong>
                </span>
                {dirty ? (
                  <span className="rounded-md border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                    Unsaved changes
                  </span>
                ) : currentRecord?.updatedByName ? (
                  <span className="text-[11px] text-slate-400">
                    · Last updated by {currentRecord.updatedByName}
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                {isHeadAdmin && currentRecord ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteDate(selectedDate)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3.5 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove entry
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={saving}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 ${
                    bypassMode
                      ? 'bg-amber-600 hover:bg-amber-500'
                      : 'btn-glow-primary'
                  }`}
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving
                    ? 'Saving…'
                    : bypassMode
                    ? 'Save Bypass Override'
                    : 'Save Duty Roster'}
                </button>
              </div>
            </div>
          </form>

          {/* Saved Duty Log History */}
          <div className="glass-panel overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-white">
                Saved Duty Schedule &amp; Log ({sortedHistory.length})
              </h3>
              <span className="text-[11px] text-slate-400">Click any row to edit</span>
            </div>

            {sortedHistory.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-slate-400">
                No duty records saved yet. Assign Front Desk (Daytime &amp; Night Time) and Utility
                above, then click <strong className="text-slate-200">Save Duty Roster</strong>.
              </div>
            ) : (
              <div className="thin-scroll overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 bg-white/[0.03] font-medium text-slate-400">
                      <th className="px-5 py-3">Date</th>
                      <th className="px-4 py-3">Daytime Front Desk (12h)</th>
                      <th className="px-4 py-3">Night Front Desk (12h)</th>
                      <th className="px-4 py-3">Utility (1)</th>
                      <th className="px-5 py-3">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {sortedHistory.map((row) => {
                      const active = row.date === selectedDate;
                      return (
                        <tr
                          key={row.id}
                          onClick={() => changeDate(row.date)}
                          className={`cursor-pointer transition-colors ${
                            active ? 'bg-violet-500/15' : 'hover:bg-white/[0.04]'
                          }`}
                        >
                          <td className="px-5 py-3 font-medium text-white whitespace-nowrap">
                            {formatShortDate(row.date)}
                            {row.date === today ? (
                              <span className="ml-2 rounded bg-violet-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200">
                                Today
                              </span>
                            ) : null}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-white">
                              {row.dayFrontDeskName || '—'}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                              <span>{row.dayFrontDeskHours}</span>
                              <span>·</span>
                              <span
                                className={
                                  row.dayFrontDeskStatus === 'absent'
                                    ? 'font-semibold text-rose-300'
                                    : ''
                                }
                              >
                                {DUTY_STATUS_LABELS[row.dayFrontDeskStatus]}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-white">
                              {row.nightFrontDeskName || '—'}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                              <span>{row.nightFrontDeskHours}</span>
                              <span>·</span>
                              <span
                                className={
                                  row.nightFrontDeskStatus === 'absent'
                                    ? 'font-semibold text-rose-300'
                                    : ''
                                }
                              >
                                {DUTY_STATUS_LABELS[row.nightFrontDeskStatus]}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-white">{row.utilityName || '—'}</div>
                            <div
                              className={`mt-0.5 text-[10px] ${
                                row.utilityStatus === 'absent'
                                  ? 'font-semibold text-rose-300'
                                  : 'text-slate-400'
                              }`}
                            >
                              {DUTY_STATUS_LABELS[row.utilityStatus]}
                            </div>
                          </td>
                          <td className="px-5 py-3 text-[11px] text-slate-400 whitespace-nowrap">
                            <div>{row.updatedByName || '—'}</div>
                            {row.updatedAt ? (
                              <div className="font-mono text-[10px]">
                                {row.updatedAt.toDate().toLocaleString('en-US', {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </div>
                            ) : row.serverUpdatedAt ? (
                              <div className="font-mono text-[10px]">
                                {new Date(row.serverUpdatedAt).toLocaleString('en-US', {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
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
          </div>
        </>
      ) : null}

      {/* TAB 2: ABSENCE CALENDAR */}
      {activeTab === 'calendar' ? (
        <div className="space-y-5">
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-white">
                  {MONTH_NAMES[calMonth]} {calYear} — Attendance &amp; Absence Calendar
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Days highlighted in red have one or more absences. Click any date to inspect or
                  update shifts.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => stepCalendarMonth(-1)}
                  aria-label="Previous month"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCalYear(todayYear);
                    setCalMonth(todayMonth);
                  }}
                  className="h-9 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 hover:bg-white/10"
                >
                  This month
                </button>
                <button
                  type="button"
                  onClick={() => stepCalendarMonth(1)}
                  aria-label="Next month"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Compact legend + month quick counts */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-y border-white/10 py-2.5 text-[11px] text-slate-300">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  <strong className="text-white">D</strong> = Day Front Desk
                </span>
                <span>
                  <strong className="text-white">N</strong> = Night Front Desk
                </span>
                <span>
                  <strong className="text-white">U</strong> = Utility
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400/70" /> Present
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-rose-500/80" /> Absent
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-400/70" /> Scheduled
                </span>
              </div>
              <div className="flex items-center gap-3 font-medium">
                <span className="text-emerald-300">
                  {calendarMonthStats.presentShifts} present
                </span>
                <span className="text-rose-300">
                  {calendarMonthStats.absenceCount} absent
                </span>
                <span className="text-slate-400">
                  {calendarMonthStats.recordedDays} days logged
                </span>
              </div>
            </div>

            {/* Calendar grid */}
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
              {WEEKDAYS.map((wd) => (
                <div
                  key={wd}
                  className="py-1 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-400"
                >
                  {wd}
                </div>
              ))}

              {calendarDays.map((cell, idx) => {
                if (!cell) {
                  return <div key={`empty-${idx}`} className="min-h-[78px] rounded-xl opacity-0" />;
                }
                const rec = shiftsByDate.get(cell.date);
                const hasAbsence =
                  rec != null &&
                  (rec.dayFrontDeskStatus === 'absent' ||
                    rec.nightFrontDeskStatus === 'absent' ||
                    rec.utilityStatus === 'absent');
                const isSelected = cell.date === selectedDate;
                const isCurrentDay = cell.date === today;

                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => changeDate(cell.date)}
                    className={`flex min-h-[78px] flex-col justify-between rounded-xl border p-2 text-left transition-colors ${
                      hasAbsence
                        ? 'border-rose-400/60 bg-rose-500/15 hover:bg-rose-500/20'
                        : isSelected
                        ? 'border-violet-400/60 bg-violet-500/15'
                        : rec
                        ? 'border-white/15 bg-white/[0.04] hover:bg-white/[0.08]'
                        : 'border-white/[0.06] bg-white/[0.015] hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className={`text-xs font-semibold tabular-nums ${
                          isCurrentDay ? 'text-violet-300' : 'text-white'
                        }`}
                      >
                        {cell.day}
                      </span>
                      {hasAbsence ? (
                        <AlertCircle className="h-3.5 w-3.5 text-rose-300" />
                      ) : null}
                    </div>

                    {rec ? (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {(rec.dayFrontDeskName || rec.dayFrontDeskStatus === 'absent') ? (
                          <span
                            title={`Day: ${rec.dayFrontDeskName || 'Unassigned'} (${DUTY_STATUS_LABELS[rec.dayFrontDeskStatus]})`}
                            className={`rounded border px-1 text-[9px] font-bold ${dotColorClass(
                              rec.dayFrontDeskStatus
                            )}`}
                          >
                            D
                          </span>
                        ) : null}
                        {(rec.nightFrontDeskName || rec.nightFrontDeskStatus === 'absent') ? (
                          <span
                            title={`Night: ${rec.nightFrontDeskName || 'Unassigned'} (${DUTY_STATUS_LABELS[rec.nightFrontDeskStatus]})`}
                            className={`rounded border px-1 text-[9px] font-bold ${dotColorClass(
                              rec.nightFrontDeskStatus
                            )}`}
                          >
                            N
                          </span>
                        ) : null}
                        {(rec.utilityName || rec.utilityStatus === 'absent') ? (
                          <span
                            title={`Utility: ${rec.utilityName || 'Unassigned'} (${DUTY_STATUS_LABELS[rec.utilityStatus]})`}
                            className={`rounded border px-1 text-[9px] font-bold ${dotColorClass(
                              rec.utilityStatus
                            )}`}
                          >
                            U
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-[9px] text-slate-500">—</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected date detail panel under calendar */}
          <div className="glass-panel rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Duty Details for {formatShortDate(selectedDate)}
                </h3>
                <p className="text-xs text-slate-400">
                  {currentRecord
                    ? `Last updated by ${currentRecord.updatedByName || 'Admin'}`
                    : 'No duty record logged for this date yet.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('roster')}
                className="btn-glow-primary rounded-xl px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95"
              >
                Edit this day&apos;s roster
              </button>
            </div>

            {currentRecord ? (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <p className="text-[10px] font-semibold uppercase text-amber-200">
                    Daytime Front Desk (12h)
                  </p>
                  <p className="mt-1 font-semibold text-white">
                    {currentRecord.dayFrontDeskName || 'Unassigned'}
                  </p>
                  <span
                    className={`mt-1.5 inline-block rounded border px-2 py-0.5 text-[10px] font-semibold ${shiftBadgeClass(
                      currentRecord.dayFrontDeskStatus
                    )}`}
                  >
                    {DUTY_STATUS_LABELS[currentRecord.dayFrontDeskStatus]}
                  </span>
                  {currentRecord.dayFrontDeskNote ? (
                    <p className="mt-1.5 text-[11px] text-slate-300">
                      {currentRecord.dayFrontDeskNote}
                    </p>
                  ) : null}
                </div>

                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <p className="text-[10px] font-semibold uppercase text-indigo-200">
                    Night Front Desk (12h)
                  </p>
                  <p className="mt-1 font-semibold text-white">
                    {currentRecord.nightFrontDeskName || 'Unassigned'}
                  </p>
                  <span
                    className={`mt-1.5 inline-block rounded border px-2 py-0.5 text-[10px] font-semibold ${shiftBadgeClass(
                      currentRecord.nightFrontDeskStatus
                    )}`}
                  >
                    {DUTY_STATUS_LABELS[currentRecord.nightFrontDeskStatus]}
                  </span>
                  {currentRecord.nightFrontDeskNote ? (
                    <p className="mt-1.5 text-[11px] text-slate-300">
                      {currentRecord.nightFrontDeskNote}
                    </p>
                  ) : null}
                </div>

                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <p className="text-[10px] font-semibold uppercase text-emerald-200">
                    Utility (1 Staff)
                  </p>
                  <p className="mt-1 font-semibold text-white">
                    {currentRecord.utilityName || 'Unassigned'}
                  </p>
                  <span
                    className={`mt-1.5 inline-block rounded border px-2 py-0.5 text-[10px] font-semibold ${shiftBadgeClass(
                      currentRecord.utilityStatus
                    )}`}
                  >
                    {DUTY_STATUS_LABELS[currentRecord.utilityStatus]}
                  </span>
                  {currentRecord.utilityNote ? (
                    <p className="mt-1.5 text-[11px] text-slate-300">
                      {currentRecord.utilityNote}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* TAB 3: MONTHLY & YEARLY ATTENDANCE */}
      {activeTab === 'attendance' ? (
        <div className="space-y-6">
          {/* Controls bar */}
          <div className="glass-panel flex flex-col gap-3 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.04] p-0.5">
                <button
                  type="button"
                  onClick={() => setAttendancePeriod('monthly')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    attendancePeriod === 'monthly'
                      ? 'border border-violet-400/40 bg-violet-500/30 text-white'
                      : 'border border-transparent text-slate-400 hover:text-white'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setAttendancePeriod('yearly')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    attendancePeriod === 'yearly'
                      ? 'border border-violet-400/40 bg-violet-500/30 text-white'
                      : 'border border-transparent text-slate-400 hover:text-white'
                  }`}
                >
                  Yearly
                </button>
              </div>

              {attendancePeriod === 'monthly' ? (
                <select
                  value={attMonth}
                  onChange={(e) => setAttMonth(Number(e.target.value))}
                  aria-label="Attendance month"
                  className="glass-input rounded-xl px-3 py-1.5 text-xs font-medium"
                >
                  {MONTH_NAMES.map((m, idx) => (
                    <option key={m} value={idx} className="bg-slate-900">
                      {m}
                    </option>
                  ))}
                </select>
              ) : null}

              <select
                value={attYear}
                onChange={(e) => setAttYear(Number(e.target.value))}
                aria-label="Attendance year"
                className="glass-input rounded-xl px-3 py-1.5 text-xs font-medium"
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={yr} className="bg-slate-900">
                    {yr}
                  </option>
                ))}
              </select>

              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
                aria-label="Filter by role"
                className="glass-input rounded-xl px-3 py-1.5 text-xs font-medium"
              >
                <option value="all" className="bg-slate-900">All roles</option>
                <option value="day" className="bg-slate-900">Front Desk (Daytime)</option>
                <option value="night" className="bg-slate-900">Front Desk (Night Time)</option>
                <option value="utility" className="bg-slate-900">Utility (1 Staff)</option>
              </select>
            </div>

            <button
              type="button"
              disabled={attendanceData.rows.length === 0}
              onClick={handleExportAttendanceCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Tracked Shifts"
              value={attendanceData.totalRecorded}
              sublabel={attendanceData.periodLabel}
              icon={CalendarDays}
              accent="blue"
              sparkline={[2, 4, 3, 5, 4, Math.max(2, attendanceData.totalRecorded)]}
            />
            <KpiCard
              label="Present / Completed"
              value={attendanceData.totalPresent}
              sublabel="On duty + completed"
              icon={CheckCircle2}
              accent="emerald"
              sparkline={[2, 3, 3, 4, 4, Math.max(1, attendanceData.totalPresent)]}
            />
            <KpiCard
              label="Total Absences"
              value={attendanceData.totalAbsent}
              sublabel={attendanceData.periodLabel}
              icon={UserX}
              accent="amber"
              sparkline={[0, 1, 0, 1, 0, attendanceData.totalAbsent]}
            />
            <KpiCard
              label="Attendance Rate"
              value={`${attendanceData.overallRate}%`}
              sublabel="Present ÷ (Present + Absent)"
              icon={BarChart3}
              accent="purple"
              sparkline={[90, 92, 95, 93, 96, attendanceData.overallRate]}
            />
          </div>

          {/* Per-staff Attendance Table */}
          <div className="glass-panel overflow-hidden rounded-2xl">
            <div className="border-b border-white/10 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-white">
                {attendanceData.periodLabel} — Staff Attendance Summary (
                {attendanceData.rows.length})
              </h3>
            </div>

            {attendanceData.rows.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-slate-400">
                No staff duty records found for {attendanceData.periodLabel}.
              </div>
            ) : (
              <div className="thin-scroll overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 bg-white/[0.03] font-medium text-slate-400">
                      <th className="px-5 py-3">Staff Name</th>
                      <th className="px-4 py-3">Role(s)</th>
                      <th className="px-4 py-3 text-right">Present</th>
                      <th className="px-4 py-3 text-right">Absences</th>
                      <th className="px-4 py-3 text-right">Scheduled</th>
                      <th className="px-4 py-3 text-right">Day Off</th>
                      <th className="px-5 py-3 text-right">Attendance Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {attendanceData.rows.map((r) => (
                      <tr key={r.key} className="hover:bg-white/[0.04]">
                        <td className="px-5 py-3 font-semibold text-white">{r.name}</td>
                        <td className="px-4 py-3 text-slate-300">
                          {Array.from(r.roles).join(', ')}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-300 tabular-nums">
                          {r.present}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                          <span className={r.absent > 0 ? 'text-rose-300' : 'text-slate-400'}>
                            {r.absent}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-amber-200 tabular-nums">
                          {r.scheduled}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-400 tabular-nums">
                          {r.off}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-white/10">
                              <div
                                className={`h-full rounded-full ${
                                  r.rate >= 90
                                    ? 'bg-emerald-400'
                                    : r.rate >= 75
                                    ? 'bg-amber-400'
                                    : 'bg-rose-400'
                                }`}
                                style={{ width: `${r.rate}%` }}
                              />
                            </div>
                            <span className="w-9 font-mono text-xs font-semibold text-white tabular-nums">
                              {r.rate}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Dedicated Absence Log */}
          <div className="glass-panel overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-white">
                Absence Log — {attendanceData.periodLabel} ({attendanceData.absences.length})
              </h3>
            </div>

            {attendanceData.absences.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-emerald-300">
                No absences recorded for {attendanceData.periodLabel}.
              </div>
            ) : (
              <div className="thin-scroll overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 bg-white/[0.03] font-medium text-slate-400">
                      <th className="px-5 py-3">Date</th>
                      <th className="px-4 py-3">Staff</th>
                      <th className="px-4 py-3">Shift / Role</th>
                      <th className="px-5 py-3">Reason / Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {attendanceData.absences.map((a, idx) => (
                      <tr
                        key={`${a.date}-${a.roleKey}-${idx}`}
                        onClick={() => {
                          changeDate(a.date);
                          setActiveTab('roster');
                        }}
                        className="cursor-pointer hover:bg-rose-500/10"
                      >
                        <td className="px-5 py-3 font-medium text-white whitespace-nowrap">
                          {formatShortDate(a.date)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-rose-200">{a.staffName}</td>
                        <td className="px-4 py-3 text-slate-300">{a.roleLabel}</td>
                        <td className="px-5 py-3 text-slate-300">{a.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* TAB 4: ROSTER & LOGINS (HEAD ADMIN ONLY) */}
      {activeTab === 'admin' && isHeadAdmin && getAuthToken ? (
        <RosterAdminPanel
          getAuthToken={getAuthToken}
          choices={approvedChoices}
          accounts={serverDutyState?.accounts ?? []}
          auditEvents={serverDutyState?.auditEvents ?? []}
          headAdminSetup={serverDutyState?.headAdminSetup}
          headAdminUsername={serverDutyState?.headAdminUsername}
          onRefresh={async () => {
            if (onRefreshServerDuty) await onRefreshServerDuty();
          }}
        />
      ) : null}

      {/* Confirmation modal for removing a saved duty date */}
      {confirmDeleteDate ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="glass-panel-strong w-full max-w-sm rounded-2xl p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-white">Remove duty record?</h3>
            <p className="mt-2 text-xs text-slate-300">
              Delete the saved front desk and utility duty record for{' '}
              <strong className="text-white">{formatShortDate(confirmDeleteDate)}</strong>?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteDate(null)}
                className="rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmDeleteDate;
                  setConfirmDeleteDate(null);
                  void (async () => {
                    try {
                      if (isHeadAdmin && getAuthToken) {
                        const token = await getAuthToken();
                        if (token) {
                          await deleteServerDutyShift(token, target);
                          if (onRefreshServerDuty) await onRefreshServerDuty();
                        }
                      }
                      await onDeleteShift(target);
                      setDirty(false);
                    } catch (err) {
                      setActionError(
                        err instanceof Error ? err.message : 'Unable to remove duty record.'
                      );
                    }
                  })();
                }}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
