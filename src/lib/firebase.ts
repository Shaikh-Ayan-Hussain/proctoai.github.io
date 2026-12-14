import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type Auth,
} from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";
import { clearMemorySession, getMemoryToken, setMemorySession } from "@/lib/auth-session";

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;

export function getFirebaseClientApp(): FirebaseApp | null {
  if (typeof window === "undefined") return null;
  if (!cachedApp) {
    cachedApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
  }
  return cachedApp;
}

export function getFirebaseClientAuth(): Auth | null {
  if (typeof window === "undefined") return null;
  const app = getFirebaseClientApp();
  if (!app) return null;
  if (!cachedAuth) {
    cachedAuth = getAuth(app);
  }
  return cachedAuth;
}

export async function getActiveAuthToken(): Promise<string | null> {
  const mem = getMemoryToken();
  if (mem) return mem;

  const auth = getFirebaseClientAuth();
  if (auth?.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) return idToken;
    } catch {
      return null;
    }
  }
  return null;
}

export async function signInWithGooglePopup(): Promise<string> {
  const auth = getFirebaseClientAuth();
  if (!auth) {
    throw new Error("Google sign-in is only available in the browser.");
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await signInWithPopup(auth, provider);
  const idToken = await cred.user.getIdToken();
  if (!idToken) {
    throw new Error("Could not obtain Google sign-in token.");
  }
  setMemorySession(idToken, "firebase");
  return idToken;
}

export async function signOutEverywhere(): Promise<void> {
  clearMemorySession();
  const auth = getFirebaseClientAuth();
  if (auth?.currentUser) {
    await firebaseSignOut(auth).catch(() => undefined);
  }
  await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "include",
  }).catch(() => undefined);
}

export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = await getActiveAuthToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (init.body && typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(input, {
    ...init,
    credentials: "include",
    headers,
  });
}
