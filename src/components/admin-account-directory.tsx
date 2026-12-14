import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus } from "lucide-react";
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
import { AdminUserActions } from "@/components/admin-user-actions";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { StatusPill } from "@/components/proctoai-brand";
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { validatePasswordPolicy, type UserRole } from "@/lib/proctoai-domain";
import { adminCreateUser, adminUpdateUserRole } from "@/lib/proctoring.functions";
import type { StaffWorkspaceData } from "@/lib/teacher-queries";
import { toast } from "sonner";

export function AdminAccountDirectory() {
  const client = useQueryClient();
  const create = useServerFn(adminCreateUser);
  const access = useServerFn(adminUpdateUserRole);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState<UserRole>("teacher");
  const [code, setCode] = useState("");
  const [department, setDepartment] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusTarget, setStatusTarget] = useState<{
    id: string;
    role: UserRole;
    nextStatus: "active" | "inactive";
    name: string;
  } | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  const {
    data: users = [],
    isPending,
    error,
  } = useQuery({
    queryKey: ["admin", "account-directory"],
    queryFn: async () => {
      const ws = await apiClient.get<StaffWorkspaceData>("/api/staff/workspace");
      return [...ws.profiles]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .map((p) => {
          const held = ws.userRoles.filter((r) => r.user_id === p.id).map((r) => r.role);
          const userRole: UserRole = held.includes("admin")
            ? "admin"
            : held.includes("teacher")
              ? "teacher"
              : "student";
          return { ...p, role: userRole };
        });
    },
  });

  const filtered = users.filter(
    (u) =>
      `${u.full_name} ${u.email} ${u.user_code} ${u.department}`
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (filter === "all" || u.role === filter) &&
      (status === "all" || u.status === status),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / 10));
  const activePage = Math.min(page, pages - 1);

  async function save(e: FormEvent) {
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
      await create({ data: { fullName: name, email, password, role, userCode: code, department } });
      toast.success("Account created successfully.");
      setOpen(false);
      setPassword("");
      setConfirmPassword("");
      setEmail("");
      setName("");
      await client.invalidateQueries({ queryKey: ["admin"] });
      await client.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not create account. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">User Accounts & Roles</h1>
          <p className="text-sm text-muted-foreground">
            Create and manage Student, Teacher, and Admin accounts.
          </p>
        </div>
        <Button
          onClick={() => {
            setPassword("");
            setConfirmPassword("");
            setOpen(true);
          }}
        >
          <Plus className="mr-2 h-4 w-4" />
          Create Account
        </Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <Input
          className="max-w-sm"
          aria-label="Search accounts"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          placeholder="Search name, email, ID, or department..."
        />
        <Select
          value={filter}
          onValueChange={(v) => {
            setFilter(v);
            setPage(0);
          }}
        >
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {["all", "student", "teacher", "admin"].map((r) => (
              <SelectItem key={r} value={r}>
                {r === "all" ? "All roles" : r.charAt(0).toUpperCase() + r.slice(1)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={status}
          onValueChange={(v) => {
            setStatus(v);
            setPage(0);
          }}
        >
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {["all", "active", "inactive"].map((r) => (
              <SelectItem key={r} value={r}>
                {r === "all" ? "All statuses" : r.charAt(0).toUpperCase() + r.slice(1)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {error && (
        <p role="alert" className="text-destructive">
          {formatFriendlyError(error, "Could not load accounts.")}
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className="p-3">Account</th>
              <th className="p-3">User ID</th>
              <th className="p-3">Department</th>
              <th className="p-3">Role</th>
              <th className="p-3">Status</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isPending ? (
              <tr>
                <td colSpan={6} className="p-8 text-center">
                  Loading accounts...
                </td>
              </tr>
            ) : !filtered.length ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-muted-foreground">
                  No matching accounts found.
                </td>
              </tr>
            ) : (
              filtered.slice(activePage * 10, activePage * 10 + 10).map((u) => (
                <tr key={u.id} className="border-b border-border">
                  <td className="p-3 font-semibold">
                    {u.full_name}
                    <div className="text-xs font-normal text-muted-foreground">{u.email}</div>
                  </td>
                  <td className="p-3">{u.user_code ?? "—"}</td>
                  <td className="p-3">{u.department ?? "—"}</td>
                  <td className="p-3 capitalize">{u.role}</td>
                  <td className="p-3">
                    <StatusPill status={u.status === "active" ? "Active" : "Inactive"} />
                  </td>
                  <td className="p-3">
                    <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <AdminUserActions user={u} currentRole={u.role} />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setStatusTarget({
                            id: u.id,
                            role: u.role,
                            nextStatus: u.status === "active" ? "inactive" : "active",
                            name: u.full_name,
                          })
                        }
                      >
                        {u.status === "active" ? "Deactivate" : "Activate"}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <span>
          {filtered.length} accounts · Page {activePage + 1} of {pages}
        </span>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={activePage === 0}
            onClick={() => setPage(activePage - 1)}
          >
            Previous
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={activePage + 1 >= pages}
            onClick={() => setPage(activePage + 1)}
          >
            Next
          </Button>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create New Account</DialogTitle>
          </DialogHeader>
          <form onSubmit={save} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="new-account-name">Full Name</Label>
              <Input
                id="new-account-name"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-account-email">Email</Label>
              <Input
                id="new-account-email"
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Role</Label>
              <Select
                value={role}
                onValueChange={(v) => {
                  if (v === "admin" || v === "student" || v === "teacher") setRole(v);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="student">Student</SelectItem>
                  <SelectItem value="teacher">Teacher</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-account-code">User ID</Label>
              <Input id="new-account-code" value={code} onChange={(e) => setCode(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-account-dept">Department</Label>
              <Input
                id="new-account-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="new-account-password">Password</Label>
                <Input
                  id="new-account-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars, letter + number"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="new-account-confirm-password">Confirm Password</Label>
                <Input
                  id="new-account-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                />
              </div>
            </div>
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "Creating..." : "Create Account"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(statusTarget)}
        onOpenChange={(v) => !v && setStatusTarget(null)}
        title={`${statusTarget?.nextStatus === "inactive" ? "Deactivate" : "Activate"} Account?`}
        description={`${statusTarget?.nextStatus === "inactive" ? "Deactivate" : "Activate"} ${statusTarget?.name ?? "this user"}'s account? Existing exam records will be kept.`}
        confirmLabel={statusTarget?.nextStatus === "inactive" ? "Deactivate" : "Activate"}
        destructive={statusTarget?.nextStatus === "inactive"}
        busy={statusBusy}
        onConfirm={async () => {
          if (!statusTarget) return;
          setStatusBusy(true);
          try {
            await access({
              data: {
                targetUserId: statusTarget.id,
                role: statusTarget.role,
                status: statusTarget.nextStatus,
              },
            });
            toast.success("Account status updated.");
            setStatusTarget(null);
            await client.invalidateQueries({ queryKey: ["admin"] });
            await client.invalidateQueries({ queryKey: ["staff"] });
          } catch (err) {
            toast.error(formatFriendlyError(err, "Could not update account status."));
          } finally {
            setStatusBusy(false);
          }
        }}
      />
    </div>
  );
}
