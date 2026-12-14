import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { LoginForm } from "@/components/login-form";

const searchSchema = z.object({
  role: z.enum(["student", "teacher", "admin"]).optional(),
  redirect: z.string().optional(),
  verified: z.coerce.boolean().optional(),
  mismatch: z.string().optional(),
});

export const Route = createFileRoute("/login")({
  validateSearch: (search) => searchSchema.parse(search),
  head: () => ({
    meta: [
      { title: "Sign In — ProctoAI" },
      {
        name: "description",
        content: "Sign in to your ProctoAI Student, Teacher, or Admin portal.",
      },
      { property: "og:title", content: "Sign In — ProctoAI" },
      { property: "og:description", content: "Sign in to ProctoAI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const search = Route.useSearch();
  return (
    <LoginForm
      key={`${search.role ?? "student"}-${search.mismatch ?? ""}`}
      role={search.role ?? "student"}
      verified={Boolean(search.verified)}
      {...(search.mismatch ? { mismatchNotice: search.mismatch } : {})}
    />
  );
}
