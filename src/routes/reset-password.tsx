import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AlertTriangle, ArrowLeft, CheckCircle2, Eye, EyeOff, Lock } from "lucide-react";
import { ProctoLogo } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { formatAuthEmailError, getPasswordRequirements, parseAuthCallbackUrl } from "@/lib/auth-email-helpers";
import { hasSupabaseClientConfig } from "@/lib/friendly-errors";
import { validatePasswordPolicy } from "@/lib/proctoai-domain";
import { toast } from "sonner";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset Password — ProctoAI" },
      { name: "description", content: "Set a new password for your ProctoAI account." },
      { property: "og:title", content: "Reset Password — ProctoAI" },
      { property: "og:description", content: "Choose a new strong password for ProctoAI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [checking, setChecking] = useState(true);
  const [canReset, setCanReset] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const parsed = parseAuthCallbackUrl(window.location.search, window.location.hash);

    if (parsed.error || parsed.errorDescription) {
      setLinkError(formatAuthEmailError(parsed.errorDescription ?? parsed.error ?? "Recovery link expired."));
      setChecking(false);
      return;
    }
    if (!hasSupabaseClientConfig()) {
      setLinkError("Database connection is not set up yet. Please add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment settings.");
      setChecking(false);
      return;
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" || (session && (parsed.hasRecoveryHash || Boolean(parsed.code)))) {
        setCanReset(true);
        setChecking(false);
      }
    });

    async function initRecovery() {
      if (parsed.tokenHash && parsed.type === "recovery") {
        const { error } = await supabase.auth.verifyOtp({
          token_hash: parsed.tokenHash,
          type: "recovery",
        });
        if (!active) return;
        if (error) {
          setLinkError(formatAuthEmailError(error.message));
        } else {
          setCanReset(true);
        }
        setChecking(false);
        return;
      }

      if (parsed.code) {
        const { error } = await supabase.auth.exchangeCodeForSession(parsed.code);
        if (!active) return;
        if (error) {
          setLinkError(formatAuthEmailError(error.message));
        } else {
          setCanReset(true);
        }
        setChecking(false);
        return;
      }

      if (parsed.hasRecoveryHash || parsed.hasAccessToken) {
        const { data } = await supabase.auth.getSession();
        if (!active) return;
        if (data.session) {
          setCanReset(true);
          setChecking(false);
          return;
        }
        window.setTimeout(async () => {
          if (!active) return;
          const { data: retry } = await supabase.auth.getSession();
          if (!active) return;
          if (retry.session) setCanReset(true);
          else setLinkError("This recovery link is invalid or has expired. Please request a new reset email.");
          setChecking(false);
        }, 1500);
        return;
      }

      setChecking(false);
    }

    void initRecovery();

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    const check = validatePasswordPolicy(password);
    if (!check.valid) {
      setErr(check.reason ?? "Invalid password");
      return;
    }
    if (password !== confirm) {
      setErr("Passwords do not match.");
      return;
    }
    if (!hasSupabaseClientConfig()) {
      setErr("Database connection is not set up yet. Please add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment settings.");
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setErr(formatAuthEmailError(error.message));
        return;
      }
      await supabase.auth.signOut();
      setDone(true);
      toast.success("Password updated successfully");
      window.setTimeout(() => navigate({ to: "/login" }), 1800);
    } finally {
      setLoading(false);
    }
  }

  const reqs = getPasswordRequirements(password, confirm);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8 sm:p-6">
      <div className="procto-card w-full max-w-md p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ProctoLogo subtitle="Password Reset" size="sm" />
          <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-primary">
            <ArrowLeft className="h-3.5 w-3.5" />
            Sign In
          </Link>
        </div>
        {checking ? (
          <div className="mt-6 py-8 text-center text-sm text-muted-foreground">Verifying recovery link...</div>
        ) : !canReset ? (
          <div className="mt-6 space-y-3 rounded-xl border border-warning/30 bg-warning-soft p-5 text-center">
            <AlertTriangle className="mx-auto h-9 w-9 text-warning" />
            <h1 className="text-lg font-bold text-foreground">Recovery Link Missing or Expired</h1>
            <p className="text-xs text-muted-foreground">
              {linkError ?? "Open this page directly from your password reset email, or request a new single-use recovery link."}
            </p>
            <Button asChild className="mt-2 w-full">
              <Link to="/forgot-password">Request New Reset Link</Link>
            </Button>
          </div>
        ) : done ? (
          <div className="mt-6 space-y-3 rounded-xl border border-success/30 bg-success-soft p-5 text-center">
            <CheckCircle2 className="mx-auto h-9 w-9 text-success" />
            <h1 className="text-lg font-bold text-foreground">Password Updated</h1>
            <p className="text-xs text-muted-foreground">Your new password is saved. Redirecting you to sign in...</p>
            <Button asChild className="w-full">
              <Link to="/login">Sign In Now</Link>
            </Button>
          </div>
        ) : (
          <>
            <h1 className="mt-6 text-2xl font-bold tracking-tight text-foreground">Set New Password</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Choose a strong new password for your ProctoAI account.
            </p>
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="rp-pass">New Password</Label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input id="rp-pass" type={showPass ? "text" : "password"} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="pr-10 pl-9" required />
                  <button type="button" onClick={() => setShowPass((v) => !v)} className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground" aria-label={showPass ? "Hide new password" : "Show new password"}>
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rp-confirm">Confirm New Password</Label>
                <div className="relative">
                  <Input id="rp-confirm" type={showConfirm ? "text" : "password"} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="pr-10" required />
                  <button type="button" onClick={() => setShowConfirm((v) => !v)} className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground" aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}>
                    {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted/60 p-3 text-[11px]">
                <span className={reqs.minLength ? "font-medium text-success" : "text-muted-foreground"}>• 8+ characters</span>
                <span className={reqs.hasLetter ? "font-medium text-success" : "text-muted-foreground"}>• At least 1 letter</span>
                <span className={reqs.hasNumber ? "font-medium text-success" : "text-muted-foreground"}>• At least 1 number</span>
                <span className={reqs.matches ? "font-medium text-success" : "text-muted-foreground"}>• Passwords match</span>
              </div>
              {err && <div className="rounded-lg border border-destructive/30 bg-danger-soft px-3 py-2 text-xs text-destructive">{err}</div>}
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Updating..." : "Update Password"}
              </Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}