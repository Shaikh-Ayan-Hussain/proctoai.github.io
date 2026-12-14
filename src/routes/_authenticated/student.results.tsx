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
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { canSubmitAppeal } from "@/lib/proctoai-domain";
import { studentDashboardQuery } from "@/lib/student-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/student/results")({
  head: () => ({
    meta: [
      { title: "Results & Grades — ProctoAI" },
      { name: "description", content: "See your exam grades, teacher feedback, and appeals." },
      { property: "og:title", content: "Results & Grades — ProctoAI" },
      { property: "og:description", content: "Your exam grades and scores." },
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
      toast.error("Please write at least 10 characters explaining your request.");
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.post(`/api/student/attempts/${appealTarget}/appeal`, {
        reason: reason.trim(),
      });
      toast.success("Appeal sent to your teacher.");
      setAppealTarget(null);
      setReason("");
      await queryClient.invalidateQueries({ queryKey: ["student", "dashboard", profile.id] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not submit your appeal."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Results & Grades</h1>
        <p className="text-sm text-muted-foreground">
          Your final grades, teacher notes, and result appeals.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="procto-card p-5">
          <div className="text-xs text-muted-foreground">Average Score</div>
          <div className="mt-2 text-3xl font-bold text-primary tnum">
            {published.length ? `${data?.avgScore ?? 0}%` : "—"}
          </div>
        </div>
        <div className="procto-card p-5">
          <div className="text-xs text-muted-foreground">Graded Exams</div>
          <div className="mt-2 text-3xl font-bold tnum">{published.length}</div>
        </div>
        <div className="procto-card p-5">
          <div className="text-xs text-muted-foreground">Passed Exams</div>
          <div className="mt-2 text-3xl font-bold text-success tnum">
            {published.filter((p) => p.result?.passed).length}
          </div>
        </div>
      </div>

      {chartData.length > 0 && (
        <div className="procto-card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold">
            <Award className="h-4 w-4 text-primary" />
            Scores by Course
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="exam" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar
                  dataKey="percentage"
                  name="Score (%)"
                  fill="var(--color-primary)"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[740px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Exam</th>
              <th className="px-5 py-3">Graded Date</th>
              <th className="px-5 py-3">Marks</th>
              <th className="px-5 py-3">Grade</th>
              <th className="px-5 py-3">Review Status</th>
              <th className="px-5 py-3 text-right">Appeal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {published.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">
                  No grades shared yet.
                </td>
              </tr>
            ) : (
              published.map((item) => {
                const appealEligibility = canSubmitAppeal({
                  decision:
                    (item.decision?.decision as "cleared" | "flagged_confirmed" | undefined) ??
                    null,
                  publishedAt: item.result?.published_at
                    ? new Date(item.result.published_at)
                    : null,
                  now: new Date(),
                  hasExistingAppeal: Boolean(item.appeal),
                });
                return (
                  <tr key={item.id}>
                    <td className="px-5 py-3.5 font-semibold">
                      {item.exam?.title ?? "Exam"}
                      <div className="text-xs font-normal text-muted-foreground">
                        {item.exam?.course?.course_code}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground tnum">
                      {item.result?.published_at
                        ? format(new Date(item.result.published_at), "MMM d, yyyy")
                        : "—"}
                    </td>
                    <td className="px-5 py-3.5 font-medium tnum">
                      {item.result?.obtained_marks}/{item.result?.total_marks} (
                      {item.result?.percentage}%)
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusPill
                        status={item.result?.grade ?? "—"}
                        tone={item.result?.passed ? "success" : "danger"}
                      />
                    </td>
                    <td className="px-5 py-3.5">
                      {item.decision ? (
                        <div>
                          <StatusPill status={item.decision.decision} />
                          {item.decision.notes && (
                            <div className="mt-1 text-xs text-muted-foreground">
                              {item.decision.notes}
                            </div>
                          )}
                        </div>
                      ) : (
                        <StatusPill status="Cleared" tone="success" />
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {item.appeal ? (
                        <div className="inline-flex flex-col items-end">
                          <StatusPill status={`Appeal ${item.appeal.status}`} />
                          {item.appeal.response_notes && (
                            <span className="mt-1 text-[11px] text-muted-foreground">
                              {item.appeal.response_notes}
                            </span>
                          )}
                        </div>
                      ) : appealEligibility.allowed ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setAppealTarget(item.id)}
                        >
                          <Scale className="mr-1.5 h-3.5 w-3.5" />
                          Send Appeal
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
            <DialogTitle>Request a Result Review (Within 7 Days)</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            You can send one appeal within 7 days after your grade is shared. Tell your teacher what
            happened during the exam.
          </p>
          <Textarea
            rows={4}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Describe what happened during your examination..."
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAppealTarget(null)}>
              Cancel
            </Button>
            <Button onClick={handleAppeal} disabled={submitting}>
              {submitting ? "Submitting..." : "Submit Appeal"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
