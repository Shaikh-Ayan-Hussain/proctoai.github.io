import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardEdit, Scale, Send } from "lucide-react";
import { RiskBadge, StatusPill } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { getDisplayAttemptStatus } from "@/lib/proctoai-domain";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/teacher/results")({
  head: () => ({
    meta: [
      { title: "Student Results & Appeals — ProctoAI" },
      {
        name: "description",
        content: "Grade short answers, publish results, and reply to student appeals.",
      },
      { property: "og:title", content: "Student Results & Appeals — ProctoAI" },
      { property: "og:description", content: "Student grading and result publishing." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TeacherResultsPage,
});

function TeacherResultsPage() {
  const profile = useAuthProfile();
  const queryClient = useQueryClient();
  const { data } = useQuery(staffWorkspaceQuery(profile.id, false));

  const exams = data?.exams ?? [];
  const attempts = data?.attempts ?? [];
  const results = data?.results ?? [];
  const appeals = data?.appeals ?? [];

  const examMap = new Map(exams.map((e) => [e.id, e.title]));
  const resultMap = new Map(results.map((r) => [r.attempt_id, r]));

  const [manualAttemptId, setManualAttemptId] = useState<string | null>(null);
  const [shortRows, setShortRows] = useState<
    Array<{
      question_id: string;
      question_text: string;
      answer_text: string;
      max_marks: number;
      score: number;
    }>
  >([]);
  const [appealModal, setAppealModal] = useState<(typeof appeals)[number] | null>(null);
  const [appealNotes, setAppealNotes] = useState("");

  async function openManualGrading(attemptId: string) {
    try {
      const rows = await apiClient.get<
        Array<{
          question_id: string;
          question_text: string;
          max_marks: number;
          answer_text: string;
          awarded_marks: number;
        }>
      >(`/api/staff/attempts/${attemptId}/grading`);
      setShortRows(
        rows.map((r) => ({
          question_id: r.question_id,
          question_text: r.question_text,
          answer_text: r.answer_text || "(No answer written)",
          max_marks: Number(r.max_marks),
          score: Number(r.awarded_marks ?? 0),
        })),
      );
      setManualAttemptId(attemptId);
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not load student answers."));
    }
  }

  async function saveManualGrades() {
    if (!manualAttemptId) return;
    const marksObj: Record<string, number> = {};
    for (const r of shortRows) marksObj[r.question_id] = r.score;
    try {
      await apiClient.post(`/api/staff/attempts/${manualAttemptId}/grade`, { marks: marksObj });
      toast.success("Answers graded and saved.");
      setManualAttemptId(null);
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not save grades."));
    }
  }

  async function publishAttempt(attemptId: string) {
    try {
      await apiClient.post(`/api/staff/attempts/${attemptId}/publish`);
      toast.success("Result shared with student.");
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not publish this result."));
    }
  }

  async function respondAppeal(status: "upheld" | "overturned") {
    if (!appealModal) return;
    if (appealNotes.trim().length < 3) {
      toast.error("Please enter a short note explaining your decision.");
      return;
    }
    try {
      await apiClient.post(`/api/staff/appeals/${appealModal.id}/respond`, {
        status,
        notes: appealNotes.trim(),
      });
      toast.success(
        status === "overturned"
          ? "Flag removed and appeal approved."
          : "Flag kept and appeal closed.",
      );
      setAppealModal(null);
      setAppealNotes("");
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not save appeal response."));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Student Results & Appeals</h1>
        <p className="text-sm text-muted-foreground">
          Grade answers and share results with students. If an exam session was flagged, check Exam
          Alerts before sharing the result.
        </p>
      </div>

      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Student</th>
              <th className="px-5 py-3">Exam</th>
              <th className="px-5 py-3">Score</th>
              <th className="px-5 py-3">Risk</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {attempts.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">
                  No student submissions yet.
                </td>
              </tr>
            ) : (
              attempts.map((a) => {
                const r = resultMap.get(a.id);
                const canPublish =
                  (a.status === "Graded" && !a.is_flagged) || a.status === "Reviewed";
                const displayStatus = getDisplayAttemptStatus(a.status, {
                  submittedAt: a.submitted_at,
                  isPublished: a.status === "Published",
                  forStudent: false,
                });
                return (
                  <tr key={a.id}>
                    <td className="px-5 py-3.5 font-semibold">
                      {a.student?.full_name ?? "Student"}
                      <div className="text-xs font-normal text-muted-foreground">
                        {a.student?.user_code ?? a.student?.email}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {examMap.get(a.exam_id) ?? "Exam"}
                    </td>
                    <td className="px-5 py-3.5 font-medium tnum">
                      {r
                        ? `${r.obtained_marks}/${r.total_marks} (${r.percentage}% • ${r.grade})`
                        : "Waiting for grade"}
                    </td>
                    <td className="px-5 py-3.5">
                      <RiskBadge level={a.risk_level} score={a.risk_score} />
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusPill status={displayStatus} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {a.status === "PendingManualGrading" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void openManualGrading(a.id)}
                        >
                          <ClipboardEdit className="mr-1.5 h-3.5 w-3.5" />
                          Grade Short Answers
                        </Button>
                      ) : canPublish ? (
                        <Button size="sm" onClick={() => void publishAttempt(a.id)}>
                          <Send className="mr-1.5 h-3.5 w-3.5" />
                          Publish Result
                        </Button>
                      ) : a.status === "Graded" && a.is_flagged ? (
                        <span className="text-xs font-medium text-warning-foreground">
                          Check Exam Alerts first
                        </span>
                      ) : a.status === "Published" ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-success">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Published
                        </span>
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

      {/* Student Appeals */}
      {appeals.length > 0 && (
        <div className="procto-card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold">
            <Scale className="h-4 w-4 text-primary" />
            Student Result Appeals
          </h2>
          <div className="space-y-3">
            {appeals.map((ap) => (
              <div
                key={ap.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-4 text-sm"
              >
                <div>
                  <div className="font-semibold">Student Message: {ap.reason}</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    Status: {ap.status} {ap.response_notes ? `• ${ap.response_notes}` : ""}
                  </div>
                </div>
                {ap.status === "pending" ? (
                  <Button size="sm" onClick={() => setAppealModal(ap)}>
                    Reply to Appeal
                  </Button>
                ) : (
                  <StatusPill status={ap.status} />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <Dialog open={Boolean(manualAttemptId)} onOpenChange={(o) => !o && setManualAttemptId(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Grade Short Answers</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {shortRows.map((row, idx) => (
              <div
                key={row.question_id}
                className="rounded-xl border border-border bg-background p-4 text-sm"
              >
                <div className="font-semibold">{row.question_text}</div>
                <p className="mt-2 rounded-lg bg-card p-3 text-xs text-muted-foreground">
                  {row.answer_text}
                </p>
                <div className="mt-3 flex items-center gap-2 text-xs">
                  <span>Marks (max {row.max_marks}):</span>
                  <Input
                    type="number"
                    min={0}
                    max={row.max_marks}
                    value={row.score}
                    onChange={(e) =>
                      setShortRows((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, score: Number(e.target.value) } : x,
                        ),
                      )
                    }
                    className="w-24"
                  />
                </div>
              </div>
            ))}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setManualAttemptId(null)}>
                Cancel
              </Button>
              <Button onClick={saveManualGrades}>Save Grades</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(appealModal)} onOpenChange={(o) => !o && setAppealModal(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review Student Appeal</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">Student message: {appealModal?.reason}</p>
          <Textarea
            rows={3}
            value={appealNotes}
            onChange={(e) => setAppealNotes(e.target.value)}
            placeholder="Write a short note explaining your decision..."
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => void respondAppeal("overturned")}>
              Remove Flag (Approve)
            </Button>
            <Button variant="destructive" onClick={() => void respondAppeal("upheld")}>
              Keep Flag
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
