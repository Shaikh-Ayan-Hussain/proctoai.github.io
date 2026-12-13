import { createFileRoute, Outlet, redirect, useRouteContext } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { hasSupabaseClientConfig } from "@/lib/friendly-errors";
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
}

export function useAuthProfile(): AuthProfile {
  const { authProfile } = useRouteContext({ from: "/_authenticated" });
  return authProfile;
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    if (!hasSupabaseClientConfig()) {
      throw redirect({
        to: "/login",
        search: { redirect: location.pathname },
      });
    }
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      throw redirect({
        to: "/login",
        search: { redirect: location.pathname },
      });
    }
    const uid = data.user.id;
    const [{ data: profile }, { data: roleRes }] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, full_name, email, user_code, department, semester, phone, status")
        .eq("id", uid)
        .maybeSingle(),
      supabase.rpc("get_my_role"),
    ]);

    if (profile?.status === "inactive") {
      await supabase.auth.signOut();
      throw redirect({ to: "/login" });
    }

    const role: UserRole =
      roleRes === "admin" || roleRes === "teacher" ? roleRes : "student";

    const authProfile: AuthProfile = {
      id: uid,
      full_name: profile?.full_name || data.user.email?.split("@")[0] || "User",
      email: profile?.email || data.user.email || "",
      user_code: profile?.user_code ?? null,
      department: profile?.department ?? null,
      semester: profile?.semester ?? null,
      phone: profile?.phone ?? null,
      status: profile?.status ?? "active",
      role,
    };

    return { authProfile };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  return <Outlet />;
}