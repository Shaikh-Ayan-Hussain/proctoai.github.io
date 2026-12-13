import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { ArrowLeft, CheckCircle2, Mail, RefreshCw } from "lucide-react";
import { ProctoLogo } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { formatAuthEmailError, isValidEmail, normalizeEmail } from "@/lib/auth-email-helpers";
import { hasSupabaseClientConfig } from "@/lib/friendly-errors";
import { toast } from "sonner";

const searchSchema = z.object({
  email: z.string().optional(),
});

export const Route = createFileRoute("/forgot-password")({
  validateSearch: (search) => searchSchema.parse(search),
  head: () => ({
    meta: [
      { title: "Forgot Password — ProctoAI" },
      { name: "description", content: "Request a single-use password reset link for your ProctoAI account." },
      { property: "og:title", content: "Forgot Password — ProctoAI" },
      { property: "og:description", content: "Reset your ProctoAI password securely." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const search = Route.useSearch();
  const [email, setEmail] = useState(search.email ?? "");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => setCooldown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  async function requestReset(targetEmail: string) {
    setErr(null);
    const normalized = normalizeEmail(targetEmail);
    if (!isValidEmail(normalized)) {
      setErr("Please enter a valid email address.");
      return;
    }
    if (!hasSupabaseClientConfig()) {
      setErr("Database connection is not set up yet. Please add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment settings.");
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(normalized, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) {
        setErr(formatAuthEmailError(error.message));
        return;
      }
      setEmail(normalized);
      setSent(true);
      setCooldown(60);
      toast.success("Password reset link requested.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    await requestReset(email);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8 sm:p-6">
      <div className="procto-card w-full max-w-md p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ProctoLogo subtitle="Account Recovery" size="sm" />
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-primary">
            <ArrowLeft className="h-3.5 w-3.5" />
            Home
          </Link>
        </div>
        {sent ? (
          <div className="mt-6 space-y-4 rounded-xl border border-success/30 bg-success-soft p-5 text-center">
            <CheckCircle2 className="mx-auto h-9 w-9 text-success" />
            <h1 className="text-lg font-bold text-foreground">Reset Link Sent</h1>
            <p className="text-xs leading-relaxed text-muted-foreground">
              If an account exists for <span className="font-semibold text-foreground break-all">{email}</span>, a
              single-use recovery link has been sent.
            </p>
            <div className="rounded-lg bg-card/80 p-3 text-left text-xs text-muted-foreground space-y-1">
              <p className="font-semibold text-foreground">Delivery tips:</p>
              <p>• Check Spam, Junk, or Promotions folders.</p>
              <p>• Open the newest reset email — older links stop working.</p>
              <p>• Allow 1–2 minutes before resending.</p>
            </div>
            {err && <div className="rounded-lg border border-destructive/30 bg-danger-soft px-3 py-2 text-xs text-destructive">{err}</div>}
            <div className="flex flex-col gap-2 pt-1">
              <Button variant="outline" className="w-full" disabled={loading || cooldown > 0} onClick={() => requestReset(email)}>
                <RefreshCw className="mr-2 h-3.5 w-3.5" />
                {loading ? "Sending..." : cooldown > 0 ? `Resend Available in ${cooldown}s` : "Resend Reset Email"}
              </Button>
              <Button variant="ghost" className="w-full" onClick={() => { setSent(false); setErr(null); }}>
                Try a Different Email
              </Button>
              <Button asChild variant="ghost" className="w-full">
                <Link to="/login">Back to Login</Link>
              </Button>
            </div>
          </div>
        ) : (
          <>
            <h1 className="mt-6 text-2xl font-bold tracking-tight text-foreground">Forgot Password</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Enter your account email address to receive a single-use password reset link.
            </p>
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="fp-email">Email Address</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="fp-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@university.edu"
                    className="pl-9"
                    required
                  />
                </div>
              </div>
              {err && <div className="rounded-lg border border-destructive/30 bg-danger-soft px-3 py-2 text-xs text-destructive">{err}</div>}
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Sending..." : "Send Reset Link"}
              </Button>
            </form>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-xs">
              <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Login
              </Link>
              <Link to="/verify-email" className="font-medium text-muted-foreground hover:text-primary hover:underline">
                Need email verification?
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}