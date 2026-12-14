import { useState, type FormEvent } from "react";
import { useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { validatePasswordPolicy } from "@/lib/proctoai-domain";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";

export function StaffProfile() {
  const profile = useAuthProfile();
  const router = useRouter();
  const [name, setName] = useState(profile.full_name);
  const [department, setDepartment] = useState(profile.department ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiClient.post("/api/auth/profile", {
        full_name: name.trim(),
        department: department.trim() || null,
        phone: phone.trim() || null,
      });
      toast.success("Profile saved.");
      await router.invalidate();
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not save your profile."));
    } finally {
      setBusy(false);
    }
  }

  async function change(e: FormEvent) {
    e.preventDefault();
    const check = validatePasswordPolicy(password);
    if (!check.valid) {
      toast.error(check.reason ?? "Please choose a stronger password.");
      return;
    }
    if (password !== confirm) {
      toast.error("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await apiClient.post("/api/auth/change-password", {
        ...(profile.hasPassword ? { currentPassword: current } : {}),
        newPassword: password,
      });
      toast.success("Password updated.");
      setCurrent("");
      setPassword("");
      setConfirm("");
      await router.invalidate();
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not change your password."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">
        {profile.role === "admin" ? "Admin" : "Teacher"} Profile
      </h1>
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="staff-name">Full Name</Label>
            <Input
              id="staff-name"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>ID Number</Label>
            <Input disabled value={profile.user_code ?? "—"} />
          </div>
          <div className="space-y-1">
            <Label>Email</Label>
            <Input disabled value={profile.email} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="staff-department">Department</Label>
            <Input
              id="staff-department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="staff-phone">Phone</Label>
            <Input id="staff-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        </div>
        <Button type="submit" disabled={busy}>
          Save Profile
        </Button>
      </form>
      <form onSubmit={change} className="space-y-4 border-t border-border pt-6">
        <h2 className="text-lg font-semibold">
          {profile.hasPassword ? "Change Password" : "Set Account Password"}
        </h2>
        {!profile.hasPassword && (
          <p className="text-xs text-muted-foreground">
            You signed in with Google. Set a password below if you would also like to sign in with
            email and password.
          </p>
        )}
        {profile.hasPassword && (
          <div className="space-y-1">
            <Label htmlFor="staff-current">Current Password</Label>
            <Input
              id="staff-current"
              type="password"
              autoComplete="current-password"
              required
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </div>
        )}
        <div className="space-y-1">
          <Label htmlFor="staff-password">New Password</Label>
          <Input
            id="staff-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="staff-confirm">Confirm Password</Label>
          <Input
            id="staff-confirm"
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        <Button type="submit" disabled={busy}>
          {profile.hasPassword ? "Update Password" : "Set Password"}
        </Button>
      </form>
    </div>
  );
}
