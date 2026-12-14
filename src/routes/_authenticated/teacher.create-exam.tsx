import { createFileRoute } from "@tanstack/react-router";
import { StaffExamBuilder } from "@/components/staff-exam-builder";
export const Route = createFileRoute("/_authenticated/teacher/create-exam")({
  head: () => ({
    meta: [
      { title: "Create Examination — ProctoAI" },
      {
        name: "description",
        content: "Create, configure, map questions, and publish a proctored online exam.",
      },
      { property: "og:title", content: "Create Examination — ProctoAI" },
      { property: "og:description", content: "Exam builder and scheduler." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StaffExamBuilder,
});
