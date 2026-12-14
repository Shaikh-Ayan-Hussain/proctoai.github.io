import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, Clock } from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import { StatusPill } from "@/components/proctoai-brand";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { studentDashboardQuery } from "@/lib/student-queries";

export const Route = createFileRoute("/_authenticated/student/upcoming")({
  head: () => ({
    meta: [
      { title: "Upcoming Exams — ProctoAI" },
      {
        name: "description",
        content: "View upcoming scheduled exams with countdowns and details.",
      },
      { property: "og:title", content: "Upcoming Exams — ProctoAI" },
      { property: "og:description", content: "Upcoming online examination schedule." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: UpcomingExamsPage,
});

function UpcomingExamsPage() {
  const profile = useAuthProfile();
  const { data } = useQuery(studentDashboardQuery(profile.id));
  const upcoming = (data?.exams ?? []).filter((e) => e.windowState === "upcoming");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Upcoming Exams</h1>
        <p className="text-sm text-muted-foreground">Scheduled examinations opening soon.</p>
      </div>
      {upcoming.length === 0 ? (
        <div className="procto-card p-10 text-center text-sm text-muted-foreground">
          No upcoming scheduled examinations.
        </div>
      ) : (
        <div className="space-y-4">
          {upcoming.map((ex) => (
            <div
              key={ex.id}
              className="procto-card flex flex-wrap items-center justify-between gap-4 p-5"
            >
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-soft text-primary">
                  <span className="text-[10px] font-bold uppercase">
                    {format(new Date(ex.start_time), "MMM")}
                  </span>
                  <span className="text-base font-bold tnum">
                    {format(new Date(ex.start_time), "dd")}
                  </span>
                </div>
                <div>
                  <div className="text-xs font-semibold text-primary">
                    {ex.course?.course_code} • {ex.course?.course_name}
                  </div>
                  <h2 className="text-base font-bold text-foreground">{ex.title}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock className="h-3.5 w-3.5" />
                      {format(new Date(ex.start_time), "EEE, MMM d • h:mm a")}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {ex.duration_minutes} mins • {ex.total_marks} marks
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="rounded-lg bg-muted px-3 py-1.5 text-xs font-semibold text-foreground">
                  Starts {formatDistanceToNow(new Date(ex.start_time), { addSuffix: true })}
                </span>
                <StatusPill status="Upcoming" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
