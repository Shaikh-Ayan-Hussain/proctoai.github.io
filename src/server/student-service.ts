import crypto from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "../db/index.ts";
import {
  answers,
  appeals,
  attempts,
  consents,
  courses,
  enrollments,
  evidence,
  examQuestions,
  exams,
  notifications,
  proctoringEvents,
  questionOptions,
  questions,
  results,
  retakeGrants,
  reviewDecisions,
} from "../db/schema.ts";
import { canSubmitAppeal, computeAttemptDeadlines } from "../lib/proctoai-domain.ts";
import { HttpError, type AuthenticatedProfile } from "./auth.ts";
import {
  createNotification,
  finalizeAttempt,
  isStudentEnrolled,
  iso,
  loadSettingsMap,
  mapPgError,
  recalcAttemptRisk,
  sweepOverdueAttempts,
  writeAudit,
} from "./helpers.ts";

const ALLOWED_EVENTS = new Set([
  "TAB_SWITCH",
  "WINDOW_BLUR",
  "WINDOW_FOCUS",
  "FULLSCREEN_EXIT",
  "FULLSCREEN_ENTER",
  "NO_FACE_DETECTED",
  "MULTIPLE_FACES_DETECTED",
  "CAMERA_LOST",
  "CAMERA_RESTORED",
  "BASELINE_CAPTURED",
  "BASELINE_FAILED",
  "CLIPBOARD_ATTEMPT",
  "CONNECTION_LOST",
  "CONNECTION_RESTORED",
  "AI_UNAVAILABLE",
  "HEAD_MOVEMENT",
]);

const NON_REQUIRED_REVIEW_EVENTS = new Set([
  "WINDOW_FOCUS",
  "FULLSCREEN_ENTER",
  "CAMERA_RESTORED",
  "BASELINE_CAPTURED",
  "CONNECTION_RESTORED",
  "AI_UNAVAILABLE",
]);

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

export async function getStudentDashboardData(user: AuthenticatedProfile) {
  await sweepOverdueAttempts(user.id);

  const enrollRows = await db
    .select({
      courseId: enrollments.courseId,
      course: {
        id: courses.id,
        course_code: courses.courseCode,
        course_name: courses.courseName,
        department: courses.department,
      },
    })
    .from(enrollments)
    .innerJoin(courses, eq(courses.id, enrollments.courseId))
    .where(
      and(eq(enrollments.studentId, user.id), eq(courses.organizationId, user.organization_id)),
    );

  const enrolledCourseIds = enrollRows.map((r) => r.courseId);

  const examRows = enrolledCourseIds.length
    ? await db
        .select()
        .from(exams)
        .where(and(inArray(exams.courseId, enrolledCourseIds), ne(exams.status, "draft")))
        .orderBy(asc(exams.startTime))
    : [];

  const attemptRows = await db
    .select()
    .from(attempts)
    .where(eq(attempts.studentId, user.id))
    .orderBy(desc(attempts.createdAt));

  const attemptIds = attemptRows.map((a) => a.id);

  const [resultRows, notifRows, grantRows, decisionRows, appealRows] = await Promise.all([
    attemptIds.length
      ? db.select().from(results).where(inArray(results.attemptId, attemptIds))
      : Promise.resolve([]),
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50),
    db.select().from(retakeGrants).where(eq(retakeGrants.studentId, user.id)),
    attemptIds.length
      ? db.select().from(reviewDecisions).where(inArray(reviewDecisions.attemptId, attemptIds))
      : Promise.resolve([]),
    db.select().from(appeals).where(eq(appeals.studentId, user.id)),
  ]);

  return {
    enrollments: enrollRows.map((r) => ({
      course_id: r.courseId,
      courses: r.course,
    })),
    exams: examRows.map((e) => ({
      id: e.id,
      course_id: e.courseId,
      title: e.title,
      description: e.description,
      instructions: e.instructions,
      start_time: e.startTime.toISOString(),
      end_time: e.endTime.toISOString(),
      duration_minutes: e.durationMinutes,
      total_marks: Number(e.totalMarks),
      pass_percentage: Number(e.passPercentage),
      status: e.status,
    })),
    attempts: attemptRows.map((a) => ({
      id: a.id,
      exam_id: a.examId,
      attempt_no: a.attemptNo,
      status: a.status,
      started_at: iso(a.startedAt),
      deadline_at: iso(a.deadlineAt),
      submitted_at: iso(a.submittedAt),
      is_flagged: a.isFlagged,
      risk_score: a.riskScore,
      risk_level: a.riskLevel,
    })),
    results: resultRows.map((r) => ({
      id: r.id,
      attempt_id: r.attemptId,
      obtained_marks: Number(r.obtainedMarks),
      total_marks: Number(r.totalMarks),
      percentage: Number(r.percentage),
      grade: r.grade,
      passed: r.passed,
      graded_at: r.gradedAt.toISOString(),
      published_at: iso(r.publishedAt),
    })),
    notifications: notifRows.map((n) => ({
      id: n.id,
      user_id: n.userId,
      type: n.type,
      title: n.title,
      message: n.message,
      read_at: iso(n.readAt),
      created_at: n.createdAt.toISOString(),
    })),
    retakeGrants: grantRows.map((g) => ({
      id: g.id,
      exam_id: g.examId,
      used_attempt_id: g.usedAttemptId,
    })),
    decisions: decisionRows.map((d) => ({
      id: d.id,
      attempt_id: d.attemptId,
      decision: d.decision,
      notes: d.notes,
      decided_at: d.decidedAt.toISOString(),
    })),
    appeals: appealRows.map((ap) => ({
      id: ap.id,
      decision_id: ap.decisionId,
      attempt_id: ap.attemptId,
      reason: ap.reason,
      status: ap.status,
      response_notes: ap.responseNotes,
      created_at: ap.createdAt.toISOString(),
      responded_at: iso(ap.respondedAt),
    })),
  };
}

export async function markStudentNotificationsRead(user: AuthenticatedProfile, id?: string) {
  const now = new Date();
  if (id) {
    await db
      .update(notifications)
      .set({ readAt: now })
      .where(and(eq(notifications.id, id), eq(notifications.userId, user.id)));
  } else {
    await db
      .update(notifications)
      .set({ readAt: now })
      .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
  }
  return { ok: true };
}

export async function getExamMetaForStudent(user: AuthenticatedProfile, examId: string) {
  const [row] = await db
    .select({
      id: exams.id,
      courseId: exams.courseId,
      title: exams.title,
      description: exams.description,
      instructions: exams.instructions,
      durationMinutes: exams.durationMinutes,
      totalMarks: exams.totalMarks,
      passPercentage: exams.passPercentage,
      startTime: exams.startTime,
      endTime: exams.endTime,
      status: exams.status,
      course_code: courses.courseCode,
      course_name: courses.courseName,
      organizationId: courses.organizationId,
    })
    .from(exams)
    .innerJoin(courses, eq(courses.id, exams.courseId))
    .where(eq(exams.id, examId))
    .limit(1);

  if (!row || row.organizationId !== user.organization_id) {
    throw new HttpError(404, "Exam not found.");
  }

  if (user.role === "student") {
    const enrolled = await isStudentEnrolled(user.id, row.courseId);
    if (!enrolled) {
      throw new HttpError(403, "You are not enrolled in this course.");
    }
  }

  const settings = await loadSettingsMap(user.organization_id);
  const cameraPolicy =
    typeof settings["camera_policy"] === "string" ? settings["camera_policy"] : "block";

  return {
    exam: {
      id: row.id,
      title: row.title,
      description: row.description,
      instructions: row.instructions,
      duration_minutes: row.durationMinutes,
      total_marks: Number(row.totalMarks),
      pass_percentage: Number(row.passPercentage),
      start_time: row.startTime.toISOString(),
      end_time: row.endTime.toISOString(),
      courses: {
        course_code: row.course_code,
        course_name: row.course_name,
      },
    },
    cameraPolicy,
  };
}

export async function startStudentAttempt(
  user: AuthenticatedProfile,
  examId: string,
  input: { camera: "granted" | "denied"; noticeVersion: string; userAgent: string },
) {
  if (user.role !== "student") {
    throw new HttpError(403, "Only student accounts can start exams.");
  }

  await sweepOverdueAttempts(user.id);

  try {
    return await db.transaction(async (tx) => {
      const [exam] = await tx.select().from(exams).where(eq(exams.id, examId)).limit(1);
      if (!exam || exam.status !== "published") {
        throw new HttpError(400, "This exam is not published.");
      }

      const [course] = await tx
        .select({ organizationId: courses.organizationId })
        .from(courses)
        .where(eq(courses.id, exam.courseId))
        .limit(1);
      if (!course || course.organizationId !== user.organization_id) {
        throw new HttpError(404, "Exam not found.");
      }

      const [enr] = await tx
        .select({ id: enrollments.id })
        .from(enrollments)
        .where(and(eq(enrollments.courseId, exam.courseId), eq(enrollments.studentId, user.id)))
        .limit(1);
      if (!enr) {
        throw new HttpError(403, "You are not enrolled in this course.");
      }

      const now = new Date();
      if (now < exam.startTime) {
        throw new HttpError(400, "This exam has not started yet.");
      }
      if (now > exam.endTime) {
        throw new HttpError(400, "This exam window has ended.");
      }

      const existingRows = await tx
        .select()
        .from(attempts)
        .where(and(eq(attempts.examId, examId), eq(attempts.studentId, user.id)))
        .orderBy(desc(attempts.attemptNo));

      const active = existingRows.find((a) =>
        ["NotStarted", "InProgress", "Flagged"].includes(a.status),
      );
      if (active) {
        await tx.insert(proctoringEvents).values({
          attemptId: active.id,
          eventType: "ATTEMPT_RESUMED",
          source: "system",
          severity: "info",
          reviewStatus: "not_required",
        });
        return { attemptId: active.id };
      }

      let unusedGrantId: string | null = null;
      if (existingRows.length > 0) {
        const [grant] = await tx
          .select()
          .from(retakeGrants)
          .where(
            and(
              eq(retakeGrants.examId, examId),
              eq(retakeGrants.studentId, user.id),
              isNull(retakeGrants.usedAttemptId),
            ),
          )
          .orderBy(asc(retakeGrants.createdAt))
          .limit(1);
        if (!grant) {
          throw new HttpError(409, "You have already completed this exam.");
        }
        unusedGrantId = grant.id;
      }

      const settings = await loadSettingsMap(user.organization_id, tx);
      const cameraPolicy =
        typeof settings["camera_policy"] === "string" ? settings["camera_policy"] : "block";
      if (input.camera === "denied" && cameraPolicy === "block") {
        throw new HttpError(
          400,
          "Camera access is required to start this exam. Allow camera permission and retry.",
        );
      }

      const snapshot = {
        risk_weights: settings["risk_weights"],
        flag_threshold: settings["flag_threshold"],
        low_max: settings["low_max"],
        medium_max: settings["medium_max"],
        browser_weight: settings["browser_weight"],
        ai_weight: settings["ai_weight"],
        grade_scale: settings["grade_scale"],
        camera_policy: cameraPolicy,
        capture_interval: settings["capture_interval"],
      };

      const eqRows = await tx
        .select({ questionId: examQuestions.questionId })
        .from(examQuestions)
        .where(eq(examQuestions.examId, examId))
        .orderBy(asc(examQuestions.displayOrder));

      const rawIds = eqRows.map((r) => r.questionId);
      const questionOrder = exam.shuffleQuestions ? shuffleArray(rawIds) : rawIds;
      const { deadlineAt, finalCutoffAt } = computeAttemptDeadlines(
        now,
        exam.durationMinutes,
        exam.endTime,
      );
      const nextAttemptNo = existingRows.length + 1;

      const [created] = await tx
        .insert(attempts)
        .values({
          examId,
          studentId: user.id,
          attemptNo: nextAttemptNo,
          status: "InProgress",
          riskConfigSnapshot: snapshot,
          questionOrder,
          startedAt: now,
          deadlineAt,
          finalCutoffAt,
        })
        .returning();

      if (!created) {
        throw new HttpError(500, "Could not start the exam attempt.");
      }

      await tx.insert(consents).values({
        attemptId: created.id,
        noticeVersion: input.noticeVersion.slice(0, 40),
        userAgent: input.userAgent.slice(0, 400),
        cameraPermission: input.camera,
      });

      if (input.camera === "denied") {
        await tx.insert(proctoringEvents).values({
          attemptId: created.id,
          eventType: "CAMERA_DENIED",
          source: "webcam",
          severity: "medium",
          reviewStatus: "pending",
        });
        await recalcAttemptRisk(created.id, tx);
      }

      if (unusedGrantId) {
        await tx
          .update(retakeGrants)
          .set({ usedAttemptId: created.id })
          .where(eq(retakeGrants.id, unusedGrantId));
      }

      return { attemptId: created.id };
    });
  } catch (err) {
    throw mapPgError(err, "Could not start the exam. Please try again.");
  }
}

export async function getStudentAttemptPaper(user: AuthenticatedProfile, attemptId: string) {
  let [attempt] = await db.select().from(attempts).where(eq(attempts.id, attemptId)).limit(1);
  if (!attempt || attempt.studentId !== user.id) {
    throw new HttpError(403, "You do not have access to this exam attempt.");
  }

  if (
    ["InProgress", "Flagged"].includes(attempt.status) &&
    attempt.finalCutoffAt &&
    attempt.finalCutoffAt < new Date()
  ) {
    await finalizeAttempt(attempt.id, "auto_submit_deadline");
    [attempt] = await db.select().from(attempts).where(eq(attempts.id, attemptId)).limit(1);
    if (!attempt) throw new HttpError(404, "Attempt not found.");
  }

  const [exam] = await db.select().from(exams).where(eq(exams.id, attempt.examId)).limit(1);
  if (!exam) throw new HttpError(404, "Exam not found.");
  const [course] = await db.select().from(courses).where(eq(courses.id, exam.courseId)).limit(1);

  const orderedIds = Array.isArray(attempt.questionOrder)
    ? attempt.questionOrder.filter((id): id is string => typeof id === "string")
    : [];

  const eqRows = await db
    .select({
      questionId: examQuestions.questionId,
      marks: examQuestions.marks,
      text: questions.questionText,
      type: questions.questionType,
      topic: questions.topic,
    })
    .from(examQuestions)
    .innerJoin(questions, eq(questions.id, examQuestions.questionId))
    .where(eq(examQuestions.examId, exam.id));

  const eqMap = new Map(eqRows.map((r) => [r.questionId, r]));

  const optionRows = orderedIds.length
    ? await db
        .select({
          id: questionOptions.id,
          questionId: questionOptions.questionId,
          text: questionOptions.optionText,
          sortOrder: questionOptions.sortOrder,
        })
        .from(questionOptions)
        .where(inArray(questionOptions.questionId, orderedIds))
    : [];

  const ansRows = await db.select().from(answers).where(eq(answers.attemptId, attempt.id));
  const ansMap = new Map(ansRows.map((a) => [a.questionId, a]));

  const optionsByQ = new Map<string, typeof optionRows>();
  for (const opt of optionRows) {
    const list = optionsByQ.get(opt.questionId) ?? [];
    list.push(opt);
    optionsByQ.set(opt.questionId, list);
  }

  const compiledQuestions = orderedIds
    .map((qid) => {
      const q = eqMap.get(qid);
      if (!q) return null;
      const ans = ansMap.get(qid);
      const opts = [...(optionsByQ.get(qid) ?? [])];
      if (exam.shuffleOptions) {
        opts.sort((a, b) => {
          const ha = crypto.createHash("md5").update(`${attempt.id}${a.id}`).digest("hex");
          const hb = crypto.createHash("md5").update(`${attempt.id}${b.id}`).digest("hex");
          return ha.localeCompare(hb);
        });
      } else {
        opts.sort((a, b) => a.sortOrder - b.sortOrder);
      }

      return {
        id: q.questionId,
        text: q.text,
        type: q.type as "mcq" | "true_false" | "short",
        topic: q.topic,
        marks: Number(q.marks),
        selected: ans?.selectedOptionId ?? null,
        answer_text: ans?.answerText ?? null,
        marked: ans?.markedForReview ?? false,
        options: opts.map((o) => ({ id: o.id, text: o.text })),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const snap = attempt.riskConfigSnapshot as Record<string, unknown> | null;
  const captureInterval = Number(snap?.["capture_interval"] ?? 10);
  const cameraPolicy =
    typeof snap?.["camera_policy"] === "string" ? snap["camera_policy"] : "block";

  return {
    attempt: {
      id: attempt.id,
      status: attempt.status,
      started_at: iso(attempt.startedAt),
      deadline_at: iso(attempt.deadlineAt),
      final_cutoff_at: iso(attempt.finalCutoffAt),
      submitted_at: iso(attempt.submittedAt),
      attempt_no: attempt.attemptNo,
      risk_score: attempt.riskScore,
      capture_interval: Number.isFinite(captureInterval) ? captureInterval : 10,
      camera_policy: cameraPolicy,
      server_now: new Date().toISOString(),
    },
    exam: {
      id: exam.id,
      title: exam.title,
      course_code: course?.courseCode ?? "",
      course_name: course?.courseName ?? "",
      total_marks: Number(exam.totalMarks),
      duration_minutes: exam.durationMinutes,
      instructions: exam.instructions,
    },
    questions: compiledQuestions,
  };
}

export async function saveStudentAnswer(
  user: AuthenticatedProfile,
  attemptId: string,
  input: {
    questionId: string;
    selectedOptionId: string | null;
    answerText: string | null;
    markedForReview: boolean;
    clientSavedAt: string;
  },
) {
  const [attempt] = await db.select().from(attempts).where(eq(attempts.id, attemptId)).limit(1);
  if (!attempt || attempt.studentId !== user.id) {
    throw new HttpError(403, "You do not have access to this exam attempt.");
  }
  if (!["InProgress", "Flagged"].includes(attempt.status)) {
    throw new HttpError(409, "Answers are read-only after submission.");
  }
  const now = new Date();
  if (attempt.finalCutoffAt && now > attempt.finalCutoffAt) {
    throw new HttpError(409, "Submission deadline has passed.");
  }
  const clientSavedDate = new Date(input.clientSavedAt);
  if (
    attempt.deadlineAt &&
    now > attempt.deadlineAt &&
    (Number.isNaN(clientSavedDate.getTime()) || clientSavedDate > attempt.deadlineAt)
  ) {
    throw new HttpError(409, "Answer was saved after the deadline.");
  }

  const [eqRow] = await db
    .select({ questionId: examQuestions.questionId })
    .from(examQuestions)
    .where(
      and(eq(examQuestions.examId, attempt.examId), eq(examQuestions.questionId, input.questionId)),
    )
    .limit(1);
  if (!eqRow) {
    throw new HttpError(400, "Invalid question for this exam.");
  }

  if (input.selectedOptionId) {
    const [optRow] = await db
      .select({ id: questionOptions.id })
      .from(questionOptions)
      .where(
        and(
          eq(questionOptions.id, input.selectedOptionId),
          eq(questionOptions.questionId, input.questionId),
        ),
      )
      .limit(1);
    if (!optRow) {
      throw new HttpError(400, "Selected option does not belong to this question.");
    }
  }

  await db
    .insert(answers)
    .values({
      attemptId,
      questionId: input.questionId,
      selectedOptionId: input.selectedOptionId,
      answerText: input.answerText,
      markedForReview: input.markedForReview,
      clientSavedAt: Number.isNaN(clientSavedDate.getTime()) ? now : clientSavedDate,
      serverSavedAt: now,
    })
    .onConflictDoUpdate({
      target: [answers.attemptId, answers.questionId],
      set: {
        selectedOptionId: input.selectedOptionId,
        answerText: input.answerText,
        markedForReview: input.markedForReview,
        clientSavedAt: Number.isNaN(clientSavedDate.getTime()) ? now : clientSavedDate,
        serverSavedAt: now,
      },
    });

  return { ok: true, server_saved_at: now.toISOString() };
}

export async function logStudentProctoringEvent(
  user: AuthenticatedProfile,
  attemptId: string,
  input: {
    eventType: string;
    source: string;
    severity: string;
    metadata: Record<string, unknown>;
  },
) {
  const [attempt] = await db.select().from(attempts).where(eq(attempts.id, attemptId)).limit(1);
  if (!attempt || attempt.studentId !== user.id) {
    throw new HttpError(403, "Forbidden.");
  }
  if (!["InProgress", "Flagged"].includes(attempt.status)) {
    return { accepted: false, reason: "attempt_closed", risk_score: attempt.riskScore };
  }
  if (!ALLOWED_EVENTS.has(input.eventType)) {
    throw new HttpError(400, "Invalid proctoring event type.");
  }

  const oneMinuteAgo = new Date(Date.now() - 60_000);
  const [recentRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(proctoringEvents)
    .where(
      and(
        eq(proctoringEvents.attemptId, attemptId),
        sql`${proctoringEvents.eventTime} > ${oneMinuteAgo}`,
      ),
    );

  if (Number(recentRow?.total ?? 0) >= 60) {
    return { accepted: false, reason: "rate_limited", risk_score: attempt.riskScore };
  }

  const reviewStatus = NON_REQUIRED_REVIEW_EVENTS.has(input.eventType) ? "not_required" : "pending";

  const [ev] = await db
    .insert(proctoringEvents)
    .values({
      attemptId,
      eventType: input.eventType,
      source: input.source || "browser",
      severity: input.severity || "low",
      metadata: input.metadata ?? {},
      reviewStatus,
    })
    .returning();

  if (!ev) {
    throw new HttpError(500, "Could not log proctoring event.");
  }

  const updated = await recalcAttemptRisk(attemptId);
  return {
    accepted: true,
    event_id: ev.id,
    risk_score: updated.riskScore,
    risk_level: updated.riskLevel,
  };
}

export async function uploadStudentEvidenceFrame(
  user: AuthenticatedProfile,
  input: { attemptId: string; eventId: string; fileName: string; dataUrl: string },
) {
  const [attempt] = await db
    .select()
    .from(attempts)
    .where(eq(attempts.id, input.attemptId))
    .limit(1);
  if (!attempt || attempt.studentId !== user.id) {
    throw new HttpError(403, "Forbidden.");
  }
  const [eventRow] = await db
    .select({ id: proctoringEvents.id })
    .from(proctoringEvents)
    .where(
      and(eq(proctoringEvents.id, input.eventId), eq(proctoringEvents.attemptId, input.attemptId)),
    )
    .limit(1);
  if (!eventRow) {
    throw new HttpError(404, "Event not found for this attempt.");
  }
  if (!input.dataUrl.startsWith("data:image/") || !input.dataUrl.includes(";base64,")) {
    throw new HttpError(400, "Invalid image format.");
  }
  if (input.dataUrl.length > 350_000) {
    throw new HttpError(413, "Evidence snapshot exceeds maximum size.");
  }

  const mimeMatch = input.dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
  const mimeType = mimeMatch?.[1] ?? "image/jpeg";
  const settings = await loadSettingsMap(user.organization_id);
  const retentionDays = Number(settings["retention_days"] ?? 30);
  const retentionUntil = new Date(Date.now() + retentionDays * 86_400_000);
  const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "snapshot.jpg";
  const storagePath = `${input.attemptId}/${Date.now()}-${safeName}`;

  const [row] = await db
    .insert(evidence)
    .values({
      eventId: input.eventId,
      attemptId: input.attemptId,
      storagePath,
      mimeType,
      imageData: input.dataUrl,
      retentionUntil,
    })
    .returning({ id: evidence.id, storagePath: evidence.storagePath });

  return { ok: true, id: row?.id, storage_path: row?.storagePath };
}

export async function withdrawStudentCameraConsent(user: AuthenticatedProfile, attemptId: string) {
  const [attempt] = await db.select().from(attempts).where(eq(attempts.id, attemptId)).limit(1);
  if (!attempt || attempt.studentId !== user.id) {
    throw new HttpError(403, "Forbidden.");
  }

  await db
    .update(consents)
    .set({ withdrawnAt: new Date() })
    .where(and(eq(consents.attemptId, attemptId), isNull(consents.withdrawnAt)));

  await db.insert(proctoringEvents).values({
    attemptId,
    eventType: "CAMERA_LOST",
    source: "webcam",
    severity: "medium",
    metadata: { reason: "consent_withdrawn" },
  });

  await recalcAttemptRisk(attemptId);
  return { ok: true };
}

export async function submitStudentAttempt(user: AuthenticatedProfile, attemptId: string) {
  let [attempt] = await db.select().from(attempts).where(eq(attempts.id, attemptId)).limit(1);
  if (!attempt || attempt.studentId !== user.id) {
    throw new HttpError(403, "Forbidden.");
  }

  if (["InProgress", "Flagged"].includes(attempt.status)) {
    const reason =
      attempt.deadlineAt && new Date() > attempt.deadlineAt ? "auto_submit_deadline" : "manual";
    await finalizeAttempt(attemptId, reason);
    [attempt] = await db.select().from(attempts).where(eq(attempts.id, attemptId)).limit(1);
  }

  return {
    status: attempt?.status ?? "Submitted",
    submitted_at: iso(attempt?.submittedAt) ?? new Date().toISOString(),
  };
}

export async function submitStudentAppeal(
  user: AuthenticatedProfile,
  attemptId: string,
  reason: string,
) {
  const trimmed = reason.trim();
  if (trimmed.length < 10) {
    throw new HttpError(400, "Please explain your appeal (minimum 10 characters).");
  }

  const [attempt] = await db.select().from(attempts).where(eq(attempts.id, attemptId)).limit(1);
  if (!attempt || attempt.studentId !== user.id) {
    throw new HttpError(403, "Forbidden.");
  }

  const [decision] = await db
    .select()
    .from(reviewDecisions)
    .where(eq(reviewDecisions.attemptId, attemptId))
    .limit(1);
  const [resultRow] = await db
    .select()
    .from(results)
    .where(eq(results.attemptId, attemptId))
    .limit(1);
  const [existingAppeal] = decision
    ? await db
        .select({ id: appeals.id })
        .from(appeals)
        .where(eq(appeals.decisionId, decision.id))
        .limit(1)
    : [];

  const check = canSubmitAppeal({
    decision:
      decision?.decision === "cleared" || decision?.decision === "flagged_confirmed"
        ? decision.decision
        : null,
    publishedAt: resultRow?.publishedAt ?? null,
    now: new Date(),
    hasExistingAppeal: Boolean(existingAppeal),
  });

  if (!check.allowed || !decision) {
    throw new HttpError(400, check.reason ?? "This attempt is not eligible for an appeal.");
  }

  try {
    const created = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(appeals)
        .values({
          decisionId: decision.id,
          attemptId,
          studentId: user.id,
          reason: trimmed,
        })
        .returning({ id: appeals.id });

      const [courseRow] = await tx
        .select({ teacherId: courses.teacherId })
        .from(exams)
        .innerJoin(courses, eq(courses.id, exams.courseId))
        .where(eq(exams.id, attempt.examId))
        .limit(1);

      if (courseRow?.teacherId) {
        await createNotification(
          tx,
          courseRow.teacherId,
          "appeal",
          "New appeal submitted",
          "A student submitted an appeal against a confirmed integrity flag.",
        );
      }

      await writeAudit(
        tx,
        user.organization_id,
        user.id,
        "appeal.submitted",
        "attempt",
        attemptId,
        {
          appeal_id: inserted?.id ?? null,
        },
      );

      return inserted;
    });

    return { id: created?.id };
  } catch (err) {
    throw mapPgError(err, "Could not submit your appeal. Please try again.");
  }
}
