import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import {
  ArrowLeft,
  BarChart3,
  Bookmark,
  CheckCircle2,
  Clock,
  Eye,
  GraduationCap,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  HumanReviewNotice,
  ProctoLogo,
  RiskBadge,
  StatusPill,
  TelemetryMini,
} from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  DEMO_EXAMS,
  DEMO_LIVE_SESSIONS,
  DEMO_PERFORMANCE,
  DEMO_SAMPLE_QUESTIONS,
  DEMO_USERS,
} from "@/lib/demo-data";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const demoSearchSchema = z.object({
  role: z.enum(["student", "exam", "teacher", "admin"]).optional(),
});

export const Route = createFileRoute("/demo")({
  validateSearch: (s) => demoSearchSchema.parse(s),
  head: () => ({
    meta: [
      { title: "Interactive Platform Demo — ProctoAI" },
      {
        name: "description",
        content:
          "Explore ProctoAI's Student Portal, Online Exam Room, Teacher Live Monitoring Cockpit, and Admin Control Tower.",
      },
      { property: "og:title", content: "Interactive Platform Demo — ProctoAI" },
      { property: "og:description", content: "Interactive walkthrough of all ProctoAI portals." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DemoPage,
});

function DemoPage() {
  const search = Route.useSearch();
  const [tab, setTab] = useState<"student" | "exam" | "teacher" | "admin">(
    search.role ?? "student",
  );
  const [qIdx, setQIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({ q1: 1 });
  const [marked, setMarked] = useState<Record<string, boolean>>({ q2: true });
  const [submittedDemo, setSubmittedDemo] = useState(false);
  const [selectedSession, setSelectedSession] = useState<
    (typeof DEMO_LIVE_SESSIONS)[number] | null
  >(null);
  const [reviewNote, setReviewNote] = useState("");

  const q = DEMO_SAMPLE_QUESTIONS[qIdx] ?? DEMO_SAMPLE_QUESTIONS[0]!;

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-card/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link to="/">
              <ProctoLogo subtitle="Interactive Preview" size="sm" />
            </Link>
            <span className="hidden rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-primary sm:inline-block">
              Sample Preview Mode
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-muted p-1">
            {[
              { id: "student" as const, label: "Student Portal", icon: GraduationCap },
              { id: "exam" as const, label: "Exam Room", icon: Clock },
              { id: "teacher" as const, label: "Teacher Cockpit", icon: Eye },
              { id: "admin" as const, label: "Admin Console", icon: ShieldCheck },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                  tab === item.id
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <item.icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to="/">
                <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
                Home
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link to="/login">Sign In Live</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {tab === "student" && (
          <div className="space-y-6">
            <div className="procto-hero-banner rounded-2xl p-6 shadow-md">
              <div className="text-xs font-semibold tracking-wider uppercase opacity-85">
                {DEMO_USERS.student.code} • {DEMO_USERS.student.department} •{" "}
                {DEMO_USERS.student.semester}
              </div>
              <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Welcome back, Alex!</h1>
              <p className="mt-1 text-sm opacity-90">Here is your examination overview.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "Available Exams", val: "04" },
                { label: "Upcoming Exams", val: "03" },
                { label: "Completed Exams", val: "12" },
                { label: "Average Score", val: "84%" },
              ].map((s) => (
                <div key={s.label} className="procto-card p-5">
                  <div className="text-xs font-medium text-muted-foreground">{s.label}</div>
                  <div className="mt-2 text-3xl font-bold text-foreground tnum">{s.val}</div>
                </div>
              ))}
            </div>
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="procto-card p-5 lg:col-span-7">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-base font-semibold">Upcoming Examinations</h2>
                  <Button size="sm" variant="outline" onClick={() => setTab("exam")}>
                    Try Exam Room
                  </Button>
                </div>
                <div className="space-y-3">
                  {DEMO_EXAMS.slice(0, 3).map((ex) => (
                    <div
                      key={ex.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-4"
                    >
                      <div>
                        <div className="font-semibold text-foreground">{ex.title}</div>
                        <div className="text-xs text-muted-foreground">
                          {ex.code} • {ex.date} at {ex.time} • {ex.duration} mins
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusPill status={ex.status} />
                        {ex.status === "Available" && (
                          <Button size="sm" onClick={() => setTab("exam")}>
                            Start Exam
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="procto-card p-5 lg:col-span-5">
                <h2 className="mb-4 text-base font-semibold">Performance Overview</h2>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={DEMO_PERFORMANCE}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="subject" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar
                        dataKey="student"
                        name="Alex Johnson"
                        fill="var(--color-primary)"
                        radius={[6, 6, 0, 0]}
                      />
                      <Bar
                        dataKey="cohort"
                        name="Class Avg"
                        fill="var(--color-border)"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "exam" &&
          (submittedDemo ? (
            <div className="procto-card mx-auto max-w-xl p-8 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-success" />
              <h1 className="mt-4 text-2xl font-bold">Examination Submitted Successfully</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Database Management Systems (CS-401) • Answered {Object.keys(answers).length} of{" "}
                {DEMO_SAMPLE_QUESTIONS.length} questions.
              </p>
              <div className="mt-6 flex justify-center gap-3">
                <Button
                  onClick={() => {
                    setSubmittedDemo(false);
                    setTab("student");
                  }}
                >
                  Return to Dashboard
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="procto-card p-6 lg:col-span-8">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
                  <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-primary">
                    Question {qIdx + 1} of {DEMO_SAMPLE_QUESTIONS.length}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground">
                    {q.topic} • {q.marks} Marks
                  </span>
                </div>
                <h2 className="mt-5 text-lg leading-relaxed font-semibold text-foreground">
                  {q.text}
                </h2>
                <div className="mt-5 space-y-3">
                  {q.options.map((opt, idx) => {
                    const picked = answers[q.id] === idx;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: idx }))}
                        className={cn(
                          "flex w-full items-start gap-3 rounded-xl border p-4 text-left text-sm transition-all",
                          picked
                            ? "border-primary bg-brand-soft font-medium text-foreground"
                            : "border-border bg-background hover:bg-accent/50",
                        )}
                      >
                        <span
                          className={cn(
                            "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs font-bold",
                            picked
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-muted-foreground/40",
                          )}
                        >
                          {String.fromCharCode(65 + idx)}
                        </span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      disabled={qIdx === 0}
                      onClick={() => setQIdx((i) => Math.max(0, i - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      disabled={qIdx === DEMO_SAMPLE_QUESTIONS.length - 1}
                      onClick={() =>
                        setQIdx((i) => Math.min(DEMO_SAMPLE_QUESTIONS.length - 1, i + 1))
                      }
                    >
                      Next
                    </Button>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      onClick={() => setMarked((m) => ({ ...m, [q.id]: !m[q.id] }))}
                    >
                      <Bookmark className="mr-1.5 h-4 w-4 text-warning" />
                      {marked[q.id] ? "Unmark Review" : "Mark for Review"}
                    </Button>
                    <Button onClick={() => setSubmittedDemo(true)}>Submit Exam</Button>
                  </div>
                </div>
              </div>
              <div className="space-y-4 lg:col-span-4">
                <div className="procto-card p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-muted-foreground">
                      REMAINING TIME
                    </span>
                    <StatusPill status="Connected" />
                  </div>
                  <div className="mt-2 text-3xl font-bold text-primary tnum">01:24:15</div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Server-synced countdown • Auto-save active
                  </p>
                </div>
                <div className="procto-card p-5">
                  <div className="text-sm font-semibold">Question Palette</div>
                  <div className="mt-3 grid grid-cols-4 gap-2">
                    {DEMO_SAMPLE_QUESTIONS.map((item, i) => {
                      const isCur = i === qIdx;
                      const isAns = answers[item.id] !== undefined;
                      const isMk = Boolean(marked[item.id]);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setQIdx(i)}
                          className={cn(
                            "h-10 rounded-lg border text-sm font-semibold tnum",
                            isCur
                              ? "border-primary bg-primary text-primary-foreground"
                              : isMk
                                ? "border-warning bg-warning-soft text-warning-foreground"
                                : isAns
                                  ? "border-success bg-success-soft text-success"
                                  : "border-border bg-muted text-muted-foreground",
                          )}
                        >
                          {i + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          ))}

        {tab === "teacher" && (
          <div className="space-y-5">
            <HumanReviewNotice />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "Active Sessions", val: "24" },
                { label: "Students Online", val: "248" },
                { label: "Pending Alerts", val: "06" },
                { label: "Completed Sessions", val: "42" },
              ].map((k) => (
                <div key={k.label} className="procto-card p-5">
                  <div className="text-xs text-muted-foreground">{k.label}</div>
                  <div className="mt-2 text-3xl font-bold tnum">{k.val}</div>
                </div>
              ))}
            </div>
            <div className="procto-card overflow-x-auto p-5">
              <h2 className="mb-4 text-base font-semibold">
                Live Monitoring Sessions — {DEMO_USERS.teacher.name}
              </h2>
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-border text-xs text-muted-foreground uppercase">
                  <tr>
                    <th className="py-2.5">Student</th>
                    <th className="py-2.5">Examination</th>
                    <th className="py-2.5">Device Status</th>
                    <th className="py-2.5">Alert Indicator</th>
                    <th className="py-2.5">Risk</th>
                    <th className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {DEMO_LIVE_SESSIONS.map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 font-medium">
                        {s.name}
                        <div className="text-xs text-muted-foreground">{s.code}</div>
                      </td>
                      <td className="py-3 text-muted-foreground">{s.exam}</td>
                      <td className="py-3">
                        <TelemetryMini camera={s.camera} internet={s.internet} />
                      </td>
                      <td className="py-3 text-xs font-medium">{s.alert}</td>
                      <td className="py-3">
                        <RiskBadge level={s.severity} score={s.risk} />
                      </td>
                      <td className="py-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelectedSession(s);
                            setReviewNote("");
                          }}
                        >
                          Review Alert
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "admin" && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {[
                { label: "Total Students", val: "1,250", icon: Users },
                { label: "Total Teachers", val: "85", icon: GraduationCap },
                { label: "Total Exams", val: "156", icon: BarChart3 },
                { label: "Active Exams", val: "12", icon: Eye },
                { label: "Completed Exams", val: "144", icon: ShieldCheck },
              ].map((s) => (
                <div key={s.label} className="procto-card p-5">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{s.label}</span>
                    <s.icon className="h-4 w-4 text-primary" />
                  </div>
                  <div className="mt-2 text-2xl font-bold tnum">{s.val}</div>
                </div>
              ))}
            </div>
            <div className="procto-card p-6">
              <h2 className="text-base font-semibold">Admin Tools Ready</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Sign in with an Admin account to add students and teachers, create courses, view
                overall results, adjust risk settings, and read activity logs.
              </p>
              <Button asChild className="mt-4">
                <Link to="/login" search={{ role: "admin" }}>
                  Open Admin Login
                </Link>
              </Button>
            </div>
          </div>
        )}
      </main>

      <Dialog open={Boolean(selectedSession)} onOpenChange={(o) => !o && setSelectedSession(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Review Proctoring Alert — {selectedSession?.name}</DialogTitle>
          </DialogHeader>
          {selectedSession && (
            <div className="space-y-4 text-sm">
              <HumanReviewNotice compact />
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-background p-3.5 text-xs">
                <div>
                  <span className="text-muted-foreground">Student ID:</span>{" "}
                  <span className="font-semibold">{selectedSession.code}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Event:</span>{" "}
                  <span className="font-semibold">{selectedSession.alert}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Exam:</span>{" "}
                  <span className="font-semibold">{selectedSession.exam}</span>
                </div>
                <div>
                  <RiskBadge level={selectedSession.severity} score={selectedSession.risk} />
                </div>
              </div>
              <Textarea
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Add human reviewer assessment notes..."
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setSelectedSession(null)}>
                  Dismiss
                </Button>
                <Button
                  onClick={() => {
                    toast.success("Demo alert marked as reviewed");
                    setSelectedSession(null);
                  }}
                >
                  Mark as Reviewed
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
