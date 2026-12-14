import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatEventLabel } from "@/lib/proctoai-domain";
import { staffWorkspaceQuery } from "@/lib/teacher-queries";
import { useAuthProfile } from "@/routes/_authenticated/route";

export const Route = createFileRoute("/_authenticated/admin/analytics")({
  head: () => ({
    meta: [
      { title: "Analytics — ProctoAI Admin" },
      {
        name: "description",
        content: "Exam completion, pass rates, average scores, and warning charts.",
      },
      { property: "og:title", content: "Analytics — ProctoAI Admin" },
      { property: "og:description", content: "Exam analytics." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminAnalyticsPage,
});

function AdminAnalyticsPage() {
  const profile = useAuthProfile();
  const { data } = useQuery(staffWorkspaceQuery(profile.id, true));
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");

  const attempts = (data?.attempts ?? []).filter((a) => {
    const time = new Date(a.started_at ?? a.created_at).getTime();
    return (
      (!from || time >= new Date(from).getTime()) &&
      (!until || time < new Date(until).getTime() + 86_400_000)
    );
  });
  const ids = new Set(attempts.map((a) => a.id));
  const results = (data?.results ?? []).filter((r) => ids.has(r.attempt_id));
  const events = (data?.events ?? []).filter((e) => ids.has(e.attempt_id));

  const completed = attempts.filter(
    (a) =>
      a.status !== "NotStarted" &&
      (Boolean(a.submitted_at) || !["InProgress", "Flagged"].includes(a.status)),
  ).length;
  const completionRate = attempts.length ? Math.round((completed / attempts.length) * 100) : 0;
  const passRate = results.length
    ? Math.round((results.filter((r) => r.passed).length / results.length) * 100)
    : 0;
  const avgScore = results.length
    ? Math.round(results.reduce((s, r) => s + Number(r.percentage), 0) / results.length)
    : 0;

  const riskDist = [
    {
      name: "Low Risk",
      value: attempts.filter((a) => a.risk_level === "low").length,
      fill: "var(--color-success)",
    },
    {
      name: "Medium Risk",
      value: attempts.filter((a) => a.risk_level === "medium").length,
      fill: "var(--color-warning)",
    },
    {
      name: "High Risk",
      value: attempts.filter((a) => a.risk_level === "high").length,
      fill: "var(--color-destructive)",
    },
  ];

  const eventCounts: Record<string, number> = {};
  for (const e of events) eventCounts[e.event_type] = (eventCounts[e.event_type] ?? 0) + 1;
  const eventData = Object.entries(eventCounts)
    .slice(0, 6)
    .map(([type, count]) => ({ type: formatEventLabel(type), count }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Analytics</h1>
        <p className="text-sm text-muted-foreground">
          See completion rates, pass rates, average scores, and common exam alerts.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <div className="space-y-1">
          <Label htmlFor="analytics-from">From Date</Label>
          <Input
            id="analytics-from"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="analytics-until">To Date</Label>
          <Input
            id="analytics-until"
            type="date"
            min={from}
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Completion Rate", val: `${completionRate}%` },
          { label: "Pass Rate", val: `${passRate}%` },
          { label: "Average Score", val: `${avgScore}%` },
          { label: "Total Warnings", val: String(events.length) },
        ].map((k) => (
          <div key={k.label} className="procto-card p-5">
            <div className="text-xs text-muted-foreground">{k.label}</div>
            <div className="mt-2 text-3xl font-bold tnum">{k.val}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="procto-card p-5">
          <h2 className="mb-4 text-base font-semibold">Risk Levels</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={riskDist}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={55}
                  outerRadius={85}
                >
                  {riskDist.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="procto-card p-5">
          <h2 className="mb-4 text-base font-semibold">Common Exam Alerts</h2>
          {eventData.length === 0 ? (
            <div className="flex h-60 items-center justify-center text-sm text-muted-foreground">
              No exam alerts recorded yet.
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={eventData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="type" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="var(--color-primary)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
