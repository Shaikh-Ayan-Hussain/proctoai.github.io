import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ProctoringCockpit } from "@/components/proctoring-cockpit";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";

export const Route = createFileRoute("/_authenticated/teacher/alerts")({
  head: () => ({
    meta: [
      { title: "Proctoring Alerts — ProctoAI" },
      {
        name: "description",
        content: "Review flagged proctoring alerts, add notes, and record human review decisions.",
      },
      { property: "og:title", content: "Proctoring Alerts — ProctoAI" },
      { property: "og:description", content: "Human-in-the-loop alert review queue." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TeacherAlertsPage,
});

function TeacherAlertsPage() {
  const profile = useAuthProfile();
  const { data } = useQuery(staffWorkspaceQuery(profile.id, false));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Exam Alerts to Check</h1>
        <p className="text-sm text-muted-foreground">
          Check flagged sessions, look at saved photos, and save your review decision.
        </p>
      </div>
      <ProctoringCockpit
        mode="alerts"
        exams={data?.exams ?? []}
        attempts={data?.attempts ?? []}
        events={data?.events ?? []}
        evidence={data?.evidence ?? []}
        decisions={data?.decisions ?? []}
        aiPredictions={data?.aiPredictions ?? []}
      />
    </div>
  );
}
