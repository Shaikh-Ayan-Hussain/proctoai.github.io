import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, ShieldCheck, Trash2 } from "lucide-react";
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
import { ConfirmDialog } from "@/components/confirm-dialog";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { adminDeleteUser, adminEditUser, adminUpdateUserRole } from "@/lib/proctoring.functions";
import type { UserRole } from "@/lib/proctoai-domain";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";

export function AdminUserActions({
  user,
  currentRole,
}: {
  user: {
    id: string;
    full_name: string;
    email: string;
    user_code: string | null;
    department: string | null;
    semester: string | null;
  };
  currentRole: UserRole;
}) {
  const me = useAuthProfile();
  const client = useQueryClient();
  const edit = useServerFn(adminEditUser);
  const access = useServerFn(adminUpdateUserRole);
  const remove = useServerFn(adminDeleteUser);

  const [open, setOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(user.full_name);
  const [code, setCode] = useState(user.user_code ?? "");
  const [dept, setDept] = useState(user.department ?? "");
  const [sem, setSem] = useState(user.semester ?? "");
  const [role, setRole] = useState<UserRole>(currentRole);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await edit({
        data: {
          targetUserId: user.id,
          fullName: name,
          userCode: code,
          department: dept,
          semester: sem,
        },
      });
      toast.success("Account details updated.");
      setOpen(false);
      await client.invalidateQueries({ queryKey: ["admin"] });
      await client.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not update account details."));
    } finally {
      setBusy(false);
    }
  }

  async function saveRole() {
    setBusy(true);
    try {
      await access({ data: { targetUserId: user.id, role } });
      toast.success("User role updated.");
      setRoleOpen(false);
      await client.invalidateQueries({ queryKey: ["admin"] });
      await client.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not change user role."));
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDelete() {
    setBusy(true);
    try {
      await remove({ data: { targetUserId: user.id } });
      toast.success("Account deleted.");
      setDeleteConfirmOpen(false);
      await client.invalidateQueries({ queryKey: ["admin"] });
      await client.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not delete this account."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-1">
      <Button
        size="icon"
        variant="ghost"
        aria-label={`Edit ${user.full_name}`}
        onClick={() => {
          setName(user.full_name);
          setCode(user.user_code ?? "");
          setDept(user.department ?? "");
          setSem(user.semester ?? "");
          setOpen(true);
        }}
      >
        <Pencil className="h-4 w-4" />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={`Change role for ${user.full_name}`}
        onClick={() => {
          setRole(currentRole);
          setRoleOpen(true);
        }}
      >
        <ShieldCheck className="h-4 w-4" />
      </Button>
      {user.id !== me.id && (
        <Button
          size="icon"
          variant="ghost"
          disabled={busy}
          aria-label={`Delete ${user.full_name}`}
          onClick={() => setDeleteConfirmOpen(true)}
        >
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Account — {user.full_name}</DialogTitle>
          </DialogHeader>
          <form onSubmit={save} className="space-y-3">
            <p className="text-sm text-muted-foreground">{user.email}</p>
            {[
              ["Full Name", name, setName],
              ["ID Number", code, setCode],
              ["Department", dept, setDept],
              ["Semester", sem, setSem],
            ].map(([label, value, setter], i) => (
              <div key={i} className="space-y-1">
                <Label htmlFor={`edit-user-${user.id}-${i}`}>{String(label)}</Label>
                <Input
                  id={`edit-user-${user.id}-${i}`}
                  value={String(value)}
                  onChange={(e) => {
                    if (typeof setter === "function") setter(e.target.value);
                  }}
                  required={i === 0}
                />
              </div>
            ))}
            <Button type="submit" disabled={busy}>
              Save Changes
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={roleOpen} onOpenChange={setRoleOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Change Role — {user.full_name}</DialogTitle>
          </DialogHeader>
          <Select
            value={role}
            onValueChange={(r) => {
              if (r === "student" || r === "teacher" || r === "admin") setRole(r);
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
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRoleOpen(false)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={() => void saveRole()}>
              Save Role
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        title={`Delete ${user.full_name}?`}
        description={`Delete account for ${user.email}? Accounts with courses or exam attempts should be deactivated instead.`}
        confirmLabel="Delete Account"
        destructive
        busy={busy}
        onConfirm={handleConfirmDelete}
      />
    </span>
  );
}
