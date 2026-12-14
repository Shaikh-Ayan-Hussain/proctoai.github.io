import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Pencil } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { StatusPill } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";

export function StaffQuestionBank() {
  const profile = useAuthProfile();
  const queryClient = useQueryClient();
  const { data } = useQuery(staffWorkspaceQuery(profile.id, profile.role === "admin"));

  const courses = data?.courses ?? [];
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");

  const [courseId, setCourseId] = useState("");
  const [qType, setQType] = useState<"mcq" | "true_false" | "short">("mcq");
  const [qText, setQText] = useState("");
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [marks, setMarks] = useState(2);
  const [options, setOptions] = useState(["", "", "", ""]);
  const [correctIdx, setCorrectIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const questions = (data?.questions ?? []).filter((q) => {
    if (courseFilter !== "all" && q.course_id !== courseFilter) return false;
    if (search.trim() && !q.question_text.toLowerCase().includes(search.toLowerCase()))
      return false;
    return true;
  });

  async function handleAddQuestion(e: FormEvent) {
    e.preventDefault();
    const cid = courseId || courses[0]?.id;
    if (!cid || !qText.trim()) {
      toast.error("Please select a course and write the question.");
      return;
    }
    const finalOptions =
      qType === "true_false"
        ? ["True", "False"]
        : qType === "mcq"
          ? options.map((o) => o.trim())
          : [];
    if (qType === "mcq" && (finalOptions.length < 2 || finalOptions.some((o) => !o))) {
      toast.error("Please enter at least 2 answer choices for a multiple-choice question.");
      return;
    }
    setSaving(true);
    try {
      await apiClient.post("/api/staff/questions", {
        ...(editingId ? { id: editingId } : {}),
        course_id: cid,
        question_type: qType,
        question_text: qText.trim(),
        topic: topic.trim(),
        difficulty,
        marks,
        options: finalOptions.map((text, idx) => ({
          option_text: text,
          is_correct: idx === correctIdx,
        })),
      });
      toast.success(editingId ? "Question updated." : "Question added.");
      setEditingId(null);
      setQText("");
      setTopic("");
      setOptions(["", "", "", ""]);
      setCorrectIdx(0);
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not save this question."));
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTargetId) return;
    setDeleting(true);
    try {
      await apiClient.delete(`/api/staff/questions/${deleteTargetId}`);
      toast.success("Question deleted.");
      setDeleteTargetId(null);
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not delete this question."));
    } finally {
      setDeleting(false);
    }
  }

  const courseMap = new Map(courses.map((c) => [c.id, c.course_code]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Question Bank</h1>
          <p className="text-sm text-muted-foreground">
            Add multiple-choice, true/false, and short-answer questions. Correct answers stay hidden
            from students.
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingId(null);
            setQText("");
            setTopic("");
            setOptions(["", "", "", ""]);
            setCorrectIdx(0);
            setOpen(true);
          }}
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Add Question
        </Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search question text..."
          className="max-w-sm"
        />
        <Select value={courseFilter} onValueChange={setCourseFilter}>
          <SelectTrigger className="w-56">
            <SelectValue placeholder="All Courses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Courses</SelectItem>
            {courses.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.course_code} — {c.course_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-3">
        {questions.length === 0 ? (
          <div className="procto-card p-10 text-center text-sm text-muted-foreground">
            No questions found. Click Add Question to create one.
          </div>
        ) : (
          questions.map((q) => (
            <div key={q.id} className="procto-card flex items-start justify-between gap-4 p-5">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <StatusPill status={courseMap.get(q.course_id) ?? "Course"} tone="info" />
                  <StatusPill status={q.question_type.toUpperCase()} tone="neutral" />
                  <StatusPill
                    status={q.difficulty}
                    tone={
                      q.difficulty === "hard"
                        ? "danger"
                        : q.difficulty === "medium"
                          ? "warning"
                          : "success"
                    }
                  />
                  <span className="font-semibold tnum">{q.marks} Marks</span>
                  {q.topic && <span className="text-muted-foreground">• {q.topic}</span>}
                </div>
                <div className="text-sm font-semibold text-foreground">{q.question_text}</div>
                {Array.isArray(q.question_options) && q.question_options.length > 0 && (
                  <div className="grid gap-1.5 pt-1 sm:grid-cols-2">
                    {q.question_options.map((o) => (
                      <div
                        key={o.id}
                        className={
                          o.is_correct
                            ? "rounded-lg border border-success/40 bg-success-soft px-3 py-1.5 text-xs font-medium text-success"
                            : "rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-muted-foreground"
                        }
                      >
                        {o.option_text} {o.is_correct && "✓"}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 gap-1">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Edit question"
                  onClick={() => {
                    setEditingId(q.id);
                    setCourseId(q.course_id);
                    setQText(q.question_text);
                    setTopic(q.topic ?? "");
                    setQType(q.question_type as "mcq" | "true_false" | "short");
                    setDifficulty(q.difficulty as "easy" | "medium" | "hard");
                    setMarks(Number(q.marks));
                    const opts = [...q.question_options].sort(
                      (a, b) => a.sort_order - b.sort_order,
                    );
                    setOptions(opts.length ? opts.map((o) => o.option_text) : ["", "", "", ""]);
                    setCorrectIdx(
                      Math.max(
                        0,
                        opts.findIndex((o) => o.is_correct),
                      ),
                    );
                    setOpen(true);
                  }}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Delete question"
                  onClick={() => setDeleteTargetId(q.id)}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Question" : "Add Question to Bank"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddQuestion} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Course</Label>
                <Select value={courseId || courses[0]?.id || ""} onValueChange={setCourseId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select course" />
                  </SelectTrigger>
                  <SelectContent>
                    {courses.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.course_code} — {c.course_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Type</Label>
                <Select
                  value={qType}
                  onValueChange={(v) => setQType(v as "mcq" | "true_false" | "short")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mcq">Multiple Choice (MCQ)</SelectItem>
                    <SelectItem value="true_false">True / False</SelectItem>
                    <SelectItem value="short">Short Answer (Manual Grade)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Question Text</Label>
              <Textarea
                rows={3}
                value={qText}
                onChange={(e) => setQText(e.target.value)}
                required
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Topic</Label>
                <Input
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="SQL Joins"
                />
              </div>
              <div className="space-y-1">
                <Label>Difficulty</Label>
                <Select
                  value={difficulty}
                  onValueChange={(v) => setDifficulty(v as "easy" | "medium" | "hard")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="easy">Easy</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="hard">Hard</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Marks</Label>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={marks}
                  onChange={(e) => setMarks(Number(e.target.value))}
                  required
                />
              </div>
            </div>
            {qType === "mcq" && (
              <div className="space-y-2">
                <Label>Options (select the single correct answer)</Label>
                {options.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="correctOption"
                      checked={correctIdx === idx}
                      onChange={() => setCorrectIdx(idx)}
                      aria-label={`Option ${idx + 1} correct`}
                    />
                    <Input
                      value={opt}
                      onChange={(e) =>
                        setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                      }
                      placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                      required
                    />
                  </div>
                ))}
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={options.length >= 6}
                    onClick={() => setOptions([...options, ""])}
                  >
                    Add option
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={options.length <= 2}
                    onClick={() => {
                      setOptions(options.slice(0, -1));
                      setCorrectIdx(Math.min(correctIdx, options.length - 2));
                    }}
                  >
                    Remove last option
                  </Button>
                </div>
              </div>
            )}
            {qType === "true_false" && (
              <div className="flex items-center gap-6 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    checked={correctIdx === 0}
                    onChange={() => setCorrectIdx(0)}
                  />
                  True is correct
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    checked={correctIdx === 1}
                    onChange={() => setCorrectIdx(1)}
                  />
                  False is correct
                </label>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save Question"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTargetId)}
        onOpenChange={(v) => !v && setDeleteTargetId(null)}
        title="Delete Question?"
        description="Are you sure you want to delete this question? Questions already used in active exams cannot be deleted."
        confirmLabel="Delete Question"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
