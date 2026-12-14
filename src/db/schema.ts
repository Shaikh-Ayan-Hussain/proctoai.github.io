import { relations, sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const appRoleEnum = pgEnum("app_role", ["student", "teacher", "admin"]);

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  joinCode: text("join_code").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    firebaseUid: text("firebase_uid").unique(),
    passwordHash: text("password_hash"),
    fullName: text("full_name").notNull().default(""),
    email: text("email").notNull().unique(),
    userCode: text("user_code"),
    department: text("department"),
    semester: text("semester"),
    phone: text("phone"),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("profiles_org_idx").on(t.organizationId)],
);

export const userRoles = pgTable(
  "user_roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    role: appRoleEnum("role").notNull(),
  },
  (t) => [unique("user_roles_user_id_role_key").on(t.userId, t.role)],
);

export const systemSettings = pgTable(
  "system_settings",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    settingKey: text("setting_key").notNull(),
    settingValue: jsonb("setting_value").notNull(),
    updatedBy: uuid("updated_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.settingKey] })],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id"),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    details: jsonb("details").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_logs_target_idx").on(t.targetType, t.targetId, t.createdAt),
    index("audit_logs_org_created_idx").on(t.organizationId, t.createdAt),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    message: text("message").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_user_read_idx").on(t.userId, t.readAt)],
);

export const courses = pgTable(
  "courses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    courseCode: text("course_code").notNull(),
    courseName: text("course_name").notNull(),
    department: text("department"),
    teacherId: uuid("teacher_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("courses_org_course_code_key").on(t.organizationId, t.courseCode)],
);

export const enrollments = pgTable(
  "enrollments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    enrolledAt: timestamp("enrolled_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("enrollments_course_id_student_id_key").on(t.courseId, t.studentId)],
);

export const questions = pgTable("questions", {
  id: uuid("id").primaryKey().defaultRandom(),
  courseId: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  questionType: text("question_type").notNull().default("mcq"),
  questionText: text("question_text").notNull(),
  topic: text("topic"),
  difficulty: text("difficulty").notNull().default("medium"),
  marks: numeric("marks").notNull().default("1"),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const questionOptions = pgTable("question_options", {
  id: uuid("id").primaryKey().defaultRandom(),
  questionId: uuid("question_id")
    .notNull()
    .references(() => questions.id, { onDelete: "cascade" }),
  optionText: text("option_text").notNull(),
  isCorrect: boolean("is_correct").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const exams = pgTable(
  "exams",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "restrict" }),
    createdBy: uuid("created_by").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    instructions: text("instructions"),
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { withTimezone: true }).notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    totalMarks: numeric("total_marks").notNull().default("0"),
    passPercentage: numeric("pass_percentage").notNull().default("50"),
    shuffleQuestions: boolean("shuffle_questions").notNull().default(true),
    shuffleOptions: boolean("shuffle_options").notNull().default(true),
    status: text("status").notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("exams_course_status_start_idx").on(t.courseId, t.status, t.startTime)],
);

export const examQuestions = pgTable(
  "exam_questions",
  {
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "restrict" }),
    marks: numeric("marks").notNull().default("1"),
    displayOrder: integer("display_order").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.examId, t.questionId] })],
);

export const attempts = pgTable(
  "attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "restrict" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    attemptNo: integer("attempt_no").notNull().default(1),
    status: text("status").notNull().default("InProgress"),
    isFlagged: boolean("is_flagged").notNull().default(false),
    riskConfigSnapshot: jsonb("risk_config_snapshot").notNull().default({}),
    questionOrder: jsonb("question_order").notNull().default([]),
    startedAt: timestamp("started_at", { withTimezone: true }),
    deadlineAt: timestamp("deadline_at", { withTimezone: true }),
    finalCutoffAt: timestamp("final_cutoff_at", { withTimezone: true }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    submitReason: text("submit_reason"),
    riskScore: integer("risk_score").notNull().default(0),
    riskLevel: text("risk_level").notNull().default("low"),
    aiFallback: boolean("ai_fallback").notNull().default(true),
    legalHold: boolean("legal_hold").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("attempts_exam_id_student_id_attempt_no_key").on(t.examId, t.studentId, t.attemptNo),
    uniqueIndex("attempts_active_lock")
      .on(t.examId, t.studentId)
      .where(sql`status IN ('NotStarted', 'InProgress', 'Flagged')`),
  ],
);

export const consents = pgTable("consents", {
  id: uuid("id").primaryKey().defaultRandom(),
  attemptId: uuid("attempt_id")
    .notNull()
    .unique()
    .references(() => attempts.id, { onDelete: "cascade" }),
  noticeVersion: text("notice_version").notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  userAgent: text("user_agent"),
  cameraPermission: text("camera_permission").notNull(),
  withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
});

export const answers = pgTable(
  "answers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    attemptId: uuid("attempt_id")
      .notNull()
      .references(() => attempts.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "restrict" }),
    selectedOptionId: uuid("selected_option_id").references(() => questionOptions.id, {
      onDelete: "restrict",
    }),
    answerText: text("answer_text"),
    markedForReview: boolean("marked_for_review").notNull().default(false),
    awardedMarks: numeric("awarded_marks"),
    clientSavedAt: timestamp("client_saved_at", { withTimezone: true }),
    serverSavedAt: timestamp("server_saved_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("answers_attempt_id_question_id_key").on(t.attemptId, t.questionId)],
);

export const proctoringEvents = pgTable(
  "proctoring_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    attemptId: uuid("attempt_id")
      .notNull()
      .references(() => attempts.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    source: text("source").notNull().default("browser"),
    severity: text("severity").notNull().default("low"),
    metadata: jsonb("metadata").notNull().default({}),
    eventTime: timestamp("event_time", { withTimezone: true }).notNull().defaultNow(),
    reviewStatus: text("review_status").notNull().default("pending"),
    reviewerNotes: text("reviewer_notes"),
    reviewedBy: uuid("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  },
  (t) => [index("proctoring_events_attempt_time_idx").on(t.attemptId, t.eventTime)],
);

export const aiPredictions = pgTable("ai_predictions", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id")
    .notNull()
    .unique()
    .references(() => proctoringEvents.id, { onDelete: "cascade" }),
  modelType: text("model_type").notNull().default("hybrid"),
  predictionLabel: text("prediction_label").notNull(),
  confidence: numeric("confidence").notNull(),
  riskScore: numeric("risk_score").notNull(),
  modelVersion: text("model_version").notNull().default("v1.0.0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const evidence = pgTable(
  "evidence",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => proctoringEvents.id, { onDelete: "cascade" }),
    attemptId: uuid("attempt_id")
      .notNull()
      .references(() => attempts.id, { onDelete: "cascade" }),
    storagePath: text("storage_path").notNull(),
    mimeType: text("mime_type").notNull().default("image/jpeg"),
    imageData: text("image_data"),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
    retentionUntil: timestamp("retention_until", { withTimezone: true }),
    legalHold: boolean("legal_hold").notNull().default(false),
  },
  (t) => [index("evidence_retention_hold_idx").on(t.retentionUntil, t.legalHold)],
);

export const results = pgTable("results", {
  id: uuid("id").primaryKey().defaultRandom(),
  attemptId: uuid("attempt_id")
    .notNull()
    .unique()
    .references(() => attempts.id, { onDelete: "cascade" }),
  obtainedMarks: numeric("obtained_marks").notNull(),
  totalMarks: numeric("total_marks").notNull(),
  percentage: numeric("percentage").notNull(),
  grade: text("grade").notNull(),
  passed: boolean("passed").notNull(),
  gradedAt: timestamp("graded_at", { withTimezone: true }).notNull().defaultNow(),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  publishedBy: uuid("published_by"),
});

export const reviewDecisions = pgTable("review_decisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  attemptId: uuid("attempt_id")
    .notNull()
    .unique()
    .references(() => attempts.id, { onDelete: "cascade" }),
  reviewerId: uuid("reviewer_id").notNull(),
  decision: text("decision").notNull(),
  notes: text("notes"),
  decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
});

export const appeals = pgTable("appeals", {
  id: uuid("id").primaryKey().defaultRandom(),
  decisionId: uuid("decision_id")
    .notNull()
    .unique()
    .references(() => reviewDecisions.id, { onDelete: "cascade" }),
  attemptId: uuid("attempt_id")
    .notNull()
    .references(() => attempts.id, { onDelete: "cascade" }),
  studentId: uuid("student_id").notNull(),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("pending"),
  responseNotes: text("response_notes"),
  respondedBy: uuid("responded_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
});

export const retakeGrants = pgTable("retake_grants", {
  id: uuid("id").primaryKey().defaultRandom(),
  examId: uuid("exam_id")
    .notNull()
    .references(() => exams.id, { onDelete: "cascade" }),
  studentId: uuid("student_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  grantedBy: uuid("granted_by").notNull(),
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  usedAttemptId: uuid("used_attempt_id"),
});

export const organizationsRelations = relations(organizations, ({ many }) => ({
  profiles: many(profiles),
  courses: many(courses),
}));

export const profilesRelations = relations(profiles, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [profiles.organizationId],
    references: [organizations.id],
  }),
  roles: many(userRoles),
  taughtCourses: many(courses),
  enrollments: many(enrollments),
  attempts: many(attempts),
}));

export const coursesRelations = relations(courses, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [courses.organizationId],
    references: [organizations.id],
  }),
  teacher: one(profiles, { fields: [courses.teacherId], references: [profiles.id] }),
  enrollments: many(enrollments),
  questions: many(questions),
  exams: many(exams),
}));

export const questionsRelations = relations(questions, ({ one, many }) => ({
  course: one(courses, { fields: [questions.courseId], references: [courses.id] }),
  options: many(questionOptions),
}));

export const questionOptionsRelations = relations(questionOptions, ({ one }) => ({
  question: one(questions, { fields: [questionOptions.questionId], references: [questions.id] }),
}));
