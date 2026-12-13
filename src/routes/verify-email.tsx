import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { AlertTriangle, ArrowLeft, CheckCircle2, Mail, RefreshCw } from "lucide-react";
import { ProctoLogo } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import {
  formatAuthEmailError,
  isValidEmail,
  normalizeEmail,
  parseAuthCallbackUrl,
  toVerificationOtpType,
} from "@/lib/auth-email-helpers";
import { hasSupabaseClientConfig } from "@/lib/friendly-errors";
import { toast } from "sonner";

const searchSchema = z.object({
  email: z.string().optional(),
  code: z.string().optional(),
  token_hash: z.string().optional(),
  type: z.string().optional(),
  error: z.string().optional(),
  error_code: z.string().optional(),
  error_description: z.string().optional(),
});

export const Route = createFileRoute("/verify-email")({
  validateSearch: (search) => searchSchema.parse(search),
  head: () => ({
    meta: [
      { title: "Verify Email — ProctoAI" },
      { name: "description", content: "Confirm your ProctoAI email address or resend a verification link." },
      { property: "og:title", content: "Verify Email — ProctoAI" },
      { property: "og:description", content: "Verify your ProctoAI account email address." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: VerifyEmailPage,
});

type VerifyState = "checking" | "verified" | "error" | "resend";

function VerifyEmailPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [status, setStatus] = useState<VerifyState>("checking");
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [hasSession, setHasSession] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resendEmail, setResendEmail] = useState(search.email ?? "");
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [resendSent, setResendSent] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => setCooldown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  useEffect(() => {
    let active = true;
    const parsed = parseAuthCallbackUrl(window.location.search, window.location.hash);

    if (parsed.error || parsed.errorDescription) {
      setErrorMsg(formatAuthEmailError(parsed.errorDescription ?? parsed.error ?? "Link expired."));
      setStatus("error");
      return;
    }

    const hasCallback = Boolean(
      parsed.tokenHash || parsed.code || parsed.hasVerificationHash || parsed.hasAccessToken,
    );
    if (!hasCallback) {
      setStatus("resend");
      return;
    }
    if (!hasSupabaseClientConfig()) {
      setErrorMsg("Database connection is not set up yet. Please add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment settings.");
      setStatus("error");
      return;
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if ((event === "SIGNED_IN" || event === "USER_UPDATED") && session?.user) {
        setVerifiedEmail(session.user.email ?? null);
        setHasSession(true);
        setStatus("verified");
      }
    });

    async function verify() {
      if (parsed.tokenHash) {
        const { data, error } = await supabase.auth.verifyOtp({
          token_hash: parsed.tokenHash,
          type: toVerificationOtpType(parsed.type),
        });
        if (!active) return;
        if (error) {
          setErrorMsg(formatAuthEmailError(error.message));
          setStatus("error");
          return;
        }
        setVerifiedEmail(data.user?.email ?? data.session?.user.email ?? null);
        setHasSession(Boolean(data.session));
        setStatus("verified");
        return;
      }

      if (parsed.code) {
        const { data, error } = await supabase.auth.exchangeCodeForSession(parsed.code);
        if (!active) return;
        if (error) {
          setErrorMsg(formatAuthEmailError(error.message));
          setStatus("error");
          return;
        }
        setVerifiedEmail(data.user?.email ?? data.session?.user.email ?? null);
        setHasSession(Boolean(data.session));
        setStatus("verified");
        return;
      }

      const { data } = await supabase.auth.getSession();
      if (!active) return;
      if (data.session?.user) {
        setVerifiedEmail(data.session.user.email ?? null);
        setHasSession(true);
        setStatus("verified");
        return;
      }

      window.setTimeout(async () => {
        if (!active) return;
        const { data: retry } = await supabase.auth.getSession();
        if (!active) return;
        if (retry.session?.user) {
          setVerifiedEmail(retry.session.user.email ?? null);
          setHasSession(true);
          setStatus("verified");
        } else {
          setErrorMsg("This verification link is invalid or has expired. Request a new one below.");
          setStatus("error");
        }
      }, 1500);
    }

    void verify();
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleContinue() {
    if (!hasSession) {
      navigate({ to: "/login", search: { verified: true } });
      return;
    }
    const { data: actualRole } = await supabase.rpc("get_my_role");
    if (actualRole === "admin") navigate({ to: "/admin" });
    else if (actualRole === "teacher") navigate({ to: "/teacher" });
    else navigate({ to: "/student" });
  }

  async function handleResend(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const target = normalizeEmail(resendEmail);
    if (!isValidEmail(target)) {
      setErrorMsg("Enter a valid email address.");
      return;
    }
    if (!hasSupabaseClientConfig()) {
      setErrorMsg("Database connection is not set up yet. Please add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment settings.");
      return;
    }
    setSending(true);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: target,
        options: { emailRedirectTo: `${window.location.origin}/verify-email` },
      });
      if (error) {
        setErrorMsg(formatAuthEmailError(error.message));
        return;
      }
      setResendSent(true);
      setCooldown(60);
      toast.success("Verification email sent. Check your inbox and Spam folder.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8 sm:p-6">
      <div className="procto-card w-full max-w-md p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ProctoLogo subtitle="Email Verification" size="sm" />
          <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-primary">
            <ArrowLeft className="h-3.5 w-3.5" />
            Sign In
          </Link>
        </div>

        {status === "checking" ? (
          <div className="mt-8 py-8 text-center text-sm text-muted-foreground">Verifying your email link...</div>
        ) : status === "verified" ? (
          <div className="mt-6 space-y-4 rounded-xl border border-success/30 bg-success-soft p-5 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
            <h1 className="text-xl font-bold text-foreground">Email Verified</h1>
            <p className="text-sm text-muted-foreground">
              {verifiedEmail ? (
                <>Your address <span className="font-semibold text-foreground break-all">{verifiedEmail}</span> is now confirmed.</>
              ) : (
                "Your email address is confirmed and your account is ready."
              )}
            </p>
            <Button className="w-full" onClick={handleContinue}>
              {hasSession ? "Continue to My Portal" : "Sign In to ProctoAI"}
            </Button>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {status === "error" && errorMsg && (
              <div className="rounded-xl border border-warning/30 bg-warning-soft p-4 text-left">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                  <div className="space-y-1">
                    <h1 className="text-sm font-bold text-foreground">Verification Link Issue</h1>
                    <p className="text-xs text-muted-foreground">{errorMsg}</p>
                  </div>
                </div>
              </div>
            )}
            {status === "resend" && (
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-foreground">Resend Verification Email</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Enter the email address you registered with to receive a fresh verification link.
                </p>
              </div>
            )}
            {resendSent && (
              <div className="rounded-xl border border-success/30 bg-success-soft p-3.5 text-xs text-foreground">
                A fresh verification link was requested for <span className="font-semibold break-all">{normalizeEmail(resendEmail)}</span>. Check your Inbox, Spam, or Promotions folder within 1–2 minutes.
              </div>
            )}
            <form onSubmit={handleResend} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="ve-email">Email Address</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input id="ve-email" type="email" autoComplete="email" value={resendEmail} onChange={(e) => setResendEmail(e.target.value)} placeholder="student@university.edu" className="pl-9" required />
                </div>
              </div>
              {status !== "error" && errorMsg && (
                <div className="rounded-lg border border-destructive/30 bg-danger-soft px-3 py-2 text-xs text-destructive">{errorMsg}</div>
              )}
              <Button type="submit" className="w-full" disabled={sending || cooldown > 0}>
                <RefreshCw className="mr-2 h-4 w-4" />
                {sending ? "Sending..." : cooldown > 0 ? `Resend Available in ${cooldown}s` : "Send Verification Link"}
              </Button>
            </form>
            <div className="rounded-xl bg-muted/60 p-3.5 text-xs text-muted-foreground space-y-1">
              <p className="font-semibold text-foreground">Not seeing the email?</p>
              <p>• Check your Spam, Junk, or Promotions folder.</p>
              <p>• Confirm the email address above has no typos.</p>
              <p>• Wait 60 seconds before requesting another link to avoid rate limits.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}