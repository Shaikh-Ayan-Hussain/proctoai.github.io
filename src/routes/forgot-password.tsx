import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { ArrowLeft, CheckCircle2, Mail } from "lucide-react";
import { sendPasswordResetEmail } from "firebase/auth";
import { ProctoLogo } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isValidEmail, normalizeEmail } from "@/lib/auth-email-helpers";
import { getFirebaseClientAuth } from "@/lib/firebase";
import { toast } from "sonner";

const searchSchema = z.object({
  email: z.string().optional(),
});

export const Route = createFileRoute("/forgot-password")({
  validateSearch: (search) => searchSchema.parse(search),
  head: () => ({
    meta: [
      { title: "Forgot Password — ProctoAI" },
      {
        name: "description",
        content: "Request a password reset email or recover access to your ProctoAI account.",
      },
      { property: "og:title", content: "Forgot Password — ProctoAI" },
      { property: "og:description", content: "Recover your ProctoAI account password." },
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
  const [err, setErr] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    const normalized = normalizeEmail(email);
    if (!isValidEmail(normalized)) {
      setErr("Please enter a valid email address.");
      return;
    }
    setLoading(true);
    try {
      const auth = getFirebaseClientAuth();
      if (auth) {
        await sendPasswordResetEmail(auth, normalized).catch(() => undefined);
      }
      setEmail(normalized);
      setSent(true);
      toast.success("Password recovery instructions shown.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8 sm:p-6">
      <div className="procto-card w-full max-w-md p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ProctoLogo subtitle="Account Recovery" size="sm" />
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Home
          </Link>
        </div>
        {sent ? (
          <div className="mt-6 space-y-4 rounded-xl border border-success/30 bg-success-soft p-5 text-center">
            <CheckCircle2 className="mx-auto h-9 w-9 text-success" />
            <h1 className="text-lg font-bold text-foreground">Recovery Options</h1>
            <p className="text-xs leading-relaxed text-muted-foreground">
              If <span className="font-semibold text-foreground break-all">{email}</span> is linked
              to Google Sign-In, you can sign in directly with Google on the Login page. If your
              account uses an email password created by your school administrator, please ask your
              Admin to help update your access.
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <Button asChild className="w-full">
                <Link to="/login">Back to Login</Link>
              </Button>
            </div>
          </div>
        ) : (
          <>
            <h1 className="mt-6 text-2xl font-bold tracking-tight text-foreground">
              Forgot Password
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Enter your account email address to check recovery options or sign in with Google.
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
              {err && (
                <div className="rounded-lg border border-destructive/30 bg-danger-soft px-3 py-2 text-xs text-destructive">
                  {err}
                </div>
              )}
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Checking..." : "Check Recovery Options"}
              </Button>
            </form>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-xs">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Login
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
