import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { ProctoLogo } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { apiClient, type AuthUser } from "@/lib/api-client";

export const Route = createFileRoute("/verify-email")({
  head: () => ({
    meta: [
      { title: "Account Ready — ProctoAI" },
      { name: "description", content: "Sign in to your ProctoAI account to access your portal." },
      { property: "og:title", content: "Account Ready — ProctoAI" },
      {
        property: "og:description",
        content: "Access your ProctoAI student, teacher, or admin portal.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: VerifyEmailPage,
});

function VerifyEmailPage() {
  const navigate = useNavigate();
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    apiClient
      .getMe()
      .then((u) => setUser(u))
      .catch(() => setUser(null));
  }, []);

  function handleContinue() {
    if (!user) {
      navigate({ to: "/login", search: { verified: true } });
      return;
    }
    if (user.role === "admin") navigate({ to: "/admin" });
    else if (user.role === "teacher") navigate({ to: "/teacher" });
    else navigate({ to: "/student" });
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8 sm:p-6">
      <div className="procto-card w-full max-w-md p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ProctoLogo subtitle="Account Status" size="sm" />
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Sign In
          </Link>
        </div>

        <div className="mt-6 space-y-4 rounded-xl border border-success/30 bg-success-soft p-5 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
          <h1 className="text-xl font-bold text-foreground">Account Ready</h1>
          <p className="text-sm text-muted-foreground">
            {user?.email ? (
              <>
                You are signed in as{" "}
                <span className="font-semibold text-foreground break-all">{user.email}</span>.
              </>
            ) : (
              "Accounts on ProctoAI are active right away. Sign in with your email and password or Google account."
            )}
          </p>
          <Button className="w-full" onClick={handleContinue}>
            {user ? "Continue to My Portal" : "Sign In to ProctoAI"}
          </Button>
        </div>
      </div>
    </div>
  );
}
