import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  History,
  LayoutDashboard,
  ShieldAlert,
} from "lucide-react";
import { PortalShell } from "@/components/portal-shell";
import { Button } from "@/components/ui/button";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { studentDashboardQuery } from "@/lib/student-queries";

export const Route = createFileRoute("/_authenticated/student")({
  component: StudentLayout,
});

function StudentLayout() {
  const profile = useAuthProfile();
  const { data } = useQuery({
    ...studentDashboardQuery(profile.id),
    enabled: profile.role === "student",
  });

  if (profile.role !== "student") {
    const home = profile.role === "admin" ? "/admin" : "/teacher";
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="procto-card max-w-md space-y-4 p-8 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-destructive" />
          <h1 className="text-xl font-bold">403 — Student Portal Restricted</h1>
          <p className="text-sm text-muted-foreground">
            You are signed in as a <span className="font-semibold capitalize">{profile.role}</span>.
            Please open your own portal instead.
          </p>
          <Button asChild>
            <Link to={home}>Go to {profile.role === "admin" ? "Admin" : "Teacher"} Portal</Link>
          </Button>
        </div>
      </div>
    );
  }

  const unread = (data?.notifications ?? []).filter((n) => !n.read_at).length;

  const navItems = [
    { label: "Dashboard", to: "/student", icon: <LayoutDashboard className="h-4 w-4" /> },
    {
      label: "Available Exams",
      to: "/student/available",
      icon: <ClipboardList className="h-4 w-4" />,
    },
    {
      label: "Upcoming Exams",
      to: "/student/upcoming",
      icon: <CalendarClock className="h-4 w-4" />,
    },
    {
      label: "Completed Exams",
      to: "/student/completed",
      icon: <CheckCircle2 className="h-4 w-4" />,
    },
    { label: "Exam History", to: "/student/history", icon: <History className="h-4 w-4" /> },
    { label: "Results & Grades", to: "/student/results", icon: <Award className="h-4 w-4" /> },
    {
      label: "Notifications",
      to: "/student/notifications",
      icon: <Bell className="h-4 w-4" />,
      badge: unread,
    },
  ];

  return (
    <PortalShell
      roleLabel="Student Portal"
      organizationName={profile.organization_name}
      userName={profile.full_name}
      userCode={profile.user_code}
      navItems={navItems}
      profileTo="/student/profile"
      unreadCount={unread}
      notificationsTo="/student/notifications"
    >
      <Outlet />
    </PortalShell>
  );
}
