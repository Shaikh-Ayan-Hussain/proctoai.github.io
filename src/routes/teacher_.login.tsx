import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { LoginForm } from "@/components/login-form";

const searchSchema = z.object({
  mismatch: z.string().optional(),
});

export const Route = createFileRoute("/teacher_/login")({
  validateSearch: (search) => searchSchema.parse(search),
  head: () => ({
    meta: [
      { title: "Teacher Sign In — ProctoAI" },
      { name: "description", content: "Sign in to your ProctoAI Teacher portal." },
      { property: "og:title", content: "Teacher Sign In — ProctoAI" },
      { property: "og:description", content: "Sign in to your Teacher portal." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TeacherLoginPage,
});

function TeacherLoginPage() {
  const search = Route.useSearch();
  return (
    <LoginForm
      key={`teacher-${search.mismatch ?? ""}`}
      role="teacher"
      {...(search.mismatch ? { mismatchNotice: search.mismatch } : {})}
    />
  );
}
