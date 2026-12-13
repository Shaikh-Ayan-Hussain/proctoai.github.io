import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { validateExamSchedule } from "@/lib/proctoai-domain";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";

function localDateTime(iso: string) { const date = new Date(iso); return new Date(date.getTime()-date.getTimezoneOffset()*60_000).toISOString().slice(0,16); }

export function StaffExamBuilder({ examId = "" }: { examId?: string }) {
  const profile = useAuthProfile();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data } = useQuery(staffWorkspaceQuery(profile.id, profile.role === "admin"));

  const courses = data?.courses ?? [];
  const [courseId, setCourseId] = useState("");
  const [newCourseCode, setNewCourseCode] = useState("");
  const [newCourseName, setNewCourseName] = useState("");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("Keep your webcam centered and stay in fullscreen mode throughout the assessment.");
  const [startTime, setStartTime] = useState(() => localDateTime(new Date(Date.now() + 5 * 60_000).toISOString()));
  const [endTime, setEndTime] = useState(() => localDateTime(new Date(Date.now() + 24 * 60 * 60_000).toISOString()));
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
    setCourseId(ex.course_id); setTitle(ex.title); setDescription(ex.description ?? ""); setInstructions(ex.instructions ?? "");
    setStartTime(localDateTime(ex.start_time)); setEndTime(localDateTime(ex.end_time)); setDuration(ex.duration_minutes);
    setPassPercentage(Number(ex.pass_percentage)); setShuffleQuestions(ex.shuffle_questions); setShuffleOptions(ex.shuffle_options);
    let cancelled = false;
    void supabase.from("exam_questions").select("question_id").eq("exam_id",examId).then(({data: rows,error}) => {
      if (cancelled) return;
      if (error) toast.error(error.message); else setSelectedQIds((rows ?? []).map((q) => q.question_id));
    });
    return () => { cancelled = true; };
  }, [examId, data]);
  const activeCourseId = courseId || courses[0]?.id || "";
  const courseQuestions = (data?.questions ?? []).filter((q) => q.course_id === activeCourseId);
  const selectedTotalMarks = courseQuestions
    .filter((q) => selectedQIds.includes(q.id))
    .reduce((sum, q) => sum + Number(q.marks), 0);

  async function handleCreateCourse() {
    if (!newCourseCode.trim() || !newCourseName.trim()) {
      toast.error("Enter course code and course name.");
      return;
    }
    const { data: created, error } = await supabase
      .from("courses")
      .insert({
        course_code: newCourseCode.trim().toUpperCase(),
        course_name: newCourseName.trim(),
        department: profile.department ?? "Computer Science",
        teacher_id: profile.id,
      })
      .select("id")
      .single();
    if (error) {
      toast.error(error.message);
      return;
    }
    setCourseId(created.id);
    setNewCourseCode("");
    setNewCourseName("");
    queryClient.invalidateQueries({ queryKey: ["staff"] });
    toast.success("Course created");
  }

  async function saveExam(publish: boolean, e: FormEvent) {
    e.preventDefault();
    if (!activeCourseId || !title.trim()) {
      toast.error("Select a course and enter an exam title.");
      return;
    }
    if (!startTime || !endTime || !Number.isFinite(new Date(startTime).getTime()) || !Number.isFinite(new Date(endTime).getTime())) { toast.error("Enter valid start and end dates."); return; }
    const startIso = new Date(startTime).toISOString();
    const endIso = new Date(endTime).toISOString();
    {
      const check = validateExamSchedule(startIso, endIso, duration, publish ? selectedQIds.length : Math.max(1, selectedQIds.length));
      if (!check.valid) {
        toast.error(check.reason ?? "Invalid exam schedule");
        return;
      }
    }
    setSaving(true);
    try {
      const { error } = await supabase.rpc("save_staff_exam", { _publish: publish, _exam: {
        ...(examId ? { id: examId } : {}), course_id: activeCourseId, title: title.trim(), description: description.trim(), instructions: instructions.trim(),
        start_time: startIso, end_time: endIso, duration_minutes: duration, pass_percentage: passPercentage,
        shuffle_questions: shuffleQuestions, shuffle_options: shuffleOptions, question_ids: selectedQIds,
      } });
      if (error) { toast.error(error.message); return; }
      toast.success(publish ? "Exam published and students notified" : "Exam saved as draft");
      queryClient.invalidateQueries({ queryKey: ["staff"] });
      navigate({ to: destination });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Exam could not be saved");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{examId ? "Edit Examination" : "Create Examination"}</h1>
        <p className="text-sm text-muted-foreground">Configure schedule, randomization, instructions, and mapped questions.</p>
      </div>

      {/* Inline Course Creation */}
      {profile.role === "teacher" && <div className="procto-card p-5">
        <div className="text-sm font-semibold">Need a New Course?</div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Input value={newCourseCode} onChange={(e) => setNewCourseCode(e.target.value)} placeholder="Code (e.g. CS-401)" className="w-40" />
          <Input value={newCourseName} onChange={(e) => setNewCourseName(e.target.value)} placeholder="Course Name (e.g. Database Management Systems)" className="flex-1 min-w-[220px]" />
          <Button type="button" variant="outline" onClick={handleCreateCourse}><Plus className="mr-1.5 h-4 w-4" />Add Course</Button>
        </div>
      </div>}

      <form onSubmit={(e) => void saveExam(true, e)} className="procto-card space-y-5 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Course / Subject</Label>
            <Select value={activeCourseId} onValueChange={(v) => { setCourseId(v); setSelectedQIds([]); }}>
              <SelectTrigger><SelectValue placeholder="Select course" /></SelectTrigger>
              <SelectContent>
                {courses.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.course_code} — {c.course_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Exam Title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Midterm Assessment" required />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Description</Label>
          <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Covers chapters 1-5 and SQL indexing" />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5"><Label>Start Date & Time</Label><Input type="datetime-local" value={startTime} onChange={(e) => setStartTime(e.target.value)} required /></div>
          <div className="space-y-1.5"><Label>End Date & Time</Label><Input type="datetime-local" value={endTime} onChange={(e) => setEndTime(e.target.value)} required /></div>
          <div className="space-y-1.5"><Label>Duration (mins)</Label><Input type="number" min={5} max={360} value={duration} onChange={(e) => setDuration(Number(e.target.value))} required /></div>
          <div className="space-y-1.5"><Label>Pass Percentage (%)</Label><Input type="number" min={1} max={100} value={passPercentage} onChange={(e) => setPassPercentage(Number(e.target.value))} required /></div>
        </div>

        <div className="flex flex-wrap gap-6 rounded-xl bg-background p-4 text-sm">
          <label className="flex items-center gap-2.5"><Switch checked={shuffleQuestions} onCheckedChange={setShuffleQuestions} />Shuffle Question Order</label>
          <label className="flex items-center gap-2.5"><Switch checked={shuffleOptions} onCheckedChange={setShuffleOptions} />Shuffle MCQ Option Order</label>
        </div>

        <div className="space-y-1.5">
          <Label>Examination Instructions</Label>
          <Textarea rows={3} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label>Select Questions from Bank ({selectedQIds.length} selected • Total Marks: {selectedTotalMarks})</Label>
          </div>
          {courseQuestions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              No questions in this course yet. Add questions in the Question Bank first before publishing.
            </div>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl border border-border bg-background p-3">
              {courseQuestions.map((q) => {
                const checked = selectedQIds.includes(q.id);
                return (
                  <label key={q.id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 text-xs">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) =>
                        setSelectedQIds((prev) => (v ? [...prev, q.id] : prev.filter((id) => id !== q.id)))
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
          <Button type="button" variant="outline" onClick={() => navigate({ to: destination })}>Cancel</Button>
          <Button type="button" variant="secondary" disabled={saving} onClick={(e) => void saveExam(false, e)}>
            Save as Draft
          </Button>
          <Button type="submit" disabled={saving}>{saving ? "Publishing..." : "Publish Exam"}</Button>
        </div>
      </form>
    </div>
  );
}