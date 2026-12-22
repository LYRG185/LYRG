import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { formatShortDate, todayIso } from '../lib/format';
import {
  CustomSessionUser,
  DutySlotKey,
  fetchDutyState,
  ServerDutyShiftItem,
  StaffChoiceItem,
  submitStaffCheckin,
} from '../lib/staffAuthApi';
import { DUTY_STATUS_LABELS, DutyStatus } from '../types/models';

interface StaffPortalProps {
  token: string;
  user: CustomSessionUser;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onSignOut: () => void;
}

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

function badgeClass(status: DutyStatus): string {
  if (status === 'on_duty') return 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200';
  if (status === 'completed') return 'border-sky-400/40 bg-sky-500/20 text-sky-200';
  if (status === 'absent') return 'border-rose-400/45 bg-rose-500/20 text-rose-200';
  if (status === 'off') return 'border-slate-400/30 bg-white/[0.05] text-slate-300';
  return 'border-amber-400/35 bg-amber-500/15 text-amber-200';
}

function dotClass(status: DutyStatus): string {
  if (status === 'on_duty') return 'bg-emerald-400/25 text-emerald-200 border-emerald-400/40';
  if (status === 'completed') return 'bg-sky-400/25 text-sky-200 border-sky-400/40';
  if (status === 'absent') return 'bg-rose-500/30 text-rose-100 border-rose-400/60';
  if (status === 'off') return 'bg-white/[0.06] text-slate-400 border-white/15';
  return 'bg-amber-400/20 text-amber-200 border-amber-400/35';
}

function allowedForSlot(choice: StaffChoiceItem, slot: DutySlotKey): boolean {
  if (!choice.active) return false;
  if (choice.allowedSlot === slot) return true;
  if (choice.allowedSlot === 'front_desk' && (slot === 'day' || slot === 'night')) return true;
  return false;
}

export function StaffPortal({ token, user, theme, onToggleTheme, onSignOut }: StaffPortalProps) {
  const today = todayIso();
  const [view, setView] = useState<'checkin' | 'calendar'>('checkin');
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const [choices, setChoices] = useState<StaffChoiceItem[]>([]);
  const [dutyShifts, setDutyShifts] = useState<ServerDutyShiftItem[]>([]);
  const [todayShift, setTodayShift] = useState<ServerDutyShiftItem | null>(null);

  const [calYear, setCalYear] = useState(Number(today.slice(0, 4)));
  const [calMonth, setCalMonth] = useState(Number(today.slice(5, 7)) - 1);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchDutyState(token);
      setChoices(data.choices);
      setDutyShifts(data.dutyShifts);
      setTodayShift(data.todayShift);
    } catch (err) {
      setMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to load duty roster.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleSelectName(
    slot: DutySlotKey,
    choice: StaffChoiceItem,
    action: 'present' | 'completed'
  ) {
    setMessage(null);
    const key = `${slot}-${choice.id}-${action}`;
    setBusyKey(key);
    try {
      const res = await submitStaffCheckin(token, {
        date: today,
        slot,
        choiceId: choice.id,
        action,
      });
      setTodayShift(res.shift);
      setDutyShifts((prev) => {
        const rest = prev.filter((s) => s.date !== res.shift.date);
        return [res.shift, ...rest].sort((a, b) => b.date.localeCompare(a.date));
      });
      setMessage({
        kind: 'success',
        text:
          action === 'completed'
            ? `${choice.name} marked shift Completed.`
            : `${choice.name} marked Present / On Duty.`,
      });
    } catch (err) {
      setMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not update attendance.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  const shiftsByDate = useMemo(() => {
    const map = new Map<string, ServerDutyShiftItem>();
    for (const s of dutyShifts) map.set(s.date, s);
    return map;
  }, [dutyShifts]);

  const calendarDays = useMemo(() => {
    const first = new Date(calYear, calMonth, 1).getDay();
    const total = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: Array<{ date: string; day: number } | null> = [];
    for (let i = 0; i < first; i += 1) cells.push(null);
    for (let d = 1; d <= total; d += 1) {
      cells.push({
        date: `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        day: d,
      });
    }
    return cells;
  }, [calYear, calMonth]);

  const slotConfigs: Array<{
    slot: DutySlotKey;
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    accentBorder: string;
    iconBg: string;
    currentName: string;
    currentStatus: DutyStatus;
    hours?: string;
    bypassed?: boolean;
  }> = [
    {
      slot: 'day',
      title: 'Front Desk — Daytime',
      subtitle: '12-hour shift',
      icon: Sun,
      accentBorder: 'border-amber-400/30',
      iconBg: 'border-amber-400/35 bg-amber-500/15 text-amber-300',
      currentName: todayShift?.dayFrontDeskName ?? '',
      currentStatus: todayShift?.dayFrontDeskStatus ?? 'scheduled',
      hours: todayShift?.dayFrontDeskHours ?? '6:00 AM – 6:00 PM',
      bypassed: todayShift?.dayBypassed,
    },
    {
      slot: 'night',
      title: 'Front Desk — Night Time',
      subtitle: '12-hour shift',
      icon: Moon,
      accentBorder: 'border-indigo-400/30',
      iconBg: 'border-indigo-400/35 bg-indigo-500/15 text-indigo-300',
      currentName: todayShift?.nightFrontDeskName ?? '',
      currentStatus: todayShift?.nightFrontDeskStatus ?? 'scheduled',
      hours: todayShift?.nightFrontDeskHours ?? '6:00 PM – 6:00 AM',
      bypassed: todayShift?.nightBypassed,
    },
    {
      slot: 'utility',
      title: 'Utility',
      subtitle: 'Single duty (1 person only)',
      icon: Wrench,
      accentBorder: 'border-emerald-400/30',
      iconBg: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300',
      currentName: todayShift?.utilityName ?? '',
      currentStatus: todayShift?.utilityStatus ?? 'scheduled',
      bypassed: todayShift?.utilityBypassed,
    },
  ];

  return (
    <div className="ambient-canvas min-h-screen p-3 sm:p-6">
      <div className="glass-shell mx-auto flex max-w-5xl flex-col overflow-hidden rounded-3xl">
        {/* Top bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="keep-white flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white">
              <UserCheck className="h-4 w-4" />
            </span>
            <div>
              <h1 className="text-sm font-semibold text-white sm:text-base">
                Staff Duty Check-In Portal
              </h1>
              <p className="text-[11px] text-slate-400">
                Signed in as <strong className="text-slate-200">{user.displayName}</strong> ·{' '}
                {formatShortDate(today)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-slate-200 hover:bg-white/10"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-300" />
              ) : (
                <Moon className="h-4 w-4 text-indigo-600" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-3 text-xs font-medium text-slate-200 hover:bg-white/10"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </header>

        <main className="space-y-5 p-5 sm:p-6">
          {/* Tab switcher */}
          <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.04] p-1">
            <button
              type="button"
              onClick={() => setView('checkin')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                view === 'checkin'
                  ? 'border border-emerald-400/40 bg-emerald-500/25 text-white'
                  : 'border border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Today&apos;s Attendance
            </button>
            <button
              type="button"
              onClick={() => setView('calendar')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                view === 'calendar'
                  ? 'border border-violet-400/40 bg-violet-500/25 text-white'
                  : 'border border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Absence Calendar
            </button>
          </div>

          {message ? (
            <div
              className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
                message.kind === 'error'
                  ? 'border-rose-400/35 bg-rose-500/15 text-rose-200'
                  : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
              }`}
            >
              {message.text}
            </div>
          ) : null}

          {view === 'checkin' ? (
            <>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs text-slate-300">
                Click your name below to record your attendance as <strong className="text-emerald-300">Present</strong>. Only names approved by the Head Admin appear here. If you accidentally clicked the wrong name or shift, contact the Head Admin to bypass and fix it.
              </div>

              {loading && choices.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">Loading approved roster…</div>
              ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                  {slotConfigs.map((cfg) => {
                    const Icon = cfg.icon;
                    const eligible = choices.filter((c) => allowedForSlot(c, cfg.slot));
                    const isLocked =
                      Boolean(cfg.currentName) &&
                      (cfg.currentStatus === 'on_duty' ||
                        cfg.currentStatus === 'completed' ||
                        cfg.currentStatus === 'absent');

                    return (
                      <div
                        key={cfg.slot}
                        className={`glass-panel flex flex-col justify-between rounded-2xl border p-5 space-y-4 ${cfg.accentBorder}`}
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${cfg.iconBg}`}
                              >
                                <Icon className="h-4 w-4" />
                              </span>
                              <div>
                                <h2 className="text-sm font-semibold text-white">{cfg.title}</h2>
                                <p className="text-[11px] text-slate-400">
                                  {cfg.hours ? `${cfg.subtitle} · ${cfg.hours}` : cfg.subtitle}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                Recorded duty
                              </span>
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${badgeClass(
                                  cfg.currentStatus
                                )}`}
                              >
                                {DUTY_STATUS_LABELS[cfg.currentStatus]}
                              </span>
                            </div>
                            <p className="mt-1 text-sm font-semibold text-white">
                              {cfg.currentName || 'Waiting for check-in'}
                            </p>
                            {cfg.bypassed ? (
                              <p className="mt-0.5 text-[10px] text-amber-200">
                                Updated by Head Admin override
                              </p>
                            ) : null}
                          </div>

                          <div className="space-y-2">
                            <p className="text-[11px] font-medium text-slate-300">
                              Select approved staff name:
                            </p>
                            {eligible.length === 0 ? (
                              <p className="rounded-xl border border-dashed border-white/15 px-3 py-4 text-center text-[11px] text-slate-400">
                                No approved names added by Head Admin for this shift yet.
                              </p>
                            ) : (
                              eligible.map((choice) => {
                                const isCurrentPerson =
                                  cfg.currentName.toLowerCase() === choice.name.toLowerCase();
                                const lockedByOther = isLocked && !isCurrentPerson;
                                const busyPresent = busyKey === `${cfg.slot}-${choice.id}-present`;
                                const busyDone = busyKey === `${cfg.slot}-${choice.id}-completed`;

                                return (
                                  <div
                                    key={choice.id}
                                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2"
                                  >
                                    <span className="truncate text-xs font-semibold text-white">
                                      {choice.name}
                                    </span>

                                    {lockedByOther ? (
                                      <span className="inline-flex shrink-0 items-center gap-1 text-[10px] text-slate-400">
                                        <Lock className="h-3 w-3" />
                                        Filled
                                      </span>
                                    ) : isCurrentPerson && cfg.currentStatus === 'on_duty' ? (
                                      <button
                                        type="button"
                                        disabled={Boolean(busyKey)}
                                        onClick={() =>
                                          void handleSelectName(cfg.slot, choice, 'completed')
                                        }
                                        className="shrink-0 rounded-lg border border-sky-400/40 bg-sky-500/20 px-2.5 py-1 text-[11px] font-semibold text-sky-100 hover:bg-sky-500/30 disabled:opacity-50"
                                      >
                                        {busyDone ? 'Saving…' : 'Mark Completed'}
                                      </button>
                                    ) : isCurrentPerson && cfg.currentStatus === 'completed' ? (
                                      <span className="shrink-0 text-[10px] font-semibold text-sky-300">
                                        Done
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={Boolean(busyKey)}
                                        onClick={() =>
                                          void handleSelectName(cfg.slot, choice, 'present')
                                        }
                                        className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                                      >
                                        {busyPresent ? 'Checking in…' : 'I am Present'}
                                      </button>
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>

                        {isLocked ? (
                          <p className="text-[10px] text-slate-400">
                            Made a mistake? Only the Head Admin can bypass or change a recorded
                            attendance entry.
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="glass-panel rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    {MONTH_NAMES[calMonth]} {calYear} — Duty &amp; Absence Calendar
                  </h2>
                  <p className="text-xs text-slate-400">
                    Read-only view. Days highlighted in red have recorded absences.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const prev = new Date(calYear, calMonth - 1, 1);
                      setCalYear(prev.getFullYear());
                      setCalMonth(prev.getMonth());
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = new Date(calYear, calMonth + 1, 1);
                      setCalYear(next.getFullYear());
                      setCalMonth(next.getMonth());
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                {WEEKDAYS.map((wd) => (
                  <div
                    key={wd}
                    className="py-1 text-center text-[10px] font-semibold uppercase tracking-wide text-slate-400"
                  >
                    {wd}
                  </div>
                ))}
                {calendarDays.map((cell, idx) => {
                  if (!cell) return <div key={`e-${idx}`} className="min-h-[68px]" />;
                  const rec = shiftsByDate.get(cell.date);
                  const hasAbsence =
                    rec != null &&
                    (rec.dayFrontDeskStatus === 'absent' ||
                      rec.nightFrontDeskStatus === 'absent' ||
                      rec.utilityStatus === 'absent');
                  return (
                    <div
                      key={cell.date}
                      className={`flex min-h-[68px] flex-col justify-between rounded-xl border p-2 ${
                        hasAbsence
                          ? 'border-rose-400/60 bg-rose-500/15'
                          : rec
                          ? 'border-white/15 bg-white/[0.04]'
                          : 'border-white/[0.06] bg-white/[0.015]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-xs font-semibold ${
                            cell.date === today ? 'text-emerald-300' : 'text-white'
                          }`}
                        >
                          {cell.day}
                        </span>
                        {hasAbsence ? <AlertCircle className="h-3 w-3 text-rose-300" /> : null}
                      </div>
                      {rec ? (
                        <div className="flex flex-wrap gap-1">
                          {rec.dayFrontDeskName || rec.dayFrontDeskStatus === 'absent' ? (
                            <span
                              title={`Day: ${rec.dayFrontDeskName || '—'}`}
                              className={`rounded border px-1 text-[9px] font-bold ${dotClass(
                                rec.dayFrontDeskStatus
                              )}`}
                            >
                              D
                            </span>
                          ) : null}
                          {rec.nightFrontDeskName || rec.nightFrontDeskStatus === 'absent' ? (
                            <span
                              title={`Night: ${rec.nightFrontDeskName || '—'}`}
                              className={`rounded border px-1 text-[9px] font-bold ${dotClass(
                                rec.nightFrontDeskStatus
                              )}`}
                            >
                              N
                            </span>
                          ) : null}
                          {rec.utilityName || rec.utilityStatus === 'absent' ? (
                            <span
                              title={`Utility: ${rec.utilityName || '—'}`}
                              className={`rounded border px-1 text-[9px] font-bold ${dotClass(
                                rec.utilityStatus
                              )}`}
                            >
                              U
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
