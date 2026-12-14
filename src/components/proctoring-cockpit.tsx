import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Eye,
  ImageIcon,
  Lock,
  ShieldCheck,
  Users,
} from "lucide-react";
import { format } from "date-fns";
import {
  HumanReviewNotice,
  RiskBadge,
  StatusPill,
  TelemetryMini,
} from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { formatEventLabel, getDisplayAttemptStatus } from "@/lib/proctoai-domain";
import { getAuthorizedEvidenceUrl } from "@/lib/proctoring.functions";
import { toast } from "sonner";

interface CockpitProps {
  mode: "live" | "alerts";
  isAdmin?: boolean;
  exams: Array<{ id: string; title: string }>;
  attempts: Array<{
    id: string;
    exam_id: string;
    status: string;
    is_flagged: boolean;
    risk_score: number;
    risk_level: string;
    ai_fallback: boolean;
    legal_hold: boolean;
    started_at: string | null;
    submitted_at: string | null;
    student: { id: string; full_name: string; email: string; user_code: string | null } | null;
  }>;
  events: Array<{
    id: string;
    attempt_id: string;
    event_type: string;
    source: string;
    severity: string;
    event_time: string;
    review_status: string;
    reviewer_notes: string | null;
    metadata?: Record<string, unknown> | null;
  }>;
  evidence: Array<{
    id: string;
    event_id: string;
    attempt_id: string;
    captured_at: string;
    legal_hold: boolean;
  }>;
  decisions: Array<{
    attempt_id: string;
    decision: string;
    notes: string | null;
    decided_at: string;
  }>;
  aiPredictions: Array<{
    event_id: string;
    prediction_label: string;
    confidence: number;
    risk_score: number;
  }>;
}

export function ProctoringCockpit({
  mode,
  isAdmin = false,
  exams,
  attempts,
  events,
  evidence,
  decisions,
  aiPredictions,
}: CockpitProps) {
  const queryClient = useQueryClient();
  const fetchSignedEvidence = useServerFn(getAuthorizedEvidenceUrl);
  const [search, setSearch] = useState("");
  const [riskFilter, setRiskFilter] = useState("all");
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [evidencePreview, setEvidencePreview] = useState<{
    url: string;
    eventLabel: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const examMap = new Map(exams.map((e) => [e.id, e.title]));
  const decisionMap = new Map(decisions.map((d) => [d.attempt_id, d]));
  const aiMap = new Map(aiPredictions.map((p) => [p.event_id, p]));

  const activeSessions = attempts.filter(
    (a) => (a.status === "InProgress" || a.status === "Flagged") && !a.submitted_at,
  );
  const completedSessions = attempts.filter(
    (a) =>
      a.status !== "NotStarted" &&
      (Boolean(a.submitted_at) || !["InProgress", "Flagged"].includes(a.status)),
  );
  const pendingAlerts = events.filter((e) => e.review_status === "pending");

  const filteredAttempts = attempts.filter((a) => {
    if (
      mode === "alerts" &&
      !a.is_flagged &&
      !events.some((e) => e.attempt_id === a.id && e.review_status === "pending")
    ) {
      return false;
    }
    if (riskFilter !== "all" && a.risk_level !== riskFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const name = a.student?.full_name.toLowerCase() ?? "";
      const code = a.student?.user_code?.toLowerCase() ?? "";
      const exam = (examMap.get(a.exam_id) ?? "").toLowerCase();
      return name.includes(q) || code.includes(q) || exam.includes(q);
    }
    return true;
  });

  const selectedAttempt = attempts.find((a) => a.id === selectedAttemptId) ?? null;
  const timeline = events
    .filter((e) => e.attempt_id === selectedAttemptId)
    .sort((a, b) => new Date(a.event_time).getTime() - new Date(b.event_time).getTime());
  const selectedDecision = selectedAttemptId ? decisionMap.get(selectedAttemptId) : undefined;

  async function handleEventStatus(eventId: string, status: "reviewed" | "dismissed") {
    setBusy(true);
    try {
      await apiClient.post(`/api/staff/events/${eventId}/review`, {
        status,
        notes: notes.trim() || "Checked by teacher",
      });
      toast.success(status === "dismissed" ? "Alert dismissed." : "Alert marked as checked.");
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not update alert status."));
    } finally {
      setBusy(false);
    }
  }

  async function handleAttemptDecision(decision: "cleared" | "flagged_confirmed") {
    if (!selectedAttempt) return;
    if (notes.trim().length < 3) {
      toast.error("Please enter a short review note before saving your decision.");
      return;
    }
    setBusy(true);
    try {
      await apiClient.post(`/api/staff/attempts/${selectedAttempt.id}/review`, {
        decision,
        notes: notes.trim(),
      });
      toast.success(
        decision === "cleared"
          ? "Exam cleared and ready to publish."
          : "Warning confirmed for this exam.",
      );
      setNotes("");
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not save review decision."));
    } finally {
      setBusy(false);
    }
  }

  async function handleLegalHold(attemptId: string, hold: boolean) {
    try {
      await apiClient.post(`/api/admin/attempts/${attemptId}/legal-hold`, { hold });
      toast.success(hold ? "Photos locked so they will stay saved." : "Photo lock removed.");
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not update photo hold."));
    }
  }

  async function viewEvidence(evidenceId: string, eventLabel: string) {
    try {
      const res = await fetchSignedEvidence({ data: { evidenceId } });
      setEvidencePreview({ url: res.signedUrl, eventLabel });
    } catch (e) {
      toast.error(formatFriendlyError(e, "Could not load this snapshot photo."));
    }
  }

  return (
    <div className="space-y-6">
      <HumanReviewNotice />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "In Exam Now", value: activeSessions.length, icon: Activity },
          { label: "Total Attempts", value: attempts.length, icon: Users },
          { label: "Unchecked Alerts", value: pendingAlerts.length, icon: AlertTriangle },
          { label: "Finished Exams", value: completedSessions.length, icon: CheckCircle2 },
        ].map((k) => (
          <div key={k.label} className="procto-card p-5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{k.label}</span>
              <k.icon className="h-4 w-4 text-primary" />
            </div>
            <div className="mt-2 text-3xl font-bold tnum">{k.value}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search student, ID, or exam..."
          className="max-w-sm"
        />
        <Select value={riskFilter} onValueChange={setRiskFilter}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="All Risk Levels" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Risk Levels</SelectItem>
            <SelectItem value="high">High Risk (60+)</SelectItem>
            <SelectItem value="medium">Medium Risk (30–59)</SelectItem>
            <SelectItem value="low">Low Risk (0–29)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Student</th>
              <th className="px-5 py-3">Exam</th>
              <th className="px-5 py-3">Camera & Internet</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3">Risk Score</th>
              <th className="px-5 py-3">Alerts</th>
              <th className="px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filteredAttempts.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-muted-foreground">
                  No matching exam sessions or alerts found.
                </td>
              </tr>
            ) : (
              filteredAttempts.map((a) => {
                const attEvents = events.filter((e) => e.attempt_id === a.id);
                const pendingCount = attEvents.filter((e) => e.review_status === "pending").length;
                const camLost = attEvents.some(
                  (e) => e.event_type === "CAMERA_LOST" || e.event_type === "CAMERA_DENIED",
                );
                const displayStatus = getDisplayAttemptStatus(a.status, {
                  submittedAt: a.submitted_at,
                  isPublished: a.status === "Published",
                  forStudent: false,
                });
                return (
                  <tr key={a.id}>
                    <td className="px-5 py-3.5 font-semibold">
                      {a.student?.full_name ?? "Student"}
                      <div className="text-xs font-normal text-muted-foreground">
                        {a.student?.user_code ?? a.student?.email}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {examMap.get(a.exam_id) ?? "Exam"}
                    </td>
                    <td className="px-5 py-3.5">
                      <TelemetryMini
                        camera={camLost ? "Camera Issue" : "Active"}
                        internet="Connected"
                      />
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusPill status={displayStatus} />
                    </td>
                    <td className="px-5 py-3.5">
                      <RiskBadge level={a.risk_level} score={a.risk_score} />
                    </td>
                    <td className="px-5 py-3.5 text-xs tnum">
                      {pendingCount} unchecked / {attEvents.length} total
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedAttemptId(a.id);
                          setNotes("");
                        }}
                      >
                        <Eye className="mr-1.5 h-3.5 w-3.5" />
                        Check Activity
                      </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Session Activity Timeline & Review Decision Modal */}
      <Dialog
        open={Boolean(selectedAttempt)}
        onOpenChange={(o) => !o && setSelectedAttemptId(null)}
      >
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Activity & Review — {selectedAttempt?.student?.full_name}</DialogTitle>
          </DialogHeader>
          {selectedAttempt && (
            <div className="space-y-5 text-sm">
              <HumanReviewNotice compact />
              <div className="grid gap-3 rounded-xl bg-background p-4 text-xs sm:grid-cols-4">
                <div>
                  <div className="text-muted-foreground">Exam</div>
                  <div className="font-semibold">{examMap.get(selectedAttempt.exam_id)}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Status</div>
                  <div className="mt-0.5">
                    <StatusPill
                      status={getDisplayAttemptStatus(selectedAttempt.status, {
                        submittedAt: selectedAttempt.submitted_at,
                        isPublished: selectedAttempt.status === "Published",
                        forStudent: false,
                      })}
                    />
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">Risk Score</div>
                  <div className="mt-0.5">
                    <RiskBadge
                      level={selectedAttempt.risk_level}
                      score={selectedAttempt.risk_score}
                    />
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">Monitoring Mode</div>
                  <div className="font-semibold">
                    {selectedAttempt.ai_fallback
                      ? "Browser Activity Only"
                      : "Camera + Browser Activity"}
                  </div>
                </div>
              </div>

              {isAdmin && (
                <div className="flex items-center justify-between rounded-xl border border-border bg-background px-4 py-3 text-xs">
                  <span className="flex items-center gap-2 font-medium">
                    <Lock className="h-4 w-4 text-primary" />
                    Keep Photos Longer:{" "}
                    {selectedAttempt.legal_hold ? "Locked (Kept past 30 days)" : "Standard 30 days"}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void handleLegalHold(selectedAttempt.id, !selectedAttempt.legal_hold)
                    }
                  >
                    {selectedAttempt.legal_hold ? "Remove Lock" : "Lock Photos"}
                  </Button>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  Activity Timeline
                </div>
                {timeline.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                    No alerts recorded for this exam session.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {timeline.map((ev) => {
                      const evEvidence = evidence.find((x) => x.event_id === ev.id);
                      const pred = aiMap.get(ev.id);
                      const meta =
                        ev.metadata &&
                        typeof ev.metadata === "object" &&
                        !Array.isArray(ev.metadata)
                          ? ev.metadata
                          : null;
                      const isHeadMove = meta?.["reason"] === "head_movement";
                      const yaw =
                        typeof meta?.["head_yaw_deviation"] === "number"
                          ? meta["head_yaw_deviation"]
                          : null;
                      const eventTitle = isHeadMove
                        ? `Head / Neck Movement${yaw !== null ? ` (~${Math.round(yaw)}°)` : ""}`
                        : formatEventLabel(ev.event_type);
                      return (
                        <div
                          key={ev.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-xs"
                        >
                          <div className="space-y-0.5">
                            <div className="font-semibold text-foreground">{eventTitle}</div>
                            <div className="text-muted-foreground tnum">
                              {format(new Date(ev.event_time), "MMM d, h:mm:ss a")} • Source:{" "}
                              {ev.source}
                              {pred &&
                                ` • AI Check: ${pred.prediction_label} (${Math.round(Number(pred.confidence) * 100)}%, score ${pred.risk_score})`}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {evEvidence && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => void viewEvidence(evEvidence.id, eventTitle)}
                              >
                                <ImageIcon className="mr-1 h-3.5 w-3.5 text-primary" />
                                View Photo
                              </Button>
                            )}
                            {ev.review_status === "pending" ? (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => void handleEventStatus(ev.id, "dismissed")}
                                >
                                  Ignore
                                </Button>
                                <Button
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => void handleEventStatus(ev.id, "reviewed")}
                                >
                                  Mark Checked
                                </Button>
                              </>
                            ) : (
                              <StatusPill status={ev.review_status} />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-3 rounded-xl border border-border bg-card p-4">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  Final Review Decision
                </div>
                {selectedDecision ? (
                  <div className="rounded-lg bg-background p-3 text-xs">
                    Saved decision: <StatusPill status={selectedDecision.decision} /> —{" "}
                    {selectedDecision.notes}
                  </div>
                ) : selectedAttempt.status === "Graded" ? (
                  <>
                    <Textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Write a short note explaining your decision..."
                    />
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleAttemptDecision("cleared")}
                      >
                        Clear Attempt (Allow Result)
                      </Button>
                      <Button
                        variant="destructive"
                        disabled={busy}
                        onClick={() => void handleAttemptDecision("flagged_confirmed")}
                      >
                        Confirm Flag (Student Can Appeal)
                      </Button>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    You can save a final review decision after this exam is graded.
                  </p>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Snapshot Photo Viewer */}
      <Dialog open={Boolean(evidencePreview)} onOpenChange={(o) => !o && setEvidencePreview(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Saved Snapshot — {evidencePreview?.eventLabel}</DialogTitle>
          </DialogHeader>
          {evidencePreview && (
            <div className="space-y-2">
              <img
                src={evidencePreview.url}
                alt="Exam monitoring snapshot"
                className="w-full rounded-xl border border-border"
              />
              <p className="text-[11px] text-muted-foreground">
                Viewing this photo is recorded in the system audit logs.
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
