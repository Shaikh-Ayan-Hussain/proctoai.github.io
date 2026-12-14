import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  BarChart3,
  BookOpen,
  FileCheck2,
  GraduationCap,
  LayoutDashboard,
  Radio,
  ScrollText,
  Settings,
  ShieldAlert,
  Users,
} from "lucide-react";
import { PortalShell } from "@/components/portal-shell";
import { Button } from "@/components/ui/button";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";

export const Route = createFileRoute("/_authenticated/admin")({
  component: AdminLayout,
});

function AdminLayout() {
  const profile = useAuthProfile();
  const { data } = useQuery({
    ...staffWorkspaceQuery(profile.id, true),
    enabled: profile.role === "admin",
  });

  if (profile.role !== "admin") {
    const home = profile.role === "teacher" ? "/teacher" : "/student";
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="procto-card max-w-md space-y-4 p-8 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-destructive" />
          <h1 className="text-xl font-bold">403 — Admin Console Restricted</h1>
          <p className="text-sm text-muted-foreground">Only admin accounts can open this page.</p>
          <Button asChild>
            <Link to={home}>
              Return to {profile.role === "teacher" ? "Teacher" : "Student"} Portal
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const pendingAlerts = (data?.events ?? []).filter((e) => e.review_status === "pending").length;

  const navItems = [
    { label: "Dashboard", to: "/admin", icon: <LayoutDashboard className="h-4 w-4" /> },
    { label: "Accounts & Roles", to: "/admin/accounts", icon: <Users className="h-4 w-4" /> },
    { label: "Students", to: "/admin/students", icon: <Users className="h-4 w-4" /> },
    { label: "Teachers", to: "/admin/teachers", icon: <GraduationCap className="h-4 w-4" /> },
    { label: "Courses & Students", to: "/admin/courses", icon: <BookOpen className="h-4 w-4" /> },
    { label: "Overall Results", to: "/admin/results", icon: <Award className="h-4 w-4" /> },
    {
      label: "Live Monitoring",
      to: "/admin/proctoring",
      icon: <Radio className="h-4 w-4" />,
      badge: pendingAlerts,
    },
    { label: "Monitoring Reports", to: "/admin/reports", icon: <FileCheck2 className="h-4 w-4" /> },
    { label: "Analytics", to: "/admin/analytics", icon: <BarChart3 className="h-4 w-4" /> },
    { label: "Audit Logs", to: "/admin/audit", icon: <ScrollText className="h-4 w-4" /> },
    { label: "Settings", to: "/admin/settings", icon: <Settings className="h-4 w-4" /> },
  ];

  return (
    <PortalShell
      roleLabel="Admin Control Tower"
      organizationName={profile.organization_name}
      userName={profile.full_name}
      userCode={profile.user_code ?? "Admin"}
      navItems={navItems}
      profileTo="/admin/profile"
    >
      <Outlet />
    </PortalShell>
  );
}
