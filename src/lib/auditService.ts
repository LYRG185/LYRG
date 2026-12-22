import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  AdminRole,
  AuditEntityType,
  AuditEventType,
  SheetsSyncConfig,
} from '../types/models';
import { auth, db } from './firebase';
import { generateDocId, sanitizeIdSegment, sanitizeString } from './format';

export interface LogAuditInput {
  eventType: AuditEventType;
  entityType: AuditEntityType;
  entityId?: string;
  entityLabel?: string;
  summary: string;
  actorRole?: AdminRole;
}

let resolvedRoleHint: AdminRole | null = null;

export function setAuditActorRoleHint(role: AdminRole | null): void {
  resolvedRoleHint = role;
}

function getEffectiveActorRole(explicit?: AdminRole): AdminRole {
  if (explicit) return explicit;
  if (resolvedRoleHint) return resolvedRoleHint;
  return 'staff';
}

export async function logAuditEvent(input: LogAuditInput): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const logId = generateDocId('log');
  const email = sanitizeString(user.email ?? 'unknown@user', 160);
  const name = sanitizeString(
    user.displayName || (user.email ? user.email.split('@')[0] : 'Admin'),
    100
  );
  const summary = sanitizeString(input.summary, 320);
  if (!summary) return;

  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      actorUid: user.uid,
      actorEmail: email.length >= 3 ? email : 'unknown@user',
      actorName: name || 'Admin',
      actorRole: getEffectiveActorRole(input.actorRole),
      eventType: input.eventType,
      entityType: input.entityType,
      entityId: sanitizeIdSegment(input.entityId ?? '', 128),
      entityLabel: sanitizeString(input.entityLabel ?? '', 120),
      summary,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal so a transient log issue never blocks core operations
  }
}

export async function saveSheetsSyncConfig(
  config: Pick<
    SheetsSyncConfig,
    'spreadsheetId' | 'spreadsheetTitle' | 'spreadsheetUrl' | 'autoSync' | 'lastSyncedBy' | 'lastSyncSummary'
  > & { markSyncedNow?: boolean; clearPending?: boolean }
): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in as Head Admin to save spreadsheet sync settings.');
  }

  const payload: Record<string, unknown> = {
    spreadsheetId: sanitizeIdSegment(config.spreadsheetId, 128),
    spreadsheetTitle: sanitizeString(config.spreadsheetTitle, 160) || 'Bookify CRM Backup',
    spreadsheetUrl: sanitizeString(config.spreadsheetUrl, 300),
    autoSync: Boolean(config.autoSync),
    lastSyncedBy: sanitizeString(config.lastSyncedBy, 160),
    lastSyncSummary: sanitizeString(config.lastSyncSummary, 240),
    updatedAt: serverTimestamp(),
    updatedBy: user.uid,
  };

  if (config.markSyncedNow) {
    payload.lastSyncedAt = serverTimestamp();
  }
  if (config.clearPending) {
    payload.pendingSync = false;
    payload.pendingSyncNote = '';
  }

  await setDoc(doc(db, 'settings', 'sheetsSync'), payload, { merge: true });
}

export async function markSheetsSyncPending(note: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await updateDoc(doc(db, 'settings', 'sheetsSync'), {
      pendingSync: true,
      pendingSyncNote: sanitizeString(note, 160),
      pendingSyncAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: user.uid,
    });
  } catch {
    // Safe to ignore if no backup spreadsheet is linked yet
  }
}

export async function clearSheetsSyncConfig(): Promise<void> {
  await deleteDoc(doc(db, 'settings', 'sheetsSync'));
}
