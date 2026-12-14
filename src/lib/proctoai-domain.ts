export type UserRole = "student" | "teacher" | "admin";

export type AttemptStatus =
  | "NotStarted"
  | "InProgress"
  | "Flagged"
  | "Submitted"
  | "PendingManualGrading"
  | "Graded"
  | "Reviewed"
  | "Published";

export type RiskLevel = "low" | "medium" | "high";

export interface RiskWeightRule {
  w: number;
  c: number;
}

export interface RiskConfig {
  risk_weights: Record<string, RiskWeightRule>;
  browser_weight: number;
  ai_weight: number;
  flag_threshold: number;
  low_max: number;
  medium_max: number;
}

export interface GradeScale {
  A: number;
  B: number;
  C: number;
  D: number;
}

export const DEFAULT_RISK_CONFIG: RiskConfig = {
  risk_weights: {
    MULTIPLE_FACES_DETECTED: { w: 15, c: 4 },
    CAMERA_DENIED: { w: 15, c: 1 },
    NO_FACE_DETECTED: { w: 10, c: 5 },
    CAMERA_LOST: { w: 10, c: 3 },
    FULLSCREEN_EXIT: { w: 12, c: 5 },
    TAB_SWITCH: { w: 5, c: 6 },
    CLIPBOARD_ATTEMPT: { w: 3, c: 5 },
    WINDOW_BLUR: { w: 2, c: 5 },
  },
  browser_weight: 0.6,
  ai_weight: 0.4,
  flag_threshold: 60,
  low_max: 29,
  medium_max: 59,
};

export const DEFAULT_GRADE_SCALE: GradeScale = {
  A: 85,
  B: 70,
  C: 60,
  D: 50,
};

export const GRACE_WINDOW_SECONDS = 30;
export const APPEAL_WINDOW_DAYS = 7;
export const DEFAULT_RETENTION_DAYS = 30;

export interface RiskCalculationResult {
  browserSubScore: number;
  aiSubScore: number | null;
  riskScore: number;
  riskLevel: RiskLevel;
  shouldFlag: boolean;
  aiFallbackMode: boolean;
}

/**
 * Section 7.1 Cheating Risk Score Formula:
 * B = min(100, sum(w_i * min(n_i, c_i)))
 * A = mean of top 3 highest distinct event AI risk scores
 * R = min(100, round(0.6 * B + 0.4 * A)) — or R = round(B) when no AI predictions exist.
 */
export function calculateRiskScore(
  eventTypes: string[],
  aiEventScores: number[],
  config: RiskConfig = DEFAULT_RISK_CONFIG,
): RiskCalculationResult {
  const counts: Record<string, number> = {};
  for (const type of eventTypes) {
    counts[type] = (counts[type] ?? 0) + 1;
  }

  let browserRaw = 0;
  for (const [eventType, rule] of Object.entries(config.risk_weights)) {
    const n = counts[eventType] ?? 0;
    browserRaw += rule.w * Math.min(n, rule.c);
  }
  const browserSubScore = Math.min(100, browserRaw);

  const validAi = aiEventScores
    .filter((n) => Number.isFinite(n))
    .map((n) => Math.max(0, Math.min(100, n)))
    .sort((a, b) => b - a)
    .slice(0, 3);

  const aiSubScore =
    validAi.length > 0 ? validAi.reduce((acc, v) => acc + v, 0) / validAi.length : null;

  const riskScore =
    aiSubScore === null
      ? Math.round(browserSubScore)
      : Math.min(
          100,
          Math.round(config.browser_weight * browserSubScore + config.ai_weight * aiSubScore),
        );

  const riskLevel: RiskLevel =
    riskScore <= config.low_max ? "low" : riskScore <= config.medium_max ? "medium" : "high";

  return {
    browserSubScore,
    aiSubScore,
    riskScore,
    riskLevel,
    shouldFlag: riskScore >= config.flag_threshold,
    aiFallbackMode: aiSubScore === null,
  };
}

/**
 * FR-62 configurable letter grade calculation.
 */
export function computeLetterGrade(
  percentage: number,
  passPercentage = 50,
  scale: GradeScale = DEFAULT_GRADE_SCALE,
): { grade: string; passed: boolean } {
  let grade = "F";
  if (percentage >= scale.A) grade = "A";
  else if (percentage >= scale.B) grade = "B";
  else if (percentage >= scale.C) grade = "C";
  else if (percentage >= scale.D) grade = "D";
  return { grade, passed: percentage >= passPercentage };
}

/**
 * Section 8.1 Attempt Lifecycle Dual-Path State Machine guard.
 */
export function canTransitionAttempt(
  from: AttemptStatus,
  to: AttemptStatus,
  opts: { isFlagged: boolean; hasShortAnswers?: boolean },
): boolean {
  if (from === "NotStarted" && to === "InProgress") return true;
  if (from === "InProgress" && to === "Flagged") return true;
  if ((from === "InProgress" || from === "Flagged") && to === "Submitted") return true;
  if (from === "Submitted" && to === "PendingManualGrading") return Boolean(opts.hasShortAnswers);
  if (from === "Submitted" && to === "Graded") return !opts.hasShortAnswers;
  if (from === "PendingManualGrading" && to === "Graded") return true;
  if (from === "Graded" && to === "Published") return !opts.isFlagged;
  if (from === "Graded" && to === "Reviewed") return true;
  if (from === "Reviewed" && to === "Published") return true;
  return false;
}

/**
 * FR-03 Password Policy: >= 8 chars, at least one letter and one digit.
 */
export function validatePasswordPolicy(password: string): { valid: boolean; reason?: string } {
  if (password.length < 8) {
    return { valid: false, reason: "Password must be at least 8 characters long." };
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return { valid: false, reason: "Password must include at least one letter and one number." };
  }
  return { valid: true };
}

/**
 * FR-18 Exam publication schedule validation.
 */
export function validateExamSchedule(
  startTimeIso: string,
  endTimeIso: string,
  durationMinutes: number,
  questionCount: number,
): { valid: boolean; reason?: string } {
  if (questionCount < 1) {
    return { valid: false, reason: "Add at least one question before publishing." };
  }
  const start = new Date(startTimeIso).getTime();
  const end = new Date(endTimeIso).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return { valid: false, reason: "End time must be after start time." };
  }
  const windowMinutes = (end - start) / 60_000;
  if (durationMinutes <= 0 || durationMinutes > windowMinutes) {
    return { valid: false, reason: "Duration must be positive and fit inside the exam window." };
  }
  return { valid: true };
}

/**
 * BR-09 + Section 8.0.1 Submission Grace Protocol:
 * deadline_at = min(started_at + duration, exam_end_time)
 * final_cutoff_at = deadline_at + 30s
 */
export function computeAttemptDeadlines(
  startedAt: Date,
  durationMinutes: number,
  examEndTime: Date,
): { deadlineAt: Date; finalCutoffAt: Date } {
  const byDuration = startedAt.getTime() + durationMinutes * 60_000;
  const deadlineMs = Math.min(byDuration, examEndTime.getTime());
  return {
    deadlineAt: new Date(deadlineMs),
    finalCutoffAt: new Date(deadlineMs + GRACE_WINDOW_SECONDS * 1000),
  };
}

/**
 * BR-11 & FR-70: One appeal permitted per confirmed flag within 7 days of result publication.
 */
export function canSubmitAppeal(params: {
  decision: "cleared" | "flagged_confirmed" | null;
  publishedAt: Date | null;
  now: Date;
  hasExistingAppeal: boolean;
}): { allowed: boolean; reason?: string } {
  if (params.decision !== "flagged_confirmed") {
    return { allowed: false, reason: "Only confirmed integrity flags are eligible for appeal." };
  }
  if (!params.publishedAt) {
    return { allowed: false, reason: "Results must be published before appealing." };
  }
  if (params.hasExistingAppeal) {
    return { allowed: false, reason: "Only one appeal is permitted per confirmed flag." };
  }
  const windowEnd = params.publishedAt.getTime() + APPEAL_WINDOW_DAYS * 86_400_000;
  if (params.now.getTime() > windowEnd) {
    return { allowed: false, reason: "The 7-day appeal window has closed." };
  }
  return { allowed: true };
}

export function getDisplayAttemptStatus(
  status: string,
  opts?: {
    submittedAt?: string | null;
    isPublished?: boolean;
    forStudent?: boolean;
  },
): string {
  const activeStatuses = ["NotStarted", "InProgress", "Flagged"];
  if (status === "NotStarted") return "Not Started";
  if ((status === "InProgress" || status === "Flagged") && !opts?.submittedAt) {
    return "Test Attempting";
  }
  if (status === "Flagged") {
    if (opts?.forStudent) return opts.isPublished ? "Graded" : "Attempted";
    return "Flagged";
  }
  if (status === "Submitted" || status === "PendingManualGrading") {
    return "Attempted";
  }
  if (status === "Graded") {
    if (opts?.forStudent && !opts.isPublished) return "Attempted";
    return "Graded";
  }
  if (status === "Reviewed") {
    if (opts?.forStudent && !opts.isPublished) return "Attempted";
    return "Reviewed";
  }
  if (status === "Published") {
    return opts?.forStudent ? "Graded" : "Published";
  }
  if (activeStatuses.includes(status)) return "Test Attempting";
  return status;
}

export function formatEventLabel(eventType: string): string {
  const map: Record<string, string> = {
    TAB_SWITCH: "Switched Browser Tab",
    WINDOW_BLUR: "Left Exam Window",
    WINDOW_FOCUS: "Returned to Exam Window",
    FULLSCREEN_EXIT: "Exited Fullscreen",
    FULLSCREEN_ENTER: "Entered Fullscreen",
    NO_FACE_DETECTED: "Face Not Visible",
    MULTIPLE_FACES_DETECTED: "More Than One Face Detected",
    CAMERA_LOST: "Camera Turned Off / Blocked",
    CAMERA_RESTORED: "Camera Working Again",
    CAMERA_DENIED: "Camera Permission Not Allowed",
    BASELINE_CAPTURED: "Starting Photo Saved",
    BASELINE_FAILED: "Camera Check Failed",
    CLIPBOARD_ATTEMPT: "Copy or Paste Blocked",
    ATTEMPT_RESUMED: "Exam Continued",
    CONNECTION_LOST: "Internet Disconnected",
    CONNECTION_RESTORED: "Internet Connected Again",
    AI_UNAVAILABLE: "Basic Monitoring Active",
  };
  return map[eventType] ?? eventType.replaceAll("_", " ");
}
