import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  ClipboardList,
  FilePlus2,
  LayoutDashboard,
  Radio,
  ShieldAlert,
  Users,
} from "lucide-react";
import { PortalShell } from "@/components/portal-shell";
import { Button } from "@/components/ui/button";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";

export const Route = createFileRoute("/_authenticated/teacher")({
  component: TeacherLayout,
});

function TeacherLayout() {
  const profile = useAuthProfile();
  const { data } = useQuery({
    ...staffWorkspaceQuery(profile.id, false),
    enabled: profile.role === "teacher",
  });

  if (profile.role !== "teacher") {
    const home = profile.role === "admin" ? "/admin" : "/student";
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="procto-card max-w-md space-y-4 p-8 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-destructive" />
          <h1 className="text-xl font-bold">403 — Teacher Portal Restricted</h1>
          <p className="text-sm text-muted-foreground">
            You are signed in as a <span className="font-semibold capitalize">{profile.role}</span>.
            Please open your own portal instead.
          </p>
          <Button asChild>
            <Link to={home}>Go to {profile.role === "admin" ? "Admin" : "Student"} Portal</Link>
          </Button>
        </div>
      </div>
    );
  }

  const pendingAlerts = (data?.events ?? []).filter((e) => e.review_status === "pending").length;

  const navItems = [
    { label: "Dashboard", to: "/teacher", icon: <LayoutDashboard className="h-4 w-4" /> },
    { label: "Courses & Students", to: "/teacher/courses", icon: <BookOpen className="h-4 w-4" /> },
    { label: "Create Exam", to: "/teacher/create-exam", icon: <FilePlus2 className="h-4 w-4" /> },
    { label: "Manage Exams", to: "/teacher/exams", icon: <ClipboardList className="h-4 w-4" /> },
    { label: "Question Bank", to: "/teacher/questions", icon: <BookOpen className="h-4 w-4" /> },
    { label: "Assigned Students", to: "/teacher/students", icon: <Users className="h-4 w-4" /> },
    { label: "Live Monitoring", to: "/teacher/monitoring", icon: <Radio className="h-4 w-4" /> },
    {
      label: "Exam Alerts",
      to: "/teacher/alerts",
      icon: <AlertTriangle className="h-4 w-4" />,
      badge: pendingAlerts,
    },
    { label: "Student Results", to: "/teacher/results", icon: <Award className="h-4 w-4" /> },
    { label: "Reports", to: "/teacher/reports", icon: <BarChart3 className="h-4 w-4" /> },
  ];

  return (
    <PortalShell
      roleLabel="Teacher Cockpit"
      organizationName={profile.organization_name}
      userName={profile.full_name}
      userCode={profile.user_code}
      navItems={navItems}
      profileTo="/teacher/profile"
    >
      <Outlet />
    </PortalShell>
  );
}
