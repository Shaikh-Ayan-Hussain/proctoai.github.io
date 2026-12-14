import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getDisplayAttemptStatus } from "@/lib/proctoai-domain";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { downloadIntegrityReport, summarizeScores } from "@/lib/staff-reports";

export const Route = createFileRoute("/_authenticated/teacher/reports")({
  head: () => ({
    meta: [
      { title: "Exam Reports — ProctoAI" },
      {
        name: "description",
        content: "See class averages, pass rates, and download student reports.",
      },
      { property: "og:title", content: "Exam Reports — ProctoAI" },
      { property: "og:description", content: "Teacher exam reports." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TeacherReportsPage,
});

function TeacherReportsPage() {
  const profile = useAuthProfile();
  const { data } = useQuery(staffWorkspaceQuery(profile.id, false));
  const exams = data?.exams ?? [];
  const attempts = data?.attempts ?? [];
  const results = data?.results ?? [];
  const events = data?.events ?? [];

  const scores = results.map((r) => Number(r.percentage)).sort((a, b) => a - b);
  const summary = summarizeScores(scores);
  const mean = Math.round(summary.mean);
  const median = Math.round(summary.median);
  const highest = scores.length ? (scores[scores.length - 1] ?? 0) : 0;
  const lowest = scores.length ? (scores[0] ?? 0) : 0;
  const passRate = results.length
    ? Math.round((results.filter((r) => r.passed).length / results.length) * 100)
    : 0;

  function exportCsv() {
    const examMap = new Map(exams.map((e) => [e.id, e.title]));
    const resMap = new Map(results.map((r) => [r.attempt_id, r]));
    const header = [
      "Student Name",
      "Student ID",
      "Exam",
      "Status",
      "Marks",
      "Total",
      "Percentage",
      "Grade",
      "Risk Score",
      "Risk Level",
    ];
    const lines = [
      header.join(","),
      ...attempts.map((a) => {
        const r = resMap.get(a.id);
        const displayStatus = getDisplayAttemptStatus(a.status, {
          submittedAt: a.submitted_at,
          isPublished: a.status === "Published",
          forStudent: false,
        });
        return [
          JSON.stringify(a.student?.full_name ?? ""),
          JSON.stringify(a.student?.user_code ?? ""),
          JSON.stringify(examMap.get(a.exam_id) ?? ""),
          JSON.stringify(displayStatus),
          r?.obtained_marks ?? "",
          r?.total_marks ?? "",
          r?.percentage ?? "",
          r?.grade ?? "",
          a.risk_score,
          a.risk_level,
        ].join(",");
      }),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "proctoai-exam-results.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports & Class Summary</h1>
          <p className="text-sm text-muted-foreground">
            View class averages, pass rates, and download student exam reports.
          </p>
        </div>
        <Button onClick={exportCsv}>
          <Download className="mr-1.5 h-4 w-4" />
          Download Result Sheet (CSV)
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: "Average Score", val: `${mean}%` },
          { label: "Middle Score", val: `${median}%` },
          { label: "Highest Score", val: `${highest}%` },
          { label: "Lowest Score", val: `${lowest}%` },
          { label: "Pass Rate", val: `${passRate}%` },
        ].map((k) => (
          <div key={k.label} className="procto-card p-5">
            <div className="text-xs text-muted-foreground">{k.label}</div>
            <div className="mt-2 text-2xl font-bold tnum">{k.val}</div>
          </div>
        ))}
      </div>

      <div className="procto-card p-6">
        <h2 className="text-base font-semibold">Alerts Overview</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Total alerts: {events.length} • Flagged sessions:{" "}
          {attempts.filter((a) => a.is_flagged).length} • Total attempts: {attempts.length}
        </p>
      </div>
      <section className="space-y-3 border-t border-border pt-6">
        <h2 className="text-lg font-semibold">Student Monitoring Reports</h2>
        {attempts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No exam attempts yet.</p>
        ) : (
          attempts.map((a) => {
            const displayStatus = getDisplayAttemptStatus(a.status, {
              submittedAt: a.submitted_at,
              isPublished: a.status === "Published",
              forStudent: false,
            });
            return (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 text-sm"
              >
                <span>
                  {a.student?.full_name ?? "Student"} ·{" "}
                  {exams.find((ex) => ex.id === a.exam_id)?.title ?? "Exam"} · {displayStatus}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    downloadIntegrityReport({
                      student: a.student?.full_name ?? "Student",
                      exam: exams.find((ex) => ex.id === a.exam_id)?.title ?? "Exam",
                      status: displayStatus,
                      risk: a.risk_score,
                      events: events.filter((ev) => ev.attempt_id === a.id),
                      decisions: (data?.decisions ?? []).filter((d) => d.attempt_id === a.id),
                    })
                  }
                >
                  <Download className="mr-2 h-4 w-4" />
                  Download Report
                </Button>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
