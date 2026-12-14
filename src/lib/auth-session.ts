export type AuthMode = "firebase" | "local";

let memoryToken: string | null = null;
let memoryAuthMode: AuthMode | null = null;
const listeners = new Set<() => void>();

export function setMemorySession(
  token: string | null,
  mode: AuthMode | null = token ? "local" : null,
): void {
  memoryToken = token;
  memoryAuthMode = token ? mode : null;
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function getMemoryToken(): string | null {
  return memoryToken;
}

export function getMemoryAuthMode(): AuthMode | null {
  return memoryAuthMode;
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
