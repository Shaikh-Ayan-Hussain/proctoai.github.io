import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ProctoringCockpit } from "@/components/proctoring-cockpit";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";

export const Route = createFileRoute("/_authenticated/teacher/monitoring")({
  head: () => ({
    meta: [
      { title: "Live Monitoring — ProctoAI" },
      {
        name: "description",
        content: "Monitor active student exam sessions, camera status, connectivity, and alerts.",
      },
      { property: "og:title", content: "Live Monitoring — ProctoAI" },
      { property: "og:description", content: "Teacher live proctoring dashboard." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TeacherMonitoringPage,
});

function TeacherMonitoringPage() {
  const profile = useAuthProfile();
  const { data } = useQuery({ ...staffWorkspaceQuery(profile.id, false), refetchInterval: 15_000 });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Live Monitoring</h1>
        <p className="text-sm text-muted-foreground">
          Watch active exam sessions, camera status, and student activity.
        </p>
      </div>
      <ProctoringCockpit
        mode="live"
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
