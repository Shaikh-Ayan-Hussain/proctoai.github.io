import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus } from "lucide-react";
import { StatusPill } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { validatePasswordPolicy } from "@/lib/proctoai-domain";
import { adminCreateUser, adminUpdateUserRole } from "@/lib/proctoring.functions";
import type { StaffWorkspaceData } from "@/lib/teacher-queries";
import { toast } from "sonner";
import { AdminUserActions } from "@/components/admin-user-actions";

export const Route = createFileRoute("/_authenticated/admin/teachers")({
  head: () => ({
    meta: [
      { title: "Teacher Management — ProctoAI Admin" },
      {
        name: "description",
        content: "Add and manage teacher accounts and their assigned courses.",
      },
      { property: "og:title", content: "Teacher Management — ProctoAI Admin" },
      { property: "og:description", content: "Manage teacher accounts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminTeachersPage,
});

function AdminTeachersPage() {
  const queryClient = useQueryClient();
  const createUserFn = useServerFn(adminCreateUser);
  const updateRoleFn = useServerFn(adminUpdateUserRole);
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [userCode, setUserCode] = useState("");
  const [email, setEmail] = useState("");
  const [department, setDepartment] = useState("School of Computing");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");

  const { data, isPending, error } = useQuery({
    queryKey: ["admin", "teachers-list"],
    queryFn: async () => {
      const ws = await apiClient.get<StaffWorkspaceData>("/api/staff/workspace");
      const roleFor = (id: string) => {
        const held = ws.userRoles.filter((r) => r.user_id === id).map((r) => r.role);
        return held.includes("admin") ? "admin" : held.includes("teacher") ? "teacher" : "student";
      };
      const sortedProfiles = [...ws.profiles].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
      return {
        teachers: sortedProfiles.filter((p) => roleFor(p.id) === "teacher"),
        courses: ws.courses,
      };
    },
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
      await createUserFn({
        data: { fullName, email, password, role: "teacher", userCode, department },
      });
      toast.success("Teacher account created successfully.");
      setOpen(false);
      setFullName("");
      setEmail("");
      setPassword("");
      setConfirmPassword("");
      setUserCode("");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not create teacher account. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(id: string, current: string) {
    const next = current === "active" ? "inactive" : "active";
    try {
      await updateRoleFn({ data: { targetUserId: id, role: "teacher", status: next } });
      toast.success(`Teacher account ${next === "active" ? "activated" : "deactivated"}.`);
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
          <h1 className="text-2xl font-bold tracking-tight">Teacher Management</h1>
          <p className="text-sm text-muted-foreground">
            Add teacher accounts and manage their status.
          </p>
        </div>
        <Button
          onClick={() => {
            setPassword("");
            setConfirmPassword("");
            setOpen(true);
          }}
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Add Teacher
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-danger-soft px-4 py-3 text-sm text-destructive"
        >
          {formatFriendlyError(error, "Could not load teacher list.")}
        </div>
      )}

      <Input
        aria-label="Search teachers"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search teachers by name, email, ID, or department..."
        className="max-w-md"
      />
      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Teacher ID</th>
              <th className="px-5 py-3">Full Name</th>
              <th className="px-5 py-3">Email</th>
              <th className="px-5 py-3">Department</th>
              <th className="px-5 py-3">Courses</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isPending ? (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-muted-foreground">
                  Loading teachers...
                </td>
              </tr>
            ) : (data?.teachers ?? []).length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-muted-foreground">
                  No teacher accounts yet.
                </td>
              </tr>
            ) : (
              (data?.teachers ?? [])
                .filter((t) =>
                  `${t.full_name} ${t.email} ${t.user_code} ${t.department}`
                    .toLowerCase()
                    .includes(search.toLowerCase()),
                )
                .map((t) => (
                  <tr key={t.id}>
                    <td className="px-5 py-3.5 font-mono text-xs">{t.user_code || "—"}</td>
                    <td className="px-5 py-3.5 font-semibold">{t.full_name}</td>
                    <td className="px-5 py-3.5 text-muted-foreground">{t.email}</td>
                    <td className="px-5 py-3.5 text-muted-foreground">{t.department || "—"}</td>
                    <td className="px-5 py-3.5 tnum">
                      {(data?.courses ?? []).filter((c) => c.teacher_id === t.id).length}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusPill status={t.status === "active" ? "Active" : "Inactive"} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                        <AdminUserActions user={t} currentRole="teacher" />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void toggleStatus(t.id, t.status)}
                        >
                          {t.status === "active" ? "Deactivate" : "Activate"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Teacher Account</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAdd} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Full Name</Label>
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. Sarah Williams"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Teacher ID</Label>
                <Input
                  value={userCode}
                  onChange={(e) => setUserCode(e.target.value)}
                  placeholder="TCH-204"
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
            <div className="space-y-1">
              <Label>Department</Label>
              <Input value={department} onChange={(e) => setDepartment(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="admin-teacher-password">Password</Label>
                <Input
                  id="admin-teacher-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars, letter + number"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="admin-teacher-confirm-password">Confirm Password</Label>
                <Input
                  id="admin-teacher-confirm-password"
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
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Creating..." : "Create Teacher"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
