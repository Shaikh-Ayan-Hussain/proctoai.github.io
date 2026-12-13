import { createFileRoute } from "@tanstack/react-router";
import { StaffExamManager } from "@/components/staff-exam-manager";
export const Route = createFileRoute("/_authenticated/admin/exams")({
  head: () => ({
    meta: [
      { title: "Exam Management — ProctoAI Admin" },
      { name: "description", content: "Institution-wide examination oversight and lifecycle controls." },
      { property: "og:title", content: "Exam Management — ProctoAI Admin" },
      { property: "og:description", content: "Campus exam directory." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StaffExamManager,
});

