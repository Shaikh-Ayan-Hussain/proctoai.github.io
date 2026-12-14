import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Upload } from "lucide-react";
import { format } from "date-fns";
import { StatusPill } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { validatePasswordPolicy } from "@/lib/proctoai-domain";
import {
  adminBulkImportUsers,
  adminCreateUser,
  adminUpdateUserRole,
} from "@/lib/proctoring.functions";
import type { StaffWorkspaceData } from "@/lib/teacher-queries";
import { toast } from "sonner";
import { AdminUserActions } from "@/components/admin-user-actions";

export const Route = createFileRoute("/_authenticated/admin/students")({
  head: () => ({
    meta: [
      { title: "Student Management — ProctoAI Admin" },
      {
        name: "description",
        content: "Manage student accounts, statuses, and CSV student imports.",
      },
      { property: "og:title", content: "Student Management — ProctoAI Admin" },
      { property: "og:description", content: "Manage student accounts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminStudentsPage,
});

function AdminStudentsPage() {
  const queryClient = useQueryClient();
  const createUserFn = useServerFn(adminCreateUser);
  const bulkImportFn = useServerFn(adminBulkImportUsers);
  const updateRoleFn = useServerFn(adminUpdateUserRole);

  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [userCode, setUserCode] = useState("");
  const [email, setEmail] = useState("");
  const [department, setDepartment] = useState("Computer Science");
  const [semester, setSemester] = useState("Semester 6");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [csvText, setCsvText] = useState(
    "Alex Johnson,alex2@university.edu,Secure2026,STU-1099,Computer Science,Semester 6",
  );
  const [importReport, setImportReport] = useState<
    Array<{ row: number; email: string; ok: boolean; error?: string }>
  >([]);
  const [busy, setBusy] = useState(false);

  const { data, isPending, error } = useQuery({
    queryKey: ["admin", "users-list"],
    queryFn: async () => {
      const ws = await apiClient.get<StaffWorkspaceData>("/api/staff/workspace");
      return [...ws.profiles]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .map((p) => {
          const held = ws.userRoles.filter((r) => r.user_id === p.id).map((r) => r.role);
          const role = held.includes("admin")
            ? "admin"
            : held.includes("teacher")
              ? "teacher"
              : "student";
          return { ...p, role };
        });
    },
  });

  const students = (data ?? []).filter((u) => {
    if (u.role !== "student") return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.user_code?.toLowerCase().includes(q) ?? false)
      );
    }
    return true;
  });

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const policy = validatePasswordPolicy(password);
    if (!policy.valid) {
      toast.error(policy.reason ?? "Please enter a stronger password.");
      return;
    }
    if (password !== confirmPassword) {
      toast.error("Passwords do not match. Please enter the same password twice.");
      return;
    }
    setBusy(true);
    try {
      const res = await createUserFn({
        data: { fullName, email, password, role: "student", userCode, department, semester },
      });
      toast.success(
        res?.emailConfirmationRequired
          ? "Student account created. A verification email has been sent."
          : "Student account created successfully.",
      );
      setAddOpen(false);
      setFullName("");
      setEmail("");
      setPassword("");
      setConfirmPassword("");
      setUserCode("");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not create student account. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function handleBulkImport() {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const rows = lines.map((line) => {
      const [name = "", em = "", pw = "", code = "", dept = "", sem = ""] = line
        .split(",")
        .map((s) => s.trim());
      return {
        fullName: name,
        email: em,
        password: pw,
        role: "student" as const,
        userCode: code,
        department: dept,
        semester: sem,
      };
    });
    setBusy(true);
    try {
      const res = await bulkImportFn({ data: { rows } });
      setImportReport(
        res.results.map((r) => ({
          row: r.row,
          email: r.email,
          ok: r.ok,
          ...(r.error ? { error: formatFriendlyError(r.error, "Could not add this row.") } : {}),
        })),
      );
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      queryClient.invalidateQueries({ queryKey: ["staff"] });
      toast.success(`Finished checking ${res.results.length} student row(s).`);
    } catch (err) {
      toast.error(
        formatFriendlyError(
          err,
          "Could not import the list. Please check the format and try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(id: string, current: string) {
    const next = current === "active" ? "inactive" : "active";
    try {
      await updateRoleFn({ data: { targetUserId: id, role: "student", status: next } });
      toast.success(`Student account ${next === "active" ? "activated" : "deactivated"}.`);
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not update account status."));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Student Management</h1>
          <p className="text-sm text-muted-foreground">
            Add new students, search student accounts, or import a list.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setImportReport([]);
              setCsvOpen(true);
            }}
          >
            <Upload className="mr-1.5 h-4 w-4" />
            Add List (CSV)
          </Button>
          <Button
            onClick={() => {
              setPassword("");
              setConfirmPassword("");
              setAddOpen(true);
            }}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Add Student
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-danger-soft px-4 py-3 text-sm text-destructive"
        >
          {formatFriendlyError(error, "Could not load student list.")}
        </div>
      )}

      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by name, ID, or email..."
        className="max-w-sm"
      />

      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Student ID</th>
              <th className="px-5 py-3">Full Name</th>
              <th className="px-5 py-3">Email</th>
              <th className="px-5 py-3">Department / Semester</th>
              <th className="px-5 py-3">Joined</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isPending ? (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-muted-foreground">
                  Loading students...
                </td>
              </tr>
            ) : students.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-muted-foreground">
                  No students found.
                </td>
              </tr>
            ) : (
              students.map((s) => (
                <tr key={s.id}>
                  <td className="px-5 py-3.5 font-mono text-xs">{s.user_code || "—"}</td>
                  <td className="px-5 py-3.5 font-semibold">{s.full_name}</td>
                  <td className="px-5 py-3.5 text-muted-foreground">{s.email}</td>
                  <td className="px-5 py-3.5 text-xs text-muted-foreground">
                    {s.department || "—"} • {s.semester || "—"}
                  </td>
                  <td className="px-5 py-3.5 text-xs text-muted-foreground tnum">
                    {s.created_at ? format(new Date(s.created_at), "MMM d, yyyy") : "—"}
                  </td>
                  <td className="px-5 py-3.5">
                    <StatusPill status={s.status === "active" ? "Active" : "Inactive"} />
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                      <AdminUserActions user={s} currentRole="student" />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void toggleStatus(s.id, s.status)}
                      >
                        {s.status === "active" ? "Deactivate" : "Activate"}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Student Account</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAdd} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Full Name</Label>
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Student ID</Label>
                <Input
                  value={userCode}
                  onChange={(e) => setUserCode(e.target.value)}
                  placeholder="STU-1024"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Email</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Department</Label>
                <Input value={department} onChange={(e) => setDepartment(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Semester</Label>
                <Input value={semester} onChange={(e) => setSemester(e.target.value)} />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="admin-student-password">Password</Label>
                <Input
                  id="admin-student-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars, letter + number"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="admin-student-confirm-password">Confirm Password</Label>
                <Input
                  id="admin-student-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  required
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Creating..." : "Create Student"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={csvOpen} onOpenChange={setCsvOpen}>
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Multiple Students (CSV List)</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Format per line: Full Name, Email, Password, Student ID, Department, Semester
          </p>
          <Textarea
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="font-mono text-xs"
          />
          {importReport.length > 0 && (
            <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-border bg-background p-3 text-xs">
              {importReport.map((r) => (
                <div key={r.row} className={r.ok ? "text-success" : "text-destructive"}>
                  Row {r.row} ({r.email}): {r.ok ? "Added ✓" : r.error}
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCsvOpen(false)}>
              Close
            </Button>
            <Button onClick={handleBulkImport} disabled={busy}>
              {busy ? "Adding..." : "Add Students"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
