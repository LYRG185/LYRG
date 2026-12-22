import { DutyStatus } from '../types/models';

export type RosterSlot = 'day' | 'night' | 'front_desk' | 'utility';
export type DutySlotKey = 'day' | 'night' | 'utility';

export interface StaffChoiceItem {
  id: string;
  name: string;
  allowedSlot: RosterSlot;
  active: boolean;
  createdAt: string;
}

export interface StaffAccountItem {
  id: string;
  username: string;
  displayName: string;
  assignedSlot: RosterSlot;
  active: boolean;
  createdAt: string;
}

export interface ServerDutyShiftItem {
  date: string;
  dayFrontDeskName: string;
  dayFrontDeskHours: string;
  dayFrontDeskStatus: DutyStatus;
  dayFrontDeskNote: string;
  dayChoiceId?: string;
  dayBypassed?: boolean;
  nightFrontDeskName: string;
  nightFrontDeskHours: string;
  nightFrontDeskStatus: DutyStatus;
  nightFrontDeskNote: string;
  nightChoiceId?: string;
  nightBypassed?: boolean;
  utilityName: string;
  utilityStatus: DutyStatus;
  utilityNote: string;
  utilityChoiceId?: string;
  utilityBypassed?: boolean;
  updatedAt: string;
  updatedByName: string;
}

export interface ServerAuditEventItem {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: 'head_admin' | 'staff';
  action: 'login' | 'checkin' | 'complete' | 'bypass' | 'roster' | 'account';
  summary: string;
}

export interface CustomSessionUser {
  sub: string;
  username: string;
  displayName: string;
  role: 'head_admin' | 'staff';
  assignedSlot?: RosterSlot;
}

export interface HeadAdminSetupStatus {
  envConfigured: boolean;
  claimed: boolean;
  needsClaim: boolean;
}

export interface DutyStateResponse {
  choices: StaffChoiceItem[];
  accounts?: StaffAccountItem[];
  dutyShifts: ServerDutyShiftItem[];
  todayShift: ServerDutyShiftItem;
  auditEvents?: ServerAuditEventItem[];
  headAdminSetup?: HeadAdminSetupStatus;
  headAdminUsername?: string | null;
}

export const ROSTER_SLOT_LABELS: Record<RosterSlot, string> = {
  day: 'Front Desk (Daytime only)',
  night: 'Front Desk (Night Time only)',
  front_desk: 'Front Desk (Day or Night)',
  utility: 'Utility (1 Staff)',
};

async function apiJson<T>(
  url: string,
  token: string | null,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const errMsg =
      body && typeof body === 'object' && 'error' in body
        ? String((body as { error?: unknown }).error ?? 'Request failed')
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return body as T;
}

export function fetchHeadAdminSetupStatus(): Promise<HeadAdminSetupStatus> {
  return apiJson<HeadAdminSetupStatus>('/api/auth/setup-status', null);
}

export function claimHeadAdminCredentials(
  username: string,
  password: string
): Promise<{ token: string; user: CustomSessionUser }> {
  return apiJson('/api/auth/claim-admin', null, {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function loginWithCredentials(
  mode: 'head_admin' | 'staff',
  username: string,
  password: string
): Promise<{ token: string; user: CustomSessionUser }> {
  return apiJson('/api/auth/login', null, {
    method: 'POST',
    body: JSON.stringify({ mode, username, password }),
  });
}

export function fetchDutyState(token: string): Promise<DutyStateResponse> {
  return apiJson<DutyStateResponse>('/api/duty/state', token);
}

export function submitStaffCheckin(
  token: string,
  payload: {
    date: string;
    slot: DutySlotKey;
    choiceId: string;
    action: 'present' | 'completed';
  }
): Promise<{ shift: ServerDutyShiftItem }> {
  return apiJson('/api/staff/checkin', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateHeadAdminPassword(
  token: string,
  username: string,
  password: string
): Promise<{ ok: boolean; username: string }> {
  return apiJson('/api/admin/head-admin-credentials', token, {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function createStaffChoice(
  token: string,
  name: string,
  allowedSlot: RosterSlot
): Promise<{ choice: StaffChoiceItem }> {
  return apiJson('/api/admin/choices', token, {
    method: 'POST',
    body: JSON.stringify({ name, allowedSlot }),
  });
}

export function updateStaffChoice(
  token: string,
  id: string,
  patch: Partial<Pick<StaffChoiceItem, 'name' | 'allowedSlot' | 'active'>>
): Promise<{ choice: StaffChoiceItem }> {
  return apiJson(`/api/admin/choices/${encodeURIComponent(id)}`, token, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteStaffChoice(token: string, id: string): Promise<{ ok: boolean }> {
  return apiJson(`/api/admin/choices/${encodeURIComponent(id)}`, token, {
    method: 'DELETE',
  });
}

export function createStaffAccount(
  token: string,
  payload: {
    username: string;
    password: string;
    displayName: string;
    assignedSlot: RosterSlot;
  }
): Promise<{ account: StaffAccountItem }> {
  return apiJson('/api/admin/staff-accounts', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateStaffAccount(
  token: string,
  id: string,
  patch: {
    displayName?: string;
    assignedSlot?: RosterSlot;
    active?: boolean;
    password?: string;
  }
): Promise<{ account: StaffAccountItem }> {
  return apiJson(`/api/admin/staff-accounts/${encodeURIComponent(id)}`, token, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteStaffAccount(token: string, id: string): Promise<{ ok: boolean }> {
  return apiJson(`/api/admin/staff-accounts/${encodeURIComponent(id)}`, token, {
    method: 'DELETE',
  });
}

export function bypassDutyShift(
  token: string,
  payload: {
    date: string;
    dayFrontDeskName: string;
    dayFrontDeskHours: string;
    dayFrontDeskStatus: DutyStatus;
    dayFrontDeskNote: string;
    nightFrontDeskName: string;
    nightFrontDeskHours: string;
    nightFrontDeskStatus: DutyStatus;
    nightFrontDeskNote: string;
    utilityName: string;
    utilityStatus: DutyStatus;
    utilityNote: string;
    bypassFlag?: boolean;
  }
): Promise<{ shift: ServerDutyShiftItem }> {
  return apiJson('/api/admin/duty/bypass', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteServerDutyShift(token: string, date: string): Promise<{ ok: boolean }> {
  return apiJson(`/api/admin/duty/${encodeURIComponent(date)}`, token, {
    method: 'DELETE',
  });
}
