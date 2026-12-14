import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, UserPlus } from "lucide-react";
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
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { getDisplayAttemptStatus } from "@/lib/proctoai-domain";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/teacher/students")({
  head: () => ({
    meta: [
      { title: "Assigned Students — ProctoAI" },
      {
        name: "description",
        content: "Add students to your courses, check exam progress, and allow exam retakes.",
      },
      { property: "og:title", content: "Assigned Students — ProctoAI" },
      { property: "og:description", content: "Course enrollment and retake management." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TeacherStudentsPage,
});

function TeacherStudentsPage() {
  const profile = useAuthProfile();
  const queryClient = useQueryClient();
  const { data, isPending, error } = useQuery(staffWorkspaceQuery(profile.id, false));
  const courses = data?.courses ?? [];
  const enrollments = data?.enrollments ?? [];
  const exams = data?.exams ?? [];
  const attempts = data?.attempts ?? [];
  const roles = data?.userRoles ?? [];
  const studentProfiles = (data?.profiles ?? []).filter((p) => {
    if (p.status !== "active") return false;
    const held = roles.filter((r) => r.user_id === p.id).map((r) => r.role);
    if (held.length === 0) return p.id !== profile.id;
    return held.includes("student");
  });

  const [enrollCourse, setEnrollCourse] = useState("");
  const [enrollStudent, setEnrollStudent] = useState("");
  const [enrolling, setEnrolling] = useState(false);
  const [retakeTarget, setRetakeTarget] = useState<{
    studentId: string;
    name: string;
    courseId: string;
  } | null>(null);
  const [retakeExam, setRetakeExam] = useState("");
  const [retakeReason, setRetakeReason] = useState("");
  const selectedCourseId = enrollCourse || courses[0]?.id || "";
  const enrolledInSelectedCourse = new Set(
    enrollments.filter((en) => en.course_id === selectedCourseId).map((en) => en.student_id),
  );
  const retakeCourseExams = retakeTarget
    ? exams.filter((ex) => ex.course_id === retakeTarget.courseId)
    : exams;

  async function handleEnroll() {
    const cid = enrollCourse || courses[0]?.id;
    if (!cid || !enrollStudent || enrollStudent.startsWith("__")) {
      toast.error("Please select both a course and a student.");
      return;
    }
    setEnrolling(true);
    try {
      await apiClient.post("/api/staff/enrollments", { course_id: cid, student_id: enrollStudent });
      toast.success("Student added to course.");
      setEnrollStudent("");
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not add this student to the course."));
    } finally {
      setEnrolling(false);
    }
  }

  async function handleGrantRetake() {
    if (!retakeTarget || !retakeExam || retakeReason.trim().length < 3) {
      toast.error("Please pick an exam and write a short reason for the retake.");
      return;
    }
    try {
      await apiClient.post(`/api/staff/exams/${retakeExam}/retake-grant`, {
        studentId: retakeTarget.studentId,
        reason: retakeReason.trim(),
      });
      toast.success("Retake allowed for this student.");
      setRetakeTarget(null);
      setRetakeReason("");
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not allow retake."));
    }
  }

  const courseMap = new Map(courses.map((c) => [c.id, c]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Assigned Students</h1>
        <p className="text-sm text-muted-foreground">
          Add students to your courses or allow a student to retake an exam.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-danger-soft px-4 py-3 text-sm text-destructive"
        >
          {formatFriendlyError(error, "Could not load student list.")}
        </div>
      )}

      <div className="procto-card flex flex-wrap items-end gap-3 p-5">
        <div className="space-y-1">
          <Label>Course</Label>
          <Select value={enrollCourse || courses[0]?.id || ""} onValueChange={setEnrollCourse}>
            <SelectTrigger className="w-56">
              <SelectValue placeholder="Choose course" />
            </SelectTrigger>
            <SelectContent>
              {isPending ? (
                <SelectItem value="__loading_courses" disabled>
                  Loading courses...
                </SelectItem>
              ) : courses.length === 0 ? (
                <SelectItem value="__empty_courses" disabled>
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
        <div className="space-y-1">
          <Label>Student</Label>
          <Select value={enrollStudent} onValueChange={setEnrollStudent}>
            <SelectTrigger className="w-64">
              <SelectValue placeholder="Choose student" />
            </SelectTrigger>
            <SelectContent>
              {isPending ? (
                <SelectItem value="__loading_students" disabled>
                  Loading students...
                </SelectItem>
              ) : studentProfiles.length === 0 ? (
                <SelectItem value="__empty_students" disabled>
                  No active student accounts found
                </SelectItem>
              ) : (
                studentProfiles.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.full_name} ({p.user_code || p.email})
                    {enrolledInSelectedCourse.has(p.id) ? " (Already Added)" : ""}
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        </div>
        <Button onClick={handleEnroll} disabled={enrolling || isPending || courses.length === 0}>
          <UserPlus className="mr-1.5 h-4 w-4" />
          {enrolling ? "Adding..." : "Enroll Student"}
        </Button>
      </div>

      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Student</th>
              <th className="px-5 py-3">Course</th>
              <th className="px-5 py-3">Attempts</th>
              <th className="px-5 py-3">Latest Status</th>
              <th className="px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isPending ? (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                  Loading students...
                </td>
              </tr>
            ) : enrollments.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                  No students added to your courses yet.
                </td>
              </tr>
            ) : (
              enrollments.map((en) => {
                const st = en.student as unknown as {
                  id: string;
                  full_name: string;
                  email: string;
                  user_code: string | null;
                } | null;
                const stAttempts = attempts.filter(
                  (a) =>
                    a.student_id === en.student_id &&
                    exams.some((ex) => ex.id === a.exam_id && ex.course_id === en.course_id),
                );
                const latest = stAttempts[0];
                const c = courseMap.get(en.course_id);
                return (
                  <tr key={en.id}>
                    <td className="px-5 py-3.5 font-semibold">
                      {st?.full_name ?? "Student"}
                      <div className="text-xs font-normal text-muted-foreground">
                        {st?.user_code ?? st?.email}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {c?.course_code} — {c?.course_name}
                    </td>
                    <td className="px-5 py-3.5 tnum">{stAttempts.length}</td>
                    <td className="px-5 py-3.5">
                      {latest ? (
                        <StatusPill
                          status={getDisplayAttemptStatus(latest.status, {
                            submittedAt: latest.submitted_at,
                            isPublished: latest.status === "Published",
                            forStudent: false,
                          })}
                        />
                      ) : (
                        <span className="text-xs text-muted-foreground">Not started</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const courseExams = exams.filter((ex) => ex.course_id === en.course_id);
                          setRetakeReason("");
                          setRetakeExam(courseExams[0]?.id ?? "");
                          setRetakeTarget({
                            studentId: en.student_id,
                            name: st?.full_name ?? "Student",
                            courseId: en.course_id,
                          });
                        }}
                      >
                        <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                        Allow Retake
                      </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={Boolean(retakeTarget)} onOpenChange={(o) => !o && setRetakeTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Allow Exam Retake — {retakeTarget?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Exam</Label>
              <Select value={retakeExam} onValueChange={setRetakeExam}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose exam" />
                </SelectTrigger>
                <SelectContent>
                  {retakeCourseExams.length === 0 ? (
                    <SelectItem value="__empty_exams" disabled>
                      No exams created for this course yet
                    </SelectItem>
                  ) : (
                    retakeCourseExams.map((ex) => (
                      <SelectItem key={ex.id} value={ex.id}>
                        {ex.title}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Reason for Retake</Label>
              <Input
                value={retakeReason}
                onChange={(e) => setRetakeReason(e.target.value)}
                placeholder="Example: Student lost internet connection"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setRetakeTarget(null)}>
                Cancel
              </Button>
              <Button onClick={handleGrantRetake}>Allow Retake</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
