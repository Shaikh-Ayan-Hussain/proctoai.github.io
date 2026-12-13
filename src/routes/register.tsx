import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, RefreshCw, UserPlus } from "lucide-react";
import { ProctoLogo } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import {
  formatAuthEmailError,
  getPasswordRequirements,
  isAlreadyRegisteredSignup,
  isValidEmail,
  normalizeEmail,
} from "@/lib/auth-email-helpers";
import { hasSupabaseClientConfig } from "@/lib/friendly-errors";
import { validatePasswordPolicy } from "@/lib/proctoai-domain";
import { toast } from "sonner";

export const Route = createFileRoute("/register")({
  head: () => ({
    meta: [
      { title: "Student Registration — ProctoAI" },
      { name: "description", content: "Create your ProctoAI Student account to access scheduled exams and results." },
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
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);
  const [createdEmail, setCreatedEmail] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => setCooldown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setAlreadyRegistered(false);

    const normalizedEmail = normalizeEmail(email);
    if (!fullName.trim() || !studentId.trim() || !normalizedEmail) {
      setErrorMsg("Please complete all required fields.");
      return;
    }
    if (!isValidEmail(normalizedEmail)) {
      setErrorMsg("Please enter a valid email address.");
      return;
    }
    const policy = validatePasswordPolicy(password);
    if (!policy.valid) {
      setErrorMsg(policy.reason ?? "Password does not meet security policy.");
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
    if (!hasSupabaseClientConfig()) {
      setErrorMsg("Database connection is not set up yet. Please add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment settings.");
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/verify-email`,
          data: {
            full_name: fullName.trim(),
            user_code: studentId.trim().toUpperCase(),
            department: department.trim(),
            semester: semester.trim(),
          },
        },
      });
      if (error) {
        setErrorMsg(formatAuthEmailError(error.message));
        return;
      }
      if (data.session) {
        toast.success("Account created and signed in!");
        navigate({ to: "/student" });
        return;
      }
      if (isAlreadyRegisteredSignup(data.user, Boolean(data.session))) {
        setAlreadyRegistered(true);
        setErrorMsg("An account with this email already exists. Sign in or reset your password instead.");
        return;
      }
      setEmail(normalizedEmail);
      setCreatedEmail(normalizedEmail);
      setCooldown(60);
      toast.success("Account created! Please check your email to confirm.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendVerification() {
    if (!createdEmail) return;
    if (!hasSupabaseClientConfig()) {
      setErrorMsg("Database connection is not set up yet. Please add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment settings.");
      return;
    }
    setErrorMsg(null);
    setResending(true);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: createdEmail,
        options: { emailRedirectTo: `${window.location.origin}/verify-email` },
      });
      if (error) {
        setErrorMsg(formatAuthEmailError(error.message));
        return;
      }
      setCooldown(60);
      toast.success("Verification email resent. Check your inbox and Spam folder.");
    } finally {
      setResending(false);
    }
  }

  const reqs = getPasswordRequirements(password, confirmPassword);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8 sm:p-6">
      <div className="procto-card w-full max-w-2xl p-5 sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ProctoLogo subtitle="Student Registration" size="sm" />
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-primary">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home
          </Link>
        </div>

        {createdEmail ? (
          <div className="mt-8 space-y-4 rounded-2xl border border-success/30 bg-success-soft p-5 sm:p-6 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
            <h1 className="text-xl font-bold text-foreground">Confirm Your Email Address</h1>
            <p className="text-sm text-muted-foreground">
              We sent a verification link to <span className="font-semibold text-foreground break-all">{createdEmail}</span>.
              Confirm your email and then sign in to your Student Portal.
            </p>
            <div className="mx-auto max-w-md rounded-xl bg-card/80 p-3.5 text-left text-xs text-muted-foreground space-y-1">
              <p className="font-semibold text-foreground">Not seeing the email?</p>
              <p>• Check your Spam, Junk, or Promotions folder.</p>
              <p>• Allow 1–2 minutes for delivery before resending.</p>
              <p>• Always open the most recent verification email.</p>
            </div>
            {errorMsg && (
              <div className="mx-auto max-w-md rounded-lg border border-destructive/30 bg-danger-soft px-3 py-2 text-xs text-destructive">
                {errorMsg}
              </div>
            )}
            <div className="mx-auto flex max-w-md flex-col gap-2 pt-1 sm:flex-row sm:justify-center">
              <Button type="button" variant="outline" disabled={resending || cooldown > 0} onClick={handleResendVerification}>
                <RefreshCw className="mr-2 h-3.5 w-3.5" />
                {resending ? "Sending..." : cooldown > 0 ? `Resend in ${cooldown}s` : "Resend Verification Email"}
              </Button>
              <Button asChild>
                <Link to="/login" search={{ role: "student" }}>Go to Student Login</Link>
              </Button>
            </div>
            <button
              type="button"
              onClick={() => { setCreatedEmail(null); setErrorMsg(null); }}
              className="text-xs font-medium text-muted-foreground hover:text-primary hover:underline"
            >
              Entered the wrong email? Edit registration details
            </button>
          </div>
        ) : (
          <>
            <div className="mt-7">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">Create Student Account</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Register with your student details to view courses, take exams, and check published grades.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="reg-name">Full Name</Label>
                  <Input id="reg-name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Alex Johnson" required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="reg-id">Student ID</Label>
                  <Input id="reg-id" value={studentId} onChange={(e) => setStudentId(e.target.value)} placeholder="STU-1024" required />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reg-email">Email Address</Label>
                <Input id="reg-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="alex.johnson@university.edu" required />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="reg-dept">Department</Label>
                  <Input id="reg-dept" value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Computer Science" required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="reg-sem">Semester</Label>
                  <Input id="reg-sem" value={semester} onChange={(e) => setSemester(e.target.value)} placeholder="Semester 6" required />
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
                <span className={reqs.minLength ? "font-medium text-success" : "text-muted-foreground"}>• 8+ characters</span>
                <span className={reqs.hasLetter ? "font-medium text-success" : "text-muted-foreground"}>• 1 letter</span>
                <span className={reqs.hasNumber ? "font-medium text-success" : "text-muted-foreground"}>• 1 number</span>
                <span className={reqs.matches ? "font-medium text-success" : "text-muted-foreground"}>• Passwords match</span>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 text-xs text-muted-foreground">
                <Checkbox checked={terms} onCheckedChange={(v) => setTerms(Boolean(v))} className="mt-0.5" />
                <span>
                  I agree to the ProctoAI Terms and Conditions and understand that webcam monitoring during exams is
                  consent-based and used strictly to assist human educator review.
                </span>
              </label>

              {errorMsg && (
                <div className="space-y-2 rounded-lg border border-destructive/30 bg-danger-soft px-3 py-2.5 text-xs font-medium text-destructive">
                  <p>{errorMsg}</p>
                  {alreadyRegistered && (
                    <div className="flex flex-wrap gap-3 pt-0.5">
                      <Link to="/login" search={{ role: "student" }} className="underline hover:opacity-80">Sign In</Link>
                      <Link to="/forgot-password" search={{ email: normalizeEmail(email) }} className="underline hover:opacity-80">Reset Password</Link>
                      <Link to="/verify-email" search={{ email: normalizeEmail(email) }} className="underline hover:opacity-80">Resend Verification</Link>
                    </div>
                  )}
                </div>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                <UserPlus className="mr-2 h-4 w-4" />
                {submitting ? "Creating account..." : "Create Account"}
              </Button>
            </form>

            <div className="mt-6 border-t border-border pt-4 text-center text-xs text-muted-foreground">
              Already have an account?{" "}
              <Link to="/login" className="font-semibold text-primary hover:underline">
                Sign In
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}