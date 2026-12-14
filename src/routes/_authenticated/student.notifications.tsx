import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { studentDashboardQuery } from "@/lib/student-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/student/notifications")({
  head: () => ({
    meta: [
      { title: "Notifications — ProctoAI" },
      {
        name: "description",
        content: "Exam reminders, published result alerts, and system updates.",
      },
      { property: "og:title", content: "Notifications — ProctoAI" },
      { property: "og:description", content: "Student notification inbox." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StudentNotificationsPage,
});

function StudentNotificationsPage() {
  const profile = useAuthProfile();
  const queryClient = useQueryClient();
  const { data } = useQuery(studentDashboardQuery(profile.id));
  const [cat, setCat] = useState<"all" | "exam" | "result" | "system">("all");

  const list = (data?.notifications ?? []).filter((n) => {
    if (cat === "all") return true;
    if (cat === "system") return n.type !== "exam" && n.type !== "result";
    return n.type === cat;
  });

  async function markAllRead() {
    try {
      await apiClient.post("/api/student/notifications/read", {});
      await queryClient.invalidateQueries({ queryKey: ["student", "dashboard", profile.id] });
      toast.success("All notifications marked as read.");
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not update notifications."));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
          <p className="text-sm text-muted-foreground">
            Exam schedules, published results, and review outcomes.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={markAllRead}>
          <CheckCheck className="mr-1.5 h-4 w-4" />
          Mark All Read
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: "all" as const, label: "All" },
          { id: "exam" as const, label: "Exams" },
          { id: "result" as const, label: "Results" },
          { id: "system" as const, label: "System & Reviews" },
        ].map((t) => (
          <Button
            key={t.id}
            size="sm"
            variant={cat === t.id ? "default" : "outline"}
            onClick={() => setCat(t.id)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      <div className="space-y-3">
        {list.length === 0 ? (
          <div className="procto-card p-10 text-center text-sm text-muted-foreground">
            No notifications in this category.
          </div>
        ) : (
          list.map((n) => (
            <div
              key={n.id}
              className={cn(
                "procto-card flex items-start justify-between gap-4 p-4",
                !n.read_at && "border-primary/35 bg-brand-soft/35",
              )}
            >
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-primary">
                  <Bell className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-foreground">{n.title}</div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{n.message}</p>
                </div>
              </div>
              <span className="shrink-0 text-xs text-muted-foreground">
                {format(new Date(n.created_at), "MMM d, h:mm a")}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
