import { useState, type FormEvent } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserCog,
} from "lucide-react";
import { ProctoLogo } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { formatAuthEmailError, isEmailNotConfirmedError, normalizeEmail } from "@/lib/auth-email-helpers";
import { formatFriendlyError, hasSupabaseClientConfig } from "@/lib/friendly-errors";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const ROLES = [
  { id: "student" as const, label: "Student", icon: GraduationCap, hint: "student@university.edu" },
  { id: "teacher" as const, label: "Teacher", icon: UserCog, hint: "teacher@university.edu" },
  { id: "admin" as const, label: "Admin", icon: ShieldCheck, hint: "admin@university.edu" },
];

function roleDisplayName(role: "student" | "teacher" | "admin") {
  if (role === "admin") return "Admin";
  if (role === "teacher") return "Teacher";
  return "Student";
}

export function LoginForm({
  role: initialRole = "student",
  verified = false,
  mismatchNotice,
}: {
  role?: "student" | "teacher" | "admin";
  verified?: boolean;
  mismatchNotice?: string;
}) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [selectedRole, setSelectedRole] = useState<"student" | "teacher" | "admin">(initialRole);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(mismatchNotice ?? null);

  function switchLoginRole(nextRole: "student" | "teacher" | "admin") {
    setErrorMsg(null);
    setSelectedRole(nextRole);
    if (pathname === "/teacher/login" || pathname === "/admin/login") {
      if (nextRole === "teacher") navigate({ to: "/teacher/login" });
      else if (nextRole === "admin") navigate({ to: "/admin/login" });
      else navigate({ to: "/login", search: { role: "student" } });
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setUnconfirmedEmail(null);
    if (!email.trim() || !password) {
      setErrorMsg("Please enter both your email address and password.");
      return;
    }
    if (!hasSupabaseClientConfig()) {
      setErrorMsg("Database connection is not set up yet. Please add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment settings.");
      return;
    }
    setSubmitting(true);
    try {
      const normalized = normalizeEmail(email);
      const { error } = await supabase.auth.signInWithPassword({
        email: normalized,
        password,
      });
      if (error) {
        if (isEmailNotConfirmedError(error.message)) {
          setUnconfirmedEmail(normalized);
          setErrorMsg("Your email address is not verified yet. Please verify your email before signing in.");
        } else {
          setErrorMsg(formatFriendlyError(error, "Incorrect email or password. Please try again."));
        }
        return;
      }

      const { data: actualRole, error: roleError } = await supabase.rpc("get_my_role");
      if (roleError || !actualRole) {
        await supabase.auth.signOut();
        setErrorMsg("Your account does not have access yet. Please contact your admin.");
        return;
      }
      const role = actualRole === "admin" || actualRole === "teacher" ? actualRole : "student";

      const { data: userData } = await supabase.auth.getUser();
      if (userData.user) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("status")
          .eq("id", userData.user.id)
          .maybeSingle();
        if (prof?.status === "inactive") {
          await supabase.auth.signOut();
          setErrorMsg("Your account is deactivated. Please contact your admin.");
          return;
        }
      }

      // Block login if user tried to log in on the wrong role's login page
      if (role !== selectedRole) {
        await supabase.auth.signOut();
        setPassword("");
        const actualLabel = roleDisplayName(role);
        const attemptedLabel = roleDisplayName(selectedRole);
        const msg = `You are a ${actualLabel}. You cannot sign in on the ${attemptedLabel} Login page. Please sign in on the ${actualLabel} Login page below.`;
        setErrorMsg(msg);
        toast.error(msg);

        if (role === "teacher") {
          setSelectedRole("teacher");
          navigate({ to: "/teacher/login", search: { mismatch: msg } });
        } else if (role === "admin") {
          setSelectedRole("admin");
          navigate({ to: "/admin/login", search: { mismatch: msg } });
        } else {
          setSelectedRole("student");
          navigate({ to: "/login", search: { role: "student", mismatch: msg } });
        }
        return;
      }

      toast.success("Welcome back to ProctoAI!");

      if (role === "admin") navigate({ to: "/admin" });
      else if (role === "teacher") navigate({ to: "/teacher" });
      else navigate({ to: "/student" });
    } catch (error) {
      setErrorMsg(formatFriendlyError(error, "Sign in failed. Please check your details and try again."));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendVerification() {
    if (!unconfirmedEmail) return;
    if (!hasSupabaseClientConfig()) {
      setErrorMsg("Database connection is not set up yet. Please add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment settings.");
      return;
    }
    setResending(true);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: unconfirmedEmail,
        options: { emailRedirectTo: `${window.location.origin}/verify-email` },
      });
      if (error) {
        setErrorMsg(formatAuthEmailError(error.message));
        return;
      }
      toast.success("Verification email sent. Check your Inbox and Spam folder.");
    } finally {
      setResending(false);
    }
  }

  const activeRoleMeta =
    ROLES.find((r) => r.id === selectedRole) ?? {
      id: "student",
      label: "Student",
      icon: GraduationCap,
      hint: "student@university.edu",
    };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 sm:p-6">
      <div className="procto-card grid w-full max-w-5xl overflow-hidden lg:grid-cols-2">
        {/* Left: Login Form */}
        <div className="flex flex-col justify-between p-6 sm:p-10">
          <div>
            <div className="flex items-center justify-between">
              <ProctoLogo subtitle="Online Exam Portal" size="sm" />
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-primary"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Home
              </Link>
            </div>

            <div className="mt-8">
              <div className="text-[11px] font-semibold tracking-wider text-primary uppercase">
                {activeRoleMeta.label} Login
              </div>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {`${activeRoleMeta.label} Sign In`}
              </h1>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Choose your role below and sign in with your {activeRoleMeta.label.toLowerCase()} email and password.
              </p>
            </div>

            {/* Role Tabs */}
            <div className="mt-6 grid grid-cols-3 gap-1.5 rounded-xl bg-muted p-1">
              {ROLES.map((r) => (
                <Button
                  variant="ghost"
                  aria-pressed={selectedRole === r.id}
                  key={r.id}
                  type="button"
                  onClick={() => switchLoginRole(r.id)}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all",
                    selectedRole === r.id
                      ? "bg-card text-primary shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <r.icon className="h-3.5 w-3.5" />
                  {r.label}
                </Button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {verified && (
                <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success-soft px-3 py-2 text-xs font-medium text-foreground">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                  <span>Email verified! Please sign in with your email and password below.</span>
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="login-email">Email Address</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={activeRoleMeta.hint}
                    className="pl-9"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="login-password">Password</Label>
                  <Link to="/forgot-password" className="text-xs font-medium text-primary hover:underline">
                    Forgot Password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="pr-10 pl-9"
                    required
                  />
                  <Button
                    size="icon"
                    variant="ghost"
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </Button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <Checkbox checked={remember} onCheckedChange={(v) => setRemember(Boolean(v))} />
                  Remember Me
                </label>
                <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-medium text-brand-soft-foreground">
                  {activeRoleMeta.label} Account Only
                </span>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="space-y-2 rounded-lg border border-destructive/30 bg-danger-soft px-3 py-2.5 text-xs font-medium text-destructive"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <p>{errorMsg}</p>
                  </div>
                  {unconfirmedEmail && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={resending}
                        onClick={handleResendVerification}
                      >
                        <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                        {resending ? "Sending..." : "Resend Verification Email"}
                      </Button>
                      <Link to="/verify-email" search={{ email: unconfirmedEmail }} className="underline">
                        Verification Help
                      </Link>
                    </div>
                  )}
                </div>
              )}

              <Button type="submit" className="w-full" size="lg" disabled={submitting}>
                {submitting ? "Signing in..." : `Sign In as ${activeRoleMeta.label}`}
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </form>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-5 text-xs">
            <span className="text-muted-foreground">
              {selectedRole === "student" ? "New student to ProctoAI?" : "Teacher & Admin accounts are created by Admin."}
            </span>
            <Link to="/register" className="font-semibold text-primary hover:underline">
              Create Student Account →
            </Link>
          </div>
        </div>

        {/* Right: Friendly Overview Panel */}
        <div className="procto-hero-banner hidden flex-col justify-between p-10 lg:flex">
          <div className="flex items-center justify-between text-xs font-medium opacity-90">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-foreground/15 px-3 py-1">
              <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground animate-pulse" />
              LIVE EXAM MONITORING
            </span>
            <span>Safe & Easy</span>
          </div>

          <div className="rounded-2xl bg-card p-6 text-foreground shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-bold">CS-401 Midterm Exam</div>
                <div className="text-xs text-muted-foreground">248 Active Students</div>
              </div>
              <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-primary">
                98.4% Clear
              </span>
            </div>
            <div className="mt-5 grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-background p-3">
                <div className="text-[11px] text-muted-foreground">Camera OK</div>
                <div className="mt-1 text-xl font-bold tnum">242</div>
              </div>
              <div className="rounded-xl bg-background p-3">
                <div className="text-[11px] text-muted-foreground">Warnings</div>
                <div className="mt-1 text-xl font-bold text-primary tnum">06</div>
              </div>
              <div className="rounded-xl bg-background p-3">
                <div className="text-[11px] text-muted-foreground">Auto-Save</div>
                <div className="mt-1 text-xl font-bold tnum">On</div>
              </div>
            </div>
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight">Simple Exams. Fair Results.</h2>
            <div className="mt-4 grid grid-cols-3 gap-2.5 text-xs">
              {["Camera Monitoring", "Privacy Protected", "Teacher Final Review"].map((label) => (
                <div key={label} className="rounded-xl bg-primary-foreground/12 p-3 font-medium">
                  {label}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}