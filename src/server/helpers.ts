import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { db } from "../db/index.ts";
import {
  aiPredictions,
  answers,
  attempts,
  auditLogs,
  courses,
  enrollments,
  examQuestions,
  exams,
  notifications,
  proctoringEvents,
  questionOptions,
  questions,
  results,
  systemSettings,
} from "../db/schema.ts";
import {
  calculateRiskScore,
  computeLetterGrade,
  DEFAULT_GRADE_SCALE,
  DEFAULT_RISK_CONFIG,
  type GradeScale,
  type RiskConfig,
  type RiskWeightRule,
} from "../lib/proctoai-domain.ts";
import { HttpError } from "./auth.ts";

type DbOrTx = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export const DEFAULT_SETTINGS_MAP: Record<string, unknown> = {
  risk_weights: DEFAULT_RISK_CONFIG.risk_weights,
  flag_threshold: DEFAULT_RISK_CONFIG.flag_threshold,
  low_max: DEFAULT_RISK_CONFIG.low_max,
  medium_max: DEFAULT_RISK_CONFIG.medium_max,
  browser_weight: DEFAULT_RISK_CONFIG.browser_weight,
  ai_weight: DEFAULT_RISK_CONFIG.ai_weight,
  capture_interval: 10,
  camera_policy: "block",
  grade_scale: DEFAULT_GRADE_SCALE,
  retention_days: 30,
  otp_enabled: false,
  institution: {
    name: "Apex State University",
    code: "ASU-8042",
    timezone: "UTC",
    contact: "exams@apex.edu",
  },
  notifications: {
    exam_published: true,
    result_published: true,
    review_decision: true,
    appeal_outcome: true,
    email: false,
  },
};

export function mapPgError(err: unknown, fallback: string): HttpError {
  if (err instanceof HttpError) return err;
  const obj = err as {
    code?: unknown;
    constraint?: unknown;
    message?: unknown;
    cause?: { code?: unknown; constraint?: unknown; message?: unknown } | null;
  } | null;
  const cause = obj?.cause ?? null;
  const code =
    typeof obj?.code === "string" ? obj.code : typeof cause?.code === "string" ? cause.code : "";
  const constraint = (
    typeof obj?.constraint === "string"
      ? obj.constraint
      : typeof cause?.constraint === "string"
        ? cause.constraint
        : ""
  ).toLowerCase();
  const message =
    `${typeof obj?.message === "string" ? obj.message : ""} ${typeof cause?.message === "string" ? cause.message : ""}`.toLowerCase();

  if (
    code === "23505" ||
    message.includes("duplicate key") ||
    message.includes("unique constraint")
  ) {
    if (
      constraint.includes("organizations_join_code") ||
      constraint.includes("join_code") ||
      message.includes("join_code")
    ) {
      return new HttpError(409, "This School Code is already in use. Please choose another code.");
    }
    if (
      constraint.includes("enrollments_course_id_student_id_key") ||
      constraint.includes("enrollment")
    ) {
      return new HttpError(409, "This student is already enrolled in this course.");
    }
    if (
      constraint.includes("courses_org_course_code") ||
      constraint.includes("courses_course_code") ||
      constraint.includes("course_code")
    ) {
      return new HttpError(
        409,
        "A course with this course code already exists in your school. Please use a different code.",
      );
    }
    if (constraint.includes("profiles_email") || constraint.includes("email")) {
      return new HttpError(409, "An account with this email address already exists.");
    }
    if (constraint.includes("appeals")) {
      return new HttpError(409, "You have already submitted an appeal for this exam.");
    }
    return new HttpError(
      409,
      "This record already exists. Please check your details and try again.",
    );
  }

  if (
    code === "23503" ||
    message.includes("foreign key constraint") ||
    message.includes("still referenced")
  ) {
    if (constraint.includes("exams_course_id") || message.includes("exams")) {
      return new HttpError(
        409,
        "Please delete the exams in this course before deleting the course.",
      );
    }
    if (constraint.includes("attempts") || message.includes("attempts")) {
      return new HttpError(409, "This item already has student attempts and cannot be deleted.");
    }
    if (constraint.includes("question") || message.includes("question")) {
      return new HttpError(409, "This question is used in an exam. Remove it from the exam first.");
    }
    return new HttpError(409, "This item is linked to other records and cannot be deleted.");
  }

  return new HttpError(500, fallback);
}

export async function writeAudit(
  executor: DbOrTx,
  organizationId: string,
  actorId: string | null,
  action: string,
  targetType: string | null,
  targetId: string | null,
  details: Record<string, unknown> = {},
): Promise<void> {
  await executor.insert(auditLogs).values({
    organizationId,
    actorId,
    action,
    targetType,
    targetId,
    details,
  });
}

export async function createNotification(
  executor: DbOrTx,
  userId: string,
  type: string,
  title: string,
  message: string,
): Promise<void> {
  await executor.insert(notifications).values({
    userId,
    type,
    title,
    message,
  });
}

export async function loadSettingsMap(
  organizationId: string,
  executor: DbOrTx = db,
): Promise<Record<string, unknown>> {
  const rows = await executor
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.organizationId, organizationId));
  const map: Record<string, unknown> = { ...DEFAULT_SETTINGS_MAP };
  for (const row of rows) {
    map[row.settingKey] = row.settingValue;
  }
  return map;
}

export function parseRiskConfig(raw: unknown): RiskConfig {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const rwRaw = obj["risk_weights"];
  const weights: Record<string, RiskWeightRule> = { ...DEFAULT_RISK_CONFIG.risk_weights };
  if (rwRaw && typeof rwRaw === "object" && !Array.isArray(rwRaw)) {
    for (const [k, v] of Object.entries(rwRaw as Record<string, unknown>)) {
      if (v && typeof v === "object" && "w" in v && "c" in v) {
        const w = Number((v as { w: unknown }).w);
        const c = Number((v as { c: unknown }).c);
        if (Number.isFinite(w) && Number.isFinite(c)) {
          weights[k] = { w, c };
        }
      }
    }
  }
  return {
    risk_weights: weights,
    browser_weight: Number(obj["browser_weight"] ?? DEFAULT_RISK_CONFIG.browser_weight),
    ai_weight: Number(obj["ai_weight"] ?? DEFAULT_RISK_CONFIG.ai_weight),
    flag_threshold: Number(obj["flag_threshold"] ?? DEFAULT_RISK_CONFIG.flag_threshold),
    low_max: Number(obj["low_max"] ?? DEFAULT_RISK_CONFIG.low_max),
    medium_max: Number(obj["medium_max"] ?? DEFAULT_RISK_CONFIG.medium_max),
  };
}

export function parseGradeScale(raw: unknown): GradeScale {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    A: Number(obj["A"] ?? DEFAULT_GRADE_SCALE.A),
    B: Number(obj["B"] ?? DEFAULT_GRADE_SCALE.B),
    C: Number(obj["C"] ?? DEFAULT_GRADE_SCALE.C),
    D: Number(obj["D"] ?? DEFAULT_GRADE_SCALE.D),
  };
}

export async function recalcAttemptRisk(
  attemptId: string,
  executor: DbOrTx = db,
): Promise<{
  riskScore: number;
  riskLevel: string;
  isFlagged: boolean;
  status: string;
}> {
  const [attempt] = await executor
    .select()
    .from(attempts)
    .where(eq(attempts.id, attemptId))
    .limit(1);
  if (!attempt) {
    throw new HttpError(404, "Exam attempt not found.");
  }

  const events = await executor
    .select({ id: proctoringEvents.id, eventType: proctoringEvents.eventType })
    .from(proctoringEvents)
    .where(eq(proctoringEvents.attemptId, attemptId));

  const eventIds = events.map((e) => e.id);
  const aiRows = eventIds.length
    ? await executor
        .select({ riskScore: aiPredictions.riskScore })
        .from(aiPredictions)
        .where(inArray(aiPredictions.eventId, eventIds))
        .orderBy(desc(aiPredictions.riskScore))
        .limit(3)
    : [];

  const config = parseRiskConfig(attempt.riskConfigSnapshot);
  const calc = calculateRiskScore(
    events.map((e) => e.eventType),
    aiRows.map((a) => Number(a.riskScore)),
    config,
  );

  const nextFlagged = attempt.isFlagged || calc.shouldFlag;
  const nextStatus =
    attempt.status === "InProgress" && calc.shouldFlag ? "Flagged" : attempt.status;

  await executor
    .update(attempts)
    .set({
      riskScore: calc.riskScore,
      riskLevel: calc.riskLevel,
      aiFallback: calc.aiFallbackMode,
      isFlagged: nextFlagged,
      status: nextStatus,
    })
    .where(eq(attempts.id, attemptId));

  return {
    riskScore: calc.riskScore,
    riskLevel: calc.riskLevel,
    isFlagged: nextFlagged,
    status: nextStatus,
  };
}

export async function finalizeAttempt(attemptId: string, reason: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [attempt] = await tx.select().from(attempts).where(eq(attempts.id, attemptId)).limit(1);
    if (!attempt || !["InProgress", "Flagged"].includes(attempt.status)) {
      return;
    }

    const [exam] = await tx.select().from(exams).where(eq(exams.id, attempt.examId)).limit(1);
    if (!exam) return;

    const now = new Date();
    await tx
      .update(attempts)
      .set({ status: "Submitted", submittedAt: now, submitReason: reason })
      .where(eq(attempts.id, attemptId));

    const eqRows = await tx
      .select({
        questionId: examQuestions.questionId,
        marks: examQuestions.marks,
        questionType: questions.questionType,
      })
      .from(examQuestions)
      .innerJoin(questions, eq(questions.id, examQuestions.questionId))
      .where(eq(examQuestions.examId, exam.id));

    const eqMap = new Map(eqRows.map((r) => [r.questionId, r]));
    const questionIds = eqRows.map((r) => r.questionId);
    const optionRows = questionIds.length
      ? await tx
          .select({ id: questionOptions.id, isCorrect: questionOptions.isCorrect })
          .from(questionOptions)
          .where(inArray(questionOptions.questionId, questionIds))
      : [];
    const correctOptionIds = new Set(optionRows.filter((o) => o.isCorrect).map((o) => o.id));

    const ansRows = await tx.select().from(answers).where(eq(answers.attemptId, attemptId));
    for (const ans of ansRows) {
      const meta = eqMap.get(ans.questionId);
      if (!meta || meta.questionType === "short") continue;
      const awarded =
        ans.selectedOptionId && correctOptionIds.has(ans.selectedOptionId) ? meta.marks : "0";
      await tx.update(answers).set({ awardedMarks: awarded }).where(eq(answers.id, ans.id));
    }

    const hasShort = eqRows.some((r) => r.questionType === "short");
    if (hasShort) {
      await tx
        .update(attempts)
        .set({ status: "PendingManualGrading" })
        .where(eq(attempts.id, attemptId));
      return;
    }

    const gradedAns = await tx
      .select({ awardedMarks: answers.awardedMarks })
      .from(answers)
      .where(eq(answers.attemptId, attemptId));
    const obtained = gradedAns.reduce((sum, r) => sum + Number(r.awardedMarks ?? 0), 0);
    const totalMarks = Number(exam.totalMarks);
    const denom = Math.max(totalMarks, 0.0001);
    const pct = Math.round((obtained / denom) * 10000) / 100;
    const snap = attempt.riskConfigSnapshot as Record<string, unknown> | null;
    const scale = parseGradeScale(snap?.["grade_scale"]);
    const { grade, passed } = computeLetterGrade(pct, Number(exam.passPercentage), scale);

    await tx
      .insert(results)
      .values({
        attemptId,
        obtainedMarks: String(obtained),
        totalMarks: String(totalMarks),
        percentage: String(pct),
        grade,
        passed,
      })
      .onConflictDoNothing({ target: results.attemptId });

    await tx.update(attempts).set({ status: "Graded" }).where(eq(attempts.id, attemptId));
  });
}

export async function sweepOverdueAttempts(studentId?: string): Promise<number> {
  const now = new Date();
  const conditions = [
    inArray(attempts.status, ["InProgress", "Flagged"]),
    lt(attempts.finalCutoffAt, now),
  ];
  if (studentId) {
    conditions.push(eq(attempts.studentId, studentId));
  }
  const overdue = await db
    .select({ id: attempts.id })
    .from(attempts)
    .where(and(...conditions));

  for (const row of overdue) {
    await finalizeAttempt(row.id, "auto_submit_deadline");
  }
  return overdue.length;
}

export async function canManageExam(
  userId: string,
  role: string,
  organizationId: string,
  examId: string,
): Promise<boolean> {
  if (role !== "admin" && role !== "teacher") return false;
  const [row] = await db
    .select({ teacherId: courses.teacherId, organizationId: courses.organizationId })
    .from(exams)
    .innerJoin(courses, eq(courses.id, exams.courseId))
    .where(eq(exams.id, examId))
    .limit(1);
  if (!row || row.organizationId !== organizationId) return false;
  if (role === "admin") return true;
  return row.teacherId === userId;
}

export async function canStaffAttempt(
  userId: string,
  role: string,
  organizationId: string,
  attemptId: string,
): Promise<boolean> {
  if (role !== "admin" && role !== "teacher") return false;
  const [row] = await db
    .select({ teacherId: courses.teacherId, organizationId: courses.organizationId })
    .from(attempts)
    .innerJoin(exams, eq(exams.id, attempts.examId))
    .innerJoin(courses, eq(courses.id, exams.courseId))
    .where(eq(attempts.id, attemptId))
    .limit(1);
  if (!row || row.organizationId !== organizationId) return false;
  if (role === "admin") return true;
  return row.teacherId === userId;
}

export async function isStudentEnrolled(studentId: string, courseId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(and(eq(enrollments.studentId, studentId), eq(enrollments.courseId, courseId)))
    .limit(1);
  return Boolean(row);
}

export function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}
