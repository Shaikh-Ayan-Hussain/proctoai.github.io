import { describe, expect, it } from "vitest";
import {
  calculateRiskScore,
  canSubmitAppeal,
  canTransitionAttempt,
  computeAttemptDeadlines,
  computeLetterGrade,
  getDisplayAttemptStatus,
  validateExamSchedule,
  validatePasswordPolicy,
} from "@/lib/proctoai-domain";
import { formatAuditDetails, formatFriendlyError } from "@/lib/friendly-errors";

describe("ProctoAI domain rules", () => {
  it("computes browser sub-score with per-event count caps and AI fallback (Section 7.1)", () => {
    // 5 MULTIPLE_FACES_DETECTED capped at 4 => 4 * 15 = 60; 2 TAB_SWITCH => 10; total B = 70
    const res = calculateRiskScore(
      [
        "MULTIPLE_FACES_DETECTED",
        "MULTIPLE_FACES_DETECTED",
        "MULTIPLE_FACES_DETECTED",
        "MULTIPLE_FACES_DETECTED",
        "MULTIPLE_FACES_DETECTED",
        "TAB_SWITCH",
        "TAB_SWITCH",
        "BASELINE_CAPTURED",
      ],
      [],
    );
    expect(res.browserSubScore).toBe(70);
    expect(res.aiSubScore).toBeNull();
    expect(res.riskScore).toBe(70);
    expect(res.riskLevel).toBe("high");
    expect(res.shouldFlag).toBe(true);
    expect(res.aiFallbackMode).toBe(true);
  });

  it("blends 0.6 * B + 0.4 * top-3 AI mean when AI predictions exist", () => {
    // B = 2 * 10 (NO_FACE) + 2 * 5 (TAB_SWITCH) = 30
    // top 3 AI scores from [20, 90, 75, 60] => (90 + 75 + 60) / 3 = 75
    // R = round(0.6 * 30 + 0.4 * 75) = round(18 + 30) = 48 (medium, not flagged)
    const res = calculateRiskScore(
      ["NO_FACE_DETECTED", "NO_FACE_DETECTED", "TAB_SWITCH", "TAB_SWITCH"],
      [20, 90, 75, 60],
    );
    expect(res.browserSubScore).toBe(30);
    expect(res.aiSubScore).toBe(75);
    expect(res.riskScore).toBe(48);
    expect(res.riskLevel).toBe("medium");
    expect(res.shouldFlag).toBe(false);
    expect(res.aiFallbackMode).toBe(false);
  });

  it("enforces FR-62 letter grade thresholds (A>=85, B>=70, C>=60, D>=50, F<50)", () => {
    expect(computeLetterGrade(85, 50)).toEqual({ grade: "A", passed: true });
    expect(computeLetterGrade(70, 50)).toEqual({ grade: "B", passed: true });
    expect(computeLetterGrade(60, 50)).toEqual({ grade: "C", passed: true });
    expect(computeLetterGrade(50, 50)).toEqual({ grade: "D", passed: true });
    expect(computeLetterGrade(49.9, 50)).toEqual({ grade: "F", passed: false });
  });

  it("enforces Section 8.1 dual publication path (flagged attempts require review first)", () => {
    expect(canTransitionAttempt("Graded", "Published", { isFlagged: false })).toBe(true);
    expect(canTransitionAttempt("Graded", "Published", { isFlagged: true })).toBe(false);
    expect(canTransitionAttempt("Graded", "Reviewed", { isFlagged: true })).toBe(true);
    expect(canTransitionAttempt("Reviewed", "Published", { isFlagged: true })).toBe(true);
    expect(
      canTransitionAttempt("Submitted", "PendingManualGrading", {
        isFlagged: false,
        hasShortAnswers: true,
      }),
    ).toBe(true);
  });

  it("enforces BR-09 late joiner deadline cap and 30-second grace window", () => {
    const startedAt = new Date("2026-10-25T11:15:00.000Z");
    const examEnd = new Date("2026-10-25T11:30:00.000Z");
    const { deadlineAt, finalCutoffAt } = computeAttemptDeadlines(startedAt, 90, examEnd);
    expect(deadlineAt.toISOString()).toBe("2026-10-25T11:30:00.000Z");
    expect(finalCutoffAt.toISOString()).toBe("2026-10-25T11:30:30.000Z");
  });

  it("enforces FR-03 password policy and FR-18 schedule validation", () => {
    expect(validatePasswordPolicy("short1").valid).toBe(false);
    expect(validatePasswordPolicy("allletters").valid).toBe(false);
    expect(validatePasswordPolicy("12345678").valid).toBe(false);
    expect(validatePasswordPolicy("Secure2026").valid).toBe(true);

    expect(validateExamSchedule("2026-10-25T10:00:00Z", "2026-10-25T12:00:00Z", 90, 0).valid).toBe(
      false,
    );
    expect(validateExamSchedule("2026-10-25T10:00:00Z", "2026-10-25T11:00:00Z", 90, 10).valid).toBe(
      false,
    );
    expect(validateExamSchedule("2026-10-25T10:00:00Z", "2026-10-25T12:00:00Z", 90, 10).valid).toBe(
      true,
    );
  });

  it("enforces BR-11 7-day single appeal window for confirmed flags only", () => {
    const pub = new Date("2026-10-20T12:00:00Z");
    expect(
      canSubmitAppeal({
        decision: "cleared",
        publishedAt: pub,
        now: new Date("2026-10-21T12:00:00Z"),
        hasExistingAppeal: false,
      }).allowed,
    ).toBe(false);
    expect(
      canSubmitAppeal({
        decision: "flagged_confirmed",
        publishedAt: pub,
        now: new Date("2026-10-25T12:00:00Z"),
        hasExistingAppeal: false,
      }).allowed,
    ).toBe(true);
    expect(
      canSubmitAppeal({
        decision: "flagged_confirmed",
        publishedAt: pub,
        now: new Date("2026-10-28T12:00:01Z"),
        hasExistingAppeal: false,
      }).allowed,
    ).toBe(false);
  });

  it("maps student and staff attempt statuses cleanly (Test Attempting -> Attempted -> Graded/Published)", () => {
    expect(getDisplayAttemptStatus("InProgress", { forStudent: true })).toBe("Test Attempting");
    expect(getDisplayAttemptStatus("Flagged", { submittedAt: null, forStudent: true })).toBe(
      "Test Attempting",
    );
    expect(
      getDisplayAttemptStatus("Flagged", { submittedAt: "2026-10-25T10:00:00Z", forStudent: true }),
    ).toBe("Attempted");
    expect(
      getDisplayAttemptStatus("Flagged", {
        submittedAt: "2026-10-25T10:00:00Z",
        forStudent: false,
      }),
    ).toBe("Flagged");
    expect(getDisplayAttemptStatus("Submitted", { forStudent: true })).toBe("Attempted");
    expect(getDisplayAttemptStatus("PendingManualGrading", { forStudent: true })).toBe("Attempted");
    expect(getDisplayAttemptStatus("Graded", { isPublished: false, forStudent: true })).toBe(
      "Attempted",
    );
    expect(getDisplayAttemptStatus("Graded", { isPublished: false, forStudent: false })).toBe(
      "Graded",
    );
    expect(getDisplayAttemptStatus("Published", { isPublished: true, forStudent: true })).toBe(
      "Graded",
    );
    expect(getDisplayAttemptStatus("Published", { isPublished: true, forStudent: false })).toBe(
      "Published",
    );
  });

  it("converts raw Postgres/Supabase constraints into plain-English messages and formats audit details", () => {
    expect(
      formatFriendlyError({
        code: "23505",
        message:
          'duplicate key value violates unique constraint "enrollments_course_id_student_id_key"',
      }),
    ).toBe("This student is already enrolled in this course.");

    expect(
      formatFriendlyError(
        { message: 'syntax error at or near "SELECT" on relation "attempts"' },
        "Action failed.",
      ),
    ).toBe("Action failed.");

    expect(formatAuditDetails("user.created", { email: "alex@school.edu", role: "student" })).toBe(
      "Created a student account for alex@school.edu.",
    );
  });
});
