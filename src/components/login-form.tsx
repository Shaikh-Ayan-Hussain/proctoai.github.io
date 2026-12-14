import { useEffect, useState, type FormEvent } from "react";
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
  ShieldCheck,
  User,
  UserCog,
} from "lucide-react";
import { ProctoLogo } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiClientError, apiClient } from "@/lib/api-client";
import { normalizeEmail } from "@/lib/auth-email-helpers";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { validatePasswordPolicy } from "@/lib/proctoai-domain";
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
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(mismatchNotice ?? null);

  // First-time Admin setup state (only shown if zero admins exist)
  const [hasAdmin, setHasAdmin] = useState<boolean>(true);
  const [adminSchoolName, setAdminSchoolName] = useState("Apex State University");
  const [adminFullName, setAdminFullName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminConfirm, setAdminConfirm] = useState("");
  const [bootstrapping, setBootstrapping] = useState(false);

  useEffect(() => {
    let active = true;
    apiClient
      .getBootstrapStatus()
      .then((res) => {
        if (active) setHasAdmin(res.hasAdmin);
      })
      .catch(() => {
        // Leave default true if offline
      });
    return () => {
      active = false;
    };
  }, []);

  function switchLoginRole(nextRole: "student" | "teacher" | "admin") {
    setErrorMsg(null);
    setSelectedRole(nextRole);
    if (pathname === "/teacher/login" || pathname === "/admin/login") {
      if (nextRole === "teacher") navigate({ to: "/teacher/login" });
      else if (nextRole === "admin") navigate({ to: "/admin/login" });
      else navigate({ to: "/login", search: { role: "student" } });
    }
  }

  function redirectRoleMismatch(actualRole: "student" | "teacher" | "admin") {
    setPassword("");
    const actualLabel = roleDisplayName(actualRole);
    const attemptedLabel = roleDisplayName(selectedRole);
    const msg = `You are a ${actualLabel}. You cannot sign in on the ${attemptedLabel} Login page. Please sign in on the ${actualLabel} Login page below.`;
    setErrorMsg(msg);
    toast.error(msg);

    if (actualRole === "teacher") {
      setSelectedRole("teacher");
      navigate({ to: "/teacher/login", search: { mismatch: msg } });
    } else if (actualRole === "admin") {
      setSelectedRole("admin");
      navigate({ to: "/admin/login", search: { mismatch: msg } });
    } else {
      setSelectedRole("student");
      navigate({ to: "/login", search: { role: "student", mismatch: msg } });
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg("Please enter both your email address and password.");
      return;
    }

    setSubmitting(true);
    try {
      const user = await apiClient.login({
        email: normalizeEmail(email),
        password,
        expectedRole: selectedRole,
      });

      toast.success("Welcome back to ProctoAI!");
      if (user.role === "admin") navigate({ to: "/admin" });
      else if (user.role === "teacher") navigate({ to: "/teacher" });
      else navigate({ to: "/student" });
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "ROLE_MISMATCH" && err.actualRole) {
        redirectRoleMismatch(err.actualRole);
        return;
      }
      setErrorMsg(formatFriendlyError(err, "Incorrect email or password. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleLogin() {
    setErrorMsg(null);
    setGoogleBusy(true);
    try {
      const user = await apiClient.loginWithGoogle(selectedRole);
      toast.success("Welcome back to ProctoAI!");
      if (user.role === "admin") navigate({ to: "/admin" });
      else if (user.role === "teacher") navigate({ to: "/teacher" });
      else navigate({ to: "/student" });
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "ROLE_MISMATCH" && err.actualRole) {
        redirectRoleMismatch(err.actualRole);
        return;
      }
      const msg = formatFriendlyError(
        err,
        "Google sign-in could not be completed. Please try again.",
      );
      setErrorMsg(msg);
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handleBootstrapAdmin(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const check = validatePasswordPolicy(adminPassword);
    if (!check.valid) {
      setErrorMsg(check.reason ?? "Password does not meet requirements.");
      return;
    }
    if (adminPassword !== adminConfirm) {
      setErrorMsg("Passwords do not match.");
      return;
    }
    setBootstrapping(true);
    try {
      await apiClient.bootstrapAdmin({
        schoolName: adminSchoolName.trim() || "Apex State University",
        fullName: adminFullName.trim(),
        email: normalizeEmail(adminEmail),
        password: adminPassword,
      });
      toast.success("School workspace and administrator account created!");
      navigate({ to: "/admin" });
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, "Could not create first admin account."));
    } finally {
      setBootstrapping(false);
    }
  }

  const activeRoleMeta = ROLES.find((r) => r.id === selectedRole) ?? {
    id: "student",
    label: "Student",
    icon: GraduationCap,
    hint: "student@university.edu",
  };

  const showFirstTimeAdminSetup = selectedRole === "admin" && !hasAdmin;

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
                {showFirstTimeAdminSetup
                  ? "First-Time Admin Setup"
                  : `${activeRoleMeta.label} Sign In`}
              </h1>
              <p className="mt-1.5 text-sm text-muted-foreground">
                {showFirstTimeAdminSetup
                  ? "No administrator account exists yet. Create the first admin account below to manage teachers, students, and courses."
                  : `Choose your role below and sign in with your ${activeRoleMeta.label.toLowerCase()} email and password.`}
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

            {showFirstTimeAdminSetup ? (
              <form onSubmit={handleBootstrapAdmin} className="mt-6 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="admin-setup-school">School / University Name</Label>
                  <Input
                    id="admin-setup-school"
                    value={adminSchoolName}
                    onChange={(e) => setAdminSchoolName(e.target.value)}
                    placeholder="Apex State University"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="admin-setup-name">Admin Full Name</Label>
                  <div className="relative">
                    <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="admin-setup-name"
                      value={adminFullName}
                      onChange={(e) => setAdminFullName(e.target.value)}
                      placeholder="Director Alex Morgan"
                      className="pl-9"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="admin-setup-email">Admin Email Address</Label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="admin-setup-email"
                      type="email"
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="admin@university.edu"
                      className="pl-9"
                      required
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="admin-setup-pass">Password</Label>
                    <Input
                      id="admin-setup-pass"
                      type="password"
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="8+ chars, letter & digit"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="admin-setup-confirm">Confirm Password</Label>
                    <Input
                      id="admin-setup-confirm"
                      type="password"
                      value={adminConfirm}
                      onChange={(e) => setAdminConfirm(e.target.value)}
                      placeholder="Re-enter password"
                      required
                    />
                  </div>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-danger-soft px-3 py-2.5 text-xs font-medium text-destructive"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <p>{errorMsg}</p>
                  </div>
                )}

                <Button type="submit" className="w-full" size="lg" disabled={bootstrapping}>
                  {bootstrapping ? "Creating Admin..." : "Create First Admin Account"}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </form>
            ) : (
              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                {verified && (
                  <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success-soft px-3 py-2 text-xs font-medium text-foreground">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                    <span>Account ready! Please sign in with your email and password below.</span>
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
                    <Link
                      to="/forgot-password"
                      className="text-xs font-medium text-primary hover:underline"
                    >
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
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  size="lg"
                  disabled={submitting || googleBusy}
                >
                  {submitting ? "Signing in..." : `Sign In as ${activeRoleMeta.label}`}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>

                <div className="relative py-1">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-border" />
                  </div>
                  <div className="relative flex justify-center text-[11px] uppercase">
                    <span className="bg-card px-2 text-muted-foreground">Or</span>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={submitting || googleBusy}
                  onClick={handleGoogleLogin}
                >
                  {googleBusy ? "Connecting Google..." : "Continue with Google"}
                </Button>
              </form>
            )}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-5 text-xs">
            <span className="text-muted-foreground">
              {selectedRole === "student"
                ? "New student to ProctoAI?"
                : "Setting up a new school or joining?"}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/register" className="font-semibold text-primary hover:underline">
                Student Sign Up
              </Link>
              <span className="text-border">•</span>
              <Link to="/register-school" className="font-semibold text-primary hover:underline">
                Register School →
              </Link>
            </div>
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
