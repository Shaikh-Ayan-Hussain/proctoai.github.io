import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ProctoringCockpit } from "@/components/proctoring-cockpit";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";

export const Route = createFileRoute("/_authenticated/admin/proctoring")({
  head: () => ({
    meta: [
      { title: "Live Monitoring — ProctoAI Admin" },
      { name: "description", content: "Watch live student exam sessions and review alerts." },
      { property: "og:title", content: "Live Monitoring — ProctoAI Admin" },
      { property: "og:description", content: "Live exam monitoring." },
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
        <h1 className="text-2xl font-bold tracking-tight">Live Exam Monitoring</h1>
        <p className="text-sm text-muted-foreground">
          Watch active exam sessions, review alerts, and protect saved photos when needed.
        </p>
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
