export type AuthMode = "firebase" | "local";

const STORAGE_KEY = "proctoai_auth_session";

let memoryToken: string | null = null;
let memoryAuthMode: AuthMode | null = null;
const listeners = new Set<() => void>();

function readStoredSession(): { token: string; mode: AuthMode } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: unknown; mode?: unknown };
    if (typeof parsed.token === "string" && parsed.token) {
      const mode: AuthMode = parsed.mode === "firebase" ? "firebase" : "local";
      return { token: parsed.token, mode };
    }
  } catch {
    // Ignore storage read errors in restricted environments
  }
  return null;
}

function writeStoredSession(token: string | null, mode: AuthMode | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ token, mode }));
    } else {
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage write errors in restricted environments
  }
}

export function setMemorySession(
  token: string | null,
  mode: AuthMode | null = token ? "local" : null,
): void {
  memoryToken = token;
  memoryAuthMode = token ? mode : null;
  writeStoredSession(token, memoryAuthMode);
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function getMemoryToken(): string | null {
  if (memoryToken) return memoryToken;
  const stored = readStoredSession();
  if (stored) {
    memoryToken = stored.token;
    memoryAuthMode = stored.mode;
    return stored.token;
  }
  return null;
}

export function getMemoryAuthMode(): AuthMode | null {
  if (memoryAuthMode) return memoryAuthMode;
  const stored = readStoredSession();
  if (stored) {
    memoryToken = stored.token;
    memoryAuthMode = stored.mode;
    return stored.mode;
  }
  return null;
}

export function clearMemorySession(): void {
  setMemorySession(null, null);
}

export function subscribeAuthSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
