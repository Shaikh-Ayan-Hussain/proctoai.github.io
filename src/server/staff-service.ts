import { and, desc, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { db } from "../db/index.ts";
import {
  aiPredictions,
  answers,
  appeals,
  attempts,
  auditLogs,
  courses,
  enrollments,
  evidence,
  examQuestions,
  exams,
  organizations,
  proctoringEvents,
  profiles,
  questionOptions,
  questions,
  results,
  retakeGrants,
  reviewDecisions,
  systemSettings,
  userRoles,
} from "../db/schema.ts";
import {
  computeLetterGrade,
  validateExamSchedule,
  validatePasswordPolicy,
  type UserRole,
} from "../lib/proctoai-domain.ts";
import {
  hashPassword,
  HttpError,
  signEvidenceUrlToken,
  verifyEvidenceUrlToken,
  type AuthenticatedProfile,
} from "./auth.ts";
import {
  canManageExam,
  canStaffAttempt,
  createNotification,
  iso,
  loadSettingsMap,
  mapPgError,
  parseGradeScale,
  recalcAttemptRisk,
  sweepOverdueAttempts,
  writeAudit,
} from "./helpers.ts";

export async function getStaffWorkspace(user: AuthenticatedProfile) {
  await sweepOverdueAttempts();
  const isAdmin = user.role === "admin";

  const [orgCourses, orgProfiles] = await Promise.all([
    isAdmin
      ? db
          .select()
          .from(courses)
          .where(eq(courses.organizationId, user.organization_id))
          .orderBy(desc(courses.createdAt))
      : db
          .select()
          .from(courses)
          .where(
            and(eq(courses.organizationId, user.organization_id), eq(courses.teacherId, user.id)),
          )
          .orderBy(desc(courses.createdAt)),
    db
      .select({
        id: profiles.id,
        full_name: profiles.fullName,
        email: profiles.email,
        user_code: profiles.userCode,
        department: profiles.department,
        semester: profiles.semester,
        status: profiles.status,
        created_at: profiles.createdAt,
      })
      .from(profiles)
      .where(eq(profiles.organizationId, user.organization_id)),
  ]);

  const courseIdList = orgCourses.map((c) => c.id);
  const orgProfileIds = orgProfiles.map((p) => p.id);

  const [filteredExams, filteredQuestions, filteredEnrollments, orgRoles] = await Promise.all([
    courseIdList.length
      ? db
          .select()
          .from(exams)
          .where(inArray(exams.courseId, courseIdList))
          .orderBy(desc(exams.createdAt))
      : Promise.resolve([]),
    courseIdList.length
      ? db
          .select()
          .from(questions)
          .where(inArray(questions.courseId, courseIdList))
          .orderBy(desc(questions.createdAt))
      : Promise.resolve([]),
    courseIdList.length
      ? db.select().from(enrollments).where(inArray(enrollments.courseId, courseIdList))
      : Promise.resolve([]),
    orgProfileIds.length
      ? db
          .select({ user_id: userRoles.userId, role: userRoles.role })
          .from(userRoles)
          .where(inArray(userRoles.userId, orgProfileIds))
      : Promise.resolve([]),
  ]);

  const questionIds = filteredQuestions.map((q) => q.id);
  const examIds = filteredExams.map((e) => e.id);

  const [allOptions, filteredAttempts] = await Promise.all([
    questionIds.length
      ? db.select().from(questionOptions).where(inArray(questionOptions.questionId, questionIds))
      : Promise.resolve([]),
    examIds.length
      ? db
          .select()
          .from(attempts)
          .where(inArray(attempts.examId, examIds))
          .orderBy(desc(attempts.createdAt))
      : Promise.resolve([]),
  ]);

  const attemptIds = filteredAttempts.map((a) => a.id);

  const [filteredEvents, filteredResults, filteredDecisions, filteredAppeals, filteredEvidence] =
    attemptIds.length
      ? await Promise.all([
          db
            .select()
            .from(proctoringEvents)
            .where(inArray(proctoringEvents.attemptId, attemptIds))
            .orderBy(desc(proctoringEvents.eventTime))
            .limit(400),
          db.select().from(results).where(inArray(results.attemptId, attemptIds)),
          db.select().from(reviewDecisions).where(inArray(reviewDecisions.attemptId, attemptIds)),
          db
            .select()
            .from(appeals)
            .where(inArray(appeals.attemptId, attemptIds))
            .orderBy(desc(appeals.createdAt)),
          db
            .select({
              id: evidence.id,
              eventId: evidence.eventId,
              attemptId: evidence.attemptId,
              storagePath: evidence.storagePath,
              mimeType: evidence.mimeType,
              capturedAt: evidence.capturedAt,
              retentionUntil: evidence.retentionUntil,
              legalHold: evidence.legalHold,
            })
            .from(evidence)
            .where(inArray(evidence.attemptId, attemptIds)),
        ])
      : [[], [], [], [], []];

  const filteredEventIds = filteredEvents.map((ev) => ev.id);
  const filteredPredictions = filteredEventIds.length
    ? await db.select().from(aiPredictions).where(inArray(aiPredictions.eventId, filteredEventIds))
    : [];

  const profileMap = new Map(orgProfiles.map((p) => [p.id, p]));
  const optionsByQ = new Map<string, typeof allOptions>();
  for (const o of allOptions) {
    const list = optionsByQ.get(o.questionId) ?? [];
    list.push(o);
    optionsByQ.set(o.questionId, list);
  }

  const roleByUserId = new Map(orgRoles.map((r) => [r.user_id, r.role]));
  const scopedProfiles = isAdmin
    ? orgProfiles
    : orgProfiles.filter((p) => p.id === user.id || roleByUserId.get(p.id) === "student");
  const scopedProfileIds = new Set(scopedProfiles.map((p) => p.id));
  const scopedRoles = isAdmin ? orgRoles : orgRoles.filter((r) => scopedProfileIds.has(r.user_id));

  const allCourses = orgCourses;
  const allQuestions = filteredQuestions;
  const allResults = filteredResults;
  const allDecisions = filteredDecisions;
  const allAppeals = filteredAppeals;
  const allEnrollments = filteredEnrollments;
  const allEvidence = filteredEvidence;
  const allPredictions = filteredPredictions;

  return {
    courses: allCourses.map((c) => {
      const t = profileMap.get(c.teacherId);
      return {
        id: c.id,
        course_code: c.courseCode,
        course_name: c.courseName,
        department: c.department,
        teacher_id: c.teacherId,
        created_at: c.createdAt.toISOString(),
        teacher: t
          ? { id: t.id, full_name: t.full_name, user_code: t.user_code, email: t.email }
          : null,
      };
    }),
    exams: filteredExams.map((e) => ({
      id: e.id,
      course_id: e.courseId,
      created_by: e.createdBy,
      title: e.title,
      description: e.description,
      instructions: e.instructions,
      start_time: e.startTime.toISOString(),
      end_time: e.endTime.toISOString(),
      duration_minutes: e.durationMinutes,
      total_marks: Number(e.totalMarks),
      pass_percentage: Number(e.passPercentage),
      shuffle_questions: e.shuffleQuestions,
      shuffle_options: e.shuffleOptions,
      status: e.status,
      created_at: e.createdAt.toISOString(),
    })),
    questions: allQuestions.map((q) => ({
      id: q.id,
      course_id: q.courseId,
      question_type: q.questionType,
      question_text: q.questionText,
      topic: q.topic,
      difficulty: q.difficulty,
      marks: Number(q.marks),
      created_by: q.createdBy,
      created_at: q.createdAt.toISOString(),
      question_options: (optionsByQ.get(q.id) ?? [])
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((o) => ({
          id: o.id,
          question_id: o.questionId,
          option_text: o.optionText,
          is_correct: o.isCorrect,
          sort_order: o.sortOrder,
        })),
    })),
    attempts: filteredAttempts.map((a) => {
      const s = profileMap.get(a.studentId);
      return {
        id: a.id,
        exam_id: a.examId,
        student_id: a.studentId,
        attempt_no: a.attemptNo,
        status: a.status,
        is_flagged: a.isFlagged,
        started_at: iso(a.startedAt),
        deadline_at: iso(a.deadlineAt),
        submitted_at: iso(a.submittedAt),
        submit_reason: a.submitReason,
        risk_score: a.riskScore,
        risk_level: a.riskLevel,
        ai_fallback: a.aiFallback,
        legal_hold: a.legalHold,
        created_at: a.createdAt.toISOString(),
        student: s
          ? {
              id: s.id,
              full_name: s.full_name,
              email: s.email,
              user_code: s.user_code,
              department: s.department,
              semester: s.semester,
            }
          : null,
      };
    }),
    events: filteredEvents.map((ev) => ({
      id: ev.id,
      attempt_id: ev.attemptId,
      event_type: ev.eventType,
      source: ev.source,
      severity: ev.severity,
      metadata: ev.metadata,
      event_time: ev.eventTime.toISOString(),
      review_status: ev.reviewStatus,
      reviewer_notes: ev.reviewerNotes,
      reviewed_by: ev.reviewedBy,
      reviewed_at: iso(ev.reviewedAt),
    })),
    results: allResults.map((r) => ({
      id: r.id,
      attempt_id: r.attemptId,
      obtained_marks: Number(r.obtainedMarks),
      total_marks: Number(r.totalMarks),
      percentage: Number(r.percentage),
      grade: r.grade,
      passed: r.passed,
      graded_at: r.gradedAt.toISOString(),
      published_at: iso(r.publishedAt),
      published_by: r.publishedBy,
    })),
    decisions: allDecisions.map((d) => ({
      id: d.id,
      attempt_id: d.attemptId,
      reviewer_id: d.reviewerId,
      decision: d.decision,
      notes: d.notes,
      decided_at: d.decidedAt.toISOString(),
    })),
    appeals: allAppeals.map((ap) => ({
      id: ap.id,
      decision_id: ap.decisionId,
      attempt_id: ap.attemptId,
      student_id: ap.studentId,
      reason: ap.reason,
      status: ap.status,
      response_notes: ap.responseNotes,
      responded_by: ap.respondedBy,
      created_at: ap.createdAt.toISOString(),
      responded_at: iso(ap.respondedAt),
    })),
    enrollments: allEnrollments.map((en) => {
      const s = profileMap.get(en.studentId);
      return {
        id: en.id,
        course_id: en.courseId,
        student_id: en.studentId,
        enrolled_at: en.enrolledAt.toISOString(),
        student: s
          ? {
              id: s.id,
              full_name: s.full_name,
              email: s.email,
              user_code: s.user_code,
              department: s.department,
              semester: s.semester,
            }
          : null,
      };
    }),
    evidence: allEvidence.map((ev) => ({
      id: ev.id,
      event_id: ev.eventId,
      attempt_id: ev.attemptId,
      storage_path: ev.storagePath,
      mime_type: ev.mimeType,
      captured_at: ev.capturedAt.toISOString(),
      retention_until: iso(ev.retentionUntil),
      legal_hold: ev.legalHold,
    })),
    aiPredictions: allPredictions.map((p) => ({
      id: p.id,
      event_id: p.eventId,
      model_type: p.modelType,
      prediction_label: p.predictionLabel,
      confidence: Number(p.confidence),
      risk_score: Number(p.riskScore),
      model_version: p.modelVersion,
      created_at: p.createdAt.toISOString(),
    })),
    profiles: scopedProfiles.map((p) => ({
      ...p,
      created_at: p.created_at.toISOString(),
    })),
    userRoles: scopedRoles,
  };
}

export async function saveCourseStaff(
  user: AuthenticatedProfile,
  input: {
    id?: string | undefined;
    course_code: string;
    course_name: string;
    department?: string | null | undefined;
    teacher_id?: string | undefined;
  },
) {
  const targetTeacherId = user.role === "admin" && input.teacher_id ? input.teacher_id : user.id;
  const [teacherRow] = await db
    .select({ role: userRoles.role, organizationId: profiles.organizationId })
    .from(profiles)
    .innerJoin(userRoles, eq(userRoles.userId, profiles.id))
    .where(eq(profiles.id, targetTeacherId))
    .limit(1);
  if (
    !teacherRow ||
    teacherRow.role !== "teacher" ||
    teacherRow.organizationId !== user.organization_id
  ) {
    throw new HttpError(
      400,
      "Assign an authorized teacher account from your school to this course.",
    );
  }

  try {
    if (input.id) {
      const [existing] = await db.select().from(courses).where(eq(courses.id, input.id)).limit(1);
      if (!existing || existing.organizationId !== user.organization_id) {
        throw new HttpError(404, "Course not found.");
      }
      if (user.role !== "admin" && existing.teacherId !== user.id) {
        throw new HttpError(403, "You do not have permission to edit this course.");
      }
      await db
        .update(courses)
        .set({
          courseCode: input.course_code.trim().toUpperCase(),
          courseName: input.course_name.trim(),
          department: input.department?.trim() || null,
          teacherId: targetTeacherId,
        })
        .where(eq(courses.id, input.id));
      return { id: input.id };
    }

    const [created] = await db
      .insert(courses)
      .values({
        organizationId: user.organization_id,
        courseCode: input.course_code.trim().toUpperCase(),
        courseName: input.course_name.trim(),
        department: input.department?.trim() || null,
        teacherId: targetTeacherId,
      })
      .returning({ id: courses.id });

    return { id: created?.id };
  } catch (err) {
    throw mapPgError(err, "Could not save course.");
  }
}

export async function deleteCourseStaff(user: AuthenticatedProfile, courseId: string) {
  const [existing] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
  if (!existing || existing.organizationId !== user.organization_id) {
    throw new HttpError(404, "Course not found.");
  }
  if (user.role !== "admin" && existing.teacherId !== user.id) {
    throw new HttpError(403, "Forbidden.");
  }
  try {
    await db.delete(courses).where(eq(courses.id, courseId));
    return { ok: true };
  } catch (err) {
    throw mapPgError(err, "Could not delete course.");
  }
}

export async function enrollStudentStaff(
  user: AuthenticatedProfile,
  courseId: string,
  studentId: string,
) {
  const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
  if (!course || course.organizationId !== user.organization_id) {
    throw new HttpError(404, "Course not found.");
  }
  if (user.role !== "admin" && course.teacherId !== user.id) {
    throw new HttpError(403, "You do not have permission to manage enrollments for this course.");
  }
  const [studentRow] = await db
    .select({ role: userRoles.role, organizationId: profiles.organizationId })
    .from(profiles)
    .innerJoin(userRoles, eq(userRoles.userId, profiles.id))
    .where(eq(profiles.id, studentId))
    .limit(1);
  if (
    !studentRow ||
    studentRow.role !== "student" ||
    studentRow.organizationId !== user.organization_id
  ) {
    throw new HttpError(400, "Only student accounts from your school can be enrolled.");
  }

  try {
    const [created] = await db
      .insert(enrollments)
      .values({ courseId, studentId })
      .returning({ id: enrollments.id });
    return { id: created?.id };
  } catch (err) {
    throw mapPgError(err, "Could not enroll student.");
  }
}

export async function unenrollStudentStaff(user: AuthenticatedProfile, enrollmentId: string) {
  const [enr] = await db
    .select({
      id: enrollments.id,
      teacherId: courses.teacherId,
      organizationId: courses.organizationId,
    })
    .from(enrollments)
    .innerJoin(courses, eq(courses.id, enrollments.courseId))
    .where(eq(enrollments.id, enrollmentId))
    .limit(1);
  if (!enr || enr.organizationId !== user.organization_id) {
    throw new HttpError(404, "Enrollment not found.");
  }
  if (user.role !== "admin" && enr.teacherId !== user.id) {
    throw new HttpError(403, "Forbidden.");
  }
  await db.delete(enrollments).where(eq(enrollments.id, enrollmentId));
  return { ok: true };
}

export async function saveStaffQuestion(
  user: AuthenticatedProfile,
  input: {
    id?: string | null | undefined;
    course_id: string;
    question_type: "mcq" | "true_false" | "short";
    question_text: string;
    topic?: string | null | undefined;
    difficulty: string;
    marks: number;
    options?: Array<{ option_text: string; is_correct: boolean }> | undefined;
  },
) {
  const [course] = await db.select().from(courses).where(eq(courses.id, input.course_id)).limit(1);
  if (!course || course.organizationId !== user.organization_id) {
    throw new HttpError(404, "Course not found.");
  }
  if (user.role !== "admin" && course.teacherId !== user.id) {
    throw new HttpError(403, "Forbidden.");
  }
  if (!input.question_text.trim() || !Number.isFinite(input.marks) || input.marks <= 0) {
    throw new HttpError(400, "Question text and positive marks are required.");
  }

  const opts = input.options ?? [];
  if (input.question_type !== "short") {
    if (opts.length < 2 || opts.length > 6) {
      throw new HttpError(400, "Use 2 to 6 options.");
    }
    if (input.question_type === "true_false" && opts.length !== 2) {
      throw new HttpError(400, "True/False requires two options.");
    }
    if (opts.filter((o) => o.is_correct).length !== 1) {
      throw new HttpError(400, "Select exactly one correct answer.");
    }
    if (opts.some((o) => !o.option_text.trim())) {
      throw new HttpError(400, "All options need text.");
    }
  }

  return db.transaction(async (tx) => {
    let qId = input.id?.trim() || "";
    if (qId) {
      const [existing] = await tx
        .select({
          id: questions.id,
          teacherId: courses.teacherId,
          organizationId: courses.organizationId,
        })
        .from(questions)
        .innerJoin(courses, eq(courses.id, questions.courseId))
        .where(eq(questions.id, qId))
        .limit(1);
      if (!existing || existing.organizationId !== user.organization_id) {
        throw new HttpError(404, "Question not found.");
      }
      if (user.role !== "admin" && existing.teacherId !== user.id)
        throw new HttpError(403, "Forbidden.");

      const [usedInAttempt] = await tx
        .select({ id: attempts.id })
        .from(examQuestions)
        .innerJoin(attempts, eq(attempts.examId, examQuestions.examId))
        .where(eq(examQuestions.questionId, qId))
        .limit(1);
      if (usedInAttempt) {
        throw new HttpError(409, "Question locked: an exam attempt has started.");
      }

      await tx
        .update(questions)
        .set({
          courseId: input.course_id,
          questionType: input.question_type,
          questionText: input.question_text.trim(),
          topic: input.topic?.trim() || null,
          difficulty: input.difficulty || "medium",
          marks: String(input.marks),
        })
        .where(eq(questions.id, qId));

      await tx.delete(questionOptions).where(eq(questionOptions.questionId, qId));
    } else {
      const [created] = await tx
        .insert(questions)
        .values({
          courseId: input.course_id,
          questionType: input.question_type,
          questionText: input.question_text.trim(),
          topic: input.topic?.trim() || null,
          difficulty: input.difficulty || "medium",
          marks: String(input.marks),
          createdBy: user.id,
        })
        .returning({ id: questions.id });
      if (!created) throw new HttpError(500, "Could not save question.");
      qId = created.id;
    }

    if (input.question_type !== "short") {
      for (let i = 0; i < opts.length; i++) {
        const opt = opts[i]!;
        await tx.insert(questionOptions).values({
          questionId: qId,
          optionText: opt.option_text.trim(),
          isCorrect: opt.is_correct,
          sortOrder: i + 1,
        });
      }
    }

    await writeAudit(tx, user.organization_id, user.id, "question.saved", "question", qId, {});
    return { id: qId };
  });
}

export async function deleteStaffQuestion(user: AuthenticatedProfile, questionId: string) {
  const [existing] = await db
    .select({
      id: questions.id,
      teacherId: courses.teacherId,
      organizationId: courses.organizationId,
    })
    .from(questions)
    .innerJoin(courses, eq(courses.id, questions.courseId))
    .where(eq(questions.id, questionId))
    .limit(1);
  if (!existing || existing.organizationId !== user.organization_id) {
    throw new HttpError(404, "Question not found.");
  }
  if (user.role !== "admin" && existing.teacherId !== user.id)
    throw new HttpError(403, "Forbidden.");

  const [used] = await db
    .select({ id: examQuestions.examId })
    .from(examQuestions)
    .where(eq(examQuestions.questionId, questionId))
    .limit(1);
  if (used) {
    throw new HttpError(409, "This question is used in an exam. Remove it from the exam first.");
  }
  try {
    await db.delete(questions).where(eq(questions.id, questionId));
    return { ok: true };
  } catch (err) {
    throw mapPgError(err, "Could not delete question.");
  }
}

export async function getStaffExamDetails(user: AuthenticatedProfile, examId: string) {
  const allowed = await canManageExam(user.id, user.role, user.organization_id, examId);
  if (!allowed) throw new HttpError(403, "Forbidden.");

  const [exam] = await db.select().from(exams).where(eq(exams.id, examId)).limit(1);
  if (!exam) throw new HttpError(404, "Exam not found.");

  const eqRows = await db
    .select({
      question_id: examQuestions.questionId,
      marks: examQuestions.marks,
      display_order: examQuestions.displayOrder,
    })
    .from(examQuestions)
    .where(eq(examQuestions.examId, examId))
    .orderBy(examQuestions.displayOrder);

  const [attemptCountRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(attempts)
    .where(eq(attempts.examId, examId));

  return {
    exam: {
      id: exam.id,
      course_id: exam.courseId,
      title: exam.title,
      description: exam.description,
      instructions: exam.instructions,
      start_time: exam.startTime.toISOString(),
      end_time: exam.endTime.toISOString(),
      duration_minutes: exam.durationMinutes,
      total_marks: Number(exam.totalMarks),
      pass_percentage: Number(exam.passPercentage),
      shuffle_questions: exam.shuffleQuestions,
      shuffle_options: exam.shuffleOptions,
      status: exam.status,
    },
    questionIds: eqRows.map((r) => r.question_id),
    hasAttempts: Number(attemptCountRow?.total ?? 0) > 0,
  };
}

export async function saveStaffExam(
  user: AuthenticatedProfile,
  input: {
    id?: string | null | undefined;
    course_id: string;
    title: string;
    description?: string | null | undefined;
    instructions?: string | null | undefined;
    start_time: string;
    end_time: string;
    duration_minutes: number;
    pass_percentage: number;
    shuffle_questions?: boolean | undefined;
    shuffle_options?: boolean | undefined;
    question_ids: string[];
  },
  publish: boolean,
) {
  const [course] = await db.select().from(courses).where(eq(courses.id, input.course_id)).limit(1);
  if (!course || course.organizationId !== user.organization_id) {
    throw new HttpError(404, "Course not found.");
  }
  if (user.role !== "admin" && course.teacherId !== user.id) throw new HttpError(403, "Forbidden.");

  const startTime = new Date(input.start_time);
  const endTime = new Date(input.end_time);
  if (
    !input.title.trim() ||
    Number.isNaN(startTime.getTime()) ||
    Number.isNaN(endTime.getTime()) ||
    endTime <= startTime ||
    input.duration_minutes <= 0
  ) {
    throw new HttpError(400, "Enter a title and valid examination window.");
  }
  if (input.duration_minutes > (endTime.getTime() - startTime.getTime()) / 60_000) {
    throw new HttpError(400, "Duration must fit inside the exam window.");
  }
  if (input.pass_percentage < 1 || input.pass_percentage > 100) {
    throw new HttpError(400, "Pass percentage must be 1 to 100.");
  }

  return db.transaction(async (tx) => {
    let examId = input.id?.trim() || "";
    if (examId) {
      const [existing] = await tx.select().from(exams).where(eq(exams.id, examId)).limit(1);
      if (!existing) throw new HttpError(404, "Exam not found.");
      const canEdit = await canManageExam(user.id, user.role, user.organization_id, examId);
      if (!canEdit) throw new HttpError(403, "Forbidden.");

      const [attemptRow] = await tx
        .select({ id: attempts.id })
        .from(attempts)
        .where(eq(attempts.examId, examId))
        .limit(1);
      if (attemptRow) {
        throw new HttpError(409, "Exam locked: an attempt has started.");
      }

      await tx
        .update(exams)
        .set({
          courseId: input.course_id,
          title: input.title.trim(),
          description: input.description?.trim() || null,
          instructions: input.instructions?.trim() || null,
          startTime,
          endTime,
          durationMinutes: input.duration_minutes,
          passPercentage: String(input.pass_percentage),
          shuffleQuestions: input.shuffle_questions ?? true,
          shuffleOptions: input.shuffle_options ?? true,
        })
        .where(eq(exams.id, examId));

      await tx.delete(examQuestions).where(eq(examQuestions.examId, examId));
    } else {
      const [created] = await tx
        .insert(exams)
        .values({
          courseId: input.course_id,
          createdBy: user.id,
          title: input.title.trim(),
          description: input.description?.trim() || null,
          instructions: input.instructions?.trim() || null,
          startTime,
          endTime,
          durationMinutes: input.duration_minutes,
          passPercentage: String(input.pass_percentage),
          shuffleQuestions: input.shuffle_questions ?? true,
          shuffleOptions: input.shuffle_options ?? true,
        })
        .returning({ id: exams.id });
      if (!created) throw new HttpError(500, "Could not create exam.");
      examId = created.id;
    }

    const qIds = Array.from(new Set(input.question_ids));
    const qRows = qIds.length
      ? await tx
          .select({ id: questions.id, courseId: questions.courseId, marks: questions.marks })
          .from(questions)
          .where(inArray(questions.id, qIds))
      : [];
    const qMap = new Map(qRows.map((q) => [q.id, q]));

    let totalMarks = 0;
    for (let i = 0; i < qIds.length; i++) {
      const qid = qIds[i]!;
      const q = qMap.get(qid);
      if (!q || q.courseId !== input.course_id) {
        throw new HttpError(400, "Questions must belong to the selected course.");
      }
      totalMarks += Number(q.marks);
      await tx.insert(examQuestions).values({
        examId,
        questionId: qid,
        marks: q.marks,
        displayOrder: i + 1,
      });
    }

    await tx
      .update(exams)
      .set({ totalMarks: String(totalMarks) })
      .where(eq(exams.id, examId));

    if (publish) {
      const schedCheck = validateExamSchedule(
        startTime.toISOString(),
        endTime.toISOString(),
        input.duration_minutes,
        qIds.length,
      );
      if (!schedCheck.valid) {
        throw new HttpError(400, schedCheck.reason ?? "Invalid exam schedule.");
      }
      await tx.update(exams).set({ status: "published" }).where(eq(exams.id, examId));
      const enrolled = await tx
        .select({ studentId: enrollments.studentId })
        .from(enrollments)
        .where(eq(enrollments.courseId, input.course_id));
      for (const s of enrolled) {
        await createNotification(
          tx,
          s.studentId,
          "exam",
          "New exam published",
          `${input.title.trim()} is scheduled for ${startTime.toUTCString()}.`,
        );
      }
      await writeAudit(tx, user.organization_id, user.id, "exam.published", "exam", examId, {});
    }

    await writeAudit(tx, user.organization_id, user.id, "exam.saved", "exam", examId, {});
    return { id: examId };
  });
}

export async function publishOrCloseExamStaff(
  user: AuthenticatedProfile,
  examId: string,
  action: "publish" | "close",
) {
  const allowed = await canManageExam(user.id, user.role, user.organization_id, examId);
  if (!allowed) throw new HttpError(403, "Forbidden.");

  const [exam] = await db.select().from(exams).where(eq(exams.id, examId)).limit(1);
  if (!exam) throw new HttpError(404, "Exam not found.");

  if (action === "close") {
    await db.update(exams).set({ status: "closed" }).where(eq(exams.id, examId));
    return { ok: true };
  }

  const eqRows = await db.select().from(examQuestions).where(eq(examQuestions.examId, examId));
  const sched = validateExamSchedule(
    exam.startTime.toISOString(),
    exam.endTime.toISOString(),
    exam.durationMinutes,
    eqRows.length,
  );
  if (!sched.valid) {
    throw new HttpError(400, sched.reason ?? "Cannot publish exam.");
  }

  await db.transaction(async (tx) => {
    await tx.update(exams).set({ status: "published" }).where(eq(exams.id, examId));
    const enrolled = await tx
      .select({ studentId: enrollments.studentId })
      .from(enrollments)
      .where(eq(enrollments.courseId, exam.courseId));
    for (const s of enrolled) {
      await createNotification(
        tx,
        s.studentId,
        "exam",
        "New exam published",
        `${exam.title} is scheduled for ${exam.startTime.toUTCString()}.`,
      );
    }
    await writeAudit(tx, user.organization_id, user.id, "exam.published", "exam", examId, {});
  });
  return { ok: true };
}

export async function duplicateStaffExam(user: AuthenticatedProfile, examId: string) {
  const allowed = await canManageExam(user.id, user.role, user.organization_id, examId);
  if (!allowed) throw new HttpError(403, "Forbidden.");

  const [src] = await db.select().from(exams).where(eq(exams.id, examId)).limit(1);
  if (!src) throw new HttpError(404, "Exam not found.");

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(exams)
      .values({
        courseId: src.courseId,
        createdBy: user.id,
        title: `${src.title} (Copy)`,
        description: src.description,
        instructions: src.instructions,
        startTime: src.startTime,
        endTime: src.endTime,
        durationMinutes: src.durationMinutes,
        totalMarks: src.totalMarks,
        passPercentage: src.passPercentage,
        shuffleQuestions: src.shuffleQuestions,
        shuffleOptions: src.shuffleOptions,
        status: "draft",
      })
      .returning({ id: exams.id });
    if (!created) throw new HttpError(500, "Could not duplicate exam.");

    const srcQs = await tx.select().from(examQuestions).where(eq(examQuestions.examId, examId));
    for (const row of srcQs) {
      await tx.insert(examQuestions).values({
        examId: created.id,
        questionId: row.questionId,
        marks: row.marks,
        displayOrder: row.displayOrder,
      });
    }

    await writeAudit(tx, user.organization_id, user.id, "exam.duplicated", "exam", created.id, {
      source: examId,
    });
    return { id: created.id };
  });
}

export async function deleteStaffExam(user: AuthenticatedProfile, examId: string) {
  const allowed = await canManageExam(user.id, user.role, user.organization_id, examId);
  if (!allowed) throw new HttpError(403, "Forbidden.");

  const [hasAttempt] = await db
    .select({ id: attempts.id })
    .from(attempts)
    .where(eq(attempts.examId, examId))
    .limit(1);
  if (hasAttempt) {
    throw new HttpError(409, "Exam locked: student attempts already exist.");
  }

  try {
    await db.delete(exams).where(eq(exams.id, examId));
    return { ok: true };
  } catch (err) {
    throw mapPgError(err, "Could not delete exam.");
  }
}

export async function getStaffAttemptGrading(user: AuthenticatedProfile, attemptId: string) {
  const allowed = await canStaffAttempt(user.id, user.role, user.organization_id, attemptId);
  if (!allowed) throw new HttpError(403, "Forbidden.");

  const [attempt] = await db.select().from(attempts).where(eq(attempts.id, attemptId)).limit(1);
  if (!attempt) throw new HttpError(404, "Attempt not found.");

  const eqRows = await db
    .select({
      question_id: examQuestions.questionId,
      marks: examQuestions.marks,
      question_text: questions.questionText,
      question_type: questions.questionType,
      display_order: examQuestions.displayOrder,
    })
    .from(examQuestions)
    .innerJoin(questions, eq(questions.id, examQuestions.questionId))
    .where(eq(examQuestions.examId, attempt.examId))
    .orderBy(examQuestions.displayOrder);

  const ansRows = await db.select().from(answers).where(eq(answers.attemptId, attemptId));
  const ansMap = new Map(ansRows.map((a) => [a.questionId, a]));

  return eqRows
    .filter((r) => r.question_type === "short")
    .map((r) => {
      const a = ansMap.get(r.question_id);
      return {
        question_id: r.question_id,
        question_text: r.question_text,
        max_marks: Number(r.marks),
        answer_text: a?.answerText ?? "",
        awarded_marks: a?.awardedMarks ? Number(a.awardedMarks) : 0,
      };
    });
}

export async function gradeShortAnswersStaff(
  user: AuthenticatedProfile,
  attemptId: string,
  marksByQuestion: Record<string, number>,
) {
  const allowed = await canStaffAttempt(user.id, user.role, user.organization_id, attemptId);
  if (!allowed) throw new HttpError(403, "Forbidden.");

  await db.transaction(async (tx) => {
    const [attempt] = await tx.select().from(attempts).where(eq(attempts.id, attemptId)).limit(1);
    if (!attempt) throw new HttpError(404, "Attempt not found.");
    if (attempt.status !== "PendingManualGrading") {
      throw new HttpError(400, "This attempt is not pending manual grading.");
    }
    const [exam] = await tx.select().from(exams).where(eq(exams.id, attempt.examId)).limit(1);
    if (!exam) throw new HttpError(404, "Exam not found.");

    const eqRows = await tx.select().from(examQuestions).where(eq(examQuestions.examId, exam.id));
    const maxMap = new Map(eqRows.map((r) => [r.questionId, Number(r.marks)]));

    for (const [qId, rawVal] of Object.entries(marksByQuestion)) {
      const maxMarks = maxMap.get(qId);
      if (maxMarks === undefined) continue;
      const clamped = Math.max(0, Math.min(maxMarks, Number(rawVal) || 0));
      const [existingAns] = await tx
        .select({ id: answers.id })
        .from(answers)
        .where(and(eq(answers.attemptId, attemptId), eq(answers.questionId, qId)))
        .limit(1);

      if (existingAns) {
        await tx
          .update(answers)
          .set({ awardedMarks: String(clamped) })
          .where(eq(answers.id, existingAns.id));
      } else {
        await tx.insert(answers).values({
          attemptId,
          questionId: qId,
          awardedMarks: String(clamped),
        });
      }
    }

    const ansRows = await tx
      .select({ awardedMarks: answers.awardedMarks })
      .from(answers)
      .where(eq(answers.attemptId, attemptId));
    const obtained = ansRows.reduce((acc, r) => acc + Number(r.awardedMarks ?? 0), 0);
    const totalMarks = Number(exam.totalMarks);
    const pct = Math.round((obtained / Math.max(totalMarks, 0.0001)) * 10000) / 100;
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
      .onConflictDoUpdate({
        target: results.attemptId,
        set: {
          obtainedMarks: String(obtained),
          percentage: String(pct),
          grade,
          passed,
          gradedAt: new Date(),
        },
      });

    await tx.update(attempts).set({ status: "Graded" }).where(eq(attempts.id, attemptId));
    await writeAudit(
      tx,
      user.organization_id,
      user.id,
      "attempt.manual_graded",
      "attempt",
      attemptId,
      {},
    );
  });

  return { ok: true };
}

export async function recordReviewStaff(
  user: AuthenticatedProfile,
  attemptId: string,
  decision: "cleared" | "flagged_confirmed",
  notes?: string | null,
) {
  const allowed = await canStaffAttempt(user.id, user.role, user.organization_id, attemptId);
  if (!allowed) throw new HttpError(403, "Forbidden.");

  await db.transaction(async (tx) => {
    const [attempt] = await tx.select().from(attempts).where(eq(attempts.id, attemptId)).limit(1);
    if (!attempt) throw new HttpError(404, "Attempt not found.");
    if (attempt.status !== "Graded") {
      throw new HttpError(
        400,
        `Attempt must be graded before review (current: ${attempt.status}).`,
      );
    }

    await tx.insert(reviewDecisions).values({
      attemptId,
      reviewerId: user.id,
      decision,
      notes: notes?.trim() || null,
    });
    await tx.update(attempts).set({ status: "Reviewed" }).where(eq(attempts.id, attemptId));
    await tx
      .update(proctoringEvents)
      .set({ reviewStatus: "reviewed", reviewedBy: user.id, reviewedAt: new Date() })
      .where(
        and(
          eq(proctoringEvents.attemptId, attemptId),
          eq(proctoringEvents.reviewStatus, "pending"),
        ),
      );

    await createNotification(
      tx,
      attempt.studentId,
      "review",
      "Integrity review completed",
      "A teacher completed the integrity review of your attempt.",
    );
    await writeAudit(tx, user.organization_id, user.id, "review.decision", "attempt", attemptId, {
      decision,
    });
  });

  return { ok: true };
}

export async function reviewEventStaff(
  user: AuthenticatedProfile,
  eventId: string,
  status: "reviewed" | "dismissed" | "pending",
  notes?: string | null,
) {
  const [ev] = await db
    .select()
    .from(proctoringEvents)
    .where(eq(proctoringEvents.id, eventId))
    .limit(1);
  if (!ev) throw new HttpError(404, "Event not found.");
  const allowed = await canStaffAttempt(user.id, user.role, user.organization_id, ev.attemptId);
  if (!allowed) throw new HttpError(403, "Forbidden.");

  await db
    .update(proctoringEvents)
    .set({
      reviewStatus: status,
      reviewerNotes: notes?.trim() || null,
      reviewedBy: user.id,
      reviewedAt: new Date(),
    })
    .where(eq(proctoringEvents.id, eventId));

  await writeAudit(
    db,
    user.organization_id,
    user.id,
    "event.reviewed",
    "proctoring_event",
    eventId,
    { status },
  );
  return { ok: true };
}

async function publishAttemptInternal(
  user: AuthenticatedProfile,
  attemptId: string,
): Promise<"already_published" | "published"> {
  return db.transaction(async (tx) => {
    const [attempt] = await tx.select().from(attempts).where(eq(attempts.id, attemptId)).limit(1);
    if (!attempt) throw new HttpError(404, "Attempt not found.");
    if (attempt.status === "Published") return "already_published";
    if (attempt.status === "Graded" && attempt.isFlagged) {
      throw new HttpError(400, "Flagged attempts must be reviewed before publishing.");
    }
    if (!["Graded", "Reviewed"].includes(attempt.status)) {
      throw new HttpError(400, "Attempt must be graded first.");
    }

    const settings = await loadSettingsMap(user.organization_id, tx);
    const retentionDays = Number(settings["retention_days"] ?? 30);
    const now = new Date();
    const retentionUntil = new Date(now.getTime() + retentionDays * 86_400_000);

    await tx
      .update(results)
      .set({ publishedAt: now, publishedBy: user.id })
      .where(eq(results.attemptId, attemptId));
    await tx.update(attempts).set({ status: "Published" }).where(eq(attempts.id, attemptId));
    await tx.update(evidence).set({ retentionUntil }).where(eq(evidence.attemptId, attemptId));

    const [exam] = await tx
      .select({ title: exams.title })
      .from(exams)
      .where(eq(exams.id, attempt.examId))
      .limit(1);
    await createNotification(
      tx,
      attempt.studentId,
      "result",
      "Result published",
      `Your result for ${exam?.title ?? "your exam"} is now available.`,
    );
    await writeAudit(
      tx,
      user.organization_id,
      user.id,
      "result.published",
      "attempt",
      attemptId,
      {},
    );
    return "published";
  });
}

export async function publishAttemptResultStaff(user: AuthenticatedProfile, attemptId: string) {
  const allowed = await canStaffAttempt(user.id, user.role, user.organization_id, attemptId);
  if (!allowed) throw new HttpError(403, "Forbidden.");
  const outcome = await publishAttemptInternal(user, attemptId);
  return { outcome };
}

export async function publishExamResultsStaff(user: AuthenticatedProfile, examId: string) {
  const allowed = await canManageExam(user.id, user.role, user.organization_id, examId);
  if (!allowed) throw new HttpError(403, "Forbidden.");

  await sweepOverdueAttempts();
  const rows = await db.select().from(attempts).where(eq(attempts.examId, examId));

  let published = 0;
  for (const a of rows) {
    if ((a.status === "Graded" && !a.isFlagged) || a.status === "Reviewed") {
      await publishAttemptInternal(user, a.id);
      published += 1;
    }
  }

  const remaining = await db
    .select({ status: attempts.status })
    .from(attempts)
    .where(eq(attempts.examId, examId));
  const blocked = remaining.filter((a) =>
    ["Graded", "PendingManualGrading", "Submitted"].includes(a.status),
  ).length;
  return { published, blocked };
}

export async function grantRetakeStaff(
  user: AuthenticatedProfile,
  examId: string,
  studentId: string,
  reason: string,
) {
  const allowed = await canManageExam(user.id, user.role, user.organization_id, examId);
  if (!allowed) throw new HttpError(403, "Forbidden.");
  if (reason.trim().length < 3) {
    throw new HttpError(400, "Please enter a brief reason for allowing a retake.");
  }

  const [studentProfile] = await db
    .select({ id: profiles.id, organizationId: profiles.organizationId })
    .from(profiles)
    .where(eq(profiles.id, studentId))
    .limit(1);
  if (!studentProfile || studentProfile.organizationId !== user.organization_id) {
    throw new HttpError(404, "Student account not found in your school.");
  }

  const [exam] = await db
    .select({ title: exams.title })
    .from(exams)
    .where(eq(exams.id, examId))
    .limit(1);
  if (!exam) throw new HttpError(404, "Exam not found.");

  const [created] = await db
    .insert(retakeGrants)
    .values({
      examId,
      studentId,
      grantedBy: user.id,
      reason: reason.trim(),
    })
    .returning({ id: retakeGrants.id });

  await createNotification(
    db,
    studentId,
    "exam",
    "Retake granted",
    `You have been granted a retake for ${exam.title}.`,
  );
  await writeAudit(db, user.organization_id, user.id, "retake.granted", "exam", examId, {
    student: studentId,
    reason: reason.trim(),
  });
  return { id: created?.id };
}

export async function respondAppealStaff(
  user: AuthenticatedProfile,
  appealId: string,
  status: "upheld" | "overturned",
  notes?: string | null,
) {
  const [ap] = await db.select().from(appeals).where(eq(appeals.id, appealId)).limit(1);
  if (!ap) throw new HttpError(404, "Appeal not found.");
  const allowed = await canStaffAttempt(user.id, user.role, user.organization_id, ap.attemptId);
  if (!allowed) throw new HttpError(403, "Forbidden.");
  if (ap.status !== "pending") throw new HttpError(409, "This appeal has already been answered.");

  await db.transaction(async (tx) => {
    await tx
      .update(appeals)
      .set({
        status,
        responseNotes: notes?.trim() || null,
        respondedBy: user.id,
        respondedAt: new Date(),
      })
      .where(eq(appeals.id, appealId));

    if (status === "overturned") {
      await tx.update(attempts).set({ isFlagged: false }).where(eq(attempts.id, ap.attemptId));
      await tx
        .update(reviewDecisions)
        .set({ decision: "cleared" })
        .where(eq(reviewDecisions.id, ap.decisionId));
    }

    await createNotification(
      tx,
      ap.studentId,
      "appeal",
      "Appeal outcome",
      `Your appeal was ${status}.`,
    );
    await writeAudit(tx, user.organization_id, user.id, "appeal.responded", "appeal", appealId, {
      status,
    });
  });

  return { ok: true };
}

export async function getAdminAuditLogs(user: AuthenticatedProfile) {
  if (user.role !== "admin") throw new HttpError(403, "Only admins can view audit logs.");
  const [logs, profs] = await Promise.all([
    db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.organizationId, user.organization_id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(200),
    db
      .select({ id: profiles.id, full_name: profiles.fullName, email: profiles.email })
      .from(profiles)
      .where(eq(profiles.organizationId, user.organization_id)),
  ]);
  const actorMap = new Map(profs.map((p) => [p.id, p]));
  return logs.map((l) => ({
    id: l.id,
    actor_id: l.actorId,
    action: l.action,
    target_type: l.targetType,
    target_id: l.targetId,
    details: l.details,
    created_at: l.createdAt.toISOString(),
    actor: l.actorId ? (actorMap.get(l.actorId) ?? null) : null,
  }));
}

export async function getAdminSettingsMap(user: AuthenticatedProfile) {
  if (user.role !== "admin") throw new HttpError(403, "Only admins can view system settings.");
  return loadSettingsMap(user.organization_id);
}

export async function updateAdminSetting(user: AuthenticatedProfile, key: string, value: unknown) {
  if (user.role !== "admin") throw new HttpError(403, "Only admins can update system settings.");
  let normalizedValue = value ?? null;
  if (key === "institution" && value && typeof value === "object" && !Array.isArray(value)) {
    const inst = value as Record<string, unknown>;
    const nextName =
      typeof inst["name"] === "string" && inst["name"].trim().length >= 2
        ? inst["name"].trim()
        : user.organization_name;
    normalizedValue = {
      ...inst,
      name: nextName,
      code: user.organization_code,
    };
    if (nextName !== user.organization_name) {
      await db
        .update(organizations)
        .set({ name: nextName })
        .where(eq(organizations.id, user.organization_id));
    }
  }

  await db
    .insert(systemSettings)
    .values({
      organizationId: user.organization_id,
      settingKey: key,
      settingValue: normalizedValue,
      updatedBy: user.id,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [systemSettings.organizationId, systemSettings.settingKey],
      set: {
        settingValue: normalizedValue,
        updatedBy: user.id,
        updatedAt: new Date(),
      },
    });
  await writeAudit(db, user.organization_id, user.id, "settings.updated", "setting", key, {
    value: normalizedValue,
  });
  return { ok: true };
}

export async function setLegalHoldAdmin(
  user: AuthenticatedProfile,
  attemptId: string,
  hold: boolean,
) {
  if (user.role !== "admin") throw new HttpError(403, "Only admins can manage legal holds.");
  const allowed = await canStaffAttempt(user.id, user.role, user.organization_id, attemptId);
  if (!allowed) throw new HttpError(404, "Exam attempt not found in your school.");
  await db.update(attempts).set({ legalHold: hold }).where(eq(attempts.id, attemptId));
  await db.update(evidence).set({ legalHold: hold }).where(eq(evidence.attemptId, attemptId));
  await writeAudit(
    db,
    user.organization_id,
    user.id,
    hold ? "legal_hold.applied" : "legal_hold.released",
    "attempt",
    attemptId,
    {},
  );
  return { ok: true };
}

export async function purgeExpiredEvidenceAdmin(user: AuthenticatedProfile) {
  if (user.role !== "admin") throw new HttpError(403, "Only admins can delete expired evidence.");
  const now = new Date();
  const orgAttemptRows = await db
    .select({ id: attempts.id })
    .from(attempts)
    .innerJoin(exams, eq(exams.id, attempts.examId))
    .innerJoin(courses, eq(courses.id, exams.courseId))
    .where(eq(courses.organizationId, user.organization_id));
  const orgAttemptIds = orgAttemptRows.map((r) => r.id);
  const deleted = orgAttemptIds.length
    ? await db
        .delete(evidence)
        .where(
          and(
            inArray(evidence.attemptId, orgAttemptIds),
            isNotNull(evidence.retentionUntil),
            lt(evidence.retentionUntil, now),
            eq(evidence.legalHold, false),
          ),
        )
        .returning({ storagePath: evidence.storagePath })
    : [];
  const paths = deleted.map((d) => d.storagePath);
  await writeAudit(db, user.organization_id, user.id, "evidence.purged", "evidence", null, {
    count: paths.length,
  });
  return { purgedCount: paths.length, paths };
}

export async function getAuthorizedEvidenceUrlServer(
  user: AuthenticatedProfile,
  evidenceId: string,
) {
  const [ev] = await db
    .select({ id: evidence.id, attemptId: evidence.attemptId })
    .from(evidence)
    .where(eq(evidence.id, evidenceId))
    .limit(1);
  if (!ev)
    throw new HttpError(404, "You do not have access to this photo, or it could not be found.");

  const allowed = await canStaffAttempt(user.id, user.role, user.organization_id, ev.attemptId);
  if (!allowed) throw new HttpError(403, "You do not have access to this photo.");

  await writeAudit(db, user.organization_id, user.id, "evidence.viewed", "evidence", ev.id, {});
  const exp = Math.floor(Date.now() / 1000) + 120;
  const sig = signEvidenceUrlToken(ev.id, exp);
  return {
    signedUrl: `/api/evidence/file?id=${encodeURIComponent(ev.id)}&exp=${exp}&sig=${encodeURIComponent(sig)}`,
  };
}

export async function serveSignedEvidenceImage(
  evidenceId: string,
  exp: string,
  sig: string,
): Promise<Response> {
  if (!evidenceId || !exp || !sig || !verifyEvidenceUrlToken(evidenceId, exp, sig)) {
    return new Response("Invalid or expired evidence link", { status: 403 });
  }
  const [ev] = await db
    .select({ imageData: evidence.imageData, mimeType: evidence.mimeType })
    .from(evidence)
    .where(eq(evidence.id, evidenceId))
    .limit(1);
  if (!ev?.imageData) {
    return new Response("Photo not found", { status: 404 });
  }

  const base64Part = ev.imageData.includes(";base64,")
    ? (ev.imageData.split(";base64,")[1] ?? "")
    : ev.imageData;
  const buf = Buffer.from(base64Part, "base64");
  return new Response(buf, {
    status: 200,
    headers: {
      "Content-Type": ev.mimeType || "image/jpeg",
      "Cache-Control": "private, max-age=120",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function evaluateProctoringEventServer(
  user: AuthenticatedProfile,
  input: {
    attemptId: string;
    eventId: string;
    eventType: string;
    features: {
      face_present: number;
      face_count: number;
      head_yaw_deviation: number;
      tab_switch_count: number;
      blur_count: number;
      fullscreen_exit_count: number;
    };
  },
) {
  const [attempt] = await db
    .select()
    .from(attempts)
    .where(eq(attempts.id, input.attemptId))
    .limit(1);
  if (!attempt || attempt.studentId !== user.id) {
    throw new HttpError(403, "Forbidden");
  }

  const f = input.features;
  let score = 8;
  let label = "normal_activity";
  let confidence = 0.92;

  if (f.face_count >= 2 || input.eventType === "MULTIPLE_FACES_DETECTED") {
    score = Math.min(96, 78 + f.tab_switch_count * 4);
    label = "multiple_faces_anomaly";
    confidence = 0.91;
  } else if (
    input.eventType === "HEAD_MOVEMENT" ||
    (f.face_present === 1 && f.head_yaw_deviation >= 22)
  ) {
    score = Math.min(75, Math.round(32 + f.head_yaw_deviation * 0.65));
    label = "gaze_pose_deviation";
    confidence = 0.86;
  } else if (f.face_present === 0 || input.eventType === "NO_FACE_DETECTED") {
    score = Math.min(88, 62 + f.fullscreen_exit_count * 6);
    label = "face_absent_anomaly";
    confidence = 0.87;
  } else if (input.eventType === "FULLSCREEN_EXIT" || f.fullscreen_exit_count >= 1) {
    score = Math.min(90, 45 + f.fullscreen_exit_count * 10 + f.tab_switch_count * 4);
    label = "environment_boundary_exit";
    confidence = 0.9;
  } else if (input.eventType === "TAB_SWITCH" || f.tab_switch_count >= 2) {
    score = Math.min(80, 34 + f.tab_switch_count * 8 + f.blur_count * 3);
    label = "focus_diversion_pattern";
    confidence = 0.84;
  } else if (input.eventType === "CLIPBOARD_ATTEMPT" || input.eventType === "CAMERA_LOST") {
    score = 44;
    label = "session_integrity_signal";
    confidence = 0.85;
  }

  await db
    .insert(aiPredictions)
    .values({
      eventId: input.eventId,
      modelType: "hybrid",
      predictionLabel: label,
      confidence: String(Math.max(0, Math.min(1, confidence)).toFixed(3)),
      riskScore: String(Math.max(0, Math.min(100, score)).toFixed(2)),
      modelVersion: "proctoai-hybrid-v4.2",
    })
    .onConflictDoNothing({ target: aiPredictions.eventId });

  const recalc = await recalcAttemptRisk(input.attemptId);
  return {
    ok: true,
    prediction_label: label,
    confidence,
    event_risk_score: score,
    attempt_risk_score: recalc.riskScore,
    model_version: "proctoai-hybrid-v4.2",
  };
}

export async function getSystemHealthServer(user: AuthenticatedProfile) {
  if (user.role !== "admin" && user.role !== "teacher") {
    throw new HttpError(403, "Forbidden");
  }
  const started = Date.now();
  try {
    const [row] = await db
      .select({ activeCount: sql<number>`count(*)::int` })
      .from(attempts)
      .innerJoin(exams, eq(exams.id, attempts.examId))
      .innerJoin(courses, eq(courses.id, exams.courseId))
      .where(
        and(
          eq(courses.organizationId, user.organization_id),
          inArray(attempts.status, ["InProgress", "Flagged"]),
        ),
      );
    return {
      status: "ok" as const,
      model_version: "behavioral-baseline",
      active_mode: "rule-based",
      artifacts_loaded: false,
      db_latency_ms: Date.now() - started,
      active_sessions: Number(row?.activeCount ?? 0),
      checked_at: new Date().toISOString(),
    };
  } catch {
    return {
      status: "unavailable" as const,
      model_version: "behavioral-baseline",
      active_mode: "rule-based",
      artifacts_loaded: false,
      db_latency_ms: Date.now() - started,
      active_sessions: 0,
      checked_at: new Date().toISOString(),
    };
  }
}

export async function adminCreateUserServer(
  actor: AuthenticatedProfile,
  input: {
    fullName: string;
    email: string;
    password: string;
    role: UserRole;
    userCode?: string | null | undefined;
    department?: string | null | undefined;
    semester?: string | null | undefined;
  },
) {
  if (actor.role !== "admin") throw new HttpError(403, "Only admins can create user accounts.");

  const policy = validatePasswordPolicy(input.password);
  if (!policy.valid)
    throw new HttpError(400, policy.reason ?? "Password does not meet requirements.");

  const email = input.email.trim().toLowerCase();
  if (!email) throw new HttpError(400, "Email is required.");

  try {
    return await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(profiles)
        .values({
          organizationId: actor.organization_id,
          email,
          passwordHash: hashPassword(input.password),
          fullName: input.fullName.trim(),
          userCode: input.userCode?.trim() || null,
          department: input.department?.trim() || null,
          semester: input.semester?.trim() || null,
          status: "active",
        })
        .returning({ id: profiles.id });

      if (!created) throw new HttpError(500, "Could not create account.");

      await tx.insert(userRoles).values({
        userId: created.id,
        role: input.role,
      });

      await writeAudit(tx, actor.organization_id, actor.id, "user.created", "user", created.id, {
        email,
        role: input.role,
      });

      return { id: created.id, email, role: input.role, emailConfirmationRequired: false };
    });
  } catch (err) {
    throw mapPgError(err, "Could not create user account.");
  }
}

export async function adminBulkImportUsersServer(
  actor: AuthenticatedProfile,
  rows: Array<{
    fullName: string;
    email: string;
    password: string;
    role: UserRole;
    userCode?: string | undefined;
    department?: string | undefined;
    semester?: string | undefined;
  }>,
) {
  if (actor.role !== "admin") throw new HttpError(403, "Only admins can import user accounts.");

  const importResults: Array<{ row: number; email: string; ok: boolean; error?: string }> = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;
    try {
      await adminCreateUserServer(actor, row);
      importResults.push({ row: i + 1, email: row.email, ok: true });
    } catch (err) {
      importResults.push({
        row: i + 1,
        email: row.email,
        ok: false,
        error: err instanceof Error ? err.message : "Could not create account.",
      });
    }
  }

  await writeAudit(db, actor.organization_id, actor.id, "user.bulk_import", "user", null, {
    total: importResults.length,
    succeeded: importResults.filter((r) => r.ok).length,
    failed: importResults.filter((r) => !r.ok).length,
  });

  return { results: importResults };
}

export async function adminUpdateUserRoleServer(
  actor: AuthenticatedProfile,
  input: { targetUserId: string; role: UserRole; status?: "active" | "inactive" | undefined },
) {
  if (actor.role !== "admin") throw new HttpError(403, "Only admins can change user roles.");
  if (input.targetUserId === actor.id && (input.role !== "admin" || input.status === "inactive")) {
    throw new HttpError(400, "Cannot remove your own administrator access.");
  }

  await db.transaction(async (tx) => {
    const [target] = await tx
      .select({ id: profiles.id })
      .from(profiles)
      .where(
        and(
          eq(profiles.id, input.targetUserId),
          eq(profiles.organizationId, actor.organization_id),
        ),
      )
      .limit(1);
    if (!target) throw new HttpError(404, "Account not found in your school.");

    await tx.delete(userRoles).where(eq(userRoles.userId, input.targetUserId));
    await tx.insert(userRoles).values({ userId: input.targetUserId, role: input.role });
    if (input.status) {
      await tx
        .update(profiles)
        .set({ status: input.status, updatedAt: new Date() })
        .where(
          and(
            eq(profiles.id, input.targetUserId),
            eq(profiles.organizationId, actor.organization_id),
          ),
        );
    }
    await writeAudit(
      tx,
      actor.organization_id,
      actor.id,
      "user.access_updated",
      "user",
      input.targetUserId,
      {
        role: input.role,
        status: input.status ?? null,
      },
    );
  });

  return { ok: true };
}

export async function adminEditUserServer(
  actor: AuthenticatedProfile,
  input: {
    targetUserId: string;
    fullName: string;
    userCode: string;
    department: string;
    semester: string;
  },
) {
  if (actor.role !== "admin") throw new HttpError(403, "Only admins can edit user profiles.");
  if (input.fullName.trim().length < 2) throw new HttpError(400, "Full name is required.");

  const [updated] = await db
    .update(profiles)
    .set({
      fullName: input.fullName.trim(),
      userCode: input.userCode.trim() || null,
      department: input.department.trim() || null,
      semester: input.semester.trim() || null,
      updatedAt: new Date(),
    })
    .where(
      and(eq(profiles.id, input.targetUserId), eq(profiles.organizationId, actor.organization_id)),
    )
    .returning({ id: profiles.id });

  if (!updated) throw new HttpError(404, "User account not found in your school.");
  await writeAudit(
    db,
    actor.organization_id,
    actor.id,
    "user.profile_updated",
    "user",
    input.targetUserId,
    {},
  );
  return { ok: true };
}

export async function adminDeleteUserServer(actor: AuthenticatedProfile, targetUserId: string) {
  if (actor.role !== "admin") throw new HttpError(403, "Only admins can delete user accounts.");
  if (targetUserId === actor.id) {
    throw new HttpError(400, "You cannot delete your own admin account.");
  }

  const [target] = await db
    .select({ email: profiles.email })
    .from(profiles)
    .where(and(eq(profiles.id, targetUserId), eq(profiles.organizationId, actor.organization_id)))
    .limit(1);
  if (!target) throw new HttpError(404, "Account not found in your school.");

  const [courseRow] = await db
    .select({ id: courses.id })
    .from(courses)
    .where(eq(courses.teacherId, targetUserId))
    .limit(1);
  const [attemptRow] = await db
    .select({ id: attempts.id })
    .from(attempts)
    .where(eq(attempts.studentId, targetUserId))
    .limit(1);
  if (courseRow || attemptRow) {
    throw new HttpError(
      409,
      "This account has courses or exam attempts and cannot be deleted. Deactivate it instead to keep records safe.",
    );
  }

  await db
    .delete(profiles)
    .where(and(eq(profiles.id, targetUserId), eq(profiles.organizationId, actor.organization_id)));
  await writeAudit(db, actor.organization_id, actor.id, "user.deleted", "user", targetUserId, {
    email: target.email,
  });
  return { ok: true };
}
