import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Eye, EyeOff, UserPlus } from "lucide-react";
import { ProctoLogo } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiClientError, apiClient } from "@/lib/api-client";
import { getPasswordRequirements, isValidEmail, normalizeEmail } from "@/lib/auth-email-helpers";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { validatePasswordPolicy } from "@/lib/proctoai-domain";
import { toast } from "sonner";

export const Route = createFileRoute("/register")({
  validateSearch: (search: Record<string, unknown>): { school?: string } => {
    const raw = typeof search["school"] === "string" ? search["school"].trim().toUpperCase() : "";
    return raw ? { school: raw } : {};
  },
  head: () => ({
    meta: [
      { title: "Student Registration — ProctoAI" },
      {
        name: "description",
        content: "Create your ProctoAI Student account to access scheduled exams and results.",
      },
      { property: "og:title", content: "Student Registration — ProctoAI" },
      { property: "og:description", content: "Register as a student on ProctoAI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RegisterPage,
});

function RegisterPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [schoolCode, setSchoolCode] = useState(search.school ?? "");
  const [schoolCount, setSchoolCount] = useState<number>(1);
  const [fullName, setFullName] = useState("");
  const [studentId, setStudentId] = useState("");
  const [email, setEmail] = useState("");
  const [department, setDepartment] = useState("Computer Science");
  const [semester, setSemester] = useState("Semester 6");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [terms, setTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);

  useEffect(() => {
    let active = true;
    apiClient
      .getBootstrapStatus()
      .then((res) => {
        if (active) setSchoolCount(res.schoolCount);
      })
      .catch(() => {
        // Ignore offline errors
      });
    return () => {
      active = false;
    };
  }, []);

  const codeRequired = schoolCount > 1;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setAlreadyRegistered(false);

    const normalizedEmail = normalizeEmail(email);
    if (!fullName.trim() || !studentId.trim() || !normalizedEmail) {
      setErrorMsg("Please fill in all required fields.");
      return;
    }
    if (codeRequired && !schoolCode.trim()) {
      setErrorMsg("Please enter your School Code so your account joins the right school.");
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
      setErrorMsg("Please accept the Terms and Conditions and Privacy Notice.");
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.register({
        fullName: fullName.trim(),
        email: normalizedEmail,
        password,
        ...(schoolCode.trim() ? { schoolCode: schoolCode.trim().toUpperCase() } : {}),
        userCode: studentId.trim().toUpperCase(),
        department: department.trim(),
        semester: semester.trim(),
      });
      toast.success("Account created and signed in!");
      navigate({ to: "/student" });
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setAlreadyRegistered(true);
      }
      setErrorMsg(formatFriendlyError(err, "Could not create your account. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignup() {
    setErrorMsg(null);
    if (codeRequired && !schoolCode.trim()) {
      setErrorMsg("Please enter your School Code before continuing with Google.");
      return;
    }
    setGoogleBusy(true);
    try {
      const user = await apiClient.loginWithGoogle(
        "student",
        schoolCode.trim() ? schoolCode.trim().toUpperCase() : undefined,
      );
      toast.success("Signed in with Google!");
      if (user.role === "admin") navigate({ to: "/admin" });
      else if (user.role === "teacher") navigate({ to: "/teacher" });
      else navigate({ to: "/student" });
    } catch (err) {
      setErrorMsg(
        formatFriendlyError(err, "Google sign-in could not be completed. Please try again."),
      );
    } finally {
      setGoogleBusy(false);
    }
  }

  const reqs = getPasswordRequirements(password, confirmPassword);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8 sm:p-6">
      <div className="procto-card w-full max-w-2xl p-5 sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ProctoLogo subtitle="Student Registration" size="sm" />
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home
          </Link>
        </div>

        <div className="mt-7">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Create Student Account
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Register with your school code and student details to view courses, take exams, and
            check published grades.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reg-school-code">
              School / University Code{" "}
              {!codeRequired && (
                <span className="text-xs font-normal text-muted-foreground">
                  (Provided by your school)
                </span>
              )}
            </Label>
            <Input
              id="reg-school-code"
              value={schoolCode}
              onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
              placeholder="e.g. APEX-1042"
              required={codeRequired}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="reg-name">Full Name</Label>
              <Input
                id="reg-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Alex Johnson"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-id">Student ID</Label>
              <Input
                id="reg-id"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="STU-1024"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-email">Email Address</Label>
            <Input
              id="reg-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex.johnson@university.edu"
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="reg-dept">Department</Label>
              <Input
                id="reg-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Computer Science"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-sem">Semester</Label>
              <Input
                id="reg-sem"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                placeholder="Semester 6"
                required
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="reg-pass">Password</Label>
              <div className="relative">
                <Input
                  id="reg-pass"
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
              <Label htmlFor="reg-confirm">Confirm Password</Label>
              <Input
                id="reg-confirm"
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
              I agree to the ProctoAI Terms and Conditions and understand that camera checks during
              exams are consent-based and reviewed by your teacher.
            </span>
          </label>

          {errorMsg && (
            <div className="space-y-2 rounded-lg border border-destructive/30 bg-danger-soft px-3 py-2.5 text-xs font-medium text-destructive">
              <p>{errorMsg}</p>
              {alreadyRegistered && (
                <div className="flex flex-wrap gap-3 pt-0.5">
                  <Link
                    to="/login"
                    search={{ role: "student" }}
                    className="underline hover:opacity-80"
                  >
                    Sign In
                  </Link>
                </div>
              )}
            </div>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={submitting || googleBusy}>
            <UserPlus className="mr-2 h-4 w-4" />
            {submitting ? "Creating account..." : "Create Account"}
          </Button>

          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={submitting || googleBusy}
            onClick={handleGoogleSignup}
          >
            {googleBusy ? "Connecting Google..." : "Continue with Google"}
          </Button>
        </form>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
          <span>
            Already have an account?{" "}
            <Link to="/login" className="font-semibold text-primary hover:underline">
              Sign In
            </Link>
          </span>
          <Link to="/register-school" className="font-semibold text-primary hover:underline">
            Register a New School →
          </Link>
        </div>
      </div>
    </div>
  );
}
