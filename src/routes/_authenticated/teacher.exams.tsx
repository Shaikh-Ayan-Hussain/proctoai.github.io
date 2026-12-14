import { createFileRoute } from "@tanstack/react-router";
import { StaffExamManager } from "@/components/staff-exam-manager";
export const Route = createFileRoute("/_authenticated/teacher/exams")({
  head: () => ({
    meta: [
      { title: "Manage Exams — ProctoAI" },
      {
        name: "description",
        content: "View, publish, duplicate, close, and delete scheduled exams.",
      },
      { property: "og:title", content: "Manage Exams — ProctoAI" },
      { property: "og:description", content: "Teacher exam management table." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StaffExamManager,
});
