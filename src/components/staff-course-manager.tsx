import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2, UserMinus, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";

export function StaffCourseManager() {
  const profile = useAuthProfile();
  const isAdmin = profile.role === "admin";
  const client = useQueryClient();
  const { data, isPending, error } = useQuery(staffWorkspaceQuery(profile.id, isAdmin));
  const roles = data?.userRoles ?? [];
  const teachers = (data?.profiles ?? []).filter(
    (p) => roles.some((r) => r.user_id === p.id && r.role === "teacher") && p.status === "active",
  );
  const students = (data?.profiles ?? []).filter((p) => {
    if (p.status !== "active") return false;
    const held = roles.filter((r) => r.user_id === p.id).map((r) => r.role);
    if (held.length === 0) return p.id !== profile.id;
    return held.includes("student");
  });

  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [department, setDepartment] = useState("");
  const [teacher, setTeacher] = useState("");
  const [course, setCourse] = useState("");
  const [student, setStudent] = useState("");
  const [bulk, setBulk] = useState("");
  const [report, setReport] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmDeleteCourse, setConfirmDeleteCourse] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [confirmRemoveEnrollment, setConfirmRemoveEnrollment] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const refresh = () => client.invalidateQueries({ queryKey: ["staff"] });
  const selectedCourseId = course || data?.courses[0]?.id || "";
  const enrolledStudentIds = new Set(
    (data?.enrollments ?? [])
      .filter((e) => e.course_id === selectedCourseId)
      .map((e) => e.student_id),
  );

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!isAdmin) {
      toast.error("Only admins can add or edit courses.");
      return;
    }
    setBusy(true);
    try {
      const values = {
        ...(editingId ? { id: editingId } : {}),
        course_code: code.trim().toUpperCase(),
        course_name: name.trim(),
        department: department.trim() || null,
        teacher_id: teacher,
      };
      if (!values.teacher_id) throw new Error("Please select a teacher for this course.");
      await apiClient.post("/api/staff/courses", values);
      toast.success(editingId ? "Course updated." : "Course created.");
      setOpen(false);
      await refresh();
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not save this course. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function enroll(ids: string[]) {
    const cleanIds = ids.filter((id) => id && !id.startsWith("__"));
    if (!selectedCourseId || !cleanIds.length) {
      toast.error("Please choose both a course and a student.");
      return;
    }
    setBusy(true);
    const messages: string[] = [];
    let successCount = 0;
    let firstErrorMessage = "";
    try {
      for (const id of cleanIds) {
        const person = students.find((s) => s.id === id);
        const label = person?.full_name ?? "Student";
        try {
          await apiClient.post("/api/staff/enrollments", {
            course_id: selectedCourseId,
            student_id: id,
          });
          successCount += 1;
          messages.push(`${label}: Added to course.`);
        } catch (err) {
          const friendly = formatFriendlyError(err, "Could not add this student.");
          if (!firstErrorMessage) firstErrorMessage = friendly;
          messages.push(`${label}: ${friendly}`);
        }
      }
      setReport(messages);
      setStudent("");
      if (successCount > 0 && !firstErrorMessage) {
        toast.success(
          successCount === 1
            ? "Student added to the course."
            : `${successCount} students added to the course.`,
        );
      } else if (successCount > 0 && firstErrorMessage) {
        toast.warning(
          `Added ${successCount} student(s). Some could not be added: ${firstErrorMessage}`,
        );
      } else if (firstErrorMessage) {
        toast.error(firstErrorMessage);
      }
      await refresh();
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not enroll student. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function bulkEnroll() {
    const values = bulk
      .split(/\r?\n/)
      .map((v) => v.trim())
      .filter(Boolean);
    const ids: string[] = [];
    const missing: string[] = [];
    for (const value of values) {
      const found = students.find(
        (s) =>
          s.email.toLowerCase() === value.toLowerCase() ||
          s.user_code?.toLowerCase() === value.toLowerCase(),
      );
      if (found) ids.push(found.id);
      else missing.push(`${value}: No active student found with this email or ID.`);
    }
    if (ids.length > 0) {
      await enroll([...new Set(ids)]);
    } else if (missing.length > 0) {
      toast.error("No matching active students were found.");
    }
    if (missing.length > 0) {
      setReport((prev) => [...prev, ...missing]);
    }
  }

  async function handleConfirmRemoveCourse() {
    if (!isAdmin || !confirmDeleteCourse) return;
    setBusy(true);
    try {
      await apiClient.delete(`/api/staff/courses/${confirmDeleteCourse.id}`);
      toast.success("Course deleted.");
      if (course === confirmDeleteCourse.id) setCourse("");
      setConfirmDeleteCourse(null);
      await refresh();
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not delete this course."));
    } finally {
      setBusy(false);
    }
  }

  const courses = (data?.courses ?? []).filter((c) =>
    `${c.course_code} ${c.course_name}`.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Courses & Students</h1>
          <p className="text-sm text-muted-foreground">
            {isAdmin
              ? "Add courses, assign teachers, and manage student enrollments."
              : "Courses are created by Admin. Select a course below to add or remove students."}
          </p>
        </div>
        {isAdmin && (
          <Button
            onClick={() => {
              setEditingId("");
              setCode("");
              setName("");
              setDepartment(profile.department ?? "");
              setTeacher("");
              setOpen(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" />
            Create Course
          </Button>
        )}
      </div>

      <Input
        aria-label="Search courses"
        placeholder="Search courses..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-sm"
      />

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {formatFriendlyError(error, "Could not load courses.")}
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-left text-sm">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className="p-3">Course</th>
              <th className="p-3">Department</th>
              <th className="p-3">Teacher</th>
              <th className="p-3">Students</th>
              {isAdmin && <th className="p-3">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {isPending ? (
              <tr>
                <td className="p-6" colSpan={isAdmin ? 5 : 4}>
                  Loading courses...
                </td>
              </tr>
            ) : !courses.length ? (
              <tr>
                <td className="p-6 text-center text-muted-foreground" colSpan={isAdmin ? 5 : 4}>
                  {isAdmin
                    ? "No courses found."
                    : "No courses assigned to you yet. Ask an admin to create a course."}
                </td>
              </tr>
            ) : (
              courses.map((c) => (
                <tr key={c.id} className="border-b border-border">
                  <td className="p-3 font-semibold">
                    {c.course_code}
                    <div className="font-normal text-muted-foreground">{c.course_name}</div>
                  </td>
                  <td className="p-3">{c.department || "—"}</td>
                  <td className="p-3">{c.teacher?.full_name ?? "—"}</td>
                  <td className="p-3">
                    {data?.enrollments.filter((e) => e.course_id === c.id).length ?? 0}
                  </td>
                  {isAdmin && (
                    <td className="p-3">
                      <div className="inline-flex items-center gap-1 whitespace-nowrap">
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Edit ${c.course_code}`}
                          onClick={() => {
                            setEditingId(c.id);
                            setCode(c.course_code);
                            setName(c.course_name);
                            setDepartment(c.department ?? "");
                            setTeacher(c.teacher_id);
                            setOpen(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          disabled={busy}
                          aria-label={`Delete ${c.course_code}`}
                          onClick={() => setConfirmDeleteCourse({ id: c.id, label: c.course_code })}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <section className="space-y-4 border-t border-border pt-6">
        <h2 className="text-lg font-semibold">Add Students to a Course</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full space-y-1 sm:w-64">
            <Label>Course</Label>
            <Select value={selectedCourseId} onValueChange={setCourse}>
              <SelectTrigger>
                <SelectValue placeholder="Choose course" />
              </SelectTrigger>
              <SelectContent>
                {!(data?.courses ?? []).length ? (
                  <SelectItem value="__empty_courses" disabled>
                    No courses available
                  </SelectItem>
                ) : (
                  (data?.courses ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.course_code} — {c.course_name}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>
          <div className="w-full space-y-1 sm:w-72">
            <Label>Student</Label>
            <Select value={student} onValueChange={setStudent}>
              <SelectTrigger>
                <SelectValue placeholder="Choose student" />
              </SelectTrigger>
              <SelectContent>
                {isPending ? (
                  <SelectItem value="__loading_students" disabled>
                    Loading students...
                  </SelectItem>
                ) : !students.length ? (
                  <SelectItem value="__empty_students" disabled>
                    No active student accounts found
                  </SelectItem>
                ) : (
                  students.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.full_name} — {s.user_code || s.email}
                      {enrolledStudentIds.has(s.id) ? " (Already Added)" : ""}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>
          <Button
            disabled={busy || isPending || !selectedCourseId}
            onClick={() => void enroll([student].filter(Boolean))}
          >
            <UserPlus className="mr-2 h-4 w-4" />
            Add Student
          </Button>
        </div>

        <div className="max-w-xl space-y-2">
          <Label htmlFor="bulk-enrollment">
            Add Multiple Students (enter one email or student ID per line)
          </Label>
          <Textarea
            id="bulk-enrollment"
            value={bulk}
            onChange={(e) => setBulk(e.target.value)}
            rows={3}
          />
          <Button
            variant="outline"
            disabled={busy || !bulk.trim() || !selectedCourseId}
            onClick={() => void bulkEnroll()}
          >
            Add All Students
          </Button>
        </div>

        {report.length > 0 && (
          <div
            role="status"
            className="max-h-40 overflow-y-auto rounded-lg border border-border bg-muted/40 p-3 text-sm"
          >
            {report.map((r, i) => (
              <p key={i}>{r}</p>
            ))}
          </div>
        )}

        <div className="divide-y divide-border">
          {(data?.enrollments ?? [])
            .filter((e) => e.course_id === selectedCourseId)
            .map((en) => (
              <div key={en.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span>
                  {en.student?.full_name} — {en.student?.user_code || en.student?.email}
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove ${en.student?.full_name}`}
                  onClick={() =>
                    setConfirmRemoveEnrollment({
                      id: en.id,
                      name: en.student?.full_name ?? "this student",
                    })
                  }
                >
                  <UserMinus className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            ))}
        </div>
      </section>

      {isAdmin && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingId ? "Edit Course" : "Create Course"}</DialogTitle>
            </DialogHeader>
            <form onSubmit={save} className="space-y-4">
              <div className="space-y-1">
                <Label htmlFor="course-code">Course Code</Label>
                <Input
                  id="course-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="course-name">Course Name</Label>
                <Input
                  id="course-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="course-department">Department</Label>
                <Input
                  id="course-department"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Assigned Teacher</Label>
                <Select value={teacher} onValueChange={setTeacher}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose teacher" />
                  </SelectTrigger>
                  <SelectContent>
                    {!teachers.length ? (
                      <SelectItem value="__empty_teachers" disabled>
                        No active teachers found
                      </SelectItem>
                    ) : (
                      teachers.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.full_name}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button disabled={busy} type="submit">
                  {busy ? "Saving..." : "Save Course"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteCourse)}
        onOpenChange={(v) => !v && setConfirmDeleteCourse(null)}
        title={`Delete Course ${confirmDeleteCourse?.label ?? ""}?`}
        description="Courses that already have exams cannot be deleted until those exams are removed."
        confirmLabel="Delete Course"
        destructive
        busy={busy}
        onConfirm={handleConfirmRemoveCourse}
      />

      <ConfirmDialog
        open={Boolean(confirmRemoveEnrollment)}
        onOpenChange={(v) => !v && setConfirmRemoveEnrollment(null)}
        title="Remove Student from Course?"
        description={`Remove ${confirmRemoveEnrollment?.name ?? "this student"} from this course? Past exam attempts will stay saved.`}
        confirmLabel="Remove Student"
        destructive
        busy={busy}
        onConfirm={async () => {
          if (!confirmRemoveEnrollment) return;
          setBusy(true);
          try {
            await apiClient.delete(`/api/staff/enrollments/${confirmRemoveEnrollment.id}`);
            toast.success("Student removed from course.");
            setConfirmRemoveEnrollment(null);
            await refresh();
          } catch (err) {
            toast.error(formatFriendlyError(err, "Could not remove student."));
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
