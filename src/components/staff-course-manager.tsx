import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2, UserMinus, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";

export function StaffCourseManager() {
  const profile = useAuthProfile();
  const isAdmin = profile.role === "admin";
  const client = useQueryClient();
  const { data, isPending, error } = useQuery(staffWorkspaceQuery(profile.id, isAdmin));
  const roles = data?.userRoles ?? [];
  const teachers = (data?.profiles ?? []).filter((p) => roles.some((r) => r.user_id === p.id && r.role === "teacher") && p.status === "active");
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
  const refresh = () => client.invalidateQueries({ queryKey: ["staff"] });
  const selectedCourseId = course || data?.courses[0]?.id || "";

  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      const values = { course_code: code.trim().toUpperCase(), course_name: name.trim(), department: department.trim(), teacher_id: isAdmin ? teacher : profile.id };
      if (!values.teacher_id) throw new Error("Choose an assigned teacher");
      const res = editingId ? await supabase.from("courses").update(values).eq("id", editingId).select("id").single() : await supabase.from("courses").insert(values).select("id").single();
      if (res.error) throw new Error(res.error.message);
      toast.success(editingId ? "Course updated" : "Course created"); setOpen(false); await refresh();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Course could not be saved"); }
    finally { setBusy(false); }
  }

  async function enroll(ids: string[]) {
    const cleanIds = ids.filter((id) => id && !id.startsWith("__"));
    if (!selectedCourseId || !cleanIds.length) { toast.error("Choose a course and students"); return; }
    setBusy(true); const messages: string[] = [];
    try {
      for (const id of cleanIds) {
        const res = await supabase.from("enrollments").insert({ course_id: selectedCourseId, student_id: id });
        const person = students.find((s) => s.id === id);
        messages.push(`${person?.full_name ?? id}: ${res.error ? res.error.code === "23505" ? "Already enrolled" : res.error.message : "Enrolled"}`);
      }
      setReport(messages);
      setStudent("");
      await refresh();
    } finally { setBusy(false); }
  }

  async function bulkEnroll() {
    const values = bulk.split(/\r?\n/).map((v) => v.trim()).filter(Boolean);
    const ids: string[] = []; const missing: string[] = [];
    for (const value of values) {
      const found = students.find((s) => s.email.toLowerCase() === value.toLowerCase() || s.user_code?.toLowerCase() === value.toLowerCase());
      if (found) ids.push(found.id); else missing.push(`${value}: Active student not found`);
    }
    await enroll([...new Set(ids)]);
    setReport((prev) => [...prev, ...missing]);
  }

  async function removeCourse(id: string, label: string) {
    if (!window.confirm(`Delete course ${label}? Courses with existing exams cannot be deleted.`)) return;
    setBusy(true);
    try {
      const res = await supabase.from("courses").delete().eq("id", id);
      if (res.error) {
        toast.error(res.error.code === "23503" ? "Delete this course's exams first before deleting the course." : res.error.message);
        return;
      }
      toast.success("Course deleted");
      if (course === id) setCourse("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const courses = (data?.courses ?? []).filter((c) => `${c.course_code} ${c.course_name}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">Courses & Enrollments</h1><Button onClick={() => { setEditingId(""); setCode(""); setName(""); setDepartment(profile.department ?? ""); setTeacher(""); setOpen(true); }}><Plus className="mr-2 h-4 w-4" />Create Course</Button></div>
    <Input aria-label="Search courses" placeholder="Search courses..." value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-sm" />
    {error && <p role="alert" className="text-destructive">{error.message}</p>}
    <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="border-b border-border text-muted-foreground"><tr><th className="p-3">Course</th><th className="p-3">Department</th><th className="p-3">Teacher</th><th className="p-3">Enrolled</th><th className="p-3">Actions</th></tr></thead><tbody>
      {isPending ? <tr><td className="p-6" colSpan={5}>Loading courses...</td></tr> : !courses.length ? <tr><td className="p-6 text-center text-muted-foreground" colSpan={5}>No courses found.</td></tr> : courses.map((c) => <tr key={c.id} className="border-b border-border"><td className="p-3 font-semibold">{c.course_code}<div className="font-normal">{c.course_name}</div></td><td className="p-3">{c.department || "—"}</td><td className="p-3">{c.teacher?.full_name ?? "—"}</td><td className="p-3">{data?.enrollments.filter((e) => e.course_id === c.id).length}</td><td className="p-3"><div className="inline-flex items-center gap-1 whitespace-nowrap"><Button size="icon" variant="ghost" aria-label={`Edit ${c.course_code}`} onClick={() => { setEditingId(c.id); setCode(c.course_code); setName(c.course_name); setDepartment(c.department ?? ""); setTeacher(c.teacher_id); setOpen(true); }}><Pencil className="h-4 w-4" /></Button>{isAdmin && <Button size="icon" variant="ghost" disabled={busy} aria-label={`Delete ${c.course_code}`} onClick={() => void removeCourse(c.id, c.course_code)}><Trash2 className="h-4 w-4 text-destructive" /></Button>}</div></td></tr>)}
    </tbody></table></div>
    <section className="space-y-4 border-t border-border pt-6"><h2 className="text-lg font-semibold">Course Enrollment</h2><div className="flex flex-wrap items-end gap-3"><div className="w-full space-y-1 sm:w-64"><Label>Course</Label><Select value={selectedCourseId} onValueChange={setCourse}><SelectTrigger><SelectValue placeholder="Choose course" /></SelectTrigger><SelectContent>{!(data?.courses ?? []).length ? <SelectItem value="__empty_courses" disabled>No courses available</SelectItem> : (data?.courses ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.course_code} — {c.course_name}</SelectItem>)}</SelectContent></Select></div><div className="w-full space-y-1 sm:w-64"><Label>Student</Label><Select value={student} onValueChange={setStudent}><SelectTrigger><SelectValue placeholder="Choose student" /></SelectTrigger><SelectContent>{isPending ? <SelectItem value="__loading_students" disabled>Loading students...</SelectItem> : !students.length ? <SelectItem value="__empty_students" disabled>No active student accounts found</SelectItem> : students.map((s) => <SelectItem key={s.id} value={s.id}>{s.full_name} — {s.user_code || s.email}</SelectItem>)}</SelectContent></Select></div><Button disabled={busy || isPending} onClick={() => void enroll([student].filter(Boolean))}><UserPlus className="mr-2 h-4 w-4" />Enroll</Button></div>
      <div className="max-w-xl space-y-2"><Label htmlFor="bulk-enrollment">Bulk student emails or IDs (one per line)</Label><Textarea id="bulk-enrollment" value={bulk} onChange={(e) => setBulk(e.target.value)} rows={3} /><Button variant="outline" disabled={busy || !bulk.trim()} onClick={() => void bulkEnroll()}>Enroll Roster</Button></div>
      {report.length > 0 && <div role="status" className="max-h-40 overflow-y-auto text-sm">{report.map((r,i) => <p key={i}>{r}</p>)}</div>}
      <div className="divide-y divide-border">{(data?.enrollments ?? []).filter((e) => e.course_id === selectedCourseId).map((en) => <div key={en.id} className="flex items-center justify-between gap-3 py-3 text-sm"><span>{en.student?.full_name} — {en.student?.user_code || en.student?.email}</span><Button size="icon" variant="ghost" aria-label={`Unenroll ${en.student?.full_name}`} onClick={async () => { if (!window.confirm("Remove this student from the course? Historical attempts are preserved.")) return; const res = await supabase.from("enrollments").delete().eq("id",en.id); if (res.error) toast.error(res.error.message); else { toast.success("Enrollment removed"); await refresh(); } }}><UserMinus className="h-4 w-4 text-destructive" /></Button></div>)}</div>
    </section>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{editingId ? "Edit Course" : "Create Course"}</DialogTitle></DialogHeader><form onSubmit={save} className="space-y-4"><div className="space-y-1"><Label htmlFor="course-code">Course Code</Label><Input id="course-code" value={code} onChange={(e) => setCode(e.target.value)} required /></div><div className="space-y-1"><Label htmlFor="course-name">Course Name</Label><Input id="course-name" value={name} onChange={(e) => setName(e.target.value)} required /></div><div className="space-y-1"><Label htmlFor="course-department">Department</Label><Input id="course-department" value={department} onChange={(e) => setDepartment(e.target.value)} /></div>{isAdmin && <div className="space-y-1"><Label>Assigned Teacher</Label><Select value={teacher} onValueChange={setTeacher}><SelectTrigger><SelectValue placeholder="Choose teacher" /></SelectTrigger><SelectContent>{!teachers.length ? <SelectItem value="__empty_teachers" disabled>No active teachers found</SelectItem> : teachers.map((t) => <SelectItem key={t.id} value={t.id}>{t.full_name}</SelectItem>)}</SelectContent></Select></div>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={busy} type="submit">{busy ? "Saving..." : "Save Course"}</Button></div></form></DialogContent></Dialog>
  </div>;
}