import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Send } from "lucide-react";
import { RiskBadge, StatusPill } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/results")({
  head: () => ({
    meta: [
      { title: "Results & Grade Governance — ProctoAI Admin" },
      { name: "description", content: "Review institution-wide grades, publish cleared results, and export records." },
      { property: "og:title", content: "Results & Grade Governance — ProctoAI Admin" },
      { property: "og:description", content: "Institutional results governance." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminResultsPage,
});

function AdminResultsPage() {
  const profile = useAuthProfile();
  const queryClient = useQueryClient();
  const { data } = useQuery(staffWorkspaceQuery(profile.id, true));
  const exams = data?.exams ?? [];
  const attempts = data?.attempts ?? [];
  const results = data?.results ?? [];
  const examMap = new Map(exams.map((e) => [e.id, e.title]));
  const resMap = new Map(results.map((r) => [r.attempt_id, r]));

  async function publishAttempt(attemptId: string) {
    const { error } = await supabase.rpc("publish_attempt_result", { _attempt: attemptId });
    if (error) { toast.error(error.message); return; }
    toast.success("Result published");
    queryClient.invalidateQueries({ queryKey: ["staff"] });
  }

  function exportCsv() {
    const rows = [
      ["Student", "Student ID", "Exam", "Marks", "Total", "Percentage", "Grade", "Status"].join(","),
      ...attempts.map((a) => {
        const r = resMap.get(a.id);
        return [
          JSON.stringify(a.student?.full_name ?? ""),
          JSON.stringify(a.student?.user_code ?? ""),
          JSON.stringify(examMap.get(a.exam_id) ?? ""),
          r?.obtained_marks ?? "",
          r?.total_marks ?? "",
          r?.percentage ?? "",
          r?.grade ?? "",
          a.status,
        ].join(",");
      }),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "proctoai-institutional-results.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Results & Grade Governance</h1>
          <p className="text-sm text-muted-foreground">Enforces the dual-path publication policy across all campus exams.</p>
        </div>
        <Button onClick={exportCsv}><Download className="mr-1.5 h-4 w-4" />Export CSV</Button>
      </div>
      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Student</th>
              <th className="px-5 py-3">Examination</th>
              <th className="px-5 py-3">Score & Grade</th>
              <th className="px-5 py-3">Risk</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {attempts.length === 0 ? (
              <tr><td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">No attempt results yet.</td></tr>
            ) : (
              attempts.map((a) => {
                const r = resMap.get(a.id);
                const canPub = (a.status === "Graded" && !a.is_flagged) || a.status === "Reviewed";
                return (
                  <tr key={a.id}>
                    <td className="px-5 py-3.5 font-semibold">{a.student?.full_name ?? "Student"}</td>
                    <td className="px-5 py-3.5 text-muted-foreground">{examMap.get(a.exam_id) ?? "Exam"}</td>
                    <td className="px-5 py-3.5 tnum">{r ? `${r.obtained_marks}/${r.total_marks} (${r.percentage}% • ${r.grade})` : "Pending"}</td>
                    <td className="px-5 py-3.5"><RiskBadge level={a.risk_level} score={a.risk_score} /></td>
                    <td className="px-5 py-3.5"><StatusPill status={a.status} /></td>
                    <td className="px-5 py-3.5 text-right">
                      {canPub ? (
                        <Button size="sm" onClick={() => void publishAttempt(a.id)}><Send className="mr-1 h-3.5 w-3.5" />Publish</Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">{a.status === "Published" ? "Published" : "Blocked / Pending"}</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}