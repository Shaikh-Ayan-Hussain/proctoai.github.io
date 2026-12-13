import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { format } from "date-fns";
import { StatusPill } from "@/components/proctoai-brand";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { studentDashboardQuery } from "@/lib/student-queries";

export const Route = createFileRoute("/_authenticated/student/history")({
  head: () => ({
    meta: [
      { title: "Exam History — ProctoAI" },
      { name: "description", content: "Complete searchable history of all examination attempts." },
      { property: "og:title", content: "Exam History — ProctoAI" },
      { property: "og:description", content: "Full student examination attempt log." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ExamHistoryPage,
});

function ExamHistoryPage() {
  const profile = useAuthProfile();
  const { data } = useQuery(studentDashboardQuery(profile.id));
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const rows = (data?.history ?? []).filter((h) => {
    if (statusFilter !== "all" && h.status !== statusFilter) return false;
    if (q.trim()) {
      const term = q.toLowerCase();
      return (h.exam?.title.toLowerCase().includes(term) ?? false) || (h.exam?.course?.course_code.toLowerCase().includes(term) ?? false);
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Exam History</h1>
        <p className="text-sm text-muted-foreground">All exam attempts, timestamps, and published marks.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by exam or course code..." className="pl-9" />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-48"><SelectValue placeholder="All Statuses" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="InProgress">In Progress</SelectItem>
            <SelectItem value="Submitted">Submitted</SelectItem>
            <SelectItem value="Graded">Graded</SelectItem>
            <SelectItem value="Reviewed">Reviewed</SelectItem>
            <SelectItem value="Published">Published</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Exam</th>
              <th className="px-5 py-3">Attempt #</th>
              <th className="px-5 py-3">Started</th>
              <th className="px-5 py-3">Marks</th>
              <th className="px-5 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.length === 0 ? (
              <tr><td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">No attempt records found.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-5 py-3.5 font-semibold">{r.exam?.title ?? "Examination"}<div className="text-xs font-normal text-muted-foreground">{r.exam?.course?.course_code}</div></td>
                  <td className="px-5 py-3.5 tnum">#{r.attempt_no}</td>
                  <td className="px-5 py-3.5 text-muted-foreground tnum">{r.started_at ? format(new Date(r.started_at), "MMM d, yyyy h:mm a") : "—"}</td>
                  <td className="px-5 py-3.5 font-medium tnum">{r.result?.published_at ? `${r.result.obtained_marks}/${r.result.total_marks} (${r.result.grade})` : "Pending"}</td>
                  <td className="px-5 py-3.5"><StatusPill status={r.status} /></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}