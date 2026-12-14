import { createFileRoute } from "@tanstack/react-router";
import { StaffProfile } from "@/components/staff-profile";
export const Route = createFileRoute("/_authenticated/admin/profile")({
  head: () => ({
    meta: [
      { title: "Administrator Profile — ProctoAI" },
      { name: "description", content: "Manage administrator profile and password." },
      { property: "og:title", content: "Administrator Profile — ProctoAI" },
      { property: "og:description", content: "Institution administrator account settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StaffProfile,
});
