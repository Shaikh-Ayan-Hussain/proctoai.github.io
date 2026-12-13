import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { LoginForm } from "@/components/login-form";

const searchSchema = z.object({
  role: z.enum(["student", "teacher", "admin"]).optional(),
  redirect: z.string().optional(),
  verified: z.coerce.boolean().optional(),
});

export const Route = createFileRoute("/login")({
  validateSearch: (search) => searchSchema.parse(search),
  head: () => ({
    meta: [
      { title: "Sign In — ProctoAI" },
      { name: "description", content: "Role-based sign in for ProctoAI Student, Teacher, and Admin portals." },
      { property: "og:title", content: "Sign In — ProctoAI" },
      { property: "og:description", content: "Access your ProctoAI examination workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
 const search = Route.useSearch();
 return <LoginForm key={search.role ?? "student"} role={search.role ?? "student"} verified={Boolean(search.verified)} />;
}
