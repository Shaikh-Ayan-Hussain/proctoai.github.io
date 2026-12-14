import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Award, Bell, CalendarClock, CheckCircle2, ClipboardList, Play } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format } from "date-fns";
import { StatusPill } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { studentDashboardQuery } from "@/lib/student-queries";

export const Route = createFileRoute("/_authenticated/student/")({
  head: () => ({
    meta: [
      { title: "Student Dashboard — ProctoAI" },
      {
        name: "description",
        content: "View available exams, upcoming schedule, results, and notifications.",
      },
      { property: "og:title", content: "Student Dashboard — ProctoAI" },
      { property: "og:description", content: "Your ProctoAI examination overview." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StudentDashboard,
});

function StudentDashboard() {
  const profile = useAuthProfile();
  const { data, isLoading } = useQuery(studentDashboardQuery(profile.id));

  const firstName = profile.full_name.split(" ")[0] || "Student";
  const available = (data?.exams ?? []).filter(
    (e) => e.windowState === "available" || e.windowState === "in_progress",
  );
  const upcoming = (data?.exams ?? []).filter((e) => e.windowState === "upcoming");
  const completed = (data?.history ?? []).filter(
    (h) =>
      h.status !== "NotStarted" &&
      (Boolean(h.submitted_at) || !["InProgress", "Flagged"].includes(h.status)),
  );
  const published = data?.publishedResults ?? [];
  const notifications = data?.notifications ?? [];

  const chartData = published.slice(0, 6).map((item) => ({
    subject: item.exam?.course?.course_code ?? item.exam?.title.slice(0, 10) ?? "Exam",
    score: Number(item.result?.percentage ?? 0),
  }));

  return (
    <div className="space-y-6">
      {/* Hero Greeting Banner */}
      <div className="procto-hero-banner rounded-2xl p-6 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold tracking-wider uppercase opacity-85">
              {profile.user_code || "Student"} • {profile.department || "General"} •{" "}
              {profile.semester || "Active Term"}
            </div>
            <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Welcome back, {firstName}!</h1>
            <p className="mt-1 text-sm opacity-90">
              Here is a quick look at your exams and grades.
            </p>
          </div>
          <Button asChild variant="secondary" className="font-semibold">
            <Link to="/student/available">View Available Exams</Link>
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Available Exams",
            value: String(available.length).padStart(2, "0"),
            icon: ClipboardList,
            sub: "Ready to start",
          },
          {
            label: "Upcoming Exams",
            value: String(upcoming.length).padStart(2, "0"),
            icon: CalendarClock,
            sub: "Coming soon",
          },
          {
            label: "Completed Exams",
            value: String(completed.length).padStart(2, "0"),
            icon: CheckCircle2,
            sub: "Submitted exams",
          },
          {
            label: "Average Score",
            value: published.length ? `${data?.avgScore ?? 0}%` : "—",
            icon: Award,
            sub: `${published.length} graded`,
          },
        ].map((k) => (
          <div key={k.label} className="procto-card p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">{k.label}</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-primary">
                <k.icon className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 text-3xl font-bold text-foreground tnum">
              {isLoading ? "..." : k.value}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">{k.sub}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Active & Upcoming Exams */}
        <div className="procto-card p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold">Upcoming & Available Exams</h2>
            <Link
              to="/student/available"
              className="text-xs font-semibold text-primary hover:underline"
            >
              View All
            </Link>
          </div>
          {[...available, ...upcoming].length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No exams scheduled yet. Once your teacher adds you to a course and publishes an exam,
              it will show up here.
            </div>
          ) : (
            <div className="space-y-3">
              {[...available, ...upcoming].slice(0, 4).map((ex) => (
                <div
                  key={ex.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-4"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-foreground">{ex.title}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {ex.course?.course_code} •{" "}
                      {format(new Date(ex.start_time), "MMM d, yyyy h:mm a")} •{" "}
                      {ex.duration_minutes} mins
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusPill
                      status={
                        ex.windowState === "in_progress"
                          ? "Test Attempting"
                          : ex.windowState === "available"
                            ? "Available"
                            : "Upcoming"
                      }
                    />
                    {(ex.windowState === "available" || ex.windowState === "in_progress") && (
                      <Button size="sm" asChild>
                        <Link to="/exam/$examId" params={{ examId: ex.id }}>
                          <Play className="mr-1.5 h-3.5 w-3.5" />
                          {ex.windowState === "in_progress" ? "Continue" : "Start"}
                        </Link>
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Results */}
        <div className="procto-card p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold">Recent Grades</h2>
            <Link
              to="/student/results"
              className="text-xs font-semibold text-primary hover:underline"
            >
              All Grades
            </Link>
          </div>
          {published.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              Your grades will appear here once your teacher checks and shares them.
            </div>
          ) : (
            <div className="space-y-2.5">
              {published.slice(0, 4).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-xl border border-border bg-background px-4 py-3"
                >
                  <div>
                    <div className="text-sm font-semibold">{item.exam?.title ?? "Examination"}</div>
                    <div className="text-xs text-muted-foreground">
                      {item.result?.published_at
                        ? format(new Date(item.result.published_at), "MMM d, yyyy")
                        : ""}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-foreground tnum">
                      {item.result?.obtained_marks}/{item.result?.total_marks}
                    </div>
                    <StatusPill
                      status={`Grade ${item.result?.grade}`}
                      tone={item.result?.passed ? "success" : "danger"}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Performance Chart */}
        <div className="procto-card p-5 lg:col-span-7">
          <h2 className="mb-4 text-base font-semibold">Performance Overview</h2>
          {chartData.length === 0 ? (
            <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
              Complete and receive published grades to see your subject-wise chart.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="subject" tick={{ fontSize: 12 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar
                    dataKey="score"
                    name="Score (%)"
                    fill="var(--color-primary)"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Notifications */}
        <div className="procto-card p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Bell className="h-4 w-4 text-primary" />
              Recent Notifications
            </h2>
            <Link
              to="/student/notifications"
              className="text-xs font-semibold text-primary hover:underline"
            >
              View All
            </Link>
          </div>
          {notifications.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              You are all caught up.
            </div>
          ) : (
            <div className="space-y-2.5">
              {notifications.slice(0, 4).map((n) => (
                <div key={n.id} className="rounded-xl border border-border bg-background p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">{n.title}</span>
                    <span className="text-[11px] text-muted-foreground">
                      {format(new Date(n.created_at), "MMM d")}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
