import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type RosterSlot = 'day' | 'night' | 'front_desk' | 'utility';
export type DutySlotKey = 'day' | 'night' | 'utility';
export type DutyStatus = 'scheduled' | 'on_duty' | 'completed' | 'absent' | 'off';

export interface StaffChoice {
  id: string;
  name: string;
  allowedSlot: RosterSlot;
  active: boolean;
  createdAt: string;
}

export interface StaffAccountPublic {
  id: string;
  username: string;
  displayName: string;
  assignedSlot: RosterSlot;
  active: boolean;
  createdAt: string;
}

export interface StaffAccountStored extends StaffAccountPublic {
  salt: string;
  hash: string;
}

export interface HeadAdminCreds {
  username: string;
  salt: string;
  hash: string;
  claimedAt: string;
}

export interface ServerDutyShift {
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

export interface ServerAuditEvent {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: 'head_admin' | 'staff';
  action: 'login' | 'checkin' | 'complete' | 'bypass' | 'roster' | 'account';
  summary: string;
}

export interface AuthStoreData {
  headAdmin: HeadAdminCreds | null;
  staffAccounts: StaffAccountStored[];
  staffChoices: StaffChoice[];
  dutyShifts: Record<string, ServerDutyShift>;
  auditEvents: ServerAuditEvent[];
}

export interface SessionPayload {
  sub: string;
  username: string;
  displayName: string;
  role: 'head_admin' | 'staff';
  assignedSlot?: RosterSlot;
  exp: number;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_FILE = path.resolve(DATA_DIR, 'auth-store.json');
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SESSION_SECRET;
}

function emptyStore(): AuthStoreData {
  return {
    headAdmin: null,
    staffAccounts: [],
    staffChoices: [],
    dutyShifts: {},
    auditEvents: [],
  };
}

export function readAuthStore(): AuthStoreData {
  try {
    if (!fs.existsSync(STORE_FILE)) return emptyStore();
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AuthStoreData>;
    return {
      headAdmin: parsed.headAdmin ?? null,
      staffAccounts: Array.isArray(parsed.staffAccounts) ? parsed.staffAccounts : [],
      staffChoices: Array.isArray(parsed.staffChoices) ? parsed.staffChoices : [],
      dutyShifts: parsed.dutyShifts && typeof parsed.dutyShifts === 'object' ? parsed.dutyShifts : {},
      auditEvents: Array.isArray(parsed.auditEvents) ? parsed.auditEvents : [],
    };
  } catch {
    return emptyStore();
  }
}

export function writeAuthStore(data: AuthStoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
  const tmpFile = path.resolve(DATA_DIR, `auth-store.${process.pid}.${Date.now()}.tmp`);
  if (!tmpFile.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid store path');
  }
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, STORE_FILE);
}

export function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function safeEqualText(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function base64UrlEncode(value: string): string {
  return Buffer.from(value, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(value: string): string {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const mod = padded.length % 4;
  const normalized = mod === 0 ? padded : padded + '='.repeat(4 - mod);
  return Buffer.from(normalized, 'base64').toString('utf8');
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 12; // 12-hour shift session
  const encodedPayload = base64UrlEncode(JSON.stringify({ ...payload, exp }));
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  return `${encodedPayload}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encodedPayload, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encodedPayload)
      .digest('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
    if (!safeEqualText(sig, expectedSig)) return null;
    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as SessionPayload;
    if (!parsed?.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (parsed.role !== 'head_admin' && parsed.role !== 'staff') return null;
    if (!parsed.sub || !parsed.username) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function validateUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(trimmed)) return null;
  return trimmed;
}

export function validatePassword(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.length < 6 || raw.length > 128) return null;
  return raw;
}

export function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function isValidIsoDate(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(raw);
}

export function isValidDutyStatus(raw: unknown): raw is DutyStatus {
  return (
    raw === 'scheduled' ||
    raw === 'on_duty' ||
    raw === 'completed' ||
    raw === 'absent' ||
    raw === 'off'
  );
}

export function isValidRosterSlot(raw: unknown): raw is RosterSlot {
  return raw === 'day' || raw === 'night' || raw === 'front_desk' || raw === 'utility';
}

export function isSlotAllowed(allowed: RosterSlot, target: DutySlotKey): boolean {
  if (allowed === target) return true;
  if (allowed === 'front_desk' && (target === 'day' || target === 'night')) return true;
  return false;
}

export function getHeadAdminSetupStatus(store: AuthStoreData): {
  envConfigured: boolean;
  claimed: boolean;
  needsClaim: boolean;
} {
  const envUser = process.env.HEAD_ADMIN_USERNAME?.trim() ?? '';
  const envPass = process.env.HEAD_ADMIN_PASSWORD ?? '';
  const envConfigured = envUser.length >= 3 && envPass.length >= 6;
  const claimed = store.headAdmin !== null;
  return {
    envConfigured,
    claimed,
    needsClaim: !envConfigured && !claimed,
  };
}

export function checkHeadAdminPasswordLogin(
  store: AuthStoreData,
  username: string,
  password: string
): boolean {
  const envUser = process.env.HEAD_ADMIN_USERNAME?.trim().toLowerCase() ?? '';
  const envPass = process.env.HEAD_ADMIN_PASSWORD ?? '';
  if (envUser.length >= 3 && envPass.length >= 6) {
    return safeEqualText(username, envUser) && safeEqualText(password, envPass);
  }
  if (!store.headAdmin) return false;
  if (!safeEqualText(username, store.headAdmin.username.toLowerCase())) return false;
  return verifyPassword(password, store.headAdmin.salt, store.headAdmin.hash);
}

export function pushAuditEvent(
  store: AuthStoreData,
  event: Omit<ServerAuditEvent, 'id' | 'timestamp'>
): void {
  store.auditEvents.unshift({
    id: `ev_${crypto.randomBytes(6).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...event,
  });
  if (store.auditEvents.length > 300) {
    store.auditEvents = store.auditEvents.slice(0, 300);
  }
}

export function makeDefaultShift(date: string): ServerDutyShift {
  return {
    date,
    dayFrontDeskName: '',
    dayFrontDeskHours: '6:00 AM – 6:00 PM',
    dayFrontDeskStatus: 'scheduled',
    dayFrontDeskNote: '',
    nightFrontDeskName: '',
    nightFrontDeskHours: '6:00 PM – 6:00 AM',
    nightFrontDeskStatus: 'scheduled',
    nightFrontDeskNote: '',
    utilityName: '',
    utilityStatus: 'scheduled',
    utilityNote: '',
    updatedAt: new Date().toISOString(),
    updatedByName: 'System',
  };
}

export function stripAccountSecret(acc: StaffAccountStored): StaffAccountPublic {
  return {
    id: acc.id,
    username: acc.username,
    displayName: acc.displayName,
    assignedSlot: acc.assignedSlot,
    active: acc.active,
    createdAt: acc.createdAt,
  };
}
