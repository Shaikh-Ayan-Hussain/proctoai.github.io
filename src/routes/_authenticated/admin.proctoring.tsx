import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ProctoringCockpit } from "@/components/proctoring-cockpit";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";

export const Route = createFileRoute("/_authenticated/admin/proctoring")({
  head: () => ({
    meta: [
      { title: "Live Campus Proctoring — ProctoAI Admin" },
      { name: "description", content: "Monitor live university examination sessions and apply evidence legal holds." },
      { property: "og:title", content: "Live Campus Proctoring — ProctoAI Admin" },
      { property: "og:description", content: "Institutional proctoring cockpit." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminProctoringPage,
});

function AdminProctoringPage() {
  const profile = useAuthProfile();
  const { data } = useQuery({ ...staffWorkspaceQuery(profile.id, true), refetchInterval: 15_000 });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Live Campus Proctoring</h1>
        <p className="text-sm text-muted-foreground">Global session telemetry, forensic timelines, and legal hold governance.</p>
      </div>
      <ProctoringCockpit
        mode="live"
        isAdmin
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