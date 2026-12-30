import type { DataStore } from './types.js';
import { FirestoreStore } from './firestoreStore.js';
import { SqliteStore } from './sqliteStore.js';

function shouldUseFirestore(): boolean {
  const explicit = process.env.DB_PROVIDER?.trim().toLowerCase();
  if (explicit === 'firestore') return true;
  if (explicit === 'sqlite') return false;

  // Enable Firestore only when explicit Firebase Admin credentials are provided
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      process.env.FIREBASE_CONFIG
  );
}

let activeStore: DataStore | null = null;

export async function initStore(): Promise<DataStore> {
  if (activeStore) return activeStore;

  if (shouldUseFirestore()) {
    try {
      const firestoreStore = new FirestoreStore();
      await firestoreStore.init();
      await Promise.race([
        firestoreStore.healthCheck(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Firestore health check timed out')), 4000)
        ),
      ]);
      activeStore = firestoreStore;
      return activeStore;
    } catch (err) {
      console.warn(
        '[Nexus Pages & States] Firestore unavailable, falling back to local SQLite:',
        err instanceof Error ? err.message : err
      );
    }
  }

  const sqliteStore = new SqliteStore();
  await sqliteStore.init();
  activeStore = sqliteStore;
  return activeStore;
}

export function getStore(): DataStore {
  if (!activeStore) {
    activeStore = new SqliteStore();
  }
  return activeStore;
}

export type { DataStore } from './types.js';
