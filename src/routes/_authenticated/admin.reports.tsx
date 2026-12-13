import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Lock, Trash2 } from "lucide-react";
import { format } from "date-fns";
import { RiskBadge, StatusPill } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";
import { downloadIntegrityReport } from "@/lib/staff-reports";

export const Route = createFileRoute("/_authenticated/admin/reports")({
  head: () => ({
    meta: [
      { title: "Proctoring Reports & Retention — ProctoAI Admin" },
      { name: "description", content: "Audit integrity sessions, manage legal holds, and purge expired evidence." },
      { property: "og:title", content: "Proctoring Reports & Retention — ProctoAI Admin" },
      { property: "og:description", content: "Forensic integrity reports and 30-day retention controls." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminReportsPage,
});

function AdminReportsPage() {
  const profile = useAuthProfile();
  const queryClient = useQueryClient();
  const { data } = useQuery(staffWorkspaceQuery(profile.id, true));
  const exams = data?.exams ?? [];
  const attempts = data?.attempts ?? [];
  const events = data?.events ?? [];
  const examMap = new Map(exams.map((e) => [e.id, e.title]));

  async function toggleHold(attemptId: string, hold: boolean) {
    const { error } = await supabase.rpc("set_legal_hold", { _attempt: attemptId, _hold: hold });
    if (error) { toast.error(error.message); return; }
    toast.success(hold ? "Legal hold applied" : "Legal hold released");
    queryClient.invalidateQueries({ queryKey: ["staff"] });
  }

  async function runPurge() {
    const { data: paths, error } = await supabase.rpc("purge_expired_evidence");
    if (error) { toast.error(error.message); return; }
    const list = Array.isArray(paths) ? (paths as string[]) : [];
    if (list.length > 0) {
      await supabase.storage.from("evidence").remove(list);
    }
    toast.success(`Retention purge completed (${list.length} expired evidence records removed)`);
    queryClient.invalidateQueries({ queryKey: ["staff"] });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Proctoring Reports & Evidence Retention</h1>
          <p className="text-sm text-muted-foreground">30-day evidence retention policy with legal hold exemption (FR-75, BR-07).</p>
        </div>
        <Button variant="outline" onClick={runPurge}><Trash2 className="mr-1.5 h-4 w-4 text-destructive" />Run Expired Evidence Purge</Button>
      </div>

      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Student</th>
              <th className="px-5 py-3">Exam</th>
              <th className="px-5 py-3">Session Date</th>
              <th className="px-5 py-3">Alerts (Pending/Total)</th>
              <th className="px-5 py-3">Risk</th>
              <th className="px-5 py-3">Legal Hold</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {attempts.length === 0 ? (
              <tr><td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">No session reports recorded yet.</td></tr>
            ) : (
              attempts.map((a) => {
                const attEv = events.filter((e) => e.attempt_id === a.id);
                const pend = attEv.filter((e) => e.review_status === "pending").length;
                return (
                  <tr key={a.id}>
                    <td className="px-5 py-3.5 font-semibold">{a.student?.full_name ?? "Student"}</td>
                    <td className="px-5 py-3.5 text-muted-foreground">{examMap.get(a.exam_id) ?? "Exam"}</td>
                    <td className="px-5 py-3.5 text-xs text-muted-foreground tnum">{a.started_at ? format(new Date(a.started_at), "MMM d, yyyy") : "—"}</td>
                    <td className="px-5 py-3.5 text-xs tnum">{pend} / {attEv.length}</td>
                    <td className="px-5 py-3.5"><RiskBadge level={a.risk_level} score={a.risk_score} /></td>
                    <td className="px-5 py-3.5">
                      <Button size="icon" variant="ghost" aria-label="Export integrity report" onClick={() => downloadIntegrityReport({student:a.student?.full_name ?? "Student",exam:examMap.get(a.exam_id) ?? "Exam",status:a.status,risk:a.risk_score,events:attEv,decisions:(data?.decisions ?? []).filter((d) => d.attempt_id === a.id)})}><Download className="h-4 w-4" /></Button>
                      <Button size="sm" variant={a.legal_hold ? "default" : "outline"} onClick={() => void toggleHold(a.id, !a.legal_hold)}>
                        <Lock className="mr-1.5 h-3.5 w-3.5" />
                        {a.legal_hold ? "Held" : "Apply Hold"}
                      </Button>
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