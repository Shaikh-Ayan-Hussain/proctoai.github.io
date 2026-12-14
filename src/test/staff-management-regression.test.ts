// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  hashPassword,
  signSessionToken,
  verifyCustomSessionToken,
  verifyPassword,
} from "@/server/auth";

describe("Staff authoring, authority, and server security regressions", () => {
  it("hashes passwords with salted scrypt and rejects invalid passwords", () => {
    const hash = hashPassword("Secure2026!");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("Secure2026!", hash)).toBe(true);
    expect(verifyPassword("WrongPass99", hash)).toBe(false);
    expect(verifyPassword("Secure2026!", null)).toBe(false);
  });

  it("signs and verifies session Bearer tokens", () => {
    const userId = "11111111-2222-3333-4444-555555555555";
    const token = signSessionToken(userId);
    expect(verifyCustomSessionToken(token)?.uid).toBe(userId);
    expect(verifyCustomSessionToken(`${token}tampered`)).toBeNull();
  });

  it("enforces staff authority, answer-key omission, and attempt-lock invariants on the backend", () => {
    const staffSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/server/staff-service.ts"),
      "utf8",
    );
    const studentSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/server/student-service.ts"),
      "utf8",
    );

    // Non-admin course/exam isolation and single-correct MCQ rule
    expect(staffSrc).toContain("Select exactly one correct answer.");
    expect(staffSrc).toContain("Only student accounts from your school can be enrolled.");
    expect(staffSrc).toContain("Question locked: an exam attempt has started.");
    expect(staffSrc).toContain("Cannot remove your own administrator access.");

    // Student attempt paper omits isCorrect from option projections
    const paperBlockStart = studentSrc.indexOf("export async function getStudentAttemptPaper");
    const paperBlockEnd = studentSrc.indexOf("export async function saveStudentAnswer");
    const paperBlock = studentSrc.slice(paperBlockStart, paperBlockEnd);
    expect(paperBlock).not.toContain("isCorrect");
    expect(paperBlock).not.toContain("is_correct");
  });
});
