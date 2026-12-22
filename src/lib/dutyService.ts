import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { DutyShiftFormInput } from '../types/models';
import { logAuditEvent } from './auditService';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { sanitizeString } from './format';

export const DEFAULT_DAY_SHIFT_HOURS = '6:00 AM – 6:00 PM';
export const DEFAULT_NIGHT_SHIFT_HOURS = '6:00 PM – 6:00 AM';

function isValidIsoDate(val: string): boolean {
  return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(val);
}

export async function saveDutyShift(input: DutyShiftFormInput): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to update the duty roster.');
  const date = input.date.trim();
  if (!isValidIsoDate(date)) {
    throw new Error('Please choose a valid shift date (YYYY-MM-DD).');
  }

  const updatedByName = sanitizeString(
    user.displayName || (user.email ? user.email.split('@')[0] : 'Admin'),
    100
  );

  const dayName = sanitizeString(input.dayFrontDeskName, 100);
  const nightName = sanitizeString(input.nightFrontDeskName, 100);
  const utilityName = sanitizeString(input.utilityName, 100);

  const payload = {
    date,
    dayFrontDeskName: dayName,
    dayFrontDeskHours: sanitizeString(input.dayFrontDeskHours, 40) || DEFAULT_DAY_SHIFT_HOURS,
    dayFrontDeskStatus: input.dayFrontDeskStatus,
    dayFrontDeskNote: sanitizeString(input.dayFrontDeskNote, 240),
    nightFrontDeskName: nightName,
    nightFrontDeskHours: sanitizeString(input.nightFrontDeskHours, 40) || DEFAULT_NIGHT_SHIFT_HOURS,
    nightFrontDeskStatus: input.nightFrontDeskStatus,
    nightFrontDeskNote: sanitizeString(input.nightFrontDeskNote, 240),
    utilityName,
    utilityStatus: input.utilityStatus,
    utilityNote: sanitizeString(input.utilityNote, 240),
    updatedAt: serverTimestamp(),
    updatedBy: user.uid,
    updatedByName: updatedByName || 'Admin',
  };

  const ref = doc(db, 'dutyShifts', date);
  let exists = false;
  try {
    const snap = await getDoc(ref);
    exists = snap.exists();
    if (exists) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, `dutyShifts/${date}`);
  }

  void logAuditEvent({
    eventType: exists ? 'update' : 'create',
    entityType: 'duty',
    entityId: date,
    entityLabel: `Duty ${date}`,
    summary: `Updated duty for ${date} — Day: ${dayName || 'Unassigned'}, Night: ${nightName || 'Unassigned'}, Utility: ${utilityName || 'Unassigned'}`,
  });
}

export async function deleteDutyShift(date: string): Promise<void> {
  if (!isValidIsoDate(date)) return;
  try {
    await deleteDoc(doc(db, 'dutyShifts', date));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `dutyShifts/${date}`);
  }

  void logAuditEvent({
    eventType: 'delete',
    entityType: 'duty',
    entityId: date,
    entityLabel: `Duty ${date}`,
    summary: `Removed duty record for ${date}`,
  });
}
