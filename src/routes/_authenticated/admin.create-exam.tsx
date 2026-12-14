import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { Award, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/admin/create-exam")({
  validateSearch: z.object({ id: z.string().uuid().optional() }),
  head: () => ({
    meta: [
      { title: "Exams Notice — ProctoAI Admin" },
      { name: "description", content: "Admins view overall results while teachers create exams." },
      { property: "og:title", content: "Exams Notice — ProctoAI Admin" },
      { property: "og:description", content: "Admins view overall results." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminCreateExamNoticePage,
});

function AdminCreateExamNoticePage() {
  return (
    <div className="mx-auto max-w-xl py-10">
      <div className="procto-card space-y-4 p-8 text-center">
        <Lock className="mx-auto h-10 w-10 text-primary" />
        <h1 className="text-xl font-bold">Only Teachers Can Create Exams</h1>
        <p className="text-sm text-muted-foreground">
          Exam creation is disabled for admin accounts. Use Overall Results to review student grades
          across all courses.
        </p>
        <Button asChild>
          <Link to="/admin/results">
            <Award className="mr-2 h-4 w-4" />
            View Overall Results
          </Link>
        </Button>
      </div>
    </div>
  );
}
