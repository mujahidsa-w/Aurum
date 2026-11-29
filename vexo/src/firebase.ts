import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, indexedDBLocalPersistence, initializeAuth } from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';

// Firebase web config. These values identify the project; they are not secrets.
// Access is controlled by firestore.rules, which must be deployed with the app.
const firebaseConfig = {
  apiKey: 'AIzaSyDIQrFRH6heFVDhSYk13oAGU2M7W3t00ns',
  authDomain: 'vexo-3d60f.firebaseapp.com',
  projectId: 'vexo-3d60f',
  storageBucket: 'vexo-3d60f.firebasestorage.app',
  messagingSenderId: '1047920005446',
  appId: '1:1047920005446:web:d18241be46e6c6da9a9547',
  measurementId: 'G-0ERCN0KHNN',
};

export const useEmulators = import.meta.env.VITE_USE_EMULATORS === '1';

export const app = initializeApp(firebaseConfig);
// Inside the iPhone app there are no popups, so skip the popup helper and keep the session in IndexedDB.
export const auth = Capacitor.isNativePlatform() ? initializeAuth(app, { persistence: indexedDBLocalPersistence }) : getAuth(app);

function makeCache() {
  if (useEmulators) return memoryLocalCache();
  try {
    return persistentLocalCache({ tabManager: persistentMultipleTabManager() });
  } catch {
    return memoryLocalCache();
  }
}

export const db = initializeFirestore(app, { localCache: makeCache(), ignoreUndefinedProperties: true });

if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
} else if (import.meta.env.PROD && !Capacitor.isNativePlatform()) {
  import('firebase/analytics')
    .then(({ getAnalytics, isSupported }) => isSupported().then((ok) => ok && getAnalytics(app)))
    .catch(() => {});
}
