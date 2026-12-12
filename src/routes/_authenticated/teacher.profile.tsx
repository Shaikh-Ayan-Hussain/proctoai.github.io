import { createFileRoute } from "@tanstack/react-router";
import { StaffProfile } from "@/components/staff-profile";
export const Route = createFileRoute("/_authenticated/teacher/profile")({
  head: () => ({
    meta: [
      { title: "Educator Profile — ProctoAI" },
      { name: "description", content: "Manage your educator profile information." },
      { property: "og:title", content: "Educator Profile — ProctoAI" },
      { property: "og:description", content: "Teacher profile settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StaffProfile,
});

