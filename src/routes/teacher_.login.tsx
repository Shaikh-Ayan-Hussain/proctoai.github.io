import { createFileRoute } from "@tanstack/react-router";
import { LoginForm } from "@/components/login-form";
export const Route = createFileRoute("/teacher_/login")({
 head: () => ({ meta: [{ title: "Teacher Sign In — ProctoAI" }, { name: "description", content: "Secure sign in for the ProctoAI teacher workspace." }, { property: "og:title", content: "Teacher Sign In — ProctoAI" }, { property: "og:description", content: "Access your authorized teacher portal." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
 component: () => <LoginForm role="teacher" />,
});
