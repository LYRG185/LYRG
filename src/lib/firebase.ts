import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const GOOGLE_SHEETS_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

export const googleProvider = new GoogleAuthProvider();
for (const scope of GOOGLE_SHEETS_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Strictly in-memory OAuth access token cache (never persisted to localStorage/sessionStorage)
let cachedSheetsAccessToken: string | null = null;

export function setSheetsAccessToken(token: string | null): void {
  cachedSheetsAccessToken = token;
}

export function getSheetsAccessToken(): string | null {
  return cachedSheetsAccessToken;
}

export function clearSheetsAccessToken(): void {
  cachedSheetsAccessToken = null;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
}

export function formatFriendlyAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const msg = error instanceof Error ? error.message : String(error ?? '');

  if (code === 'auth/popup-closed-by-user' || msg.includes('auth/popup-closed-by-user')) {
    return 'The Google window was closed before completing sign-in. Click the button again and keep the pop-up open until you approve access.';
  }
  if (code === 'auth/cancelled-popup-request' || msg.includes('auth/cancelled-popup-request')) {
    return 'A previous sign-in window was cancelled. Please try once more.';
  }
  if (code === 'auth/popup-blocked' || msg.includes('auth/popup-blocked')) {
    return 'Your browser blocked the Google sign-in pop-up. Please allow pop-ups for this site and try again.';
  }
  if (code === 'auth/user-mismatch' || msg.includes('auth/user-mismatch')) {
    return 'Please select the same Google account that is currently signed in as Head Admin.';
  }
  if (code === 'auth/network-request-failed' || msg.includes('auth/network-request-failed')) {
    return 'Network interruption while reaching Google. Please check your connection and try again.';
  }
  return 'Could not complete Google authorization right now. Please try again.';
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const safeMessage = rawMessage.includes('Missing or insufficient permissions')
    ? 'Missing or insufficient permissions for this action.'
    : rawMessage.replace(/[\w.-]+@[\w.-]+\.\w+/g, '[redacted-email]');

  const errInfo: FirestoreErrorInfo = {
    error: safeMessage,
    operationType,
    path,
  };
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // Permission denied confirms Firestore is online and reachable.
    return true;
  }
}
