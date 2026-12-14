import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { validateExamSchedule } from "@/lib/proctoai-domain";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";

function localDateTime(iso: string) {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function StaffExamBuilder({ examId = "" }: { examId?: string }) {
  const profile = useAuthProfile();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data } = useQuery(staffWorkspaceQuery(profile.id, profile.role === "admin"));

  const courses = data?.courses ?? [];
  const [courseId, setCourseId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState(
    "Keep your camera on and stay in fullscreen mode during the whole exam.",
  );
  const [startTime, setStartTime] = useState(() =>
    localDateTime(new Date(Date.now() + 5 * 60_000).toISOString()),
  );
  const [endTime, setEndTime] = useState(() =>
    localDateTime(new Date(Date.now() + 24 * 60 * 60_000).toISOString()),
  );
  const [duration, setDuration] = useState(60);
  const [passPercentage, setPassPercentage] = useState(50);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [selectedQIds, setSelectedQIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const destination = profile.role === "admin" ? "/admin/exams" : "/teacher/exams";

  useEffect(() => {
    if (!examId || !data) return;
    const ex = data.exams.find((item) => item.id === examId);
    if (!ex) return;
    setCourseId(ex.course_id);
    setTitle(ex.title);
    setDescription(ex.description ?? "");
    setInstructions(ex.instructions ?? "");
    setStartTime(localDateTime(ex.start_time));
    setEndTime(localDateTime(ex.end_time));
    setDuration(ex.duration_minutes);
    setPassPercentage(Number(ex.pass_percentage));
    setShuffleQuestions(ex.shuffle_questions);
    setShuffleOptions(ex.shuffle_options);
    let cancelled = false;
    void apiClient
      .get<{ questionIds: string[] }>(`/api/staff/exams/${examId}`)
      .then((res) => {
        if (!cancelled) setSelectedQIds(res.questionIds ?? []);
      })
      .catch((err) => {
        if (!cancelled) toast.error(formatFriendlyError(err, "Could not load exam questions."));
      });
    return () => {
      cancelled = true;
    };
  }, [examId, data]);

  const activeCourseId = courseId || courses[0]?.id || "";
  const courseQuestions = (data?.questions ?? []).filter((q) => q.course_id === activeCourseId);
  const selectedTotalMarks = courseQuestions
    .filter((q) => selectedQIds.includes(q.id))
    .reduce((sum, q) => sum + Number(q.marks), 0);

  async function saveExam(publish: boolean, e: FormEvent) {
    e.preventDefault();
    if (!activeCourseId || !title.trim()) {
      toast.error("Please select a course and enter an exam title.");
      return;
    }
    if (
      !startTime ||
      !endTime ||
      !Number.isFinite(new Date(startTime).getTime()) ||
      !Number.isFinite(new Date(endTime).getTime())
    ) {
      toast.error("Please enter valid start and end dates.");
      return;
    }
    const startIso = new Date(startTime).toISOString();
    const endIso = new Date(endTime).toISOString();
    const check = validateExamSchedule(
      startIso,
      endIso,
      duration,
      publish ? selectedQIds.length : Math.max(1, selectedQIds.length),
    );
    if (!check.valid) {
      toast.error(check.reason ?? "Please check the exam time, duration, and questions.");
      return;
    }
    setSaving(true);
    try {
      await apiClient.post("/api/staff/exams", {
        publish,
        exam: {
          ...(examId ? { id: examId } : {}),
          course_id: activeCourseId,
          title: title.trim(),
          description: description.trim(),
          instructions: instructions.trim(),
          start_time: startIso,
          end_time: endIso,
          duration_minutes: duration,
          pass_percentage: passPercentage,
          shuffle_questions: shuffleQuestions,
          shuffle_options: shuffleOptions,
          question_ids: selectedQIds,
        },
      });
      toast.success(publish ? "Exam published and students notified." : "Exam saved as draft.");
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
      navigate({ to: destination });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not save this exam."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {examId ? "Edit Exam" : "Create Exam"}
        </h1>
        <p className="text-sm text-muted-foreground">
          Set the exam time, rules, and questions for your course.
        </p>
      </div>

      {courses.length === 0 && (
        <div className="procto-card border-amber-500/40 bg-amber-50 p-4 text-sm text-amber-900">
          You do not have any assigned courses yet. Ask an admin to create a course and assign it to
          you before creating an exam.
        </div>
      )}

      <form onSubmit={(e) => void saveExam(true, e)} className="procto-card space-y-5 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Course</Label>
            <Select
              value={activeCourseId}
              onValueChange={(v) => {
                setCourseId(v);
                setSelectedQIds([]);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choose a course" />
              </SelectTrigger>
              <SelectContent>
                {courses.length === 0 ? (
                  <SelectItem value="__no_courses" disabled>
                    No courses assigned yet
                  </SelectItem>
                ) : (
                  courses.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.course_code} — {c.course_name}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Exam Title</Label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Midterm Exam"
              required
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Short Description</Label>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Topics covered in this exam"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label>Start Date & Time</Label>
            <Input
              type="datetime-local"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label>End Date & Time</Label>
            <Input
              type="datetime-local"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label>Time Limit (mins)</Label>
            <Input
              type="number"
              min={5}
              max={360}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label>Pass Marks (%)</Label>
            <Input
              type="number"
              min={1}
              max={100}
              value={passPercentage}
              onChange={(e) => setPassPercentage(Number(e.target.value))}
              required
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 rounded-xl bg-background p-4 text-sm">
          <label className="flex items-center gap-2.5">
            <Switch checked={shuffleQuestions} onCheckedChange={setShuffleQuestions} />
            Mix Question Order
          </label>
          <label className="flex items-center gap-2.5">
            <Switch checked={shuffleOptions} onCheckedChange={setShuffleOptions} />
            Mix Answer Choices
          </label>
        </div>

        <div className="space-y-1.5">
          <Label>Exam Instructions for Students</Label>
          <Textarea
            rows={3}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label>
              Pick Questions ({selectedQIds.length} selected • Total Marks: {selectedTotalMarks})
            </Label>
          </div>
          {courseQuestions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              No questions added to this course yet. Add questions in the Question Bank first.
            </div>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl border border-border bg-background p-3">
              {courseQuestions.map((q) => {
                const checked = selectedQIds.includes(q.id);
                return (
                  <label
                    key={q.id}
                    className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 text-xs"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) =>
                        setSelectedQIds((prev) =>
                          v ? [...prev, q.id] : prev.filter((id) => id !== q.id),
                        )
                      }
                    />
                    <div className="flex-1">
                      <div className="font-medium text-foreground">{q.question_text}</div>
                      <div className="mt-0.5 text-muted-foreground">
                        {q.question_type.toUpperCase()} • {q.difficulty} • {q.marks} marks
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" onClick={() => navigate({ to: destination })}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={saving || courses.length === 0}
            onClick={(e) => void saveExam(false, e)}
          >
            Save as Draft
          </Button>
          <Button type="submit" disabled={saving || courses.length === 0}>
            {saving ? "Publishing..." : "Publish Exam"}
          </Button>
        </div>
      </form>
    </div>
  );
}
