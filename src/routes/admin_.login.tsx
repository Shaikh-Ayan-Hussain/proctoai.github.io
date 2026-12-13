import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { LoginForm } from "@/components/login-form";

const searchSchema = z.object({
  mismatch: z.string().optional(),
});

export const Route = createFileRoute("/admin_/login")({
  validateSearch: (search) => searchSchema.parse(search),
  head: () => ({
    meta: [
      { title: "Admin Sign In — ProctoAI" },
      { name: "description", content: "Sign in to your ProctoAI Admin portal." },
      { property: "og:title", content: "Admin Sign In — ProctoAI" },
      { property: "og:description", content: "Sign in to your Admin portal." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminLoginPage,
});

function AdminLoginPage() {
  const search = Route.useSearch();
  return (
    <LoginForm
      key={`admin-${search.mismatch ?? ""}`}
      role="admin"
      {...(search.mismatch ? { mismatchNotice: search.mismatch } : {})}
    />
  );
}
