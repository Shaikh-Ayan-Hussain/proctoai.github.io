import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRole } from "@/lib/proctoai-domain";

interface MockSessionState {
  user: { id: string; email: string } | null;
  role: UserRole;
  status: "active" | "inactive";
  fullName: string;
}

const mockState = vi.hoisted<{
  session: MockSessionState;
  signOut: ReturnType<typeof vi.fn>;
}>(() => ({
  session: {
    user: { id: "user-1", email: "user@apex.edu" },
    role: "teacher",
    status: "active",
    fullName: "Dr. Elena Vance",
  },
  signOut: vi.fn().mockResolvedValue({ error: null }),
}));

vi.mock("@/lib/api-client", () => {
  class ApiClientError extends Error {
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

  const emptyWorkspace = {
    courses: [],
    exams: [],
    questions: [],
    attempts: [],
    events: [],
    results: [],
    decisions: [],
    appeals: [],
    enrollments: [],
    evidence: [],
    aiPredictions: [],
    profiles: [],
    userRoles: [],
  };

  return {
    ApiClientError,
    apiClient: {
      getMe: vi.fn(async () => {
        if (!mockState.session.user) return null;
        return {
          id: mockState.session.user.id,
          organization_id: "org-1",
          organization_name: "Apex State University",
          organization_code: "APEX-1001",
          email: mockState.session.user.email,
          full_name: mockState.session.fullName,
          user_code: mockState.session.role === "admin" ? "ADM-01" : "FAC-101",
          department: "Computer Science",
          semester: null,
          phone: null,
          status: mockState.session.status,
          role: mockState.session.role,
          hasPassword: true,
        };
      }),
      logout: mockState.signOut,
      getBootstrapStatus: vi.fn(async () => ({ hasAdmin: true, schoolCount: 1 })),
      get: vi.fn(async (path: string) => {
        if (path === "/api/staff/workspace") return emptyWorkspace;
        if (path === "/api/student/dashboard") {
          return {
            enrollments: [],
            exams: [],
            attempts: [],
            results: [],
            notifications: [],
            retakeGrants: [],
            decisions: [],
            appeals: [],
          };
        }
        if (path === "/api/admin/audit-logs") return [];
        if (path === "/api/admin/settings") return {};
        if (path === "/api/health") return { status: "ok", db: "connected" };
        return {};
      }),
      post: vi.fn(async () => ({})),
      delete: vi.fn(async () => ({})),
    },
  };
});

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    useServerFn: vi.fn(() => vi.fn().mockResolvedValue({ status: "ok", model_version: "test-v1" })),
  };
});

import { routeTree } from "@/routeTree.gen";

const TEACHER_ROUTES = [
  "/teacher",
  "/teacher/create-exam",
  "/teacher/edit-exam",
  "/teacher/courses",
  "/teacher/exams",
  "/teacher/questions",
  "/teacher/students",
  "/teacher/monitoring",
  "/teacher/alerts",
  "/teacher/results",
  "/teacher/reports",
  "/teacher/profile",
] as const;

const ADMIN_ROUTES = [
  "/admin",
  "/admin/accounts",
  "/admin/students",
  "/admin/teachers",
  "/admin/exams",
  "/admin/create-exam",
  "/admin/edit-exam",
  "/admin/courses",
  "/admin/profile",
  "/admin/questions",
  "/admin/results",
  "/admin/proctoring",
  "/admin/reports",
  "/admin/analytics",
  "/admin/audit",
  "/admin/settings",
] as const;

async function renderRoute(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchInterval: false, refetchOnWindowFocus: false },
    },
  });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient },
  });
  await router.load();
  render(<RouterProvider router={router} />);
  return { router, queryClient };
}

describe("Teacher and admin portal route loading & role access", () => {
  beforeAll(() => {
    if (typeof window !== "undefined" && !("ResizeObserver" in window)) {
      (window as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
  });

  beforeEach(() => {
    mockState.signOut.mockClear();
    mockState.session = {
      user: { id: "user-1", email: "user@apex.edu" },
      role: "teacher",
      status: "active",
      fullName: "Dr. Elena Vance",
    };
  });

  afterEach(() => {
    cleanup();
  });

  it.each(["/teacher", "/admin"])(
    "redirects unauthenticated visitors from %s to /login",
    async (path) => {
      mockState.session.user = null;
      const { router, queryClient } = await renderRoute(path);
      await waitFor(() => {
        expect(router.state.location.pathname).toBe("/login");
        expect((router.state.location.search as Record<string, unknown>)["redirect"]).toBe(path);
      });
      queryClient.clear();
    },
  );

  it("signs out inactive accounts and redirects them to /login", async () => {
    mockState.session.status = "inactive";
    const { router, queryClient } = await renderRoute("/teacher");
    await waitFor(() => {
      expect(mockState.signOut).toHaveBeenCalledTimes(1);
      expect(router.state.location.pathname).toBe("/login");
    });
    queryClient.clear();
  });

  it.each(["/teacher/login", "/admin/login"])(
    "keeps dedicated staff sign-in %s public",
    async (path) => {
      mockState.session.user = null;
      const { router, queryClient } = await renderRoute(path);
      await waitFor(() => expect(router.state.location.pathname).toBe(path));
      queryClient.clear();
    },
  );

  it("loads all teacher portal routes cleanly for a teacher without errors", async () => {
    mockState.session.role = "teacher";
    const { router, queryClient } = await renderRoute(TEACHER_ROUTES[0]);
    for (const path of TEACHER_ROUTES) {
      if (router.state.location.pathname !== path) {
        await act(async () => {
          await router.navigate({ to: path });
        });
      }
      await waitFor(() => {
        expect(router.state.location.pathname).toBe(path);
        expect(screen.getAllByText("Teacher Cockpit").length).toBeGreaterThan(0);
      });
      expect(screen.queryByText(/This page didn't load/i)).toBeNull();
      expect(screen.queryByText(/403 — Teacher Portal Restricted/i)).toBeNull();
    }
    queryClient.clear();
  });

  it("loads all admin portal routes cleanly for an admin without errors", async () => {
    mockState.session.role = "admin";
    mockState.session.fullName = "Director Alex Morgan";
    const { router, queryClient } = await renderRoute(ADMIN_ROUTES[0]);
    for (const path of ADMIN_ROUTES) {
      if (router.state.location.pathname !== path) {
        await act(async () => {
          await router.navigate({ to: path });
        });
      }
      await waitFor(() => {
        expect(router.state.location.pathname).toBe(path);
        expect(screen.getAllByText("Admin Control Tower").length).toBeGreaterThan(0);
      });
      expect(screen.queryByText(/This page didn't load/i)).toBeNull();
      expect(screen.queryByText(/403 — Admin Console Restricted/i)).toBeNull();
    }
    queryClient.clear();
  });

  it("blocks students and admins from teacher portal routes with 403 and role-appropriate link", async () => {
    for (const [role, expectedHref] of [
      ["student", "/student"],
      ["admin", "/admin"],
    ] as const) {
      mockState.session.role = role;
      const { queryClient } = await renderRoute("/teacher/exams");
      await waitFor(() => {
        expect(screen.getByText("403 — Teacher Portal Restricted")).toBeInTheDocument();
      });
      expect(screen.getByRole("link")).toHaveAttribute("href", expectedHref);
      queryClient.clear();
      cleanup();
    }
  });

  it("blocks students and teachers from admin portal routes with 403 and role-appropriate link", async () => {
    for (const [role, expectedHref] of [
      ["student", "/student"],
      ["teacher", "/teacher"],
    ] as const) {
      mockState.session.role = role;
      const { queryClient } = await renderRoute("/admin/settings");
      await waitFor(() => {
        expect(screen.getByText("403 — Admin Console Restricted")).toBeInTheDocument();
      });
      expect(screen.getByRole("link")).toHaveAttribute("href", expectedHref);
      queryClient.clear();
      cleanup();
    }
  });
});
