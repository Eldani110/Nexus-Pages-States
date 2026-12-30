import { getApps, initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDFwBrmJw5OOJH_oSnkprknU4JbUU5F9GI',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'nexus-pages-states-1eafe.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'nexus-pages-states-1eafe',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'nexus-pages-states-1eafe.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '384540028667',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID || '1:384540028667:web:a9556dbe75704f5d870a5e',
};

export const firebaseApp =
  getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

export const firestoreClient = getFirestore(firebaseApp);
