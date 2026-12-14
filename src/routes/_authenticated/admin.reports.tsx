import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Lock, Trash2 } from "lucide-react";
import { format } from "date-fns";
import { RiskBadge } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { getDisplayAttemptStatus } from "@/lib/proctoai-domain";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";
import { downloadIntegrityReport } from "@/lib/staff-reports";

export const Route = createFileRoute("/_authenticated/admin/reports")({
  head: () => ({
    meta: [
      { title: "Monitoring Reports — ProctoAI Admin" },
      {
        name: "description",
        content: "Review exam monitoring reports and manage saved snapshot photos.",
      },
      { property: "og:title", content: "Monitoring Reports — ProctoAI Admin" },
      {
        property: "og:description",
        content: "Exam monitoring reports and photo storage settings.",
      },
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
    try {
      await apiClient.post(`/api/admin/attempts/${attemptId}/legal-hold`, { hold });
      toast.success(hold ? "Photos locked so they will not be deleted." : "Photo lock removed.");
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not update photo hold."));
    }
  }

  async function runPurge() {
    try {
      const res = await apiClient.post<{ purgedCount: number }>("/api/admin/evidence/purge");
      toast.success(`Cleanup complete. ${res.purgedCount ?? 0} old photo record(s) removed.`);
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not clean up old photos."));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Monitoring Reports & Saved Photos</h1>
          <p className="text-sm text-muted-foreground">
            Snapshots are kept for 30 days unless you lock them to keep them longer.
          </p>
        </div>
        <Button variant="outline" onClick={runPurge}>
          <Trash2 className="mr-1.5 h-4 w-4 text-destructive" />
          Clean Up Old Photos
        </Button>
      </div>

      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Student</th>
              <th className="px-5 py-3">Exam</th>
              <th className="px-5 py-3">Date</th>
              <th className="px-5 py-3">Alerts (Unchecked / Total)</th>
              <th className="px-5 py-3">Risk</th>
              <th className="px-5 py-3">Report & Photo Hold</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {attempts.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">
                  No exam reports yet.
                </td>
              </tr>
            ) : (
              attempts.map((a) => {
                const attEv = events.filter((e) => e.attempt_id === a.id);
                const pend = attEv.filter((e) => e.review_status === "pending").length;
                const displayStatus = getDisplayAttemptStatus(a.status, {
                  submittedAt: a.submitted_at,
                  isPublished: a.status === "Published",
                  forStudent: false,
                });
                return (
                  <tr key={a.id}>
                    <td className="px-5 py-3.5 font-semibold">
                      {a.student?.full_name ?? "Student"}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {examMap.get(a.exam_id) ?? "Exam"}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-muted-foreground tnum">
                      {a.started_at ? format(new Date(a.started_at), "MMM d, yyyy") : "—"}
                    </td>
                    <td className="px-5 py-3.5 text-xs tnum">
                      {pend} / {attEv.length}
                    </td>
                    <td className="px-5 py-3.5">
                      <RiskBadge level={a.risk_level} score={a.risk_score} />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Download report"
                          onClick={() =>
                            downloadIntegrityReport({
                              student: a.student?.full_name ?? "Student",
                              exam: examMap.get(a.exam_id) ?? "Exam",
                              status: displayStatus,
                              risk: a.risk_score,
                              events: attEv,
                              decisions: (data?.decisions ?? []).filter(
                                (d) => d.attempt_id === a.id,
                              ),
                            })
                          }
                        >
                          <Download className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant={a.legal_hold ? "default" : "outline"}
                          onClick={() => void toggleHold(a.id, !a.legal_hold)}
                        >
                          <Lock className="mr-1.5 h-3.5 w-3.5" />
                          {a.legal_hold ? "Keep Photos" : "Lock Photos"}
                        </Button>
                      </div>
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
