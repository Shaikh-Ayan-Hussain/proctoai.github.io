import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity, CheckCircle2, ClipboardList, GraduationCap, Radio, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { RiskBadge, StatusPill } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getSystemHealthStatus } from "@/lib/proctoring.functions";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";

export const Route = createFileRoute("/_authenticated/admin/")({
  head: () => ({
    meta: [
      { title: "Admin Control Tower — ProctoAI" },
      { name: "description", content: "Institution-wide examination governance, users, proctoring overview, and health status." },
      { property: "og:title", content: "Admin Control Tower — ProctoAI" },
      { property: "og:description", content: "Institutional ProctoAI administration dashboard." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminDashboard,
});

function AdminDashboard() {
  const profile = useAuthProfile();
  const fetchHealth = useServerFn(getSystemHealthStatus);
  const { data } = useQuery(staffWorkspaceQuery(profile.id, true));
  const { data: roles } = useQuery({
    queryKey: ["admin", "user-roles"],
    queryFn: async () => (await supabase.from("user_roles").select("user_id, role")).data ?? [],
  });
  const { data: health } = useQuery({
    queryKey: ["admin", "health"],
    queryFn: () => fetchHealth(),
    refetchInterval: 60_000,
  });

  const roleMap = new Map((roles ?? []).map((r) => [r.user_id, r.role]));
  const profiles = data?.profiles ?? [];
  const studentsCount = profiles.filter((p) => (roleMap.get(p.id) ?? "student") === "student").length;
  const teachersCount = profiles.filter((p) => roleMap.get(p.id) === "teacher").length;
  const exams = data?.exams ?? [];
  const attempts = data?.attempts ?? [];
  const now = Date.now();
  const activeExams = exams.filter((e) => e.status === "published" && new Date(e.start_time).getTime() <= now && new Date(e.end_time).getTime() >= now).length;
  const completedExams = exams.filter((e) => e.status === "closed" || new Date(e.end_time).getTime() < now).length;

  const chartData = (data?.courses ?? []).slice(0, 6).map((c) => {
    const cExams = exams.filter((e) => e.course_id === c.id);
    const cExamIds = new Set(cExams.map((e) => e.id));
    return {
      course: c.course_code,
      attempts: attempts.filter((a) => cExamIds.has(a.exam_id)).length,
    };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Institutional Command & Evaluation Governance</h1>
          <p className="text-sm text-muted-foreground">University-wide examination oversight, AI health telemetry, and compliance controls.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-xs font-semibold text-success">
            <Activity className="h-3.5 w-3.5" />
            Proctoring Service {health?.status === "ok" ? "Online · Behavioral Baseline" : health?.status === "unavailable" ? "Unavailable" : "Checking..."}
          </span>
          <Button asChild size="sm"><Link to="/admin/settings">Compliance Settings</Link></Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: "Total Students", val: studentsCount, icon: Users },
          { label: "Total Teachers", val: teachersCount, icon: GraduationCap },
          { label: "Total Exams", val: exams.length, icon: ClipboardList },
          { label: "Active Exams", val: activeExams, icon: Radio },
          { label: "Completed Exams", val: completedExams, icon: CheckCircle2 },
        ].map((k) => (
          <div key={k.label} className="procto-card p-5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{k.label}</span>
              <k.icon className="h-4 w-4 text-primary" />
            </div>
            <div className="mt-2 text-3xl font-bold tnum">{k.val}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="procto-card p-5 lg:col-span-7">
          <h2 className="mb-4 text-base font-semibold">Examination Activity by Course</h2>
          {chartData.length === 0 ? (
            <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
              Create courses and exams to view institutional activity.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="course" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="attempts" name="Attempts" fill="var(--color-primary)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="procto-card p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold">Pending Integrity Alerts</h2>
            <Link to="/admin/proctoring" className="text-xs font-semibold text-primary hover:underline">Open Cockpit</Link>
          </div>
          <div className="space-y-2.5">
            {attempts.filter((a) => a.is_flagged).length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                No flagged attempts across active cohorts.
              </div>
            ) : (
              attempts
                .filter((a) => a.is_flagged)
                .slice(0, 4)
                .map((a) => (
                  <div key={a.id} className="flex items-center justify-between rounded-xl border border-border bg-background p-3">
                    <div>
                      <div className="text-sm font-semibold">{a.student?.full_name ?? "Student"}</div>
                      <StatusPill status={a.status} />
                    </div>
                    <RiskBadge level={a.risk_level} score={a.risk_score} />
                  </div>
                ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}