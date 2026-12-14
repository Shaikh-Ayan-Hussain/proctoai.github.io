import { useState, type FormEvent } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { validatePasswordPolicy } from "@/lib/proctoai-domain";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/student/profile")({
  head: () => ({
    meta: [
      { title: "My Profile — ProctoAI" },
      { name: "description", content: "Manage your student profile information and password." },
      { property: "og:title", content: "My Profile — ProctoAI" },
      { property: "og:description", content: "Student profile settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StudentProfilePage,
});

function StudentProfilePage() {
  const profile = useAuthProfile();
  const router = useRouter();
  const [fullName, setFullName] = useState(profile.full_name);
  const [department, setDepartment] = useState(profile.department ?? "");
  const [semester, setSemester] = useState(profile.semester ?? "");
  const [saving, setSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [updatingPw, setUpdatingPw] = useState(false);

  async function handleProfileSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.post("/api/auth/profile", {
        full_name: fullName.trim(),
        department: department.trim() || null,
        semester: semester.trim() || null,
      });
      toast.success("Profile saved.");
      await router.invalidate();
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not update your profile."));
    } finally {
      setSaving(false);
    }
  }

  async function handlePasswordSave(e: FormEvent) {
    e.preventDefault();
    const check = validatePasswordPolicy(newPassword);
    if (!check.valid) {
      toast.error(check.reason ?? "Please choose a stronger password.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }
    setUpdatingPw(true);
    try {
      await apiClient.post("/api/auth/change-password", {
        ...(profile.hasPassword ? { currentPassword } : {}),
        newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated.");
      await router.invalidate();
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not update your password."));
    } finally {
      setUpdatingPw(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My Profile</h1>
        <p className="text-sm text-muted-foreground">
          Update your personal details or change your password.
        </p>
      </div>

      <form onSubmit={handleProfileSave} className="procto-card space-y-4 p-6">
        <h2 className="text-base font-semibold">Student Information</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Full Name</Label>
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label>Student ID</Label>
            <Input value={profile.user_code ?? "Assigned by Admin"} disabled />
          </div>
          <div className="space-y-1.5">
            <Label>Email Address</Label>
            <Input value={profile.email} disabled />
          </div>
          <div className="space-y-1.5">
            <Label>Department</Label>
            <Input value={department} onChange={(e) => setDepartment(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Semester</Label>
            <Input value={semester} onChange={(e) => setSemester(e.target.value)} />
          </div>
        </div>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save Profile Changes"}
        </Button>
      </form>

      <form onSubmit={handlePasswordSave} className="procto-card space-y-4 p-6">
        <h2 className="text-base font-semibold">
          {profile.hasPassword ? "Change Password" : "Set Account Password"}
        </h2>
        {!profile.hasPassword && (
          <p className="text-xs text-muted-foreground">
            You signed in with Google. Set a password below if you would also like to sign in with
            email and password.
          </p>
        )}
        {profile.hasPassword && (
          <div className="space-y-1.5">
            <Label htmlFor="student-current-password">Current Password</Label>
            <Input
              id="student-current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>New Password</Label>
            <Input
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 8 chars, letter + number"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label>Confirm Password</Label>
            <Input
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>
        </div>
        <Button type="submit" variant="outline" disabled={updatingPw}>
          {updatingPw ? "Updating..." : profile.hasPassword ? "Update Password" : "Set Password"}
        </Button>
      </form>
    </div>
  );
}
