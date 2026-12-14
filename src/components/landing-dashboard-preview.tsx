import { Activity, AlertTriangle, CheckCircle2, Eye, ShieldCheck, Users } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { SpotlightCard } from "@/components/react-bits";
import { DEMO_CONCURRENCY, DEMO_LIVE_SESSIONS } from "@/lib/demo-data";

export function LandingDashboardPreview() {
  return (
    <div className="relative mx-auto w-full max-w-xl">
      <div
        className="pointer-events-none absolute -inset-4 rounded-3xl bg-primary/15 blur-2xl"
        aria-hidden="true"
      />

      {/* Floating Top Badge */}
      <div className="animate-procto-float procto-glass absolute -top-4 right-3 z-20 hidden items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold text-foreground shadow-md sm:flex">
        <span className="h-2 w-2 rounded-full bg-success animate-pulse" />
        AI Monitoring Active
      </div>

      <SpotlightCard className="relative z-10 p-5 shadow-xl">
        {/* Window Header */}
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Eye className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-foreground">Live Session Controller</div>
              <div className="text-[11px] text-muted-foreground">
                CS-401 • Database Management Systems
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand-soft-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-primary animate-ping" />
            Live Monitoring
          </span>
        </div>

        {/* Top KPI Strip */}
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-border bg-background p-3">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Active Exams</span>
              <Activity className="h-3.5 w-3.5 text-primary" />
            </div>
            <div className="mt-1 text-xl font-bold text-foreground tnum">12</div>
          </div>
          <div className="rounded-xl border border-border bg-background p-3">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Students Online</span>
              <Users className="h-3.5 w-3.5 text-primary" />
            </div>
            <div className="mt-1 text-xl font-bold text-primary tnum">248</div>
          </div>
          <div className="rounded-xl border border-border bg-background p-3">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Pending Alerts</span>
              <AlertTriangle className="h-3.5 w-3.5 text-destructive" />
            </div>
            <div className="mt-1 text-xl font-bold text-destructive tnum">06</div>
          </div>
        </div>

        {/* Telemetry Activity Chart */}
        <div className="mt-4 rounded-xl border border-border bg-background p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">Live Exam Activity</span>
            <span className="text-[11px] text-muted-foreground">Real-time sync</span>
          </div>
          <div className="h-28 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={DEMO_CONCURRENCY}>
                <defs>
                  <linearGradient id="heroTelemetry" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="time" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: 11, borderRadius: 8 }} />
                <Area
                  type="monotone"
                  dataKey="candidates"
                  stroke="var(--color-primary)"
                  strokeWidth={2}
                  fill="url(#heroTelemetry)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Student Monitoring Panel */}
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold text-foreground">
            <span>Recent Examination Sessions</span>
            <span className="text-[11px] font-medium text-primary">Human review ready</span>
          </div>
          <div className="space-y-2">
            {DEMO_LIVE_SESSIONS.slice(0, 3).map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-foreground">
                    {s.name} <span className="font-normal text-muted-foreground">• {s.code}</span>
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">{s.alert}</div>
                </div>
                <span
                  className={
                    s.severity === "high"
                      ? "rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-destructive tnum"
                      : s.severity === "medium"
                        ? "rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning-foreground tnum"
                        : "rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success tnum"
                  }
                >
                  Risk {s.risk}
                </span>
              </div>
            ))}
          </div>
        </div>
      </SpotlightCard>

      {/* Bottom Floating Cards */}
      <div className="procto-glass mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-xs shadow-sm sm:absolute sm:-bottom-5 sm:left-4 sm:right-4 sm:z-20 sm:mt-0">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <ShieldCheck className="h-4 w-4 text-success" />
          Exam Session Secure
        </span>
        <span className="inline-flex items-center gap-1.5 text-muted-foreground tnum">
          <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
          248 Students Online • 0 Lost Saves
        </span>
      </div>
    </div>
  );
}
