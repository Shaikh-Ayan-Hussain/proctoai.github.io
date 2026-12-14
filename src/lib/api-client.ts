import { clearMemorySession, setMemorySession } from "@/lib/auth-session";
import { authFetch, signInWithGooglePopup, signOutEverywhere } from "@/lib/firebase";
import type { UserRole } from "@/lib/proctoai-domain";

export interface AuthUser {
  id: string;
  organization_id: string;
  organization_name: string;
  organization_code: string;
  email: string;
  full_name: string;
  user_code: string | null;
  department: string | null;
  semester: string | null;
  phone: string | null;
  status: "active" | "inactive";
  role: UserRole;
  hasPassword: boolean;
}

export class ApiClientError extends Error {
  status: number;
  code?: string;
  actualRole?: UserRole;

  constructor(status: number, message: string, code?: string, actualRole?: UserRole) {
    super(message);
    this.status = status;
    if (code) this.code = code;
    if (actualRole) this.actualRole = actualRole;
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await authFetch(path, init);
  const contentType = res.headers.get("content-type") ?? "";
  const payload = contentType.includes("application/json")
    ? ((await res.json().catch(() => ({}))) as Record<string, unknown>)
    : {};

  if (!res.ok) {
    const msg =
      typeof payload["error"] === "string" && payload["error"]
        ? payload["error"]
        : "Something went wrong. Please try again.";
    const code = typeof payload["code"] === "string" ? payload["code"] : undefined;
    const actualRole =
      payload["actualRole"] === "student" ||
      payload["actualRole"] === "teacher" ||
      payload["actualRole"] === "admin"
        ? payload["actualRole"]
        : undefined;
    throw new ApiClientError(res.status, msg, code, actualRole);
  }

  return payload as T;
}

export const apiClient = {
  get: <T>(path: string) => apiRequest<T>(path, { method: "GET" }),
  post: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, {
      method: "POST",
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
  delete: <T>(path: string) => apiRequest<T>(path, { method: "DELETE" }),

  async getMe(): Promise<AuthUser | null> {
    const res = await apiRequest<{ user: AuthUser | null }>("/api/auth/me", { method: "GET" });
    return res.user;
  },

  async getBootstrapStatus(): Promise<{ hasAdmin: boolean; schoolCount: number }> {
    return apiRequest<{ hasAdmin: boolean; schoolCount: number }>("/api/auth/bootstrap-status", {
      method: "GET",
    });
  },

  async bootstrapAdmin(input: {
    schoolName?: string;
    schoolCode?: string;
    fullName: string;
    email: string;
    password: string;
  }): Promise<AuthUser> {
    const res = await apiRequest<{ token: string; user: AuthUser }>("/api/auth/bootstrap-admin", {
      method: "POST",
      body: JSON.stringify(input),
    });
    setMemorySession(res.token, "local");
    return res.user;
  },

  async registerSchool(input: {
    schoolName: string;
    schoolCode?: string;
    fullName: string;
    email: string;
    password: string;
  }): Promise<AuthUser> {
    const res = await apiRequest<{ token: string; user: AuthUser }>("/api/auth/register-school", {
      method: "POST",
      body: JSON.stringify(input),
    });
    setMemorySession(res.token, "local");
    return res.user;
  },

  async login(input: {
    email: string;
    password: string;
    expectedRole?: UserRole;
  }): Promise<AuthUser> {
    const res = await apiRequest<{ token: string; user: AuthUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(input),
    });
    setMemorySession(res.token, "local");
    return res.user;
  },

  async register(input: {
    fullName: string;
    email: string;
    password: string;
    schoolCode?: string;
    userCode?: string;
    department?: string;
    semester?: string;
  }): Promise<AuthUser> {
    const res = await apiRequest<{ token: string; user: AuthUser }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(input),
    });
    setMemorySession(res.token, "local");
    return res.user;
  },

  async loginWithGoogle(expectedRole?: UserRole, schoolCode?: string): Promise<AuthUser> {
    const idToken = await signInWithGooglePopup();
    try {
      const payload: Record<string, string> = {};
      if (expectedRole) payload["expectedRole"] = expectedRole;
      if (schoolCode?.trim()) payload["schoolCode"] = schoolCode.trim();
      const res = await apiRequest<{ token: string; user: AuthUser }>("/api/auth/google-session", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` },
        body: JSON.stringify(payload),
      });
      if (res.token) {
        setMemorySession(res.token, "local");
      }
      return res.user;
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "ROLE_MISMATCH") {
        await signOutEverywhere();
      }
      throw err;
    }
  },

  async logout(): Promise<void> {
    clearMemorySession();
    await signOutEverywhere();
  },
};
