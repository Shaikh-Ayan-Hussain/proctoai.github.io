import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { StatusPill } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { getDisplayAttemptStatus } from "@/lib/proctoai-domain";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { studentDashboardQuery } from "@/lib/student-queries";

export const Route = createFileRoute("/_authenticated/student/completed")({
  head: () => ({
    meta: [
      { title: "Completed Exams — ProctoAI" },
      {
        name: "description",
        content: "See the exams you have finished and whether grades are ready.",
      },
      { property: "og:title", content: "Completed Exams — ProctoAI" },
      { property: "og:description", content: "Completed exam list." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CompletedExamsPage,
});

function CompletedExamsPage() {
  const profile = useAuthProfile();
  const { data } = useQuery(studentDashboardQuery(profile.id));
  const completed = (data?.history ?? []).filter(
    (h) =>
      h.status !== "NotStarted" &&
      (Boolean(h.submitted_at) || !["InProgress", "Flagged"].includes(h.status)),
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Completed Exams</h1>
        <p className="text-sm text-muted-foreground">
          Exams you have finished and their grading status.
        </p>
      </div>
      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Exam</th>
              <th className="px-5 py-3">Course</th>
              <th className="px-5 py-3">Finished At</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {completed.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                  You have not finished any exams yet.
                </td>
              </tr>
            ) : (
              completed.map((item) => {
                const displayStatus = getDisplayAttemptStatus(item.status, {
                  submittedAt: item.submitted_at,
                  isPublished: Boolean(item.result?.published_at),
                  forStudent: true,
                });
                return (
                  <tr key={item.id}>
                    <td className="px-5 py-3.5 font-semibold">{item.exam?.title ?? "Exam"}</td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {item.exam?.course?.course_name ?? "—"}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground tnum">
                      {item.submitted_at
                        ? format(new Date(item.submitted_at), "MMM d, yyyy h:mm a")
                        : "—"}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusPill status={displayStatus} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {item.result?.published_at ? (
                        <Button size="sm" variant="outline" asChild>
                          <Link to="/student/results">View Grade</Link>
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Waiting for teacher grade
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
