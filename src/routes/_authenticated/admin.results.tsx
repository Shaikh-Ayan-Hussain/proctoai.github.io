import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Send } from "lucide-react";
import { RiskBadge, StatusPill } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { getDisplayAttemptStatus } from "@/lib/proctoai-domain";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/results")({
  head: () => ({
    meta: [
      { title: "Overall Results — ProctoAI Admin" },
      {
        name: "description",
        content: "View all student exam scores, grades, and export overall results.",
      },
      { property: "og:title", content: "Overall Results — ProctoAI Admin" },
      { property: "og:description", content: "Overall student exam results." },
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
  const [search, setSearch] = useState("");
  const [examFilter, setExamFilter] = useState("all");

  const exams = data?.exams ?? [];
  const attempts = data?.attempts ?? [];
  const results = data?.results ?? [];
  const examMap = new Map(exams.map((e) => [e.id, e.title]));
  const resMap = new Map(results.map((r) => [r.attempt_id, r]));

  const filtered = attempts.filter((a) => {
    if (examFilter !== "all" && a.exam_id !== examFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const name = (a.student?.full_name ?? "").toLowerCase();
      const code = (a.student?.user_code ?? "").toLowerCase();
      const exam = (examMap.get(a.exam_id) ?? "").toLowerCase();
      return name.includes(q) || code.includes(q) || exam.includes(q);
    }
    return true;
  });

  async function publishAttempt(attemptId: string) {
    try {
      await apiClient.post(`/api/staff/attempts/${attemptId}/publish`);
      toast.success("Result published.");
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not publish this result."));
    }
  }

  function exportCsv() {
    const rows = [
      ["Student", "Student ID", "Exam", "Marks", "Total", "Percentage", "Grade", "Status"].join(
        ",",
      ),
      ...filtered.map((a) => {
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
          r?.obtained_marks ?? "",
          r?.total_marks ?? "",
          r?.percentage ?? "",
          r?.grade ?? "",
          JSON.stringify(displayStatus),
        ].join(",");
      }),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "proctoai-overall-results.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Overall Results</h1>
          <p className="text-sm text-muted-foreground">
            View all student exam scores, check grading status, and download reports.
          </p>
        </div>
        <Button onClick={exportCsv}>
          <Download className="mr-1.5 h-4 w-4" />
          Download CSV
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search student, ID, or exam..."
          className="max-w-sm"
        />
        <Select value={examFilter} onValueChange={setExamFilter}>
          <SelectTrigger className="w-60">
            <SelectValue placeholder="All Exams" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Exams</SelectItem>
            {exams.map((ex) => (
              <SelectItem key={ex.id} value={ex.id}>
                {ex.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Student</th>
              <th className="px-5 py-3">Exam</th>
              <th className="px-5 py-3">Score & Grade</th>
              <th className="px-5 py-3">Risk</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">
                  No results found yet.
                </td>
              </tr>
            ) : (
              filtered.map((a) => {
                const r = resMap.get(a.id);
                const canPub = (a.status === "Graded" && !a.is_flagged) || a.status === "Reviewed";
                const displayStatus = getDisplayAttemptStatus(a.status, {
                  submittedAt: a.submitted_at,
                  isPublished: a.status === "Published",
                  forStudent: false,
                });
                return (
                  <tr key={a.id}>
                    <td className="px-5 py-3.5 font-semibold">
                      {a.student?.full_name ?? "Student"}
                      {a.student?.user_code && (
                        <div className="text-xs font-normal text-muted-foreground">
                          {a.student.user_code}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {examMap.get(a.exam_id) ?? "Exam"}
                    </td>
                    <td className="px-5 py-3.5 tnum">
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
                      {canPub ? (
                        <Button size="sm" onClick={() => void publishAttempt(a.id)}>
                          <Send className="mr-1 h-3.5 w-3.5" />
                          Publish
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {a.status === "Published"
                            ? "Published"
                            : a.is_flagged
                              ? "Needs review first"
                              : "Not ready"}
                        </span>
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
