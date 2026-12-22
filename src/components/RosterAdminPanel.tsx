import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  createStaffAccount,
  createStaffChoice,
  deleteStaffAccount,
  deleteStaffChoice,
  HeadAdminSetupStatus,
  ROSTER_SLOT_LABELS,
  RosterSlot,
  ServerAuditEventItem,
  StaffAccountItem,
  StaffChoiceItem,
  updateHeadAdminPassword,
  updateStaffAccount,
  updateStaffChoice,
} from '../lib/staffAuthApi';

interface RosterAdminPanelProps {
  getAuthToken: () => Promise<string | null>;
  choices: StaffChoiceItem[];
  accounts: StaffAccountItem[];
  auditEvents: ServerAuditEventItem[];
  headAdminSetup?: HeadAdminSetupStatus;
  headAdminUsername?: string | null;
  onRefresh: () => Promise<void>;
}

const SLOT_OPTIONS: RosterSlot[] = ['day', 'night', 'front_desk', 'utility'];

function actionBadgeClass(action: ServerAuditEventItem['action']): string {
  if (action === 'bypass') return 'border-amber-400/40 bg-amber-500/20 text-amber-200';
  if (action === 'checkin') return 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200';
  if (action === 'complete') return 'border-sky-400/40 bg-sky-500/20 text-sky-200';
  if (action === 'login') return 'border-violet-400/40 bg-violet-500/20 text-violet-200';
  return 'border-white/15 bg-white/[0.06] text-slate-300';
}

export function RosterAdminPanel({
  getAuthToken,
  choices,
  accounts,
  auditEvents,
  headAdminSetup,
  headAdminUsername,
  onRefresh,
}: RosterAdminPanelProps) {
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Approved choice form
  const [choiceName, setChoiceName] = useState('');
  const [choiceSlot, setChoiceSlot] = useState<RosterSlot>('front_desk');
  const [confirmDeleteChoiceId, setConfirmDeleteChoiceId] = useState<string | null>(null);

  // Staff account form
  const [acctUsername, setAcctUsername] = useState('');
  const [acctDisplayName, setAcctDisplayName] = useState('');
  const [acctPassword, setAcctPassword] = useState('');
  const [acctSlot, setAcctSlot] = useState<RosterSlot>('front_desk');
  const [resetId, setResetId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [confirmDeleteAcctId, setConfirmDeleteAcctId] = useState<string | null>(null);

  // Head Admin credential update form
  const [adminUser, setAdminUser] = useState(headAdminUsername ?? '');
  const [adminPass, setAdminPass] = useState('');
  const [adminPassConfirm, setAdminPassConfirm] = useState('');

  async function runAction(task: (token: string) => Promise<void>, successMessage: string) {
    setNotice(null);
    setBusy(true);
    try {
      const token = await getAuthToken();
      if (!token) {
        throw new Error('Your session token is unavailable. Please sign in again.');
      }
      await task(token);
      await onRefresh();
      setNotice({ kind: 'success', text: successMessage });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save changes.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddChoice(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = choiceName.trim();
    if (!trimmed) {
      setNotice({ kind: 'error', text: 'Enter the staff name to approve.' });
      return;
    }
    await runAction(
      async (token) => {
        await createStaffChoice(token, trimmed, choiceSlot);
        setChoiceName('');
      },
      `Added "${trimmed}" to approved staff choices.`
    );
  }

  async function handleAddAccount(e: React.FormEvent) {
    e.preventDefault();
    const u = acctUsername.trim();
    const d = acctDisplayName.trim();
    if (!u || !d || !acctPassword) {
      setNotice({ kind: 'error', text: 'Fill in username, display name, and password.' });
      return;
    }
    await runAction(
      async (token) => {
        await createStaffAccount(token, {
          username: u,
          displayName: d,
          password: acctPassword,
          assignedSlot: acctSlot,
        });
        setAcctUsername('');
        setAcctDisplayName('');
        setAcctPassword('');
      },
      `Created staff login "${u}".`
    );
  }

  async function handleResetStaffPassword(accountId: string) {
    if (!resetPassword) {
      setNotice({ kind: 'error', text: 'Enter a new password.' });
      return;
    }
    await runAction(
      async (token) => {
        await updateStaffAccount(token, accountId, { password: resetPassword });
        setResetId(null);
        setResetPassword('');
      },
      'Staff password updated.'
    );
  }

  async function handleUpdateHeadAdmin(e: React.FormEvent) {
    e.preventDefault();
    if (adminPass !== adminPassConfirm) {
      setNotice({ kind: 'error', text: 'New Head Admin passwords do not match.' });
      return;
    }
    const targetUser = (adminUser || headAdminUsername || '').trim();
    if (!targetUser || !adminPass) {
      setNotice({ kind: 'error', text: 'Enter both username and new password.' });
      return;
    }
    await runAction(
      async (token) => {
        await updateHeadAdminPassword(token, targetUser, adminPass);
        setAdminPass('');
        setAdminPassConfirm('');
      },
      'Head Admin username & password updated.'
    );
  }

  return (
    <div className="space-y-6">
      {notice ? (
        <div
          role="status"
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            notice.kind === 'error'
              ? 'border-rose-400/35 bg-rose-500/15 text-rose-200'
              : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      {/* Top row: Approved Choices & Staff Logins */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* 1. Approved Staff Roster Choices */}
        <section className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
                <Users className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-white">Approved Staff Choices</h2>
                <p className="text-[11px] text-slate-400">
                  Staff can ONLY click names you add here when checking in on the Staff Portal.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRefresh()}
              aria-label="Refresh roster choices"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <form onSubmit={(e) => void handleAddChoice(e)} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              maxLength={80}
              value={choiceName}
              onChange={(e) => setChoiceName(e.target.value)}
              placeholder="Staff full name"
              className="glass-input rounded-xl px-3 py-2 text-xs sm:col-span-5"
            />
            <select
              value={choiceSlot}
              onChange={(e) => setChoiceSlot(e.target.value as RosterSlot)}
              aria-label="Allowed shift slot"
              className="glass-input rounded-xl px-2.5 py-2 text-xs sm:col-span-5"
            >
              {SLOT_OPTIONS.map((slot) => (
                <option key={slot} value={slot} className="bg-slate-900">
                  {ROSTER_SLOT_LABELS[slot]}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={busy}
              className="btn-glow-primary inline-flex items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-2"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </form>

          <div className="space-y-2">
            {choices.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/15 px-4 py-6 text-center text-xs text-slate-400">
                No approved staff names yet. Add your Daytime, Night Time, and Utility staff above.
              </p>
            ) : (
              choices.map((c) => (
                <div
                  key={c.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
                    c.active
                      ? 'border-white/10 bg-white/[0.03]'
                      : 'border-white/[0.06] bg-white/[0.015] opacity-65'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">{c.name}</p>
                    <p className="text-[10px] text-slate-400">{ROSTER_SLOT_LABELS[c.allowedSlot]}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          async (token) => {
                            await updateStaffChoice(token, c.id, { active: !c.active });
                          },
                          c.active
                            ? `Hidden "${c.name}" from staff check-in.`
                            : `Activated "${c.name}" for staff check-in.`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] font-medium text-slate-200 hover:bg-white/10"
                    >
                      {c.active ? <Eye className="h-3 w-3 text-emerald-300" /> : <EyeOff className="h-3 w-3" />}
                      {c.active ? 'Active' : 'Hidden'}
                    </button>

                    {confirmDeleteChoiceId === c.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setConfirmDeleteChoiceId(null);
                            void runAction(
                              async (token) => {
                                await deleteStaffChoice(token, c.id);
                              },
                              `Removed "${c.name}".`
                            );
                          }}
                          className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteChoiceId(null)}
                          className="rounded-lg border border-white/10 px-2 py-1 text-[10px] text-slate-300"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDeleteChoiceId(c.id)}
                        aria-label={`Remove ${c.name}`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-rose-400/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* 2. Staff Portal Login Accounts (No Google Needed) */}
        <section className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-violet-400/35 bg-violet-500/15 text-violet-300">
              <UserPlus className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-white">Staff Login Accounts</h2>
              <p className="text-[11px] text-slate-400">
                Create username &amp; password logins for staff (no Google account needed).
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleAddAccount(e)} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              maxLength={40}
              value={acctUsername}
              onChange={(e) => setAcctUsername(e.target.value)}
              placeholder="Username (e.g. frontdesk1)"
              className="glass-input rounded-xl px-3 py-2 text-xs"
            />
            <input
              type="text"
              maxLength={80}
              value={acctDisplayName}
              onChange={(e) => setAcctDisplayName(e.target.value)}
              placeholder="Display name"
              className="glass-input rounded-xl px-3 py-2 text-xs"
            />
            <input
              type="password"
              maxLength={120}
              value={acctPassword}
              onChange={(e) => setAcctPassword(e.target.value)}
              placeholder="Password (min 8 chars)"
              className="glass-input rounded-xl px-3 py-2 text-xs"
            />
            <div className="flex gap-2">
              <select
                value={acctSlot}
                onChange={(e) => setAcctSlot(e.target.value as RosterSlot)}
                aria-label="Assigned staff role"
                className="glass-input min-w-0 flex-1 rounded-xl px-2.5 py-2 text-xs"
              >
                {SLOT_OPTIONS.map((slot) => (
                  <option key={slot} value={slot} className="bg-slate-900">
                    {ROSTER_SLOT_LABELS[slot]}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy}
                className="btn-glow-primary shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                Create
              </button>
            </div>
          </form>

          <div className="space-y-2">
            {accounts.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/15 px-4 py-6 text-center text-xs text-slate-400">
                No staff accounts created yet. Staff can sign in once you create an account above.
              </p>
            ) : (
              accounts.map((a) => (
                <div
                  key={a.id}
                  className={`space-y-2 rounded-xl border px-3.5 py-2.5 ${
                    a.active
                      ? 'border-white/10 bg-white/[0.03]'
                      : 'border-white/[0.06] bg-white/[0.015] opacity-65'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-white">
                        {a.displayName}{' '}
                        <span className="font-mono text-[10px] font-normal text-slate-400">
                          @{a.username}
                        </span>
                      </p>
                      <p className="text-[10px] text-slate-400">{ROSTER_SLOT_LABELS[a.assignedSlot]}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setResetId(resetId === a.id ? null : a.id);
                          setResetPassword('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-white/10"
                      >
                        <KeyRound className="h-3 w-3 text-amber-300" />
                        Reset
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            async (token) => {
                              await updateStaffAccount(token, a.id, { active: !a.active });
                            },
                            a.active
                              ? `Disabled login "@${a.username}".`
                              : `Enabled login "@${a.username}".`
                          )
                        }
                        className={`rounded-lg border px-2 py-1 text-[10px] font-medium ${
                          a.active
                            ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                            : 'border-white/15 bg-white/[0.05] text-slate-400'
                        }`}
                      >
                        {a.active ? 'Enabled' : 'Disabled'}
                      </button>

                      {confirmDeleteAcctId === a.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setConfirmDeleteAcctId(null);
                              void runAction(
                                async (token) => {
                                  await deleteStaffAccount(token, a.id);
                                },
                                `Deleted staff login "@${a.username}".`
                              );
                            }}
                            className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAcctId(null)}
                            className="rounded-lg border border-white/10 px-2 py-1 text-[10px] text-slate-300"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteAcctId(a.id)}
                          aria-label={`Delete ${a.username}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-rose-400/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {resetId === a.id ? (
                    <div className="flex gap-2 border-t border-white/10 pt-2">
                      <input
                        type="password"
                        value={resetPassword}
                        onChange={(e) => setResetPassword(e.target.value)}
                        placeholder="New password (min 8 chars)"
                        className="glass-input min-w-0 flex-1 rounded-lg px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleResetStaffPassword(a.id)}
                        className="rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                      >
                        Save
                      </button>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Bottom row: Head Admin Username/Pass & Audit Trail */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="glass-panel rounded-2xl p-5 space-y-4 xl:col-span-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-400/35 bg-indigo-500/15 text-indigo-300">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-white">Head Admin Username &amp; Password</h2>
              <p className="text-[11px] text-slate-400">
                Allows Head Admin sign-in without Google for quick roster &amp; bypass access.
              </p>
            </div>
          </div>

          {headAdminSetup?.envConfigured ? (
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-100">
              <div className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                Managed securely via environment settings
              </div>
              <p className="mt-1 text-[11px] text-emerald-200/80">
                Current username:{' '}
                <strong className="font-mono">{headAdminUsername ?? 'configured'}</strong>. Update{' '}
                <code className="font-mono">HEAD_ADMIN_USERNAME</code> and{' '}
                <code className="font-mono">HEAD_ADMIN_PASSWORD</code> in your server environment to
                change it.
              </p>
            </div>
          ) : (
            <form onSubmit={(e) => void handleUpdateHeadAdmin(e)} className="space-y-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-300">
                  Username
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={adminUser || headAdminUsername || ''}
                  onChange={(e) => setAdminUser(e.target.value)}
                  placeholder="headadmin"
                  className="glass-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-300">
                  New password
                </label>
                <input
                  type="password"
                  maxLength={120}
                  value={adminPass}
                  onChange={(e) => setAdminPass(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="glass-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-300">
                  Confirm password
                </label>
                <input
                  type="password"
                  maxLength={120}
                  value={adminPassConfirm}
                  onChange={(e) => setAdminPassConfirm(e.target.value)}
                  placeholder="Repeat password"
                  className="glass-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="btn-glow-primary w-full rounded-xl py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {headAdminSetup?.claimed ? 'Update Head Admin Login' : 'Set Head Admin Login'}
              </button>
            </form>
          )}
        </section>

        <section className="glass-panel rounded-2xl overflow-hidden xl:col-span-7">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-violet-300" />
              <h2 className="text-sm font-semibold text-white">
                Staff Check-in &amp; Bypass History ({auditEvents.length})
              </h2>
            </div>
            <span className="text-[11px] text-slate-400">Latest first</span>
          </div>

          {auditEvents.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-slate-400">
              No staff check-in, roster, or bypass events logged yet.
            </div>
          ) : (
            <div className="thin-scroll max-h-80 overflow-y-auto divide-y divide-white/[0.06]">
              {auditEvents.slice(0, 40).map((ev) => (
                <div key={ev.id} className="flex flex-wrap items-start justify-between gap-2 px-5 py-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${actionBadgeClass(
                          ev.action
                        )}`}
                      >
                        {ev.action}
                      </span>
                      <span className="font-semibold text-white">{ev.actorName}</span>
                      <span className="text-[10px] text-slate-400">
                        ({ev.actorRole === 'head_admin' ? 'Head Admin' : 'Staff'})
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300">{ev.summary}</p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-slate-400">
                    {new Date(ev.timestamp).toLocaleString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
