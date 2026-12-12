import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Scale } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format } from "date-fns";
import { StatusPill } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { canSubmitAppeal } from "@/lib/proctoai-domain";
import { studentDashboardQuery } from "@/lib/student-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/student/results")({
  head: () => ({
    meta: [
      { title: "Results & Grades — ProctoAI" },
      { name: "description", content: "Published exam results, grades, review outcomes, and appeal submissions." },
      { property: "og:title", content: "Results & Grades — ProctoAI" },
      { property: "og:description", content: "Official published exam grades and analytics." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StudentResultsPage,
});

function StudentResultsPage() {
  const profile = useAuthProfile();
  const queryClient = useQueryClient();
  const { data } = useQuery(studentDashboardQuery(profile.id));
  const [appealTarget, setAppealTarget] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const published = data?.publishedResults ?? [];
  const chartData = published.map((p) => ({
    exam: p.exam?.course?.course_code ?? p.exam?.title.slice(0, 10) ?? "Exam",
    percentage: Number(p.result?.percentage ?? 0),
  }));

  async function handleAppeal() {
    if (!appealTarget) return;
    if (reason.trim().length < 10) {
      toast.error("Please provide at least 10 characters explaining your appeal.");
      return;
    }
    setSubmitting(true);
    try {
      const { error } = await supabase.rpc("submit_appeal", {
        _attempt: appealTarget,
        _reason: reason.trim(),
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success("Appeal submitted for teacher review.");
      setAppealTarget(null);
      setReason("");
      queryClient.invalidateQueries({ queryKey: ["student", "dashboard", profile.id] });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Results & Grades</h1>
        <p className="text-sm text-muted-foreground">Official published examination scores, teacher review outcomes, and appeals.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="procto-card p-5">
          <div className="text-xs text-muted-foreground">Overall Average</div>
          <div className="mt-2 text-3xl font-bold text-primary tnum">{published.length ? `${data?.avgScore ?? 0}%` : "—"}</div>
        </div>
        <div className="procto-card p-5">
          <div className="text-xs text-muted-foreground">Published Examinations</div>
          <div className="mt-2 text-3xl font-bold tnum">{published.length}</div>
        </div>
        <div className="procto-card p-5">
          <div className="text-xs text-muted-foreground">Passed Examinations</div>
          <div className="mt-2 text-3xl font-bold text-success tnum">{published.filter((p) => p.result?.passed).length}</div>
        </div>
      </div>

      {chartData.length > 0 && (
        <div className="procto-card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold">
            <Award className="h-4 w-4 text-primary" />
            Subject-wise Performance
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="exam" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="percentage" name="Score (%)" fill="var(--color-primary)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[740px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Examination</th>
              <th className="px-5 py-3">Published</th>
              <th className="px-5 py-3">Marks</th>
              <th className="px-5 py-3">Grade</th>
              <th className="px-5 py-3">Integrity Outcome</th>
              <th className="px-5 py-3 text-right">Appeal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {published.length === 0 ? (
              <tr><td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">No published results yet.</td></tr>
            ) : (
              published.map((item) => {
                const appealEligibility = canSubmitAppeal({
                  decision: (item.decision?.decision as "cleared" | "flagged_confirmed" | undefined) ?? null,
                  publishedAt: item.result?.published_at ? new Date(item.result.published_at) : null,
                  now: new Date(),
                  hasExistingAppeal: Boolean(item.appeal),
                });
                return (
                  <tr key={item.id}>
                    <td className="px-5 py-3.5 font-semibold">{item.exam?.title ?? "Exam"}<div className="text-xs font-normal text-muted-foreground">{item.exam?.course?.course_code}</div></td>
                    <td className="px-5 py-3.5 text-muted-foreground tnum">{item.result?.published_at ? format(new Date(item.result.published_at), "MMM d, yyyy") : "—"}</td>
                    <td className="px-5 py-3.5 font-medium tnum">{item.result?.obtained_marks}/{item.result?.total_marks} ({item.result?.percentage}%)</td>
                    <td className="px-5 py-3.5"><StatusPill status={item.result?.grade ?? "—"} tone={item.result?.passed ? "success" : "danger"} /></td>
                    <td className="px-5 py-3.5">
                      {item.decision ? (
                        <div>
                          <StatusPill status={item.decision.decision} />
                          {item.decision.notes && <div className="mt-1 text-xs text-muted-foreground">{item.decision.notes}</div>}
                        </div>
                      ) : (
                        <StatusPill status="Cleared" tone="success" />
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {item.appeal ? (
                        <div className="inline-flex flex-col items-end">
                          <StatusPill status={`Appeal ${item.appeal.status}`} />
                          {item.appeal.response_notes && <span className="mt-1 text-[11px] text-muted-foreground">{item.appeal.response_notes}</span>}
                        </div>
                      ) : appealEligibility.allowed ? (
                        <Button size="sm" variant="outline" onClick={() => setAppealTarget(item.id)}>
                          <Scale className="mr-1.5 h-3.5 w-3.5" />Submit Appeal
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={Boolean(appealTarget)} onOpenChange={(o) => !o && setAppealTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit Academic Integrity Appeal (7-Day Window)</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            One appeal is permitted per confirmed flag within 7 days of result publication. Explain the session
            circumstances for your instructor to review.
          </p>
          <Textarea
            rows={4}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Describe what happened during your examination..."
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAppealTarget(null)}>Cancel</Button>
            <Button onClick={handleAppeal} disabled={submitting}>
              {submitting ? "Submitting..." : "Submit Appeal"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}