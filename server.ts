import 'dotenv/config';
import crypto from 'crypto';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  checkHeadAdminPasswordLogin,
  cleanText,
  DutySlotKey,
  getHeadAdminSetupStatus,
  hashPassword,
  isSlotAllowed,
  isValidDutyStatus,
  isValidIsoDate,
  isValidRosterSlot,
  makeDefaultShift,
  pushAuditEvent,
  readAuthStore,
  ServerDutyShift,
  SessionPayload,
  signSessionToken,
  stripAccountSecret,
  validatePassword,
  validateUsername,
  verifyPassword,
  verifySessionToken,
  writeAuthStore,
} from './serverAuthStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

interface FirebasePublicConfig {
  apiKey?: string;
  projectId?: string;
  firestoreDatabaseId?: string;
}

function readFirebaseConfig(): FirebasePublicConfig {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    return JSON.parse(raw) as FirebasePublicConfig;
  } catch {
    return {};
  }
}

const FIREBASE_CONFIG = readFirebaseConfig();
const FIREBASE_API_KEY = typeof FIREBASE_CONFIG.apiKey === 'string' ? FIREBASE_CONFIG.apiKey : '';
const FIREBASE_PROJECT_ID = typeof FIREBASE_CONFIG.projectId === 'string' ? FIREBASE_CONFIG.projectId : '';
const FIRESTORE_DB_ID =
  typeof FIREBASE_CONFIG.firestoreDatabaseId === 'string'
    ? FIREBASE_CONFIG.firestoreDatabaseId
    : '(default)';

function getRelayMode(): 'service_account' | 'webhook' | 'single_admin_oauth' {
  if (
    process.env.GOOGLE_SHEETS_SERVICE_ACCOUNT_EMAIL?.trim() &&
    process.env.GOOGLE_SHEETS_SERVICE_ACCOUNT_PRIVATE_KEY?.trim() &&
    process.env.GOOGLE_SHEETS_BACKUP_SPREADSHEET_ID?.trim()
  ) {
    return 'service_account';
  }
  if (process.env.SHEETS_OWNER_WEBHOOK_URL?.trim()) {
    return 'webhook';
  }
  return 'single_admin_oauth';
}

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  idToken: string;
}

function readBearerToken(req: Request): string {
  const header = req.headers.authorization ?? '';
  if (!header.startsWith('Bearer ')) return '';
  return header.slice('Bearer '.length).trim();
}

async function verifyFirebaseBearerToken(req: Request): Promise<VerifiedUser | null> {
  const idToken = readBearerToken(req);
  if (!idToken || idToken.length > 4096 || !FIREBASE_API_KEY) return null;
  if (idToken.split('.').length !== 3) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user?.email || !user.emailVerified) return null;
    return {
      uid: user.localId,
      email: user.email.toLowerCase(),
      emailVerified: true,
      idToken,
    };
  } catch {
    return null;
  }
}

async function isFirebaseUserHeadAdmin(user: VerifiedUser): Promise<boolean> {
  const envHeadEmail = process.env.HEAD_ADMIN_EMAIL?.trim().toLowerCase() ?? '';
  if (envHeadEmail !== '' && user.email === envHeadEmail) return true;
  if (!FIREBASE_PROJECT_ID) return false;

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIREBASE_PROJECT_ID
    )}/databases/${encodeURIComponent(FIRESTORE_DB_ID)}/documents/admins/${encodeURIComponent(
      user.uid
    )}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${user.idToken}` },
    });
    if (!res.ok) return false;
    const doc = (await res.json()) as {
      fields?: { role?: { stringValue?: string } };
    };
    return doc.fields?.role?.stringValue === 'admin';
  } catch {
    return false;
  }
}

interface AuthenticatedActor {
  uid: string;
  username: string;
  displayName: string;
  role: 'head_admin' | 'staff';
  source: 'firebase' | 'custom';
}

async function resolveActor(req: Request): Promise<AuthenticatedActor | null> {
  const token = readBearerToken(req);
  if (!token) return null;

  // Custom HMAC-signed 2-part token for username/password sessions
  if (token.split('.').length === 2) {
    const session: SessionPayload | null = verifySessionToken(token);
    if (!session) return null;
    return {
      uid: session.sub,
      username: session.username,
      displayName: session.displayName,
      role: session.role,
      source: 'custom',
    };
  }

  // Firebase ID token (3-part JWT) for Google-authenticated Head Admin
  const fbUser = await verifyFirebaseBearerToken(req);
  if (!fbUser) return null;
  const head = await isFirebaseUserHeadAdmin(fbUser);
  return {
    uid: fbUser.uid,
    username: fbUser.email,
    displayName: fbUser.email.split('@')[0],
    role: head ? 'head_admin' : 'staff',
    source: 'firebase',
  };
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

let cachedServiceToken: { token: string; expiresAt: number } | null = null;

async function getServiceAccountAccessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedServiceToken && cachedServiceToken.expiresAt - 60 > now) {
    return cachedServiceToken.token;
  }

  const clientEmail = process.env.GOOGLE_SHEETS_SERVICE_ACCOUNT_EMAIL?.trim() ?? '';
  const privateKeyRaw = process.env.GOOGLE_SHEETS_SERVICE_ACCOUNT_PRIVATE_KEY ?? '';
  const privateKey = privateKeyRaw.replace(/\\n/g, '\n');

  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now,
    })
  );

  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const signature = base64Url(signer.sign(privateKey));
  const assertion = `${unsigned}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!tokenRes.ok) {
    throw new Error('Unable to authenticate server-side Google Sheets account.');
  }

  const body = (await tokenRes.json()) as { access_token: string; expires_in?: number };
  cachedServiceToken = {
    token: body.access_token,
    expiresAt: now + (body.expires_in ?? 3500),
  };
  return body.access_token;
}

async function writeTabsWithServiceAccount(
  spreadsheetId: string,
  tabData: Record<string, (string | number | boolean)[][]>
): Promise<void> {
  const token = await getServiceAccountAccessToken();
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`;
  const authHeaders = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const metaRes = await fetch(`${base}?fields=sheets.properties.title`, {
    headers: authHeaders,
  });
  if (!metaRes.ok) {
    throw new Error('Server account cannot access the target spreadsheet.');
  }
  const meta = (await metaRes.json()) as {
    sheets?: Array<{ properties: { title: string } }>;
  };
  const existingTitles = (meta.sheets ?? []).map((s) => s.properties.title);
  const requiredTabs = Object.keys(tabData);
  const missing = requiredTabs.filter((t) => !existingTitles.includes(t));

  if (missing.length > 0) {
    await fetch(`${base}:batchUpdate`, {
      method: 'POST',
      headers: authHeaders,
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
    });
  }

  const quoted = (t: string) => `'${t.replace(/'/g, "''")}'`;

  await fetch(`${base}/values:batchClear`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      ranges: requiredTabs.map((t) => `${quoted(t)}!A:Z`),
    }),
  });

  const writeRes = await fetch(`${base}/values:batchUpdate`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: requiredTabs.map((t) => ({
        range: `${quoted(t)}!A1`,
        values: tabData[t],
      })),
    }),
  });

  if (!writeRes.ok) {
    throw new Error('Failed to write rows to the configured spreadsheet.');
  }
}

function todayServerIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  // Server-side head admin check (keeps HEAD_ADMIN_EMAIL completely out of client JS)
  app.get('/api/auth/role', async (req: Request, res: Response) => {
    const user = await verifyFirebaseBearerToken(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const envHeadEmail = process.env.HEAD_ADMIN_EMAIL?.trim().toLowerCase() ?? '';
    const isEnvHeadAdmin = envHeadEmail !== '' && user.email === envHeadEmail;
    res.json({ isEnvHeadAdmin });
  });

  // Public non-secret auth setup status (no passwords, usernames, or emails exposed)
  app.get('/api/auth/setup-status', (_req: Request, res: Response) => {
    const store = readAuthStore();
    res.json(getHeadAdminSetupStatus(store));
  });

  // One-time claim for Head Admin username & password (locks itself immediately once set or if .env override exists)
  app.post('/api/auth/claim-admin', (req: Request, res: Response) => {
    const store = readAuthStore();
    const status = getHeadAdminSetupStatus(store);
    if (!status.needsClaim) {
      res.status(409).json({ error: 'Head Admin password login is already configured.' });
      return;
    }

    const username = validateUsername(req.body?.username);
    const password = validatePassword(req.body?.password);
    if (!username) {
      res.status(400).json({ error: 'Username must be 3–40 characters (letters, numbers, ., _, -).' });
      return;
    }
    if (!password) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const { salt, hash } = hashPassword(password);
    store.headAdmin = {
      username,
      salt,
      hash,
      claimedAt: new Date().toISOString(),
    };
    pushAuditEvent(store, {
      actorName: username,
      actorRole: 'head_admin',
      action: 'account',
      summary: 'Configured initial Head Admin username & password login',
    });
    writeAuthStore(store);

    const token = signSessionToken({
      sub: 'head_admin_local',
      username,
      displayName: 'Head Admin',
      role: 'head_admin',
    });
    res.status(201).json({
      token,
      user: {
        sub: 'head_admin_local',
        username,
        displayName: 'Head Admin',
        role: 'head_admin',
      },
    });
  });

  // Username & Password Login (Head Admin OR Staff — Staff never needs Google account)
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const mode = req.body?.mode === 'head_admin' ? 'head_admin' : 'staff';
    const username = validateUsername(req.body?.username);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!username || !password) {
      res.status(400).json({ error: 'Enter both username and password.' });
      return;
    }

    const store = readAuthStore();

    if (mode === 'head_admin') {
      const ok = checkHeadAdminPasswordLogin(store, username, password);
      if (!ok) {
        res.status(401).json({ error: 'Invalid Head Admin username or password.' });
        return;
      }
      pushAuditEvent(store, {
        actorName: username,
        actorRole: 'head_admin',
        action: 'login',
        summary: 'Head Admin signed in using username & password',
      });
      writeAuthStore(store);

      const token = signSessionToken({
        sub: 'head_admin_local',
        username,
        displayName: 'Head Admin',
        role: 'head_admin',
      });
      res.json({
        token,
        user: {
          sub: 'head_admin_local',
          username,
          displayName: 'Head Admin',
          role: 'head_admin',
        },
      });
      return;
    }

    // Staff login
    const account = store.staffAccounts.find(
      (a) => a.username.toLowerCase() === username && a.active
    );
    if (!account || !verifyPassword(password, account.salt, account.hash)) {
      res.status(401).json({ error: 'Invalid staff username or password.' });
      return;
    }

    pushAuditEvent(store, {
      actorName: account.displayName,
      actorRole: 'staff',
      action: 'login',
      summary: `Staff "${account.displayName}" signed in`,
    });
    writeAuthStore(store);

    const token = signSessionToken({
      sub: account.id,
      username: account.username,
      displayName: account.displayName,
      role: 'staff',
      assignedSlot: account.assignedSlot,
    });
    res.json({
      token,
      user: {
        sub: account.id,
        username: account.username,
        displayName: account.displayName,
        role: 'staff',
        assignedSlot: account.assignedSlot,
      },
    });
  });

  app.get('/api/auth/me', async (req: Request, res: Response) => {
    const actor = await resolveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    res.json({ user: actor });
  });

  // Shared Duty State (Staff gets choices & shifts only; Head Admin also gets staff accounts & audit log)
  app.get('/api/duty/state', async (req: Request, res: Response) => {
    const actor = await resolveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const store = readAuthStore();
    const today = todayServerIso();
    const shiftsList = Object.values(store.dutyShifts).sort((a, b) => b.date.localeCompare(a.date));

    if (actor.role === 'head_admin') {
      res.json({
        choices: store.staffChoices,
        accounts: store.staffAccounts.map(stripAccountSecret),
        dutyShifts: shiftsList,
        todayShift: store.dutyShifts[today] ?? makeDefaultShift(today),
        auditEvents: store.auditEvents.slice(0, 100),
        headAdminSetup: getHeadAdminSetupStatus(store),
        headAdminUsername: store.headAdmin?.username ?? null,
      });
      return;
    }

    res.json({
      choices: store.staffChoices.filter((c) => c.active),
      dutyShifts: shiftsList,
      todayShift: store.dutyShifts[today] ?? makeDefaultShift(today),
    });
  });

  // Staff self check-in: MUST pick from Head Admin's pre-approved choices; CANNOT overwrite another person
  app.post('/api/staff/checkin', async (req: Request, res: Response) => {
    const actor = await resolveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const date = isValidIsoDate(req.body?.date) ? req.body.date : todayServerIso();
    const slot = req.body?.slot as DutySlotKey;
    const choiceId = typeof req.body?.choiceId === 'string' ? req.body.choiceId.trim() : '';
    const action = req.body?.action === 'completed' ? 'completed' : 'on_duty';

    if (slot !== 'day' && slot !== 'night' && slot !== 'utility') {
      res.status(400).json({ error: 'Invalid shift slot.' });
      return;
    }

    const store = readAuthStore();
    const choice = store.staffChoices.find((c) => c.id === choiceId && c.active);
    if (!choice) {
      res.status(400).json({ error: 'Please select a name from the Head Admin approved roster.' });
      return;
    }
    if (!isSlotAllowed(choice.allowedSlot, slot)) {
      res.status(403).json({ error: 'That name is not assigned to this shift slot.' });
      return;
    }

    const shift: ServerDutyShift = store.dutyShifts[date] ?? makeDefaultShift(date);

    const slotLabel =
      slot === 'day'
        ? 'Front Desk (Daytime 12h)'
        : slot === 'night'
        ? 'Front Desk (Night Time 12h)'
        : 'Utility (1 Staff)';

    const currentName =
      slot === 'day'
        ? shift.dayFrontDeskName
        : slot === 'night'
        ? shift.nightFrontDeskName
        : shift.utilityName;
    const currentStatus =
      slot === 'day'
        ? shift.dayFrontDeskStatus
        : slot === 'night'
        ? shift.nightFrontDeskStatus
        : shift.utilityStatus;

    // Non-admin staff cannot overwrite someone else who is already checked in / absent
    if (
      actor.role !== 'head_admin' &&
      currentName &&
      currentName.toLowerCase() !== choice.name.toLowerCase() &&
      (currentStatus === 'on_duty' || currentStatus === 'completed' || currentStatus === 'absent')
    ) {
      res.status(409).json({
        error: `${currentName} is already recorded for ${slotLabel}. Ask the Head Admin to bypass or correct this shift.`,
      });
      return;
    }

    // Staff cannot mark someone else complete either
    if (
      actor.role !== 'head_admin' &&
      action === 'completed' &&
      currentName &&
      currentName.toLowerCase() !== choice.name.toLowerCase()
    ) {
      res.status(403).json({
        error: 'Only the checked-in staff member or Head Admin can complete this shift.',
      });
      return;
    }

    if (slot === 'day') {
      shift.dayFrontDeskName = choice.name;
      shift.dayChoiceId = choice.id;
      shift.dayFrontDeskStatus = action;
      shift.dayBypassed = false;
    } else if (slot === 'night') {
      shift.nightFrontDeskName = choice.name;
      shift.nightChoiceId = choice.id;
      shift.nightFrontDeskStatus = action;
      shift.nightBypassed = false;
    } else {
      shift.utilityName = choice.name;
      shift.utilityChoiceId = choice.id;
      shift.utilityStatus = action;
      shift.utilityBypassed = false;
    }

    shift.updatedAt = new Date().toISOString();
    shift.updatedByName = actor.displayName || actor.username;
    store.dutyShifts[date] = shift;

    pushAuditEvent(store, {
      actorName: actor.displayName || actor.username,
      actorRole: actor.role,
      action: action === 'completed' ? 'complete' : 'checkin',
      summary: `${choice.name} marked ${action === 'completed' ? 'Completed' : 'Present / On Duty'} for ${slotLabel} on ${date}`,
    });
    writeAuthStore(store);

    res.json({ shift });
  });

  // --- Head Admin Only Endpoints ---

  app.post('/api/admin/head-admin-credentials', async (req: Request, res: Response) => {
    const actor = await resolveActor(req);
    if (!actor || actor.role !== 'head_admin') {
      res.status(403).json({ error: 'Head Admin access required.' });
      return;
    }
    const store = readAuthStore();
    if (getHeadAdminSetupStatus(store).envConfigured) {
      res.status(409).json({
        error: 'Head Admin password is managed by server environment variables.',
      });
      return;
    }
    const username = validateUsername(req.body?.username);
    const password = validatePassword(req.body?.password);
    if (!username || !password) {
      res.status(400).json({
        error: 'Username must be 3–40 chars and password at least 6 chars.',
      });
      return;
    }
    const { salt, hash } = hashPassword(password);
    store.headAdmin = {
      username,
      salt,
      hash,
      claimedAt: new Date().toISOString(),
    };
    pushAuditEvent(store, {
      actorName: actor.displayName || actor.username,
      actorRole: 'head_admin',
      action: 'account',
      summary: `Updated Head Admin username & password login ("${username}")`,
    });
    writeAuthStore(store);
    res.json({ ok: true, username });
  });

  app.post('/api/admin/choices', async (req: Request, res: Response) => {
    const actor = await resolveActor(req);
    if (!actor || actor.role !== 'head_admin') {
      res.status(403).json({ error: 'Head Admin access required.' });
      return;
    }
    const name = cleanText(req.body?.name, 80);
    const allowedSlot = req.body?.allowedSlot;
    if (!name || !isValidRosterSlot(allowedSlot)) {
      res.status(400).json({ error: 'Provide a valid staff name and shift role.' });
      return;
    }
    const store = readAuthStore();
    const choice = {
      id: `ch_${crypto.randomBytes(6).toString('hex')}`,
      name,
      allowedSlot,
      active: true,
      createdAt: new Date().toISOString(),
    };
    store.staffChoices.push(choice);
    pushAuditEvent(store, {
      actorName: actor.displayName || actor.username,
      actorRole: 'head_admin',
      action: 'roster',
      summary: `Added roster choice "${name}" (${allowedSlot})`,
    });
    writeAuthStore(store);
    res.status(201).json({ choice });
  });

  app.patch('/api/admin/choices/:id', async (req: Request, res: Response) => {
    const actor = await resolveActor(req);
    if (!actor || actor.role !== 'head_admin') {
      res.status(403).json({ error: 'Head Admin access required.' });
      return;
    }
    const store = readAuthStore();
    const idx = store.staffChoices.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Roster choice not found.' });
      return;
    }
    const cur = store.staffChoices[idx];
    if (typeof req.body?.name === 'string') {
      const cleaned = cleanText(req.body.name, 80);
      if (cleaned) cur.name = cleaned;
    }
    if (isValidRosterSlot(req.body?.allowedSlot)) {
      cur.allowedSlot = req.body.allowedSlot;
    }
    if (typeof req.body?.active === 'boolean') {
      cur.active = req.body.active;
    }
    store.staffChoices[idx] = cur;
    pushAuditEvent(store, {
      actorName: actor.displayName || actor.username,
      actorRole: 'head_admin',
      action: 'roster',
      summary: `Updated roster choice "${cur.name}" (${cur.active ? 'active' : 'hidden'})`,
    });
    writeAuthStore(store);
    res.json({ choice: cur });
  });

  app.delete('/api/admin/choices/:id', async (req: Request, res: Response) => {
    const actor = await resolveActor(req);
    if (!actor || actor.role !== 'head_admin') {
      res.status(403).json({ error: 'Head Admin access required.' });
      return;
    }
    const store = readAuthStore();
    const target = store.staffChoices.find((c) => c.id === req.params.id);
    store.staffChoices = store.staffChoices.filter((c) => c.id !== req.params.id);
    if (target) {
      pushAuditEvent(store, {
        actorName: actor.displayName || actor.username,
        actorRole: 'head_admin',
        action: 'roster',
        summary: `Removed roster choice "${target.name}"`,
      });
    }
    writeAuthStore(store);
    res.json({ ok: true });
  });

  app.post('/api/admin/staff-accounts', async (req: Request, res: Response) => {
    const actor = await resolveActor(req);
    if (!actor || actor.role !== 'head_admin') {
      res.status(403).json({ error: 'Head Admin access required.' });
      return;
    }
    const username = validateUsername(req.body?.username);
    const password = validatePassword(req.body?.password);
    const displayName = cleanText(req.body?.displayName, 80);
    const assignedSlot = isValidRosterSlot(req.body?.assignedSlot)
      ? req.body.assignedSlot
      : 'front_desk';

    if (!username) {
      res.status(400).json({ error: 'Username must be 3–40 chars (letters, numbers, ., _, -).' });
      return;
    }
    if (!password) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    if (!displayName) {
      res.status(400).json({ error: 'Enter a display name for the staff account.' });
      return;
    }

    const store = readAuthStore();
    if (store.staffAccounts.some((a) => a.username.toLowerCase() === username)) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }

    const { salt, hash } = hashPassword(password);
    const account = {
      id: `stf_${crypto.randomBytes(6).toString('hex')}`,
      username,
      displayName,
      assignedSlot,
      active: true,
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };
    store.staffAccounts.push(account);
    pushAuditEvent(store, {
      actorName: actor.displayName || actor.username,
      actorRole: 'head_admin',
      action: 'account',
      summary: `Created staff login "${username}" (${displayName})`,
    });
    writeAuthStore(store);
    res.status(201).json({ account: stripAccountSecret(account) });
  });

  app.patch('/api/admin/staff-accounts/:id', async (req: Request, res: Response) => {
    const actor = await resolveActor(req);
    if (!actor || actor.role !== 'head_admin') {
      res.status(403).json({ error: 'Head Admin access required.' });
      return;
    }
    const store = readAuthStore();
    const idx = store.staffAccounts.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Staff account not found.' });
      return;
    }
    const acc = store.staffAccounts[idx];
    if (typeof req.body?.displayName === 'string') {
      const cleaned = cleanText(req.body.displayName, 80);
      if (cleaned) acc.displayName = cleaned;
    }
    if (isValidRosterSlot(req.body?.assignedSlot)) {
      acc.assignedSlot = req.body.assignedSlot;
    }
    if (typeof req.body?.active === 'boolean') {
      acc.active = req.body.active;
    }
    if (typeof req.body?.password === 'string' && req.body.password.length > 0) {
      const validPass = validatePassword(req.body.password);
      if (!validPass) {
        res.status(400).json({ error: 'New password must be at least 6 characters.' });
        return;
      }
      const { salt, hash } = hashPassword(validPass);
      acc.salt = salt;
      acc.hash = hash;
    }
    store.staffAccounts[idx] = acc;
    pushAuditEvent(store, {
      actorName: actor.displayName || actor.username,
      actorRole: 'head_admin',
      action: 'account',
      summary: `Updated staff account "${acc.username}" (${acc.active ? 'active' : 'disabled'})`,
    });
    writeAuthStore(store);
    res.json({ account: stripAccountSecret(acc) });
  });

  app.delete('/api/admin/staff-accounts/:id', async (req: Request, res: Response) => {
    const actor = await resolveActor(req);
    if (!actor || actor.role !== 'head_admin') {
      res.status(403).json({ error: 'Head Admin access required.' });
      return;
    }
    const store = readAuthStore();
    const target = store.staffAccounts.find((a) => a.id === req.params.id);
    store.staffAccounts = store.staffAccounts.filter((a) => a.id !== req.params.id);
    if (target) {
      pushAuditEvent(store, {
        actorName: actor.displayName || actor.username,
        actorRole: 'head_admin',
        action: 'account',
        summary: `Deleted staff account "${target.username}"`,
      });
    }
    writeAuthStore(store);
    res.json({ ok: true });
  });

  // Head Admin bypass / override of any date's duty shift & attendance
  app.post('/api/admin/duty/bypass', async (req: Request, res: Response) => {
    const actor = await resolveActor(req);
    if (!actor || actor.role !== 'head_admin') {
      res.status(403).json({ error: 'Head Admin access required.' });
      return;
    }
    const date = req.body?.date;
    if (!isValidIsoDate(date)) {
      res.status(400).json({ error: 'Invalid date (YYYY-MM-DD).' });
      return;
    }

    const store = readAuthStore();
    const prev = store.dutyShifts[date] ?? makeDefaultShift(date);
    const next: ServerDutyShift = {
      ...prev,
      date,
      dayFrontDeskName: cleanText(req.body?.dayFrontDeskName, 100),
      dayFrontDeskHours: cleanText(req.body?.dayFrontDeskHours, 40) || '6:00 AM – 6:00 PM',
      dayFrontDeskStatus: isValidDutyStatus(req.body?.dayFrontDeskStatus)
        ? req.body.dayFrontDeskStatus
        : prev.dayFrontDeskStatus,
      dayFrontDeskNote: cleanText(req.body?.dayFrontDeskNote, 240),
      dayBypassed: Boolean(req.body?.bypassFlag) || prev.dayBypassed,
      nightFrontDeskName: cleanText(req.body?.nightFrontDeskName, 100),
      nightFrontDeskHours: cleanText(req.body?.nightFrontDeskHours, 40) || '6:00 PM – 6:00 AM',
      nightFrontDeskStatus: isValidDutyStatus(req.body?.nightFrontDeskStatus)
        ? req.body.nightFrontDeskStatus
        : prev.nightFrontDeskStatus,
      nightFrontDeskNote: cleanText(req.body?.nightFrontDeskNote, 240),
      nightBypassed: Boolean(req.body?.bypassFlag) || prev.nightBypassed,
      utilityName: cleanText(req.body?.utilityName, 100),
      utilityStatus: isValidDutyStatus(req.body?.utilityStatus)
        ? req.body.utilityStatus
        : prev.utilityStatus,
      utilityNote: cleanText(req.body?.utilityNote, 240),
      utilityBypassed: Boolean(req.body?.bypassFlag) || prev.utilityBypassed,
      updatedAt: new Date().toISOString(),
      updatedByName: `${actor.displayName || actor.username} (Head Admin)`,
    };

    store.dutyShifts[date] = next;
    pushAuditEvent(store, {
      actorName: actor.displayName || actor.username,
      actorRole: 'head_admin',
      action: 'bypass',
      summary: `Head Admin bypass/override for ${date} — Day: ${next.dayFrontDeskName || '—'} (${next.dayFrontDeskStatus}), Night: ${next.nightFrontDeskName || '—'} (${next.nightFrontDeskStatus}), Utility: ${next.utilityName || '—'} (${next.utilityStatus})`,
    });
    writeAuthStore(store);

    res.json({ shift: next });
  });

  app.delete('/api/admin/duty/:date', async (req: Request, res: Response) => {
    const actor = await resolveActor(req);
    if (!actor || actor.role !== 'head_admin') {
      res.status(403).json({ error: 'Head Admin access required.' });
      return;
    }
    const date = req.params.date;
    if (!isValidIsoDate(date)) {
      res.status(400).json({ error: 'Invalid date.' });
      return;
    }
    const store = readAuthStore();
    delete store.dutyShifts[date];
    pushAuditEvent(store, {
      actorName: actor.displayName || actor.username,
      actorRole: 'head_admin',
      action: 'bypass',
      summary: `Head Admin deleted duty entry for ${date}`,
    });
    writeAuthStore(store);
    res.json({ ok: true });
  });

  // Public non-secret relay capability status (never exposes keys, IDs, URLs, or emails)
  app.get('/api/sheets/status', (_req: Request, res: Response) => {
    const mode = getRelayMode();
    res.json({
      serverRelayReady: mode !== 'single_admin_oauth',
      mode,
    });
  });

  // Single-account server-side spreadsheet sync (allows normal staff edits to update owner sheet)
  app.post('/api/sheets/sync', async (req: Request, res: Response) => {
    const user = await verifyFirebaseBearerToken(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const mode = getRelayMode();
    if (mode === 'single_admin_oauth') {
      res.json({ synced: false, reason: 'relay_not_configured' });
      return;
    }

    const body = req.body as {
      tabData?: Record<string, (string | number | boolean)[][]>;
      timeFrameLabel?: string;
    };

    if (!body?.tabData || typeof body.tabData !== 'object') {
      res.status(400).json({ error: 'Invalid spreadsheet payload.' });
      return;
    }

    try {
      if (mode === 'service_account') {
        const spreadsheetId = process.env.GOOGLE_SHEETS_BACKUP_SPREADSHEET_ID?.trim() ?? '';
        await writeTabsWithServiceAccount(spreadsheetId, body.tabData);
        res.json({ synced: true, mode });
        return;
      }

      if (mode === 'webhook') {
        const webhookUrl = process.env.SHEETS_OWNER_WEBHOOK_URL?.trim() ?? '';
        const webhookSecret = process.env.SHEETS_OWNER_WEBHOOK_SECRET?.trim() ?? '';
        const hookRes = await fetch(webhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(webhookSecret ? { 'X-Webhook-Secret': webhookSecret } : {}),
          },
          body: JSON.stringify({
            tabData: body.tabData,
            timeFrameLabel: body.timeFrameLabel ?? 'All time to present',
            syncedBy: user.email,
            syncedAt: new Date().toISOString(),
          }),
        });
        if (!hookRes.ok) {
          throw new Error('Spreadsheet relay webhook rejected the update.');
        }
        res.json({ synced: true, mode });
        return;
      }
    } catch {
      res.status(502).json({ error: 'Unable to update backup spreadsheet right now.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

void startServer();
