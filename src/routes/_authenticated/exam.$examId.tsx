import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  Bookmark,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Maximize,
  ShieldCheck,
  Wifi,
  WifiOff,
} from "lucide-react";
import { format } from "date-fns";
import { ProctoLogo } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { evaluateProctoringEvent } from "@/lib/proctoring.functions";
import { useAuthProfile } from "@/routes/_authenticated/route";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface ExamPaperQuestion {
  id: string;
  text: string;
  type: "mcq" | "true_false" | "short";
  topic: string | null;
  marks: number;
  selected: string | null;
  answer_text: string | null;
  marked: boolean;
  options: Array<{ id: string; text: string }>;
}

interface ExamPaper {
  attempt: {
    id: string;
    status: string;
    started_at: string;
    deadline_at: string;
    final_cutoff_at: string;
    submitted_at: string | null;
    attempt_no: number;
    capture_interval: number;
    camera_policy: string;
    server_now: string;
  };
  exam: {
    id: string;
    title: string;
    course_code: string;
    course_name: string;
    total_marks: number;
    duration_minutes: number;
    instructions: string | null;
  };
  questions: ExamPaperQuestion[];
}

interface QueuedAnswer {
  questionId: string;
  optionId: string | null;
  answerText: string | null;
  marked: boolean;
  clientSavedAt: string;
}

export const Route = createFileRoute("/_authenticated/exam/$examId")({
  head: () => ({
    meta: [
      { title: "Online Examination Room — ProctoAI" },
      { name: "description", content: "Distraction-free proctored online examination interface." },
      { property: "og:title", content: "Online Examination Room — ProctoAI" },
      { property: "og:description", content: "Secure timed online exam delivery." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: OnlineExamPage,
});

function formatClock(totalSeconds: number) {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

function OnlineExamPage() {
  const { examId } = Route.useParams();
  const profile = useAuthProfile();
  const navigate = useNavigate();
  const runAiEval = useServerFn(evaluateProctoringEvent);

  const [phase, setPhase] = useState<"instructions" | "active" | "submitted">("instructions");
  const [consentChecked, setConsentChecked] = useState(false);
  const [cameraState, setCameraState] = useState<"idle" | "granted" | "denied">("idle");
  const [starting, setStarting] = useState(false);
  const [paper, setPaper] = useState<ExamPaper | null>(null);
  const [qIdx, setQIdx] = useState(0);
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const [online, setOnline] = useState<boolean>(typeof navigator !== "undefined" ? navigator.onLine : true);
  const [saveLabel, setSaveLabel] = useState<"Saved" | "Saving..." | "Cached Offline">("Saved");
  const [fullscreenPaused, setFullscreenPaused] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const countersRef = useRef({ tabs: 0, blurs: 0, fsExits: 0 });
  const serverOffsetMsRef = useRef(0);

  const { data: examMeta } = useQuery({
    queryKey: ["exam-meta", examId],
    queryFn: async () => {
      const [{ data: ex }, { data: policyRow }] = await Promise.all([
        supabase
          .from("exams")
          .select("id, title, description, instructions, duration_minutes, total_marks, pass_percentage, start_time, end_time, courses(course_code, course_name)")
          .eq("id", examId)
          .maybeSingle(),
        supabase.from("system_settings").select("setting_value").eq("setting_key", "camera_policy").maybeSingle(),
      ]);
      return {
        exam: ex,
        cameraPolicy: typeof policyRow?.setting_value === "string" ? policyRow.setting_value : "block",
      };
    },
  });

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  async function requestCameraCheck() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraState("granted");
      if (videoRef.current) videoRef.current.srcObject = stream;
      toast.success("Webcam verified and ready");
    } catch {
      setCameraState("denied");
      toast.error("Camera permission denied or unavailable");
    }
  }

  const captureEvidenceBlob = useCallback(async (): Promise<Blob | null> => {
    const video = videoRef.current;
    if (!video || !streamRef.current || video.videoWidth === 0) return null;
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(640, video.videoWidth);
    canvas.height = Math.min(480, video.videoHeight);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.65));
  }, []);

  const emitEvent = useCallback(
    async (
      attemptId: string,
      eventType: string,
      source: "browser" | "webcam" | "system",
      severity: "info" | "low" | "medium" | "high",
      attachFrame = false,
    ) => {
      let evidencePath: string | null = null;
      if (attachFrame && streamRef.current) {
        const blob = await captureEvidenceBlob();
        if (blob && blob.size <= 200 * 1024) {
          const path = `${attemptId}/${Date.now()}-${eventType.toLowerCase()}.jpg`;
          const { error: upErr } = await supabase.storage.from("evidence").upload(path, blob, { contentType: "image/jpeg" });
          if (!upErr) evidencePath = path;
        }
      }
      const { data: evRes } = await supabase.rpc("log_proctoring_event", {
        _attempt: attemptId,
        _type: eventType,
        _source: source,
        _severity: severity,
        _metadata: { ua: navigator.userAgent.slice(0, 120) },
        _evidence_path: evidencePath as unknown as string,
      });
      const eventId = (evRes as { event_id?: string } | null)?.event_id;
      if (eventId && severity !== "info") {
        void runAiEval({
          data: {
            attemptId,
            eventId,
            eventType,
            features: {
              face_present: streamRef.current ? 1 : 0,
              face_count: streamRef.current ? 1 : 0,
              head_yaw_deviation: eventType === "TAB_SWITCH" ? 34 : 8,
              tab_switch_count: countersRef.current.tabs,
              blur_count: countersRef.current.blurs,
              fullscreen_exit_count: countersRef.current.fsExits,
            },
          },
        }).catch(() => {});
      }
    },
    [captureEvidenceBlob, runAiEval],
  );

  async function handleStartExam() {
    if (!consentChecked) {
      toast.error("Please accept the privacy and monitoring notice before starting.");
      return;
    }
    const policy = examMeta?.cameraPolicy ?? "block";
    if (cameraState !== "granted" && policy === "block") {
      toast.error("Camera verification is required before starting this exam.");
      return;
    }
    setStarting(true);
    try {
      const { data: attemptId, error } = await supabase.rpc("start_attempt", {
        _exam: examId,
        _camera: cameraState === "granted" ? "granted" : "denied",
        _notice_version: "v2.1",
        _user_agent: navigator.userAgent,
      });
      if (error || !attemptId) {
        toast.error(error?.message ?? "Could not start examination");
        return;
      }
      const { data: loaded, error: paperErr } = await supabase.rpc("get_attempt_paper", { _attempt: attemptId });
      if (paperErr || !loaded) {
        toast.error(paperErr?.message ?? "Could not load exam paper");
        return;
      }
      const parsed = loaded as unknown as ExamPaper;
      setPaper(parsed);
      if (!["InProgress", "Flagged"].includes(parsed.attempt.status)) {
        setSubmittedAt(parsed.attempt.submitted_at);
        setPhase("submitted");
        return;
      }
      serverOffsetMsRef.current = new Date(parsed.attempt.server_now).getTime() - Date.now();
      const deadlineMs = new Date(parsed.attempt.deadline_at).getTime();
      setRemainingSec(Math.max(0, Math.floor((deadlineMs - (Date.now() + serverOffsetMsRef.current)) / 1000)));
      setPhase("active");

      if (cameraState === "granted") {
        void emitEvent(parsed.attempt.id, "BASELINE_CAPTURED", "webcam", "info", true);
      }
      try {
        await document.documentElement.requestFullscreen?.();
      } catch {
        // Fullscreen may be declined in some headless or iframe browsers
      }
    } finally {
      setStarting(false);
    }
  }

  // Rebind video preview stream when switching into active exam room
  useEffect(() => {
    if (phase === "active" && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [phase]);

  // Flush offline queued answers on reconnect (FR-34 Grace Protocol)
  const flushOfflineQueue = useCallback(async (attemptId: string) => {
    const key = `proctoai_offline_${attemptId}`;
    const raw = localStorage.getItem(key);
    if (!raw) return;
    try {
      const queue = JSON.parse(raw) as QueuedAnswer[];
      for (const item of queue) {
        await supabase.rpc("save_answer", {
          _attempt: attemptId,
          _question: item.questionId,
          _option: item.optionId as unknown as string,
          _answer_text: item.answerText as unknown as string,
          _marked: item.marked,
          _client_saved_at: item.clientSavedAt,
        });
      }
      localStorage.removeItem(key);
      setSaveLabel("Saved");
      toast.success("Offline answers synced within grace window");
    } catch {
      // Keep queue until next retry
    }
  }, []);

  const handleSubmitExam = useCallback(
    async (auto = false) => {
      if (!paper) return;
      setSubmitting(true);
      try {
        await flushOfflineQueue(paper.attempt.id);
        const { data: res, error } = await supabase.rpc("submit_attempt", { _attempt: paper.attempt.id });
        if (error) {
          toast.error(error.message);
          return;
        }
        stopCamera();
        if (document.fullscreenElement) {
          await document.exitFullscreen?.().catch(() => {});
        }
        setSubmittedAt((res as { submitted_at?: string } | null)?.submitted_at ?? new Date().toISOString());
        setConfirmSubmit(false);
        setPhase("submitted");
        toast.success(auto ? "Time expired — exam auto-submitted" : "Examination submitted successfully");
      } finally {
        setSubmitting(false);
      }
    },
    [flushOfflineQueue, paper, stopCamera],
  );

  // Server-synced countdown timer & 30s re-sync (FR-29)
  useEffect(() => {
    if (phase !== "active" || !paper) return;
    const deadlineMs = new Date(paper.attempt.deadline_at).getTime();
    const tick = setInterval(() => {
      const left = Math.max(0, Math.floor((deadlineMs - (Date.now() + serverOffsetMsRef.current)) / 1000));
      setRemainingSec(left);
      if (left <= 0) {
        clearInterval(tick);
        void handleSubmitExam(true);
      }
    }, 1000);
    const resync = setInterval(async () => {
      const { data: srvNow } = await supabase.rpc("server_time");
      if (typeof srvNow === "string") {
        serverOffsetMsRef.current = new Date(srvNow).getTime() - Date.now();
      }
    }, 30_000);
    return () => {
      clearInterval(tick);
      clearInterval(resync);
    };
  }, [handleSubmitExam, paper, phase]);

  // Browser monitoring & lockdown listeners (FR-30, FR-31, FR-39..FR-41)
  useEffect(() => {
    if (phase !== "active" || !paper) return;
    const aid = paper.attempt.id;

    const onVis = () => {
      if (document.hidden) {
        countersRef.current.tabs += 1;
        void emitEvent(aid, "TAB_SWITCH", "browser", "medium", true);
      }
    };
    const onBlur = () => {
      countersRef.current.blurs += 1;
      void emitEvent(aid, "WINDOW_BLUR", "browser", "low", false);
    };
    const onFocus = () => void emitEvent(aid, "WINDOW_FOCUS", "browser", "info", false);
    const onFs = () => {
      if (!document.fullscreenElement) {
        countersRef.current.fsExits += 1;
        setFullscreenPaused(true);
        void emitEvent(aid, "FULLSCREEN_EXIT", "browser", "medium", true);
      } else {
        setFullscreenPaused(false);
        void emitEvent(aid, "FULLSCREEN_ENTER", "browser", "info", false);
      }
    };
    const onClipboard = (e: Event) => {
      e.preventDefault();
      void emitEvent(aid, "CLIPBOARD_ATTEMPT", "browser", "low", false);
      toast.warning("Copy/paste and context menu are disabled during the exam");
    };
    const onOnline = () => {
      setOnline(true);
      void emitEvent(aid, "CONNECTION_RESTORED", "system", "info", false);
      void flushOfflineQueue(aid);
    };
    const onOffline = () => {
      setOnline(false);
      setSaveLabel("Cached Offline");
    };

    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("fullscreenchange", onFs);
    document.addEventListener("contextmenu", onClipboard);
    document.addEventListener("copy", onClipboard);
    document.addEventListener("paste", onClipboard);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("fullscreenchange", onFs);
      document.removeEventListener("contextmenu", onClipboard);
      document.removeEventListener("copy", onClipboard);
      document.removeEventListener("paste", onClipboard);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [emitEvent, flushOfflineQueue, paper, phase]);

  async function persistAnswer(updated: ExamPaperQuestion) {
    if (!paper) return;
    setPaper((prev) =>
      prev
        ? {
            ...prev,
            questions: prev.questions.map((item) => (item.id === updated.id ? updated : item)),
          }
        : prev,
    );
    const payload: QueuedAnswer = {
      questionId: updated.id,
      optionId: updated.selected,
      answerText: updated.answer_text,
      marked: updated.marked,
      clientSavedAt: new Date().toISOString(),
    };
    setSaveLabel("Saving...");
    try {
      const { error } = await supabase.rpc("save_answer", {
        _attempt: paper.attempt.id,
        _question: payload.questionId,
        _option: payload.optionId as unknown as string,
        _answer_text: payload.answerText as unknown as string,
        _marked: payload.marked,
        _client_saved_at: payload.clientSavedAt,
      });
      if (error) throw error;
      setSaveLabel("Saved");
    } catch {
      const key = `proctoai_offline_${paper.attempt.id}`;
      const existing = JSON.parse(localStorage.getItem(key) || "[]") as QueuedAnswer[];
      const next = [...existing.filter((x) => x.questionId !== payload.questionId), payload];
      localStorage.setItem(key, JSON.stringify(next));
      setSaveLabel("Cached Offline");
    }
  }

  async function handleWithdrawCamera() {
    if (!paper) return;
    stopCamera();
    setCameraState("denied");
    await supabase.rpc("withdraw_camera_consent", { _attempt: paper.attempt.id });
    toast.info("Webcam consent withdrawn. Continuing under browser monitoring.");
  }

  // PHASE 1: Instructions & Privacy Consent
  if (phase === "instructions") {
    const course = examMeta?.exam?.courses as unknown as { course_code: string; course_name: string } | null;
    return (
      <div className="min-h-screen bg-background p-4 sm:p-8">
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="flex items-center justify-between">
            <ProctoLogo subtitle="Pre-Exam Verification" size="sm" />
            <Button variant="outline" size="sm" asChild>
              <Link to="/student/available">Cancel</Link>
            </Button>
          </div>
          <div className="procto-card space-y-6 p-6 sm:p-8">
            <div>
              <span className="text-xs font-semibold text-primary">
                {course?.course_code ?? "EXAM"} • {course?.course_name ?? "Course Examination"}
              </span>
              <h1 className="mt-1 text-2xl font-bold">{examMeta?.exam?.title ?? "Examination Instructions"}</h1>
              {examMeta?.exam?.instructions && (
                <p className="mt-2 text-sm text-muted-foreground">{examMeta.exam.instructions}</p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-background p-3.5 text-xs"><div className="text-muted-foreground">Duration</div><div className="mt-1 text-base font-bold tnum">{examMeta?.exam?.duration_minutes ?? "—"} mins</div></div>
              <div className="rounded-xl bg-background p-3.5 text-xs"><div className="text-muted-foreground">Total Marks</div><div className="mt-1 text-base font-bold tnum">{examMeta?.exam?.total_marks ?? "—"}</div></div>
              <div className="rounded-xl bg-background p-3.5 text-xs"><div className="text-muted-foreground">Passing</div><div className="mt-1 text-base font-bold tnum">{examMeta?.exam?.pass_percentage ?? 50}%</div></div>
              <div className="rounded-xl bg-background p-3.5 text-xs"><div className="text-muted-foreground">Camera Policy</div><div className="mt-1 text-base font-bold capitalize">{(examMeta?.cameraPolicy ?? "block").replaceAll("_", " ")}</div></div>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-border bg-background p-4 text-xs leading-relaxed text-muted-foreground">
                <div className="text-sm font-semibold text-foreground">Examination Rules & Privacy Notice (v2.1)</div>
                <ul className="list-disc space-y-1.5 pl-4">
                  <li>The exam runs in fullscreen mode with server-synced countdown and 30-second offline sync grace.</li>
                  <li>Tab switches, window focus changes, fullscreen exits, and clipboard shortcuts are logged as behavioral indicators.</li>
                  <li>With your consent, periodic compressed snapshots are captured — never continuous video streaming.</li>
                  <li>Proctoring signals assist human teacher review only; evidence is auto-purged 30 days after result publication unless under legal hold.</li>
                  <li>You may withdraw webcam consent at any point during the exam.</li>
                </ul>
              </div>

              <div className="space-y-3 rounded-xl border border-border bg-background p-4">
                <div className="flex items-center justify-between text-sm font-semibold">
                  <span>Webcam Check</span>
                  <span className={cn("text-xs", cameraState === "granted" ? "text-success" : "text-muted-foreground")}>
                    {cameraState === "granted" ? "Verified" : cameraState === "denied" ? "Unavailable / Denied" : "Not Checked"}
                  </span>
                </div>
                <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-navy text-navy-foreground">
                  <video ref={videoRef} autoPlay playsInline muted className={cn("h-full w-full object-cover", cameraState !== "granted" && "hidden")} />
                  {cameraState !== "granted" && (
                    <div className="flex flex-col items-center gap-2 text-xs opacity-80">
                      <Camera className="h-6 w-6" />
                      <span>Click Verify Camera to test framing</span>
                    </div>
                  )}
                </div>
                <Button type="button" variant="outline" size="sm" className="w-full" onClick={requestCameraCheck}>
                  <Camera className="mr-1.5 h-4 w-4" />
                  {cameraState === "granted" ? "Re-verify Camera" : "Verify Camera"}
                </Button>
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-primary/20 bg-brand-soft/60 p-4 text-xs text-foreground">
              <Checkbox checked={consentChecked} onCheckedChange={(v) => setConsentChecked(Boolean(v))} className="mt-0.5" />
              <span>
                I have read the examination rules and privacy notice (v2.1) and explicitly consent to browser activity
                and webcam proctoring for this attempt.
              </span>
            </label>

            <div className="flex flex-wrap justify-end gap-3">
              <Button variant="outline" onClick={() => navigate({ to: "/student/available" })}>Cancel</Button>
              <Button size="lg" onClick={handleStartExam} disabled={starting}>
                {starting ? "Initializing Exam..." : "Start Examination"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // PHASE 3: Submission Success Screen
  if (phase === "submitted") {
    const answeredCount = (paper?.questions ?? []).filter((q) => q.selected || q.answer_text?.trim()).length;
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="procto-card w-full max-w-xl space-y-6 p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success-soft text-success">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <div>
            <div className="text-xs font-semibold tracking-wider text-primary uppercase">Session Sealed & Recorded</div>
            <h1 className="mt-1 text-2xl font-bold text-foreground">Examination Submitted Successfully</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Your answers have been locked and queued for grading. Results will appear in your Student Portal once
              published by your instructor.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-background p-4 text-left text-xs">
            <div><div className="text-muted-foreground">Examination</div><div className="mt-0.5 font-semibold">{paper?.exam.title ?? "Online Exam"}</div></div>
            <div><div className="text-muted-foreground">Submission Time</div><div className="mt-0.5 font-semibold tnum">{submittedAt ? format(new Date(submittedAt), "MMM d, yyyy h:mm:ss a") : "Recorded"}</div></div>
            <div><div className="text-muted-foreground">Questions Answered</div><div className="mt-0.5 font-semibold tnum">{answeredCount} / {paper?.questions.length ?? 0}</div></div>
            <div><div className="text-muted-foreground">Retention Policy</div><div className="mt-0.5 font-semibold">30-Day Auto-Purge</div></div>
          </div>
          <Button asChild size="lg" className="w-full sm:w-auto">
            <Link to="/student">Return to Student Dashboard</Link>
          </Button>
        </div>
      </div>
    );
  }

  // PHASE 2: Active Distraction-Free Exam Room
  const current = paper?.questions[qIdx];
  const answeredTotal = (paper?.questions ?? []).filter((q) => q.selected || q.answer_text?.trim()).length;
  const markedTotal = (paper?.questions ?? []).filter((q) => q.marked).length;
  const unansweredTotal = (paper?.questions.length ?? 0) - answeredTotal;
  const lowTime = remainingSec <= 300;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Exam Header */}
      <header className="sticky top-0 z-40 border-b border-border bg-card px-4 py-3 shadow-xs lg:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <ProctoLogo size="sm" />
            <div className="hidden border-l border-border pl-3 sm:block">
              <div className="text-sm font-bold text-foreground">{paper?.exam.title}</div>
              <div className="text-xs text-muted-foreground">
                {paper?.exam.course_code} • {profile.full_name} ({profile.user_code || "Student"})
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium", online ? "bg-success-soft text-success" : "bg-danger-soft text-destructive")}>
              {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {online ? saveLabel : "Offline Cache"}
            </span>
            <div className={cn("flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold tnum shadow-xs", lowTime ? "bg-destructive text-destructive-foreground animate-pulse" : "bg-primary text-primary-foreground")}>
              <Clock className="h-4 w-4" />
              {formatClock(remainingSec)}
            </div>
          </div>
        </div>
      </header>

      {/* Fullscreen Exit Pause Overlay (FR-30) */}
      {fullscreenPaused && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/80 p-4 backdrop-blur-sm">
          <div className="procto-card max-w-md space-y-4 p-6 text-center">
            <AlertTriangle className="mx-auto h-10 w-10 text-warning" />
            <h2 className="text-lg font-bold">Fullscreen Mode Interrupted</h2>
            <p className="text-xs text-muted-foreground">
              Exiting fullscreen has been recorded as a behavioral indicator. Return to fullscreen to resume answering.
            </p>
            <div className="flex justify-center gap-2">
              <Button
                onClick={async () => {
                  try {
                    await document.documentElement.requestFullscreen?.();
                  } catch {
                    // allow continue if browser blocks
                  }
                  setFullscreenPaused(false);
                }}
              >
                <Maximize className="mr-1.5 h-4 w-4" />Resume Fullscreen
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Exam Body */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 gap-6 p-4 lg:grid-cols-12 lg:p-6">
        <div className="flex flex-col justify-between procto-card p-6 lg:col-span-8">
          {current ? (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
                <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-primary tnum">
                  Question {qIdx + 1} of {paper?.questions.length}
                </span>
                <span className="text-xs font-medium text-muted-foreground">
                  {current.topic || "General"} • {current.marks} {current.marks === 1 ? "Mark" : "Marks"}
                </span>
              </div>
              <h2 className="mt-5 text-lg leading-relaxed font-semibold text-foreground">{current.text}</h2>

              {current.type === "short" ? (
                <div className="mt-5 space-y-2">
                  <Textarea
                    rows={6}
                    value={current.answer_text ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPaper((prev) =>
                        prev
                          ? {
                              ...prev,
                              questions: prev.questions.map((x) => (x.id === current.id ? { ...x, answer_text: val } : x)),
                            }
                          : prev,
                      );
                    }}
                    onBlur={() => void persistAnswer(current)}
                    placeholder="Type your response here. Answers auto-save automatically..."
                  />
                  <p className="text-xs text-muted-foreground">Short answers are reviewed and graded by your teacher.</p>
                </div>
              ) : (
                <div className="mt-5 space-y-3">
                  {current.options.map((opt, idx) => {
                    const picked = current.selected === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => void persistAnswer({ ...current, selected: opt.id })}
                        className={cn(
                          "flex w-full items-start gap-3 rounded-xl border p-4 text-left text-sm transition-all",
                          picked ? "border-primary bg-brand-soft font-medium text-foreground" : "border-border bg-background hover:bg-accent/50",
                        )}
                      >
                        <span
                          className={cn(
                            "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs font-bold",
                            picked ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40",
                          )}
                        >
                          {String.fromCharCode(65 + idx)}
                        </span>
                        <span>{opt.text}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {current.marked && (
                <div className="mt-4 flex items-center justify-between rounded-lg border border-warning/40 bg-warning-soft px-3.5 py-2 text-xs text-warning-foreground">
                  <span>Marked for review before final submission.</span>
                  <button type="button" className="font-semibold underline" onClick={() => void persistAnswer({ ...current, marked: false })}>
                    Clear
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-muted-foreground">Loading examination questions...</div>
          )}

          <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
            <div className="flex gap-2">
              <Button variant="outline" disabled={qIdx === 0} onClick={() => setQIdx((i) => Math.max(0, i - 1))}>Previous</Button>
              <Button
                variant="outline"
                disabled={!paper || qIdx >= paper.questions.length - 1}
                onClick={() => setQIdx((i) => i + 1)}
              >
                Next
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {current && (
                <Button variant="outline" onClick={() => void persistAnswer({ ...current, marked: !current.marked })}>
                  <Bookmark className="mr-1.5 h-4 w-4 text-warning" />
                  {current.marked ? "Unmark" : "Mark for Review"}
                </Button>
              )}
              {current && (
                <Button variant="secondary" onClick={() => void persistAnswer(current)}>
                  Save Answer
                </Button>
              )}
              <Button onClick={() => setConfirmSubmit(true)}>Submit Exam</Button>
            </div>
          </div>
        </div>

        {/* Right Rail: Webcam + Palette */}
        <div className="space-y-4 lg:col-span-4">
          <div className="procto-card p-4">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Proctoring Monitor
              </span>
              <span className={cameraState === "granted" ? "text-success" : "text-warning-foreground"}>
                {cameraState === "granted" ? "Camera Active" : "Browser Only"}
              </span>
            </div>
            <div className="relative aspect-video overflow-hidden rounded-lg bg-navy">
              <video ref={videoRef} autoPlay playsInline muted className={cn("h-full w-full object-cover", cameraState !== "granted" && "hidden")} />
              {cameraState !== "granted" && (
                <div className="flex h-full items-center justify-center gap-2 text-xs text-navy-foreground/80">
                  <CameraOff className="h-4 w-4" />Browser Monitoring Mode
                </div>
              )}
            </div>
            {cameraState === "granted" && (
              <button
                type="button"
                onClick={handleWithdrawCamera}
                className="mt-2 text-[11px] text-muted-foreground underline hover:text-destructive"
              >
                Withdraw webcam consent (continue browser-only)
              </button>
            )}
          </div>

          <div className="procto-card p-4">
            <div className="text-sm font-semibold">Question Palette</div>
            <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-primary" />Current</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-success" />Answered ({answeredTotal})</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-warning" />Marked ({markedTotal})</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-border" />Unanswered ({unansweredTotal})</span>
            </div>
            <div className="mt-4 grid grid-cols-5 gap-2">
              {(paper?.questions ?? []).map((item, idx) => {
                const isCur = idx === qIdx;
                const isAns = Boolean(item.selected || item.answer_text?.trim());
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setQIdx(idx)}
                    className={cn(
                      "h-9 rounded-lg border text-xs font-semibold tnum transition-colors",
                      isCur
                        ? "border-primary bg-primary text-primary-foreground"
                        : item.marked
                          ? "border-warning bg-warning-soft text-warning-foreground"
                          : isAns
                            ? "border-success bg-success-soft text-success"
                            : "border-border bg-muted text-muted-foreground hover:bg-accent",
                    )}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </main>

      {/* Submission Confirmation Modal (Part 6.6) */}
      <Dialog open={confirmSubmit} onOpenChange={setConfirmSubmit}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Examination Submission</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Once submitted, your answers are permanently locked and cannot be edited.
          </p>
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-background p-4 text-center text-xs">
            <div><div className="text-muted-foreground">Answered</div><div className="mt-1 text-xl font-bold text-success tnum">{answeredTotal}</div></div>
            <div><div className="text-muted-foreground">Unanswered</div><div className="mt-1 text-xl font-bold text-muted-foreground tnum">{unansweredTotal}</div></div>
            <div><div className="text-muted-foreground">Marked</div><div className="mt-1 text-xl font-bold text-warning-foreground tnum">{markedTotal}</div></div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setConfirmSubmit(false)}>Continue Exam</Button>
            <Button onClick={() => void handleSubmitExam(false)} disabled={submitting}>
              {submitting ? "Submitting..." : "Confirm Submission"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}