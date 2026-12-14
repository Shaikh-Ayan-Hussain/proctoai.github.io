import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Clock, Play, Search } from "lucide-react";
import { format } from "date-fns";
import { StatusPill } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { studentDashboardQuery } from "@/lib/student-queries";

export const Route = createFileRoute("/_authenticated/student/available")({
  head: () => ({
    meta: [
      { title: "Available Exams — ProctoAI" },
      {
        name: "description",
        content: "Browse and start published exams open for your enrolled courses.",
      },
      { property: "og:title", content: "Available Exams — ProctoAI" },
      { property: "og:description", content: "Open online examinations ready to take." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AvailableExamsPage,
});

function AvailableExamsPage() {
  const profile = useAuthProfile();
  const { data } = useQuery(studentDashboardQuery(profile.id));
  const [query, setQuery] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");

  const courses = data?.courses ?? [];
  const items = (data?.exams ?? []).filter((ex) => {
    if (!["available", "in_progress", "upcoming"].includes(ex.windowState)) return false;
    if (courseFilter !== "all" && ex.course?.id !== courseFilter) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      return (
        ex.title.toLowerCase().includes(q) ||
        (ex.course?.course_name.toLowerCase().includes(q) ?? false)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Available Exams</h1>
        <p className="text-sm text-muted-foreground">
          Exams for your courses that are open or starting soon.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search exams or courses..."
            className="pl-9"
          />
        </div>
        <Select value={courseFilter} onValueChange={setCourseFilter}>
          <SelectTrigger className="w-56">
            <SelectValue placeholder="All Courses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Courses</SelectItem>
            {courses.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.course_code} — {c.course_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {items.length === 0 ? (
        <div className="procto-card p-10 text-center text-sm text-muted-foreground">
          No matching exams found.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((ex) => (
            <div key={ex.id} className="procto-card flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-xs font-semibold text-primary">
                      {ex.course?.course_code} • {ex.course?.course_name}
                    </span>
                    <h2 className="mt-1 text-lg font-bold text-foreground">{ex.title}</h2>
                  </div>
                  <StatusPill
                    status={
                      ex.windowState === "in_progress"
                        ? "Test Attempting"
                        : ex.windowState === "available"
                          ? "Available"
                          : "Upcoming"
                    }
                  />
                </div>
                {ex.description && (
                  <p className="mt-2 text-xs text-muted-foreground">{ex.description}</p>
                )}
                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-background p-3 text-xs">
                  <div>
                    <div className="text-muted-foreground">Time Limit</div>
                    <div className="font-semibold tnum">{ex.duration_minutes} mins</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Total Marks</div>
                    <div className="font-semibold tnum">{ex.total_marks}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Pass Mark</div>
                    <div className="font-semibold tnum">{ex.pass_percentage}%</div>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" />
                  Opens {format(new Date(ex.start_time), "MMM d, h:mm a")} — Closes{" "}
                  {format(new Date(ex.end_time), "MMM d, h:mm a")}
                </div>
              </div>
              <div className="mt-5 flex justify-end border-t border-border pt-4">
                {ex.windowState === "available" || ex.windowState === "in_progress" ? (
                  <Button asChild>
                    <Link to="/exam/$examId" params={{ examId: ex.id }}>
                      <Play className="mr-1.5 h-4 w-4" />
                      {ex.windowState === "in_progress"
                        ? "Continue Exam"
                        : ex.hasRetakeGrant
                          ? "Retake Exam"
                          : "Start Exam"}
                    </Link>
                  </Button>
                ) : (
                  <Button variant="outline" disabled>
                    Opens {format(new Date(ex.start_time), "MMM d, h:mm a")}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
