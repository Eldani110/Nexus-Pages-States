import type { DataStore } from './types.js';
import { FirestoreStore } from './firestoreStore.js';
import { SqliteStore } from './sqliteStore.js';

function shouldUseFirestore(): boolean {
  const explicit = process.env.DB_PROVIDER?.trim().toLowerCase();
  if (explicit === 'firestore') return true;
  if (explicit === 'sqlite') return false;

  // Auto-enable Firestore on Cloud Run / Cloud Functions or when Firebase Admin credentials are provided
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      process.env.K_SERVICE ||
      process.env.FUNCTION_TARGET ||
      process.env.FIREBASE_CONFIG
  );
}

let activeStore: DataStore | null = null;

export function getStore(): DataStore {
  if (!activeStore) {
    activeStore = shouldUseFirestore() ? new FirestoreStore() : new SqliteStore();
  }
  return activeStore;
}

export type { DataStore } from './types.js';
