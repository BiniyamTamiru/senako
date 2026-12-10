import { initializeApp, getApp, getApps } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore, initializeFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getDatabase, forceLongPolling } from "firebase/database";

/**
 * @param {unknown} raw
 * @returns {string | undefined}
 */
function cleanDatabaseURL(raw) {
  const value = (typeof raw === "string" ? raw : "").trim().replace(/^["']|["']$/g, "");
  if (!value) return undefined;
  try {
    return new URL(value).origin; // keeps https://host only
  } catch {
    console.error("Invalid NEXT_PUBLIC_FIREBASE_DATABASE_URL:", JSON.stringify(value));
    return undefined;
  }
}

const databaseURL = cleanDatabaseURL(process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL);

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  databaseURL,
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

/** @type {import("firebase/firestore").Firestore | null} */
let db = null;
try {
  db = initializeFirestore(app, { experimentalForceLongPolling: true });
} catch {
  try {
    db = getFirestore(app);
  } catch {
    db = null;
  }
}

forceLongPolling(); // must run before getDatabase()
const rtdb = databaseURL ? getDatabase(app, databaseURL) : getDatabase(app);

const auth = getAuth(app);
const storage = getStorage(app);

export { app, auth, db, storage, rtdb };