import { Timestamp } from 'firebase/firestore';
import {
  AuditLogRecord,
  BookingRecord,
  FoodItemRecord,
  FoodOrderRecord,
  RoomRecord,
} from '../types/models';
import { todayIso } from './format';

export const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const CRM_SHEET_TABS = {
  summary: 'Backup Summary',
  rooms: 'Rooms',
  bookings: 'Bookings',
  foodItems: 'Snacks & Drinks',
  foodOrders: 'Sales Orders',
  auditLogs: 'Activity History',
} as const;

export type BackupTimeFrame = 'all' | 'today' | 'week' | 'month' | 'custom';

export interface TimeFrameSelection {
  mode: BackupTimeFrame;
  startDate?: string;
  endDate?: string;
}

export interface CrmSnapshotPayload {
  rooms: RoomRecord[];
  bookings: BookingRecord[];
  foodItems: FoodItemRecord[];
  foodOrders: FoodOrderRecord[];
  auditLogs: AuditLogRecord[];
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetTitles: string[];
}

export interface BackupTabInspection {
  tabName: string;
  backupRows: number;
  liveRows: number;
}

export interface ServerRelayStatus {
  serverRelayReady: boolean;
  mode: 'service_account' | 'webhook' | 'single_admin_oauth';
}

export class SheetsAuthError extends Error {
  constructor(message = 'Your Google Sheets session expired. Click "Connect Google Sheets" to reconnect.') {
    super(message);
    this.name = 'SheetsAuthError';
  }
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

function addDays(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function resolveTimeFrameBounds(selection: TimeFrameSelection): {
  isAll: boolean;
  start: string;
  end: string;
  label: string;
} {
  const today = todayIso();
  if (selection.mode === 'all') {
    return { isAll: true, start: '', end: today, label: `All time to ${today}` };
  }
  if (selection.mode === 'today') {
    return { isAll: false, start: today, end: today, label: `Today (${today})` };
  }
  if (selection.mode === 'week') {
    const start = addDays(today, -6);
    return { isAll: false, start, end: today, label: `Last 7 days (${start} to ${today})` };
  }
  if (selection.mode === 'month') {
    const [y, m] = today.split('-').map(Number);
    const start = `${y}-${String(m).padStart(2, '0')}-01`;
    return { isAll: false, start, end: today, label: `This month (${start} to ${today})` };
  }
  const s = selection.startDate || today;
  const e = selection.endDate || today;
  const start = s <= e ? s : e;
  const end = s <= e ? e : s;
  return { isAll: false, start, end, label: `${start} to ${end}` };
}

function tsToIsoDate(ts: Timestamp | null | undefined): string {
  if (!ts) return '';
  const d = ts.toDate();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatTs(ts: Timestamp | null | undefined): string {
  if (!ts) return '';
  return ts.toDate().toISOString();
}

export function filterCrmDataByTimeFrame(
  data: CrmSnapshotPayload,
  selection: TimeFrameSelection
): { filtered: CrmSnapshotPayload; label: string } {
  const bounds = resolveTimeFrameBounds(selection);
  if (bounds.isAll) {
    return { filtered: data, label: bounds.label };
  }

  const bookings = data.bookings.filter(
    (b) => b.checkInDate <= bounds.end && b.checkOutDate >= bounds.start
  );

  const foodOrders = data.foodOrders.filter((o) => {
    const d = tsToIsoDate(o.createdAt);
    return d !== '' && d >= bounds.start && d <= bounds.end;
  });

  const auditLogs = data.auditLogs.filter((l) => {
    const d = tsToIsoDate(l.createdAt);
    return d !== '' && d >= bounds.start && d <= bounds.end;
  });

  // Always preserve complete master lists of rooms and snacks & drinks for recovery
  return {
    filtered: {
      rooms: data.rooms,
      bookings,
      foodItems: data.foodItems,
      foodOrders,
      auditLogs,
    },
    label: bounds.label,
  };
}

function quoteSheetTab(tabName: string): string {
  return `'${tabName.replace(/'/g, "''")}'`;
}

function buildHeaders(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

async function sheetsFetch<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        ...buildHeaders(token),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new Error('Could not reach Google Sheets. Please check your internet connection and try again.');
  }

  if (res.status === 401) {
    throw new SheetsAuthError();
  }

  if (res.status === 403) {
    let reason = '';
    try {
      const errBody = await res.json();
      reason = String(errBody?.error?.message ?? '');
    } catch {
      reason = '';
    }
    if (reason.toLowerCase().includes('has not been used') || reason.toLowerCase().includes('disabled')) {
      throw new Error(
        'Google Sheets API is not yet enabled on the Google Cloud project. Enable "Google Sheets API" in Cloud Console, wait 1 minute, and try again.'
      );
    }
    if (reason.toLowerCase().includes('insufficient')) {
      throw new SheetsAuthError(
        'Google Sheets permission was not granted during sign-in. Click "Connect Google Sheets" and check the box allowing access to spreadsheets.'
      );
    }
    throw new Error(reason || 'Access denied by Google Sheets. Make sure this Google account can edit the spreadsheet.');
  }

  if (res.status === 404) {
    throw new Error('That spreadsheet could not be found. Check the URL/ID and verify access.');
  }

  if (!res.ok) {
    let message = `Google Sheets request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) {
        message = String(errBody.error.message);
      }
    } catch {
      // keep fallback
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export function buildCrmSheetRows(
  data: CrmSnapshotPayload,
  timeFrameLabel = 'All time to present'
): Record<string, (string | number | boolean)[][]> {
  const syncedAt = new Date().toISOString();

  const summaryRows: (string | number | boolean)[][] = [
    ['Metric', 'Value'],
    ['Coverage Time Frame', timeFrameLabel],
    ['Last Updated (ISO)', syncedAt],
    ['Rooms (Master List)', data.rooms.length],
    ['Bookings in Coverage', data.bookings.length],
    ['Snacks & Drinks (Master List)', data.foodItems.length],
    ['Sales Orders in Coverage', data.foodOrders.length],
    ['Activity History Logs in Coverage', data.auditLogs.length],
  ];

  const roomRows: (string | number | boolean)[][] = [
    [
      'Room ID',
      'Room Number',
      'Floor',
      'Room Type',
      'Rate Per Night',
      'Capacity',
      'Status',
      'Current Guest',
      'Check-In',
      'Check-Out',
      'Maintenance Note',
      'Updated At',
      'Updated By UID',
      'Synced At',
    ],
    ...data.rooms.map((r) => [
      r.id,
      r.roomNumber,
      r.floor,
      r.roomType,
      r.ratePerNight,
      r.capacity,
      r.status,
      r.currentGuestName,
      r.checkInDate,
      r.checkOutDate,
      r.maintenanceNote,
      formatTs(r.updatedAt),
      r.updatedBy,
      syncedAt,
    ]),
  ];

  const bookingRows: (string | number | boolean)[][] = [
    [
      'Booking ID',
      'Room Number',
      'Room ID',
      'Guest Name',
      'Guest Contact',
      'Check-In',
      'Check-Out',
      'Nights',
      'Guests',
      'Rate Per Night',
      'SC/PWD 20% Discount',
      'Discount Amount',
      'Net Room Total',
      'Snacks & Drinks Total',
      'Combined Total Charge',
      'Status',
      'Notes',
      'Created By UID',
      'Created At',
      'Updated At',
    ],
    ...data.bookings.map((b) => [
      b.id,
      b.roomNumber,
      b.roomId,
      b.guestName,
      b.guestContact,
      b.checkInDate,
      b.checkOutDate,
      b.nights,
      b.guestCount,
      b.ratePerNight,
      b.seniorPwdDiscount ? 'Yes' : 'No',
      b.discountAmount ?? 0,
      b.roomTotal,
      b.foodTotal,
      Math.round((b.roomTotal + b.foodTotal) * 100) / 100,
      b.status,
      b.notes,
      b.createdBy,
      formatTs(b.createdAt),
      formatTs(b.updatedAt),
    ]),
  ];

  const foodItemRows: (string | number | boolean)[][] = [
    [
      'Item ID',
      'Name',
      'Category',
      'SKU',
      'Unit',
      'Price',
      'Stock',
      'Low Stock Threshold',
      'Updated At',
      'Updated By UID',
    ],
    ...data.foodItems.map((i) => [
      i.id,
      i.name,
      i.category,
      i.sku,
      i.unit,
      i.price,
      i.stock,
      i.lowStockThreshold,
      formatTs(i.updatedAt),
      i.updatedBy,
    ]),
  ];

  const foodOrderRows: (string | number | boolean)[][] = [
    [
      'Order ID',
      'Item Name',
      'Item ID',
      'Quantity',
      'Unit Price',
      'Total Amount',
      'Charge Type',
      'Room Number',
      'Booking ID',
      'Created By UID',
      'Created At',
    ],
    ...data.foodOrders.map((o) => [
      o.id,
      o.foodItemName,
      o.foodItemId,
      o.quantity,
      o.unitPrice,
      o.totalAmount,
      o.chargeType,
      o.roomNumber,
      o.bookingId,
      o.createdBy,
      formatTs(o.createdAt),
    ]),
  ];

  const auditRows: (string | number | boolean)[][] = [
    [
      'Log ID',
      'Exact Timestamp (ISO)',
      'User Name',
      'User Email',
      'Role',
      'Event Type',
      'Section',
      'Target',
      'Target ID',
      'Change Summary',
    ],
    ...data.auditLogs.map((l) => [
      l.id,
      formatTs(l.createdAt),
      l.actorName,
      l.actorEmail,
      l.actorRole,
      l.eventType,
      l.entityType,
      l.entityLabel,
      l.entityId,
      l.summary,
    ]),
  ];

  return {
    [CRM_SHEET_TABS.summary]: summaryRows,
    [CRM_SHEET_TABS.rooms]: roomRows,
    [CRM_SHEET_TABS.bookings]: bookingRows,
    [CRM_SHEET_TABS.foodItems]: foodItemRows,
    [CRM_SHEET_TABS.foodOrders]: foodOrderRows,
    [CRM_SHEET_TABS.auditLogs]: auditRows,
  };
}

export async function fetchSpreadsheetMetadata(
  spreadsheetId: string,
  token: string
): Promise<SpreadsheetMetadata> {
  const data = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties: { title: string };
    sheets?: Array<{ properties: { title: string } }>;
  }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`,
    token
  );

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Bookify CRM Backup',
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheetTitles: (data.sheets ?? []).map((s) => s.properties.title),
  };
}

export async function createBackupSpreadsheet(
  title: string,
  token: string
): Promise<SpreadsheetMetadata> {
  const sheetTabs = Object.values(CRM_SHEET_TABS);
  const created = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties: { title: string };
    sheets?: Array<{ properties: { title: string } }>;
  }>(SHEETS_API_BASE, token, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: sheetTabs.map((t, index) => ({
        properties: {
          title: t,
          index,
          gridProperties: {
            frozenRowCount: 1,
          },
        },
      })),
    }),
  });

  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || title,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    sheetTitles: (created.sheets ?? []).map((s) => s.properties.title),
  };
}

async function ensureCrmTabsExist(
  spreadsheetId: string,
  existingTitles: string[],
  requiredTitles: string[],
  token: string
): Promise<void> {
  const missing = requiredTitles.filter((t) => !existingTitles.includes(t));
  if (missing.length === 0) return;

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: missing.map((title) => ({
          addSheet: {
            properties: {
              title,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        })),
      }),
    }
  );
}

export async function syncCrmToSpreadsheet(
  spreadsheetId: string,
  data: CrmSnapshotPayload,
  token: string,
  timeFrameLabel = 'All time to present'
): Promise<{
  metadata: SpreadsheetMetadata;
  summary: string;
}> {
  const metadata = await fetchSpreadsheetMetadata(spreadsheetId, token);
  const tabData = buildCrmSheetRows(data, timeFrameLabel);
  const requiredTabs = Object.keys(tabData);

  await ensureCrmTabsExist(spreadsheetId, metadata.sheetTitles, requiredTabs, token);

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: requiredTabs.map((t) => `${quoteSheetTab(t)}!A:Z`),
      }),
    }
  );

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: requiredTabs.map((tabName) => ({
          range: `${quoteSheetTab(tabName)}!A1`,
          values: tabData[tabName],
        })),
      }),
    }
  );

  const summary = `${timeFrameLabel} · ${data.rooms.length} rooms, ${data.bookings.length} bookings, ${data.foodItems.length} items, ${data.foodOrders.length} sales, ${data.auditLogs.length} logs`;
  return { metadata, summary };
}

export async function inspectSpreadsheetBackup(
  spreadsheetId: string,
  liveData: CrmSnapshotPayload,
  token: string
): Promise<{ metadata: SpreadsheetMetadata; tabs: BackupTabInspection[] }> {
  const metadata = await fetchSpreadsheetMetadata(spreadsheetId, token);
  const dataTabs = [
    CRM_SHEET_TABS.rooms,
    CRM_SHEET_TABS.bookings,
    CRM_SHEET_TABS.foodItems,
    CRM_SHEET_TABS.foodOrders,
    CRM_SHEET_TABS.auditLogs,
  ];
  const existingDataTabs = dataTabs.filter((t) => metadata.sheetTitles.includes(t));

  const liveCounts: Record<string, number> = {
    [CRM_SHEET_TABS.rooms]: liveData.rooms.length,
    [CRM_SHEET_TABS.bookings]: liveData.bookings.length,
    [CRM_SHEET_TABS.foodItems]: liveData.foodItems.length,
    [CRM_SHEET_TABS.foodOrders]: liveData.foodOrders.length,
    [CRM_SHEET_TABS.auditLogs]: liveData.auditLogs.length,
  };

  if (existingDataTabs.length === 0) {
    return {
      metadata,
      tabs: dataTabs.map((tabName) => ({
        tabName,
        backupRows: 0,
        liveRows: liveCounts[tabName] ?? 0,
      })),
    };
  }

  const queryRanges = existingDataTabs
    .map((t) => `ranges=${encodeURIComponent(`${quoteSheetTab(t)}!A:A`)}`)
    .join('&');
  const res = await sheetsFetch<{
    valueRanges?: Array<{ range: string; values?: string[][] }>;
  }>(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchGet?${queryRanges}`, token);

  const countByTab = new Map<string, number>();
  (res.valueRanges ?? []).forEach((vr, idx) => {
    const tabName = existingDataTabs[idx];
    const totalRows = Math.max(0, (vr.values?.length ?? 0) - 1);
    countByTab.set(tabName, totalRows);
  });

  return {
    metadata,
    tabs: dataTabs.map((tabName) => ({
      tabName,
      backupRows: countByTab.get(tabName) ?? 0,
      liveRows: liveCounts[tabName] ?? 0,
    })),
  };
}

export async function fetchServerSyncStatus(): Promise<ServerRelayStatus> {
  try {
    const res = await fetch('/api/sheets/status');
    if (!res.ok) return { serverRelayReady: false, mode: 'single_admin_oauth' };
    return (await res.json()) as ServerRelayStatus;
  } catch {
    return { serverRelayReady: false, mode: 'single_admin_oauth' };
  }
}

export async function triggerServerSheetsSync(
  firebaseIdToken: string,
  data: CrmSnapshotPayload,
  timeFrameLabel = 'All time to present'
): Promise<{ synced: boolean; reason?: string }> {
  try {
    const tabData = buildCrmSheetRows(data, timeFrameLabel);
    const res = await fetch('/api/sheets/sync', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${firebaseIdToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ tabData, timeFrameLabel }),
    });
    if (!res.ok) return { synced: false, reason: 'relay_error' };
    return (await res.json()) as { synced: boolean; reason?: string };
  } catch {
    return { synced: false, reason: 'network_error' };
  }
}
