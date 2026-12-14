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
import { ProctoLogo, RiskBadge } from "@/components/proctoai-brand";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { formatFriendlyError } from "@/lib/friendly-errors";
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
    risk_score?: number;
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
  const [online, setOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [saveLabel, setSaveLabel] = useState<"Saved" | "Saving..." | "Cached Offline">("Saved");
  const [fullscreenPaused, setFullscreenPaused] = useState(false);
  const [fullscreenExits, setFullscreenExits] = useState(0);
  const [headMovements, setHeadMovements] = useState(0);
  const [snapshotCount, setSnapshotCount] = useState(0);
  const [liveRiskScore, setLiveRiskScore] = useState(0);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const countersRef = useRef({ tabs: 0, blurs: 0, fsExits: 0, headMovements: 0 });
  const wasFullscreenRef = useRef(false);
  const lastTabSwitchAtRef = useRef(0);
  const serverOffsetMsRef = useRef(0);
  const paperRef = useRef<ExamPaper | null>(null);
  const dirtyShortIdsRef = useRef<Set<string>>(new Set());
  const shortSaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    paperRef.current = paper;
  }, [paper]);

  useEffect(
    () => () => {
      if (shortSaveTimerRef.current !== null) {
        window.clearTimeout(shortSaveTimerRef.current);
      }
    },
    [],
  );

  const { data: examMeta } = useQuery({
    queryKey: ["exam-meta", examId],
    queryFn: async () =>
      apiClient.get<{
        exam: {
          id: string;
          title: string;
          description: string | null;
          instructions: string | null;
          duration_minutes: number;
          total_marks: number;
          pass_percentage: number;
          start_time: string;
          end_time: string;
          courses: { course_code: string; course_name: string };
        };
        cameraPolicy: string;
      }>(`/api/student/exams/${examId}/meta`),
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
    if (!video || !streamRef.current || video.videoWidth === 0 || video.videoHeight === 0)
      return null;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 640 / video.videoWidth);
    canvas.width = Math.max(160, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(120, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const qualities = [0.65, 0.45, 0.3, 0.2];
    for (const q of qualities) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/jpeg", q),
      );
      if (blob && blob.size <= 195 * 1024) return blob;
    }
    return new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.15),
    );
  }, []);

  const blobToDataUrl = useCallback((blob: Blob) => {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () => reject(new Error("Could not encode camera snapshot."));
      reader.readAsDataURL(blob);
    });
  }, []);

  const emitEvent = useCallback(
    async (
      attemptId: string,
      eventType: string,
      source: "browser" | "webcam" | "system",
      severity: "info" | "low" | "medium" | "high",
      attachFrame = false,
      extraMeta?: Record<string, unknown>,
      evalOverrides?: {
        headYawDeviation?: number;
        facePresent?: number;
        faceCount?: number;
        evalEventType?: string;
      },
    ) => {
      try {
        const evRes = await apiClient.post<{
          accepted?: boolean;
          event_id?: string;
          risk_score?: number;
        }>(`/api/student/attempts/${attemptId}/proctoring-event`, {
          eventType,
          source,
          severity,
          metadata: {
            ua: navigator.userAgent.slice(0, 120),
            ...(extraMeta ?? {}),
          },
        });
        if (typeof evRes.risk_score === "number") {
          setLiveRiskScore(evRes.risk_score);
        }

        const eventId = evRes.event_id;
        if (!eventId) return;

        if (attachFrame && streamRef.current) {
          try {
            const blob = await captureEvidenceBlob();
            if (blob && blob.size <= 200 * 1024) {
              const suffix =
                typeof extraMeta?.["reason"] === "string"
                  ? extraMeta["reason"].toLowerCase().replace(/[^a-z0-9_-]/g, "_")
                  : eventType.toLowerCase();
              const dataUrl = await blobToDataUrl(blob);
              if (dataUrl) {
                await apiClient.post("/api/student/evidence/upload", {
                  attemptId,
                  eventId,
                  fileName: `${Date.now()}-${suffix}.jpg`,
                  dataUrl,
                });
                setSnapshotCount((c) => c + 1);
              }
            }
          } catch {
            // Do not interrupt live exam if snapshot upload fails momentarily
          }
        }

        if (severity !== "info") {
          try {
            const aiRes = await runAiEval({
              data: {
                attemptId,
                eventId,
                eventType: evalOverrides?.evalEventType ?? eventType,
                features: {
                  face_present: evalOverrides?.facePresent ?? (streamRef.current ? 1 : 0),
                  face_count: evalOverrides?.faceCount ?? (streamRef.current ? 1 : 0),
                  head_yaw_deviation:
                    evalOverrides?.headYawDeviation ?? (eventType === "TAB_SWITCH" ? 34 : 8),
                  tab_switch_count: countersRef.current.tabs,
                  blur_count: countersRef.current.blurs,
                  fullscreen_exit_count: countersRef.current.fsExits,
                },
              },
            });
            if (typeof aiRes?.attempt_risk_score === "number") {
              setLiveRiskScore(aiRes.attempt_risk_score);
            }
          } catch {
            // Keep risk_score already returned by proctoring-event endpoint
          }
        }
      } catch {
        // Ignore transient network errors during live event logging
      }
    },
    [blobToDataUrl, captureEvidenceBlob, runAiEval],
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

    // Request fullscreen immediately during user click activation
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      }
    } catch {
      // Mandatory fullscreen overlay will prompt Enter if blocked here
    }
    wasFullscreenRef.current = Boolean(document.fullscreenElement);

    setStarting(true);
    try {
      const { attemptId } = await apiClient.post<{ attemptId: string }>(
        `/api/student/exams/${examId}/start`,
        {
          camera: cameraState === "granted" ? "granted" : "denied",
          noticeVersion: "v2.1",
          userAgent: navigator.userAgent,
        },
      );
      const parsed = await apiClient.get<ExamPaper>(`/api/student/attempts/${attemptId}/paper`);
      paperRef.current = parsed;
      setPaper(parsed);
      if (
        !["InProgress", "Flagged"].includes(parsed.attempt.status) ||
        Boolean(parsed.attempt.submitted_at)
      ) {
        if (document.fullscreenElement) await document.exitFullscreen?.().catch(() => {});
        setSubmittedAt(parsed.attempt.submitted_at);
        setPhase("submitted");
        return;
      }

      if (typeof parsed.attempt.risk_score === "number") {
        setLiveRiskScore(parsed.attempt.risk_score);
      }

      serverOffsetMsRef.current = new Date(parsed.attempt.server_now).getTime() - Date.now();
      const deadlineMs = new Date(parsed.attempt.deadline_at).getTime();
      setRemainingSec(
        Math.max(0, Math.floor((deadlineMs - (Date.now() + serverOffsetMsRef.current)) / 1000)),
      );
      setPhase("active");

      const inFs = Boolean(document.fullscreenElement);
      wasFullscreenRef.current = inFs;
      setFullscreenPaused(!inFs);

      if (cameraState === "granted") {
        void emitEvent(parsed.attempt.id, "BASELINE_CAPTURED", "webcam", "info", true);
      }
      if (inFs) {
        void emitEvent(parsed.attempt.id, "FULLSCREEN_ENTER", "browser", "info", false);
      }
    } catch (err) {
      if (document.fullscreenElement) await document.exitFullscreen?.().catch(() => {});
      toast.error(formatFriendlyError(err, "Could not start the exam. Please try again."));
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
        await apiClient.post(`/api/student/attempts/${attemptId}/answer`, {
          questionId: item.questionId,
          selectedOptionId: item.optionId,
          answerText: item.answerText,
          markedForReview: item.marked,
          clientSavedAt: item.clientSavedAt,
        });
      }
      localStorage.removeItem(key);
      setSaveLabel("Saved");
      toast.success("Offline answers saved to server.");
    } catch {
      // Keep queue until next retry
    }
  }, []);

  const persistAnswer = useCallback(async (updated: ExamPaperQuestion) => {
    const currentPaper = paperRef.current;
    if (!currentPaper) return;
    dirtyShortIdsRef.current.delete(updated.id);
    const nextPaper: ExamPaper = {
      ...currentPaper,
      questions: currentPaper.questions.map((item) => (item.id === updated.id ? updated : item)),
    };
    paperRef.current = nextPaper;
    setPaper(nextPaper);
    const payload: QueuedAnswer = {
      questionId: updated.id,
      optionId: updated.selected,
      answerText: updated.answer_text,
      marked: updated.marked,
      clientSavedAt: new Date().toISOString(),
    };
    setSaveLabel("Saving...");
    try {
      await apiClient.post(`/api/student/attempts/${currentPaper.attempt.id}/answer`, {
        questionId: payload.questionId,
        selectedOptionId: payload.optionId,
        answerText: payload.answerText,
        markedForReview: payload.marked,
        clientSavedAt: payload.clientSavedAt,
      });
      setSaveLabel("Saved");
    } catch {
      const key = `proctoai_offline_${currentPaper.attempt.id}`;
      const existing = JSON.parse(localStorage.getItem(key) || "[]") as QueuedAnswer[];
      const next = [...existing.filter((x) => x.questionId !== payload.questionId), payload];
      localStorage.setItem(key, JSON.stringify(next));
      setSaveLabel("Cached Offline");
    }
  }, []);

  const flushDirtyShortAnswers = useCallback(async () => {
    if (shortSaveTimerRef.current !== null) {
      window.clearTimeout(shortSaveTimerRef.current);
      shortSaveTimerRef.current = null;
    }
    const currentPaper = paperRef.current;
    if (!currentPaper || dirtyShortIdsRef.current.size === 0) return;
    const ids = Array.from(dirtyShortIdsRef.current);
    dirtyShortIdsRef.current.clear();
    for (const qid of ids) {
      const q = paperRef.current?.questions.find((item) => item.id === qid);
      if (q) {
        await persistAnswer(q);
      }
    }
  }, [persistAnswer]);

  const handleSubmitExam = useCallback(
    async (auto = false) => {
      const currentPaper = paperRef.current;
      if (!currentPaper) return;
      setSubmitting(true);
      try {
        await flushDirtyShortAnswers();
        await flushOfflineQueue(currentPaper.attempt.id);
        const res = await apiClient.post<{ status?: string; submitted_at?: string }>(
          `/api/student/attempts/${currentPaper.attempt.id}/submit`,
        );
        stopCamera();
        if (document.fullscreenElement) {
          await document.exitFullscreen?.().catch(() => {});
        }
        setSubmittedAt(res.submitted_at ?? new Date().toISOString());
        setConfirmSubmit(false);
        setPhase("submitted");
        toast.success(
          auto
            ? "Time is up. Your exam was submitted automatically."
            : "Exam submitted successfully!",
        );
      } catch (err) {
        toast.error(formatFriendlyError(err, "Could not submit your exam. Please try again."));
      } finally {
        setSubmitting(false);
      }
    },
    [flushDirtyShortAnswers, flushOfflineQueue, stopCamera],
  );

  // Server-synced countdown timer & 30s re-sync (FR-29)
  const attemptDeadlineAt = paper?.attempt.deadline_at ?? null;
  useEffect(() => {
    if (phase !== "active" || !attemptDeadlineAt) return;
    const deadlineMs = new Date(attemptDeadlineAt).getTime();
    const tick = setInterval(() => {
      const left = Math.max(
        0,
        Math.floor((deadlineMs - (Date.now() + serverOffsetMsRef.current)) / 1000),
      );
      setRemainingSec(left);
      if (left <= 0) {
        clearInterval(tick);
        void handleSubmitExam(true);
      }
    }, 1000);
    const resync = setInterval(async () => {
      try {
        const health = await apiClient.get<{ checked_at?: string }>("/api/health");
        if (typeof health.checked_at === "string") {
          serverOffsetMsRef.current = new Date(health.checked_at).getTime() - Date.now();
        }
      } catch {
        // Ignore transient resync failure
      }
    }, 30_000);
    return () => {
      clearInterval(tick);
      clearInterval(resync);
    };
  }, [attemptDeadlineAt, handleSubmitExam, phase]);

  // Browser monitoring, continuous fullscreen enforcement & lockdown listeners (FR-30, FR-31, FR-39..FR-41)
  useEffect(() => {
    if (phase !== "active" || !paper) return;
    const aid = paper.attempt.id;

    const onVis = () => {
      if (document.hidden) {
        lastTabSwitchAtRef.current = Date.now();
        countersRef.current.tabs += 1;
        void emitEvent(aid, "TAB_SWITCH", "browser", "medium", true, {
          tab_switch_count: countersRef.current.tabs,
        });
      }
    };
    const onBlur = () => {
      if (document.hidden || Date.now() - lastTabSwitchAtRef.current < 800) {
        return;
      }
      countersRef.current.blurs += 1;
      void emitEvent(aid, "WINDOW_BLUR", "browser", "low", false, {
        blur_count: countersRef.current.blurs,
      });
    };
    const onFocus = () => void emitEvent(aid, "WINDOW_FOCUS", "browser", "info", false);

    const recordFullscreenExit = () => {
      countersRef.current.fsExits += 1;
      setFullscreenExits(countersRef.current.fsExits);
      setFullscreenPaused(true);
      void emitEvent(aid, "FULLSCREEN_EXIT", "browser", "medium", true, {
        fullscreen_exit_count: countersRef.current.fsExits,
      });
    };

    const onFs = () => {
      if (!document.fullscreenElement) {
        if (wasFullscreenRef.current) {
          wasFullscreenRef.current = false;
          recordFullscreenExit();
        } else {
          setFullscreenPaused(true);
        }
      } else {
        wasFullscreenRef.current = true;
        setFullscreenPaused(false);
        void emitEvent(aid, "FULLSCREEN_ENTER", "browser", "info", false);
      }
    };

    const fsGuardTimer = window.setInterval(() => {
      if (!document.fullscreenElement) {
        if (wasFullscreenRef.current) {
          wasFullscreenRef.current = false;
          recordFullscreenExit();
        } else {
          setFullscreenPaused(true);
        }
      }
    }, 1000);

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
    document.addEventListener("webkitfullscreenchange", onFs);
    document.addEventListener("contextmenu", onClipboard);
    document.addEventListener("copy", onClipboard);
    document.addEventListener("paste", onClipboard);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      window.clearInterval(fsGuardTimer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("fullscreenchange", onFs);
      document.removeEventListener("webkitfullscreenchange", onFs);
      document.removeEventListener("contextmenu", onClipboard);
      document.removeEventListener("copy", onClipboard);
      document.removeEventListener("paste", onClipboard);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [emitEvent, flushOfflineQueue, paper, phase]);

  // Continuous Head/Neck Movement & Face Monitoring (captures a fresh snapshot on EVERY head/neck movement)
  useEffect(() => {
    if (phase !== "active" || cameraState !== "granted" || !paper) return;
    const aid = paper.attempt.id;

    const W = 64;
    const H = 48;
    const analysisCanvas = document.createElement("canvas");
    analysisCanvas.width = W;
    analysisCanvas.height = H;
    const ctx = analysisCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    type NativeFaceDetector = {
      detect: (src: HTMLVideoElement) => Promise<Array<{ boundingBox: DOMRectReadOnly }>>;
    };
    const FaceDetectorCtor = (
      window as unknown as {
        FaceDetector?: new (opts?: {
          fastMode?: boolean;
          maxDetectedFaces?: number;
        }) => NativeFaceDetector;
      }
    ).FaceDetector;
    const detector = FaceDetectorCtor
      ? new FaceDetectorCtor({ fastMode: true, maxDetectedFaces: 4 })
      : null;

    let baseLuma: Float32Array | null = null;
    let prevLuma: Float32Array | null = null;
    let baseCentroid: { x: number; y: number } | null = null;
    let baseFaceCenter: { x: number; y: number } | null = null;
    let calibrationSamples = 0;
    let calmTicks = 0;
    let lastHeadCaptureAt = 0;
    let lastNoFaceAt = 0;
    let lastMultiFaceAt = 0;
    let cameraLostReported = false;
    let busy = false;
    let cancelled = false;

    const analyzeFrame = async () => {
      if (cancelled || busy) return;
      busy = true;
      try {
        const video = videoRef.current;
        const stream = streamRef.current;
        const trackLive = Boolean(
          stream?.getVideoTracks().some((t) => t.readyState === "live" && t.enabled),
        );

        if (!video || !stream || !trackLive || video.videoWidth === 0 || video.videoHeight === 0) {
          if (!cameraLostReported) {
            cameraLostReported = true;
            void emitEvent(aid, "CAMERA_LOST", "webcam", "medium", false, {
              reason: "track_unavailable",
            });
          }
          return;
        }

        ctx.drawImage(video, 0, 0, W, H);
        const img = ctx.getImageData(0, 0, W, H).data;
        const currLuma = new Float32Array(W * H);

        let totalLuma = 0;
        let skinWeightSum = 0;
        let skinX = 0;
        let skinY = 0;

        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const p = (y * W + x) * 4;
            const r = img[p] ?? 0;
            const g = img[p + 1] ?? 0;
            const b = img[p + 2] ?? 0;
            const luma = 0.299 * r + 0.587 * g + 0.114 * b;
            currLuma[y * W + x] = luma;
            totalLuma += luma;

            // Head & upper-neck ROI (central frame)
            if (x >= 10 && x <= 54 && y >= 2 && y <= 42) {
              const isSkinTone = r > 55 && g > 35 && b > 20 && r >= g && r - Math.min(g, b) > 12;
              const weight = isSkinTone ? 2.5 : Math.max(0.1, luma / 255);
              skinWeightSum += weight;
              skinX += (x / W) * weight;
              skinY += (y / H) * weight;
            }
          }
        }

        const avgFrameLuma = totalLuma / (W * H);
        if (avgFrameLuma < 8) {
          if (!cameraLostReported) {
            cameraLostReported = true;
            void emitEvent(aid, "CAMERA_LOST", "webcam", "medium", false, {
              reason: "dark_or_covered_lens",
            });
          }
          return;
        } else if (cameraLostReported) {
          cameraLostReported = false;
          void emitEvent(aid, "CAMERA_RESTORED", "webcam", "info", false);
        }

        const currCentroid =
          skinWeightSum > 0
            ? { x: skinX / skinWeightSum, y: skinY / skinWeightSum }
            : { x: 0.5, y: 0.5 };

        // Optional hardware-accelerated FaceDetector check
        let detectorYaw = 0;
        let faceCount = 1;
        let facePresent = 1;
        if (detector) {
          try {
            const faces = await detector.detect(video);
            faceCount = faces.length;
            facePresent = faces.length > 0 ? 1 : 0;
            if (faces.length === 0) {
              const now = Date.now();
              if (now - lastNoFaceAt >= 7000) {
                lastNoFaceAt = now;
                void emitEvent(
                  aid,
                  "NO_FACE_DETECTED",
                  "webcam",
                  "high",
                  true,
                  { reason: "no_face_visible" },
                  { facePresent: 0, faceCount: 0, headYawDeviation: 48 },
                );
              }
              prevLuma = currLuma;
              return;
            }
            if (faces.length >= 2) {
              const now = Date.now();
              if (now - lastMultiFaceAt >= 7000) {
                lastMultiFaceAt = now;
                void emitEvent(
                  aid,
                  "MULTIPLE_FACES_DETECTED",
                  "webcam",
                  "high",
                  true,
                  { face_count: faces.length },
                  { facePresent: 1, faceCount: faces.length, headYawDeviation: 30 },
                );
              }
            }
            const primary = faces[0];
            if (primary) {
              const box = primary.boundingBox;
              const fx = (box.x + box.width / 2) / video.videoWidth;
              const fy = (box.y + box.height / 2) / video.videoHeight;
              if (!baseFaceCenter) {
                baseFaceCenter = { x: fx, y: fy };
              } else {
                detectorYaw = Math.min(
                  85,
                  Math.round(
                    Math.hypot((fx - baseFaceCenter.x) * 165, (fy - baseFaceCenter.y) * 130),
                  ),
                );
              }
            }
          } catch {
            // Fall through to pixel/centroid analysis
          }
        }

        // Initial 3-sample baseline calibration
        if (!baseLuma || !baseCentroid || calibrationSamples < 3) {
          baseLuma = currLuma;
          baseCentroid = currCentroid;
          prevLuma = currLuma;
          calibrationSamples += 1;
          return;
        }

        // Compare central head/neck region against previous frame & baseline
        let changedFromPrev = 0;
        let changedFromBase = 0;
        let roiPixels = 0;
        for (let y = 3; y <= 41; y++) {
          for (let x = 11; x <= 53; x++) {
            const idx = y * W + x;
            roiPixels += 1;
            if (prevLuma && Math.abs((currLuma[idx] ?? 0) - (prevLuma[idx] ?? 0)) > 20) {
              changedFromPrev += 1;
            }
            if (Math.abs((currLuma[idx] ?? 0) - (baseLuma[idx] ?? 0)) > 24) {
              changedFromBase += 1;
            }
          }
        }

        const prevDeltaRatio = roiPixels > 0 ? changedFromPrev / roiPixels : 0;
        const baseDeltaRatio = roiPixels > 0 ? changedFromBase / roiPixels : 0;
        const centroidShiftDeg = Math.hypot(
          (currCentroid.x - baseCentroid.x) * 185,
          (currCentroid.y - baseCentroid.y) * 150,
        );
        const motionYawDeg = Math.round(
          Math.max(centroidShiftDeg, prevDeltaRatio * 210, baseDeltaRatio * 105),
        );
        const headYawDeviation = Math.min(85, Math.max(detectorYaw, motionYawDeg));

        const movedHeadOrNeck =
          headYawDeviation >= 24 || (prevDeltaRatio >= 0.12 && baseDeltaRatio >= 0.08);

        if (movedHeadOrNeck) {
          calmTicks = 0;
          const now = Date.now();
          if (now - lastHeadCaptureAt >= 2600) {
            lastHeadCaptureAt = now;
            countersRef.current.headMovements += 1;
            const moveNo = countersRef.current.headMovements;
            setHeadMovements(moveNo);

            void emitEvent(
              aid,
              "NO_FACE_DETECTED",
              "webcam",
              "medium",
              true,
              {
                reason: "head_movement",
                label: "Head / Neck Movement Detected",
                head_yaw_deviation: headYawDeviation,
                movement_count: moveNo,
              },
              {
                facePresent,
                faceCount,
                headYawDeviation,
                evalEventType: "HEAD_MOVEMENT",
              },
            );
            toast.warning(`Head/neck movement detected (#${moveNo}) — photo captured`);

            // Refresh baseline toward new pose after capturing so returning/turning again also triggers
            baseCentroid = {
              x: baseCentroid.x * 0.5 + currCentroid.x * 0.5,
              y: baseCentroid.y * 0.5 + currCentroid.y * 0.5,
            };
            baseLuma = currLuma;
          }
        } else {
          calmTicks += 1;
          if (calmTicks >= 4) {
            baseCentroid = {
              x: baseCentroid.x * 0.85 + currCentroid.x * 0.15,
              y: baseCentroid.y * 0.85 + currCentroid.y * 0.15,
            };
          }
        }

        prevLuma = currLuma;
      } finally {
        busy = false;
      }
    };

    const startDelay = window.setTimeout(() => {
      void analyzeFrame();
    }, 1200);
    const intervalId = window.setInterval(() => {
      void analyzeFrame();
    }, 650);

    return () => {
      cancelled = true;
      window.clearTimeout(startDelay);
      window.clearInterval(intervalId);
    };
  }, [cameraState, emitEvent, paper, phase]);

  async function handleWithdrawCamera() {
    if (!paper) return;
    stopCamera();
    setCameraState("denied");
    try {
      await apiClient.post(`/api/student/attempts/${paper.attempt.id}/withdraw-consent`);
      toast.info("Webcam consent withdrawn. Continuing under browser monitoring.");
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not update camera consent."));
    }
  }

  // PHASE 1: Instructions & Privacy Consent
  if (phase === "instructions") {
    const course = examMeta?.exam?.courses as unknown as {
      course_code: string;
      course_name: string;
    } | null;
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
              <h1 className="mt-1 text-2xl font-bold">
                {examMeta?.exam?.title ?? "Examination Instructions"}
              </h1>
              {examMeta?.exam?.instructions && (
                <p className="mt-2 text-sm text-muted-foreground">{examMeta.exam.instructions}</p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-background p-3.5 text-xs">
                <div className="text-muted-foreground">Duration</div>
                <div className="mt-1 text-base font-bold tnum">
                  {examMeta?.exam?.duration_minutes ?? "—"} mins
                </div>
              </div>
              <div className="rounded-xl bg-background p-3.5 text-xs">
                <div className="text-muted-foreground">Total Marks</div>
                <div className="mt-1 text-base font-bold tnum">
                  {examMeta?.exam?.total_marks ?? "—"}
                </div>
              </div>
              <div className="rounded-xl bg-background p-3.5 text-xs">
                <div className="text-muted-foreground">Passing</div>
                <div className="mt-1 text-base font-bold tnum">
                  {examMeta?.exam?.pass_percentage ?? 50}%
                </div>
              </div>
              <div className="rounded-xl bg-background p-3.5 text-xs">
                <div className="text-muted-foreground">Camera Policy</div>
                <div className="mt-1 text-base font-bold capitalize">
                  {(examMeta?.cameraPolicy ?? "block").replaceAll("_", " ")}
                </div>
              </div>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-border bg-background p-4 text-xs leading-relaxed text-muted-foreground">
                <div className="text-sm font-semibold text-foreground">
                  Exam Rules & Privacy Notice
                </div>
                <ul className="list-disc space-y-1.5 pl-4">
                  <li>
                    The exam must stay in fullscreen mode from start to finish with a live countdown
                    timer.
                  </li>
                  <li>
                    Switching tabs, leaving the exam window, exiting fullscreen, or copying text
                    will be recorded.
                  </li>
                  <li>
                    With your permission, occasional photos are saved to keep the exam fair (no
                    continuous video recording).
                  </li>
                  <li>
                    Only your teacher and school admins review flagged activity. Photos are deleted
                    automatically 30 days after grades are released.
                  </li>
                  <li>You can turn off camera access during the exam if allowed by your school.</li>
                </ul>
              </div>

              <div className="space-y-3 rounded-xl border border-border bg-background p-4">
                <div className="flex items-center justify-between text-sm font-semibold">
                  <span>Camera Check</span>
                  <span
                    className={cn(
                      "text-xs",
                      cameraState === "granted" ? "text-success" : "text-muted-foreground",
                    )}
                  >
                    {cameraState === "granted"
                      ? "Ready"
                      : cameraState === "denied"
                        ? "Unavailable / Blocked"
                        : "Not Checked"}
                  </span>
                </div>
                <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-navy text-navy-foreground">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={cn(
                      "h-full w-full object-cover",
                      cameraState !== "granted" && "hidden",
                    )}
                  />
                  {cameraState !== "granted" && (
                    <div className="flex flex-col items-center gap-2 text-xs opacity-80">
                      <Camera className="h-6 w-6" />
                      <span>Click Check Camera to preview</span>
                    </div>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={requestCameraCheck}
                >
                  <Camera className="mr-1.5 h-4 w-4" />
                  {cameraState === "granted" ? "Check Camera Again" : "Check Camera"}
                </Button>
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-primary/20 bg-brand-soft/60 p-4 text-xs text-foreground">
              <Checkbox
                checked={consentChecked}
                onCheckedChange={(v) => setConsentChecked(Boolean(v))}
                className="mt-0.5"
              />
              <span>
                I have read the exam rules and privacy notice and agree to browser and camera
                monitoring during this exam.
              </span>
            </label>

            <div className="flex flex-wrap justify-end gap-3">
              <Button variant="outline" onClick={() => navigate({ to: "/student/available" })}>
                Cancel
              </Button>
              <Button size="lg" onClick={handleStartExam} disabled={starting}>
                {starting ? "Starting Exam..." : "Start Exam"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // PHASE 3: Submission Success Screen
  if (phase === "submitted") {
    const answeredCount = (paper?.questions ?? []).filter(
      (q) => q.selected || q.answer_text?.trim(),
    ).length;
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="procto-card w-full max-w-xl space-y-6 p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success-soft text-success">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <div>
            <div className="text-xs font-semibold tracking-wider text-primary uppercase">
              Exam Completed
            </div>
            <h1 className="mt-1 text-2xl font-bold text-foreground">Exam Submitted Successfully</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Your status is now Attempted. Your teacher will review and grade your exam, and your
              final grade will appear in your Student Portal.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-background p-4 text-left text-xs">
            <div>
              <div className="text-muted-foreground">Exam</div>
              <div className="mt-0.5 font-semibold">{paper?.exam.title ?? "Online Exam"}</div>
            </div>
            <div>
              <div className="text-muted-foreground">Submitted At</div>
              <div className="mt-0.5 font-semibold tnum">
                {submittedAt ? format(new Date(submittedAt), "MMM d, yyyy h:mm:ss a") : "Saved"}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Questions Answered</div>
              <div className="mt-0.5 font-semibold tnum">
                {answeredCount} / {paper?.questions.length ?? 0}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Photo Storage</div>
              <div className="mt-0.5 font-semibold">Auto-deleted in 30 days</div>
            </div>
          </div>
          <Button asChild size="lg" className="w-full sm:w-auto">
            <Link to="/student">Back to Dashboard</Link>
          </Button>
        </div>
      </div>
    );
  }

  // PHASE 2: Active Distraction-Free Exam Room
  const current = paper?.questions[qIdx];
  const answeredTotal = (paper?.questions ?? []).filter(
    (q) => q.selected || q.answer_text?.trim(),
  ).length;
  const markedTotal = (paper?.questions ?? []).filter((q) => q.marked).length;
  const unansweredTotal = (paper?.questions.length ?? 0) - answeredTotal;
  const lowTime = remainingSec <= 300;
  const liveRiskLevel = liveRiskScore >= 60 ? "high" : liveRiskScore >= 30 ? "medium" : "low";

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
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium",
                online ? "bg-success-soft text-success" : "bg-danger-soft text-destructive",
              )}
            >
              {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {online ? saveLabel : "Offline Cache"}
            </span>
            <div
              className={cn(
                "flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold tnum shadow-xs",
                lowTime
                  ? "bg-destructive text-destructive-foreground animate-pulse"
                  : "bg-primary text-primary-foreground",
              )}
            >
              <Clock className="h-4 w-4" />
              {formatClock(remainingSec)}
            </div>
          </div>
        </div>
      </header>

      {/* Mandatory Fullscreen Enforcement Overlay — NO exit/cancel button, ONLY Enter */}
      {fullscreenPaused && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="fullscreen-lock-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy/95 p-4 backdrop-blur-md"
        >
          <div className="procto-card w-full max-w-md space-y-5 p-7 text-center shadow-2xl">
            <AlertTriangle className="mx-auto h-12 w-12 text-warning" />
            <div className="space-y-2">
              <h2 id="fullscreen-lock-title" className="text-xl font-bold text-foreground">
                Enter Fullscreen to Attempt
              </h2>
              <p className="text-sm text-muted-foreground">
                This examination must remain in fullscreen mode while attempting questions. Every
                fullscreen exit is recorded and updates your integrity risk score.
              </p>
              {fullscreenExits > 0 && (
                <div className="inline-flex items-center rounded-full bg-danger-soft px-3 py-1 text-xs font-semibold text-destructive tnum">
                  Fullscreen Exits Recorded: {fullscreenExits}
                </div>
              )}
            </div>
            <div className="pt-1">
              <Button
                size="lg"
                className="w-full"
                onClick={async () => {
                  try {
                    await document.documentElement.requestFullscreen?.();
                    if (document.fullscreenElement) {
                      wasFullscreenRef.current = true;
                      setFullscreenPaused(false);
                    } else {
                      toast.error(
                        "Please allow fullscreen mode in your browser to attempt the exam.",
                      );
                    }
                  } catch {
                    toast.error("Fullscreen mode is required to attempt this exam.");
                  }
                }}
              >
                <Maximize className="mr-2 h-4 w-4" />
                Enter
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Exam Body */}
      <main
        aria-hidden={fullscreenPaused}
        className={cn(
          "mx-auto grid w-full max-w-7xl flex-1 gap-6 p-4 lg:grid-cols-12 lg:p-6",
          fullscreenPaused && "pointer-events-none select-none opacity-10 blur-xs",
        )}
      >
        <div className="flex flex-col justify-between procto-card p-6 lg:col-span-8">
          {current ? (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
                <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-primary tnum">
                  Question {qIdx + 1} of {paper?.questions.length}
                </span>
                <span className="text-xs font-medium text-muted-foreground">
                  {current.topic || "General"} • {current.marks}{" "}
                  {current.marks === 1 ? "Mark" : "Marks"}
                </span>
              </div>
              <h2 className="mt-5 text-lg leading-relaxed font-semibold text-foreground">
                {current.text}
              </h2>

              {current.type === "short" ? (
                <div className="mt-5 space-y-2">
                  <Textarea
                    rows={6}
                    value={current.answer_text ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      const qId = current.id;
                      dirtyShortIdsRef.current.add(qId);
                      setPaper((prev) => {
                        if (!prev) return prev;
                        const next = {
                          ...prev,
                          questions: prev.questions.map((x) =>
                            x.id === qId ? { ...x, answer_text: val } : x,
                          ),
                        };
                        paperRef.current = next;
                        return next;
                      });
                      if (shortSaveTimerRef.current !== null) {
                        window.clearTimeout(shortSaveTimerRef.current);
                      }
                      shortSaveTimerRef.current = window.setTimeout(() => {
                        shortSaveTimerRef.current = null;
                        const latest = paperRef.current?.questions.find((x) => x.id === qId);
                        if (latest) void persistAnswer(latest);
                      }, 700);
                    }}
                    onBlur={() => {
                      const latest =
                        paperRef.current?.questions.find((x) => x.id === current.id) ?? current;
                      void persistAnswer(latest);
                    }}
                    placeholder="Type your response here. Answers auto-save automatically..."
                  />
                  <p className="text-xs text-muted-foreground">
                    Short answers are reviewed and graded by your teacher.
                  </p>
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
                        <span>{opt.text}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {current.marked && (
                <div className="mt-4 flex items-center justify-between rounded-lg border border-warning/40 bg-warning-soft px-3.5 py-2 text-xs text-warning-foreground">
                  <span>Marked for review before final submission.</span>
                  <button
                    type="button"
                    className="font-semibold underline"
                    onClick={() => void persistAnswer({ ...current, marked: false })}
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-muted-foreground">
              Loading examination questions...
            </div>
          )}

          <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
            <div className="flex gap-2">
              <Button
                variant="outline"
                disabled={qIdx === 0}
                onClick={() => {
                  void flushDirtyShortAnswers();
                  setQIdx((i) => Math.max(0, i - 1));
                }}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                disabled={!paper || qIdx >= paper.questions.length - 1}
                onClick={() => {
                  void flushDirtyShortAnswers();
                  setQIdx((i) => i + 1);
                }}
              >
                Next
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {current && (
                <Button
                  variant="outline"
                  onClick={() => void persistAnswer({ ...current, marked: !current.marked })}
                >
                  <Bookmark className="mr-1.5 h-4 w-4 text-warning" />
                  {current.marked ? "Unmark" : "Mark for Review"}
                </Button>
              )}
              {current && (
                <Button variant="secondary" onClick={() => void persistAnswer(current)}>
                  Save Answer
                </Button>
              )}
              <Button
                onClick={() => {
                  void flushDirtyShortAnswers();
                  setConfirmSubmit(true);
                }}
              >
                Submit Exam
              </Button>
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
              <span
                className={cameraState === "granted" ? "text-success" : "text-warning-foreground"}
              >
                {cameraState === "granted" ? "Camera Active" : "Browser Only"}
              </span>
            </div>
            <div className="relative aspect-video overflow-hidden rounded-lg bg-navy">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={cn("h-full w-full object-cover", cameraState !== "granted" && "hidden")}
              />
              {cameraState !== "granted" && (
                <div className="flex h-full items-center justify-center gap-2 text-xs text-navy-foreground/80">
                  <CameraOff className="h-4 w-4" />
                  Browser Monitoring Mode
                </div>
              )}
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-background p-2.5 text-center text-[11px]">
              <div>
                <div className="text-muted-foreground">Photos Taken</div>
                <div className="font-bold text-foreground tnum">{snapshotCount}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Head Moves</div>
                <div className="font-bold text-foreground tnum">{headMovements}</div>
              </div>
              <div>
                <div className="text-muted-foreground">FS Exits</div>
                <div className="font-bold text-foreground tnum">{fullscreenExits}</div>
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between rounded-lg bg-background px-3 py-2 text-xs">
              <span className="text-muted-foreground font-medium">Current Risk Level</span>
              <RiskBadge level={liveRiskLevel} score={liveRiskScore} />
            </div>
            {cameraState === "granted" && (
              <button
                type="button"
                onClick={handleWithdrawCamera}
                className="mt-2 text-[11px] text-muted-foreground underline hover:text-destructive"
              >
                Turn off camera (continue with browser monitoring)
              </button>
            )}
          </div>

          <div className="procto-card p-4">
            <div className="text-sm font-semibold">Question Palette</div>
            <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-primary" />
                Current
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-success" />
                Answered ({answeredTotal})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-warning" />
                Marked ({markedTotal})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-border" />
                Unanswered ({unansweredTotal})
              </span>
            </div>
            <div className="mt-4 grid grid-cols-5 gap-2">
              {(paper?.questions ?? []).map((item, idx) => {
                const isCur = idx === qIdx;
                const isAns = Boolean(item.selected || item.answer_text?.trim());
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      void flushDirtyShortAnswers();
                      setQIdx(idx);
                    }}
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
            <div>
              <div className="text-muted-foreground">Answered</div>
              <div className="mt-1 text-xl font-bold text-success tnum">{answeredTotal}</div>
            </div>
            <div>
              <div className="text-muted-foreground">Unanswered</div>
              <div className="mt-1 text-xl font-bold text-muted-foreground tnum">
                {unansweredTotal}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Marked</div>
              <div className="mt-1 text-xl font-bold text-warning-foreground tnum">
                {markedTotal}
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setConfirmSubmit(false)}>
              Continue Exam
            </Button>
            <Button onClick={() => void handleSubmitExam(false)} disabled={submitting}>
              {submitting ? "Submitting..." : "Confirm Submission"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
