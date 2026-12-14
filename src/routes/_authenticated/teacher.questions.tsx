import { createFileRoute } from "@tanstack/react-router";
import { StaffQuestionBank } from "@/components/staff-question-bank";
export const Route = createFileRoute("/_authenticated/teacher/questions")({
  head: () => ({
    meta: [
      { title: "Question Bank — ProctoAI" },
      {
        name: "description",
        content:
          "Create and organize MCQ, True/False, and Short Answer questions with server-side answer keys.",
      },
      { property: "og:title", content: "Question Bank — ProctoAI" },
      { property: "og:description", content: "Reusable examination question bank." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StaffQuestionBank,
});
