import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Link2,
  RefreshCw,
  ShieldCheck,
  Unlink,
  X,
} from 'lucide-react';
import {
  BackupTabInspection,
  BackupTimeFrame,
  CrmSnapshotPayload,
  extractSpreadsheetId,
  filterCrmDataByTimeFrame,
  SheetsAuthError,
  TimeFrameSelection,
} from '../lib/googleSheetsService';
import { todayIso } from '../lib/format';
import { SheetsSyncConfig } from '../types/models';

interface SheetsBackupViewProps {
  isHeadAdmin: boolean;
  hasSheetsToken: boolean;
  serverRelayReady: boolean;
  serverRelayMode: 'service_account' | 'webhook' | 'single_admin_oauth';
  isSyncing: boolean;
  syncError: string | null;
  lastLocalSyncTime: string | null;
  config: SheetsSyncConfig | null;
  liveData: CrmSnapshotPayload;
  onConnectGoogleSheets: () => Promise<boolean>;
  onCreateAndSyncNew: (title: string, timeFrame: TimeFrameSelection) => Promise<void>;
  onLinkExistingAndSync: (spreadsheetId: string, timeFrame: TimeFrameSelection) => Promise<void>;
  onManualSync: (timeFrame: TimeFrameSelection) => Promise<void>;
  onCreateBackupCopy: (timeFrame: TimeFrameSelection) => Promise<void>;
  onToggleAutoSync: (enabled: boolean) => Promise<void>;
  onInspectBackup: () => Promise<BackupTabInspection[]>;
  onDisconnect: () => Promise<void>;
}

type ConfirmAction =
  | { kind: 'sync' }
  | { kind: 'copy' }
  | { kind: 'create'; title: string }
  | { kind: 'link'; spreadsheetId: string }
  | { kind: 'enable_auto_sync' }
  | { kind: 'disconnect' }
  | null;

const TIME_FRAME_OPTIONS: Array<{ value: BackupTimeFrame; label: string }> = [
  { value: 'all', label: 'All time to present' },
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'Last 7 days' },
  { value: 'month', label: 'This month' },
  { value: 'custom', label: 'Custom range' },
];

function maskSpreadsheetId(id: string): string {
  if (id.length <= 10) return '••••••••';
  return `••••••••••${id.slice(-6)}`;
}

export function SheetsBackupView({
  isHeadAdmin,
  hasSheetsToken,
  serverRelayReady,
  serverRelayMode,
  isSyncing,
  syncError,
  lastLocalSyncTime,
  config,
  liveData,
  onConnectGoogleSheets,
  onCreateAndSyncNew,
  onLinkExistingAndSync,
  onManualSync,
  onCreateBackupCopy,
  onToggleAutoSync,
  onInspectBackup,
  onDisconnect,
}: SheetsBackupViewProps) {
  const today = todayIso();
  const [newTitle, setNewTitle] = useState(`Bookify CRM Backup — ${today}`);
  const [linkInput, setLinkInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [inspection, setInspection] = useState<BackupTabInspection[] | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [showFullId, setShowFullId] = useState(false);

  const [timeFrameMode, setTimeFrameMode] = useState<BackupTimeFrame>('all');
  const [customStart, setCustomStart] = useState(today);
  const [customEnd, setCustomEnd] = useState(today);

  const timeFrame: TimeFrameSelection = useMemo(
    () => ({
      mode: timeFrameMode,
      startDate: timeFrameMode === 'custom' ? customStart : undefined,
      endDate: timeFrameMode === 'custom' ? customEnd : undefined,
    }),
    [timeFrameMode, customStart, customEnd]
  );

  const preview = useMemo(
    () => filterCrmDataByTimeFrame(liveData, timeFrame),
    [liveData, timeFrame]
  );

  const rowSummaryText = `${preview.filtered.rooms.length} rooms, ${preview.filtered.bookings.length} bookings, ${preview.filtered.foodItems.length} snacks & drinks, ${preview.filtered.foodOrders.length} sales, and ${preview.filtered.auditLogs.length} history logs`;

  const canWriteWithOAuth = hasSheetsToken;

  async function runConfirmedAction() {
    if (!confirmAction) return;
    setActionBusy(true);
    setLocalError(null);
    try {
      if (confirmAction.kind === 'create') {
        await onCreateAndSyncNew(confirmAction.title, timeFrame);
      } else if (confirmAction.kind === 'link') {
        await onLinkExistingAndSync(confirmAction.spreadsheetId, timeFrame);
        setLinkInput('');
      } else if (confirmAction.kind === 'sync') {
        await onManualSync(timeFrame);
      } else if (confirmAction.kind === 'copy') {
        await onCreateBackupCopy(timeFrame);
      } else if (confirmAction.kind === 'enable_auto_sync') {
        await onToggleAutoSync(true);
      } else if (confirmAction.kind === 'disconnect') {
        await onDisconnect();
        setInspection(null);
      }
      setConfirmAction(null);
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        setLocalError(err.message);
      } else {
        setLocalError(err instanceof Error ? err.message : 'Unable to complete Google Sheets action.');
      }
      setConfirmAction(null);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleInspect() {
    setInspecting(true);
    setLocalError(null);
    try {
      const result = await onInspectBackup();
      setInspection(result);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to inspect spreadsheet.');
    } finally {
      setInspecting(false);
    }
  }

  function requestLinkExisting() {
    setLocalError(null);
    const id = extractSpreadsheetId(linkInput);
    if (!id) {
      setLocalError('Please paste a valid Google Sheets URL or spreadsheet ID.');
      return;
    }
    setConfirmAction({ kind: 'link', spreadsheetId: id });
  }

  const formattedLastSync = config?.lastSyncedAt
    ? config.lastSyncedAt.toDate().toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : lastLocalSyncTime;

  const formattedPendingAt = config?.pendingSyncAt
    ? config.pendingSyncAt.toDate().toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div className="space-y-6">
      {/* Connection Status Card */}
      <div className="glass-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="keep-white flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-950/30">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-white">
                Google Sheets Backup &amp; Recovery Sync
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Only one Google account (Head Admin) runs the backup spreadsheet. Staff edits sync
                to it automatically without staff needing Google Sheets access.
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                {hasSheetsToken ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-medium text-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Owner Google Sheets connected
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 font-medium text-amber-200">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Connect Google Sheets to create or push updates
                  </span>
                )}

                {serverRelayReady ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-0.5 font-medium text-cyan-200">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {serverRelayMode === 'service_account'
                      ? '24/7 server relay active'
                      : '24/7 webhook relay active'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/35 bg-violet-500/15 px-2.5 py-0.5 font-medium text-violet-200">
                    Single-account queue mode
                  </span>
                )}

                {config?.autoSync ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-500/15 px-2.5 py-0.5 font-medium text-sky-200">
                    Auto-sync ON
                  </span>
                ) : null}

                {config?.pendingSync ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/20 px-2.5 py-0.5 font-semibold text-amber-100">
                    <Clock className="h-3.5 w-3.5" />
                    Pending staff changes waiting to sync
                    {formattedPendingAt ? ` (${formattedPendingAt})` : ''}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onConnectGoogleSheets()}
              className="btn-glow-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white hover:opacity-95 whitespace-nowrap"
            >
              <Link2 className="h-3.5 w-3.5" />
              {hasSheetsToken ? 'Refresh Sheets Session' : 'Connect Google Sheets'}
            </button>
          </div>
        </div>

        {/* Single-account architecture explanation */}
        <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-[11px] leading-relaxed text-slate-300">
          {serverRelayReady ? (
            <>
              <strong className="text-white">Always-on staff sync is active:</strong> whenever staff
              update rooms, bookings, snacks, or sales, the server updates the single linked owner
              spreadsheet automatically without exposing credentials or requiring staff to sign into
              Google Sheets.
            </>
          ) : (
            <>
              <strong className="text-white">How single-account syncing works:</strong> normal staff
              never need Google Sheets access. Whenever staff edit the CRM, their changes are flagged
              as <em>Pending sync</em> and automatically pushed to your linked spreadsheet as soon as
              the Head Admin connects Google Sheets here. For 24/7 background updates even when the
              Head Admin is offline, configure the server relay variables listed in{' '}
              <code className="rounded bg-white/10 px-1 py-0.5 text-[10px]">.env.example</code>.
            </>
          )}
        </div>

        {(localError || syncError) ? (
          <div className="mt-4 rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200">
            {localError || syncError}
          </div>
        ) : null}
      </div>

      {/* Coverage Time Frame Selector (applies to Create, Link, Sync, and Snapshot Copy) */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <CalendarRange className="h-4 w-4 text-violet-300" />
            <h3 className="text-sm font-semibold text-white">Backup Time Frame &amp; Coverage</h3>
          </div>
          <span className="text-[11px] font-medium text-emerald-300">{preview.label}</span>
        </div>

        <div className="flex flex-wrap gap-2">
          {TIME_FRAME_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setTimeFrameMode(opt.value)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                timeFrameMode === opt.value
                  ? 'border-violet-400/45 bg-violet-500/25 text-white'
                  : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {timeFrameMode === 'custom' ? (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <span>From</span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="glass-input rounded-lg px-2.5 py-1.5 text-xs"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <span>To</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="glass-input rounded-lg px-2.5 py-1.5 text-xs"
              />
            </label>
          </div>
        ) : null}

        <p className="text-[11px] text-slate-400">
          Included in this coverage: <strong className="text-slate-200">{rowSummaryText}</strong>.
          Full master lists of rooms and snacks &amp; drinks are always included for complete
          recovery.
        </p>
      </div>

      {/* Currently Linked Spreadsheet */}
      {config ? (
        <div className="glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Linked Backup Spreadsheet
              </p>
              <h3 className="mt-1 text-base font-semibold text-white">
                {config.spreadsheetTitle}
              </h3>
              <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-slate-400">
                <span>ID: {showFullId ? config.spreadsheetId : maskSpreadsheetId(config.spreadsheetId)}</span>
                <button
                  type="button"
                  onClick={() => setShowFullId((prev) => !prev)}
                  aria-label={showFullId ? 'Hide spreadsheet ID' : 'Show spreadsheet ID'}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-white/10 text-slate-300 hover:bg-white/10"
                >
                  {showFullId ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              <p className="mt-1.5 text-xs text-slate-300">
                Last synced:{' '}
                <strong className="font-mono text-white">
                  {formattedLastSync || 'Not synced yet'}
                </strong>
                {config.lastSyncedBy ? (
                  <span className="text-slate-400"> · by {config.lastSyncedBy}</span>
                ) : null}
              </p>
              {config.lastSyncSummary ? (
                <p className="mt-0.5 text-[11px] text-slate-400">{config.lastSyncSummary}</p>
              ) : null}
              {config.pendingSync && config.pendingSyncNote ? (
                <p className="mt-1 text-[11px] text-amber-200">
                  Queued update: {config.pendingSyncNote}
                </p>
              ) : null}
            </div>

            <a
              href={config.spreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Spreadsheet
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
            <button
              type="button"
              disabled={(!canWriteWithOAuth && !serverRelayReady) || isSyncing || !isHeadAdmin}
              onClick={() => setConfirmAction({ kind: 'sync' })}
              className="btn-glow-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-45 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing…' : 'Sync Now'}
            </button>

            <button
              type="button"
              disabled={!canWriteWithOAuth || isSyncing || !isHeadAdmin}
              onClick={() => setConfirmAction({ kind: 'copy' })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/35 bg-violet-500/15 px-3.5 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/25 disabled:opacity-45 whitespace-nowrap"
            >
              <Copy className="h-3.5 w-3.5" />
              Save Snapshot Copy
            </button>

            <button
              type="button"
              disabled={!canWriteWithOAuth || inspecting}
              onClick={() => void handleInspect()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-45 whitespace-nowrap"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {inspecting ? 'Checking…' : 'Compare Backup vs CRM'}
            </button>

            {!canWriteWithOAuth && !serverRelayReady && isHeadAdmin ? (
              <button
                type="button"
                onClick={() => void onConnectGoogleSheets()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-100 hover:bg-amber-500/25 whitespace-nowrap"
              >
                <Link2 className="h-3.5 w-3.5" />
                Connect Google Sheets now
              </button>
            ) : null}

            {isHeadAdmin ? (
              <label className="ml-auto flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={config.autoSync}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setConfirmAction({ kind: 'enable_auto_sync' });
                    } else {
                      void onToggleAutoSync(false);
                    }
                  }}
                  className="h-3.5 w-3.5 rounded accent-indigo-500"
                />
                <span>Auto-sync on CRM changes</span>
              </label>
            ) : null}

            {isHeadAdmin ? (
              <button
                type="button"
                onClick={() => setConfirmAction({ kind: 'disconnect' })}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/25 whitespace-nowrap"
              >
                <Unlink className="h-3.5 w-3.5" />
                Unlink
              </button>
            ) : null}
          </div>

          {inspection ? (
            <div className="overflow-hidden rounded-xl border border-white/10">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 bg-white/[0.03] font-medium text-slate-400">
                    <th className="px-4 py-2.5">Spreadsheet Tab</th>
                    <th className="px-4 py-2.5 text-right">CRM Live Rows</th>
                    <th className="px-4 py-2.5 text-right">Backup Rows</th>
                    <th className="px-4 py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {inspection.map((row) => {
                    const matched = row.backupRows === row.liveRows;
                    return (
                      <tr key={row.tabName}>
                        <td className="px-4 py-2.5 font-medium text-white">{row.tabName}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-200 tabular-nums">
                          {row.liveRows}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-200 tabular-nums">
                          {row.backupRows}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              matched
                                ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                                : 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                            }`}
                          >
                            {matched ? 'In sync' : 'Update pending'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Create New or Connect Existing Spreadsheet */}
      {isHeadAdmin ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Create a new backup spreadsheet</h3>
            <p className="text-xs text-slate-400">
              Creates a spreadsheet with 6 tabs: Backup Summary, Rooms, Bookings, Snacks &amp;
              Drinks, Sales Orders, and Activity History for{' '}
              <strong className="text-slate-200">{preview.label}</strong>.
            </p>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Spreadsheet title"
              className="glass-input w-full rounded-xl px-3.5 py-2 text-xs"
            />
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={!canWriteWithOAuth || !newTitle.trim() || actionBusy}
                onClick={() => setConfirmAction({ kind: 'create', title: newTitle.trim() })}
                className="btn-glow-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-45"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Create &amp; Copy CRM Data
              </button>
              {!canWriteWithOAuth ? (
                <button
                  type="button"
                  onClick={() => void onConnectGoogleSheets()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-100 hover:bg-amber-500/25"
                >
                  Connect Google Sheets now
                </button>
              ) : null}
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Connect an existing spreadsheet</h3>
            <p className="text-xs text-slate-400">
              Paste the URL or ID of the owner Google Sheet to keep synced with your CRM data for{' '}
              <strong className="text-slate-200">{preview.label}</strong>.
            </p>
            <input
              type="text"
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              className="glass-input w-full rounded-xl px-3.5 py-2 text-xs"
            />
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={!canWriteWithOAuth || !linkInput.trim() || actionBusy}
                onClick={requestLinkExisting}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-45"
              >
                <Link2 className="h-3.5 w-3.5" />
                Link &amp; Sync Spreadsheet
              </button>
              {!canWriteWithOAuth ? (
                <button
                  type="button"
                  onClick={() => void onConnectGoogleSheets()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-100 hover:bg-amber-500/25"
                >
                  Connect Google Sheets now
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <div className="glass-panel rounded-2xl p-5 text-xs text-slate-300">
          Only the Head Admin manages the Google Sheets backup connection. Your CRM edits are
          automatically synced to the owner backup spreadsheet.
        </div>
      )}

      {/* Explicit Confirmation Modal for Spreadsheet Mutations */}
      {confirmAction ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="glass-panel-strong w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-base font-semibold text-white">
                {confirmAction.kind === 'create'
                  ? 'Create backup spreadsheet?'
                  : confirmAction.kind === 'link'
                  ? 'Link & update spreadsheet?'
                  : confirmAction.kind === 'sync'
                  ? 'Update linked spreadsheet?'
                  : confirmAction.kind === 'copy'
                  ? 'Create snapshot copy?'
                  : confirmAction.kind === 'enable_auto_sync'
                  ? 'Enable automatic spreadsheet updates?'
                  : 'Unlink backup spreadsheet?'}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                aria-label="Close confirmation"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-300">
              {confirmAction.kind === 'create'
                ? `This will create a new Google Sheet named "${confirmAction.title}" for ${preview.label} and copy ${rowSummaryText} into 6 organized tabs.`
                : confirmAction.kind === 'link'
                ? `This will connect spreadsheet ID "${maskSpreadsheetId(confirmAction.spreadsheetId)}" and update its CRM tabs for ${preview.label} with ${rowSummaryText}.`
                : confirmAction.kind === 'sync'
                ? `This will replace the CRM backup tabs in "${config?.spreadsheetTitle}" for ${preview.label} with the latest data (${rowSummaryText}).`
                : confirmAction.kind === 'copy'
                ? `This will create a new dated backup spreadsheet copy for ${preview.label} containing ${rowSummaryText}, leaving your main linked spreadsheet untouched.`
                : confirmAction.kind === 'enable_auto_sync'
                ? `Whenever rooms, bookings, snacks & drinks, sales, or audit logs change, "${config?.spreadsheetTitle}" will automatically update (via server relay when configured, or via your connected owner Google Sheets session).`
                : `This disconnects "${config?.spreadsheetTitle}" from the CRM. Your Google Sheet file will NOT be deleted from Google Drive.`}
            </p>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfirmAction(null)}
                className="rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void runConfirmedAction()}
                className={`rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
                  confirmAction.kind === 'disconnect'
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'btn-glow-primary hover:opacity-95'
                }`}
              >
                {actionBusy
                  ? 'Working…'
                  : confirmAction.kind === 'disconnect'
                  ? 'Unlink'
                  : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
