import { useState } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, FilePlus2, Send, Trash2, Pencil } from "lucide-react";
import { format } from "date-fns";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { StatusPill } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";

export function StaffExamManager() {
  const profile = useAuthProfile();
  const queryClient = useQueryClient();
  const { data } = useQuery(staffWorkspaceQuery(profile.id, profile.role === "admin"));
  const createPath = profile.role === "admin" ? "/admin/create-exam" : "/teacher/create-exam";
  const editPath = profile.role === "admin" ? "/admin/edit-exam" : "/teacher/edit-exam";
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const exams = (data?.exams ?? []).filter(
    (ex) =>
      (!search || ex.title.toLowerCase().includes(search.toLowerCase())) &&
      (status === "all" || ex.status === status),
  );
  const courseMap = new Map((data?.courses ?? []).map((c) => [c.id, c]));
  const attempts = data?.attempts ?? [];

  async function handlePublish(examId: string) {
    try {
      await apiClient.post(`/api/staff/exams/${examId}/status`, { action: "publish" });
      toast.success("Exam published.");
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not publish this exam."));
    }
  }

  async function handleDuplicate(ex: (typeof exams)[number]) {
    try {
      await apiClient.post(`/api/staff/exams/${ex.id}/duplicate`);
      toast.success("Exam copied as a draft.");
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not copy this exam."));
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTargetId) return;
    setDeleting(true);
    try {
      await apiClient.delete(`/api/staff/exams/${deleteTargetId}`);
      toast.success("Exam deleted.");
      setDeleteTargetId(null);
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not delete this exam."));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Manage Exams</h1>
          <p className="text-sm text-muted-foreground">
            Create, publish, copy, or close your course exams.
          </p>
        </div>
        <Button asChild>
          <Link to={createPath}>
            <FilePlus2 className="mr-1.5 h-4 w-4" />
            Create Exam
          </Link>
        </Button>
      </div>
      <div className="flex flex-wrap gap-3">
        <Input
          aria-label="Search exams"
          placeholder="Search exams..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-sm"
        />
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {["all", "draft", "published", "closed"].map((s) => (
              <SelectItem key={s} value={s}>
                {s === "all" ? "All statuses" : s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Exam</th>
              <th className="px-5 py-3">Course</th>
              <th className="px-5 py-3">Start Time</th>
              <th className="px-5 py-3">Time / Marks</th>
              <th className="px-5 py-3">Attempts</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {exams.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-muted-foreground">
                  No exams created yet.
                </td>
              </tr>
            ) : (
              exams.map((ex) => {
                const c = courseMap.get(ex.course_id);
                const attCount = attempts.filter((a) => a.exam_id === ex.id).length;
                return (
                  <tr key={ex.id}>
                    <td className="px-5 py-3.5 font-semibold">{ex.title}</td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {c ? `${c.course_code} — ${c.course_name}` : "—"}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-muted-foreground tnum">
                      {format(new Date(ex.start_time), "MMM d, h:mm a")}
                    </td>
                    <td className="px-5 py-3.5 text-xs tnum">
                      {ex.duration_minutes}m • {ex.total_marks} pts
                    </td>
                    <td className="px-5 py-3.5 tnum">{attCount}</td>
                    <td className="px-5 py-3.5">
                      <StatusPill status={ex.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {attCount > 0 ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            disabled
                            aria-label="Edit exam locked after attempts"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        ) : (
                          <Button size="icon" variant="ghost" asChild>
                            <Link to={editPath} search={{ id: ex.id }} aria-label="Edit exam">
                              <Pencil className="h-4 w-4" />
                            </Link>
                          </Button>
                        )}
                        {ex.status === "published" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              try {
                                await apiClient.post(`/api/staff/exams/${ex.id}/status`, {
                                  action: "close",
                                });
                                toast.success("Exam closed.");
                                await queryClient.invalidateQueries({ queryKey: ["staff"] });
                              } catch (err) {
                                toast.error(formatFriendlyError(err, "Could not close this exam."));
                              }
                            }}
                          >
                            Close
                          </Button>
                        )}
                        {ex.status === "draft" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handlePublish(ex.id)}
                          >
                            <Send className="mr-1 h-3.5 w-3.5" />
                            Publish
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Copy exam"
                          onClick={() => void handleDuplicate(ex)}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Delete exam"
                          onClick={() => setDeleteTargetId(ex.id)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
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

      <ConfirmDialog
        open={Boolean(deleteTargetId)}
        onOpenChange={(v) => !v && setDeleteTargetId(null)}
        title="Delete Exam?"
        description="Are you sure you want to delete this exam? Exams that students have already started cannot be deleted."
        confirmLabel="Delete Exam"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
