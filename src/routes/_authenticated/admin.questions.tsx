import { createFileRoute, Link } from "@tanstack/react-router";
import { Award, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/admin/questions")({
  head: () => ({
    meta: [
      { title: "Question Bank Notice — ProctoAI Admin" },
      { name: "description", content: "Question banks are managed by teachers." },
      { property: "og:title", content: "Question Bank Notice — ProctoAI Admin" },
      { property: "og:description", content: "Question banks are managed by teachers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminQuestionsNoticePage,
});

function AdminQuestionsNoticePage() {
  return (
    <div className="mx-auto max-w-xl py-10">
      <div className="procto-card space-y-4 p-8 text-center">
        <Lock className="mx-auto h-10 w-10 text-primary" />
        <h1 className="text-xl font-bold">Question Bank Is Managed by Teachers</h1>
        <p className="text-sm text-muted-foreground">
          Admins do not create or edit exam questions. You can view student performance in Overall
          Results.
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
