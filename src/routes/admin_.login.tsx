import { createFileRoute } from "@tanstack/react-router";
import { LoginForm } from "@/components/login-form";
export const Route = createFileRoute("/admin_/login")({
 head: () => ({ meta: [{ title: "Admin Sign In — ProctoAI" }, { name: "description", content: "Secure sign in for the ProctoAI admin workspace." }, { property: "og:title", content: "Admin Sign In — ProctoAI" }, { property: "og:description", content: "Access your authorized admin portal." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
 component: () => <LoginForm role="admin" />,
});
