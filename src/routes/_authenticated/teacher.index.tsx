import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ClipboardList, FilePlus2, Radio } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format } from "date-fns";
import { HumanReviewNotice, RiskBadge, StatusPill } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { getDisplayAttemptStatus } from "@/lib/proctoai-domain";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";

export const Route = createFileRoute("/_authenticated/teacher/")({
  head: () => ({
    meta: [
      { title: "Teacher Dashboard — ProctoAI" },
      {
        name: "description",
        content: "Create exams, watch live sessions, check alerts, and share student grades.",
      },
      { property: "og:title", content: "Teacher Dashboard — ProctoAI" },
      { property: "og:description", content: "Teacher dashboard for exams and monitoring." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TeacherDashboard,
});

function TeacherDashboard() {
  const profile = useAuthProfile();
  const { data } = useQuery(staffWorkspaceQuery(profile.id, false));

  const exams = data?.exams ?? [];
  const attempts = data?.attempts ?? [];
  const results = data?.results ?? [];
  const now = Date.now();

  const activeExams = exams.filter(
    (e) =>
      e.status === "published" &&
      new Date(e.start_time).getTime() <= now &&
      new Date(e.end_time).getTime() >= now,
  );
  const scheduledExams = exams.filter(
    (e) => e.status === "published" && new Date(e.start_time).getTime() > now,
  );
  const completedExams = exams.filter(
    (e) => e.status === "closed" || new Date(e.end_time).getTime() < now,
  );
  const flaggedAttempts = attempts.filter((a) => a.is_flagged);

  const perfData = exams.slice(0, 6).map((ex) => {
    const exAttemptIds = new Set(attempts.filter((a) => a.exam_id === ex.id).map((a) => a.id));
    const exResults = results.filter((r) => exAttemptIds.has(r.attempt_id));
    const avg = exResults.length
      ? Math.round(exResults.reduce((s, r) => s + Number(r.percentage), 0) / exResults.length)
      : 0;
    return { name: ex.title.slice(0, 14), avg };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Welcome back, {profile.full_name}!</h1>
          <p className="text-sm text-muted-foreground">
            Create exams, watch live sessions, and grade student work.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link to="/teacher/monitoring">Live Monitoring</Link>
          </Button>
          <Button asChild>
            <Link to="/teacher/create-exam">
              <FilePlus2 className="mr-1.5 h-4 w-4" />
              Create New Exam
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Total Exams", value: exams.length, icon: ClipboardList },
          { label: "Upcoming Exams", value: scheduledExams.length, icon: FilePlus2 },
          { label: "Open Now", value: activeExams.length, icon: Radio },
          { label: "Finished Exams", value: completedExams.length, icon: CheckCircle2 },
        ].map((k) => (
          <div key={k.label} className="procto-card p-5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{k.label}</span>
              <k.icon className="h-4 w-4 text-primary" />
            </div>
            <div className="mt-2 text-3xl font-bold tnum">{String(k.value).padStart(2, "0")}</div>
          </div>
        ))}
      </div>

      <HumanReviewNotice compact />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="procto-card p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold">Recent & Upcoming Exams</h2>
            <Link
              to="/teacher/exams"
              className="text-xs font-semibold text-primary hover:underline"
            >
              Manage All
            </Link>
          </div>
          {exams.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              Once an admin assigns you a course, you can create your first exam here.
            </div>
          ) : (
            <div className="space-y-3">
              {exams.slice(0, 4).map((ex) => (
                <div
                  key={ex.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-4"
                >
                  <div>
                    <div className="font-semibold">{ex.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {format(new Date(ex.start_time), "MMM d, yyyy h:mm a")} •{" "}
                      {ex.duration_minutes} mins • {ex.total_marks} marks
                    </div>
                  </div>
                  <StatusPill status={ex.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="procto-card p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <AlertTriangle className="h-4 w-4 text-warning" />
              Flagged Sessions to Check
            </h2>
            <Link
              to="/teacher/alerts"
              className="text-xs font-semibold text-primary hover:underline"
            >
              Check All
            </Link>
          </div>
          {flaggedAttempts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No flagged exam sessions to check right now.
            </div>
          ) : (
            <div className="space-y-2.5">
              {flaggedAttempts.slice(0, 4).map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between rounded-xl border border-border bg-background p-3.5"
                >
                  <div>
                    <div className="text-sm font-semibold">{a.student?.full_name ?? "Student"}</div>
                    <div className="mt-0.5">
                      <StatusPill
                        status={getDisplayAttemptStatus(a.status, {
                          submittedAt: a.submitted_at,
                          isPublished: a.status === "Published",
                          forStudent: false,
                        })}
                      />
                    </div>
                  </div>
                  <RiskBadge level={a.risk_level} score={a.risk_score} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="procto-card p-5">
        <h2 className="mb-4 text-base font-semibold">Average Exam Scores (%)</h2>
        {perfData.length === 0 ? (
          <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
            Score charts appear after students finish exams and receive grades.
          </div>
        ) : (
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={perfData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar
                  dataKey="avg"
                  name="Average %"
                  fill="var(--color-primary)"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
