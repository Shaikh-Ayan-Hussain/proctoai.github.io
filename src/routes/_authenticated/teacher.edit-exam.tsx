import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { StaffExamBuilder } from "@/components/staff-exam-builder";
export const Route = createFileRoute("/_authenticated/teacher/edit-exam")({
  validateSearch: z.object({ id: z.string().uuid().optional() }),
  head: () => ({
    meta: [
      { title: "Edit Exam — ProctoAI Teacher" },
      { name: "description", content: "Configure examination schedule and question selection." },
      { property: "og:title", content: "Edit Exam — ProctoAI Teacher" },
      { property: "og:description", content: "Authorized examination authoring." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ExamPage,
});
function ExamPage() {
  const { id } = Route.useSearch();
  return <StaffExamBuilder examId={id ?? ""} />;
}
