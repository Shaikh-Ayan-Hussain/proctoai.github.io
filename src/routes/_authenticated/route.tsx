import { createFileRoute, Outlet, redirect, useRouteContext } from "@tanstack/react-router";
import { ApiClientError, apiClient } from "@/lib/api-client";
import type { UserRole } from "@/lib/proctoai-domain";

export interface AuthProfile {
  id: string;
  full_name: string;
  email: string;
  user_code: string | null;
  department: string | null;
  semester: string | null;
  phone: string | null;
  status: string;
  role: UserRole;
  organization_id: string;
  organization_name: string;
  organization_code: string;
  hasPassword?: boolean;
}

export function useAuthProfile(): AuthProfile {
  const { authProfile } = useRouteContext({ from: "/_authenticated" });
  return authProfile;
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    let user = null;
    try {
      user = await apiClient.getMe();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "ACCOUNT_INACTIVE") {
        await apiClient.logout();
      }
      throw redirect({
        to: "/login",
        search: { redirect: location.pathname },
      });
    }

    if (!user) {
      throw redirect({
        to: "/login",
        search: { redirect: location.pathname },
      });
    }

    if (user.status === "inactive") {
      await apiClient.logout();
      throw redirect({ to: "/login" });
    }

    const authProfile: AuthProfile = {
      id: user.id,
      full_name: user.full_name || user.email.split("@")[0] || "User",
      email: user.email,
      user_code: user.user_code ?? null,
      department: user.department ?? null,
      semester: user.semester ?? null,
      phone: user.phone ?? null,
      status: user.status,
      role: user.role,
      organization_id: user.organization_id,
      organization_name: user.organization_name,
      organization_code: user.organization_code,
      hasPassword: user.hasPassword,
    };

    return { authProfile };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  return <Outlet />;
}
