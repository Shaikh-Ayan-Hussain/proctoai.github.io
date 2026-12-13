import { createFileRoute } from "@tanstack/react-router";
import { StaffQuestionBank } from "@/components/staff-question-bank";
export const Route = createFileRoute("/_authenticated/admin/questions")({
  head: () => ({
    meta: [
      { title: "Question Bank Vault — ProctoAI Admin" },
      { name: "description", content: "Inspect institutional question items across all courses." },
      { property: "og:title", content: "Question Bank Vault — ProctoAI Admin" },
      { property: "og:description", content: "Campus-wide question bank repository." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StaffQuestionBank,
});

