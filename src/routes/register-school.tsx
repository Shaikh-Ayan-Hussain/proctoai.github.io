import { useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Building2, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { ProctoLogo } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";
import { getPasswordRequirements, isValidEmail, normalizeEmail } from "@/lib/auth-email-helpers";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { validatePasswordPolicy } from "@/lib/proctoai-domain";
import { toast } from "sonner";

export const Route = createFileRoute("/register-school")({
  head: () => ({
    meta: [
      { title: "Register Your School — ProctoAI" },
      {
        name: "description",
        content:
          "Create an isolated workspace for your school, college, or university with your own teachers, students, courses, and exams.",
      },
      { property: "og:title", content: "Register Your School — ProctoAI" },
      {
        property: "og:description",
        content: "Set up an independent school or university workspace on ProctoAI.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RegisterSchoolPage,
});

function RegisterSchoolPage() {
  const navigate = useNavigate();
  const [schoolName, setSchoolName] = useState("");
  const [schoolCode, setSchoolCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [terms, setTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const normalizedEmail = normalizeEmail(email);
    if (schoolName.trim().length < 2 || fullName.trim().length < 2 || !normalizedEmail) {
      setErrorMsg("Please enter your school name, administrator name, and email address.");
      return;
    }
    if (!isValidEmail(normalizedEmail)) {
      setErrorMsg("Please enter a valid email address.");
      return;
    }
    const policy = validatePasswordPolicy(password);
    if (!policy.valid) {
      setErrorMsg(policy.reason ?? "Password does not meet requirements.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }
    if (!terms) {
      setErrorMsg("Please accept the Terms and Conditions to create your school workspace.");
      return;
    }

    setSubmitting(true);
    try {
      const user = await apiClient.registerSchool({
        schoolName: schoolName.trim(),
        ...(schoolCode.trim() ? { schoolCode: schoolCode.trim().toUpperCase() } : {}),
        fullName: fullName.trim(),
        email: normalizedEmail,
        password,
      });
      toast.success(`School workspace ready! Your School Code is ${user.organization_code}.`);
      navigate({ to: "/admin" });
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, "Could not register school. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  const reqs = getPasswordRequirements(password, confirmPassword);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8 sm:p-6">
      <div className="procto-card w-full max-w-2xl p-5 sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ProctoLogo subtitle="School & University Setup" size="sm" />
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home
          </Link>
        </div>

        <div className="mt-7">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-[11px] font-semibold text-primary">
            <Building2 className="h-3.5 w-3.5" />
            Private Multi-School Workspace
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground">
            Register Your School or University
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Each school gets its own completely separate teachers, students, courses, exams, and
            settings.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="school-name">School / University Name</Label>
              <Input
                id="school-name"
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="City Grammar School"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="school-code">
                School Code{" "}
                <span className="text-xs font-normal text-muted-foreground">(Optional)</span>
              </Label>
              <Input
                id="school-code"
                value={schoolCode}
                onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                placeholder="Auto-generated if blank"
              />
              <p className="text-[11px] text-muted-foreground">
                Students use this code to join your school.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="admin-name">Administrator Full Name</Label>
              <Input
                id="admin-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Principal Sarah Ahmed"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-email">Administrator Email</Label>
              <Input
                id="admin-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@cityschool.edu"
                required
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="school-pass">Admin Password</Label>
              <div className="relative">
                <Input
                  id="school-pass"
                  type={showPass ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars, letter + number"
                  className="pr-9"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground"
                  aria-label="Toggle password visibility"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="school-confirm">Confirm Password</Label>
              <Input
                id="school-confirm"
                type={showPass ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted/60 p-3 text-[11px] sm:grid-cols-4">
            <span className={reqs.minLength ? "font-medium text-success" : "text-muted-foreground"}>
              • 8+ characters
            </span>
            <span className={reqs.hasLetter ? "font-medium text-success" : "text-muted-foreground"}>
              • 1 letter
            </span>
            <span className={reqs.hasNumber ? "font-medium text-success" : "text-muted-foreground"}>
              • 1 number
            </span>
            <span className={reqs.matches ? "font-medium text-success" : "text-muted-foreground"}>
              • Passwords match
            </span>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 text-xs text-muted-foreground">
            <Checkbox
              checked={terms}
              onCheckedChange={(v) => setTerms(Boolean(v))}
              className="mt-0.5"
            />
            <span>
              I agree to the ProctoAI Terms and Privacy Policy. Our school data, users, and exams
              stay isolated inside our school workspace.
            </span>
          </label>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-danger-soft px-3 py-2.5 text-xs font-medium text-destructive"
            >
              {errorMsg}
            </div>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            <ShieldCheck className="mr-2 h-4 w-4" />
            {submitting ? "Creating School Workspace..." : "Create School & Admin Account"}
          </Button>
        </form>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
          <span>
            Already registered your school?{" "}
            <Link to="/admin/login" className="font-semibold text-primary hover:underline">
              Admin Sign In
            </Link>
          </span>
          <Link to="/register" className="font-semibold text-primary hover:underline">
            Joining as a Student? →
          </Link>
        </div>
      </div>
    </div>
  );
}
