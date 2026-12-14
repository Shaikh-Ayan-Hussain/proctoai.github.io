// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handleApiRequest } from "@/server/api-router";

describe("Zero-config local embedded PostgreSQL & multi-school isolation", () => {
  let tmpDir: string;
  const savedEnv: Record<string, string | undefined> = {};

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "proctoai-local-db-"));
    for (const key of ["SQL_HOST", "SQL_USER", "SQL_PASSWORD", "SQL_DB_NAME", "LOCAL_DB_DIR"]) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    process.env["LOCAL_DB_DIR"] = tmpDir;
    global._appDb = undefined;
    global._dbReadyPromise = undefined;
    global._pgliteClient = undefined;
  });

  afterAll(async () => {
    const client = global._pgliteClient as { close?: () => Promise<void> } | undefined;
    if (client && typeof client.close === "function") {
      await client.close();
    }
    global._appDb = undefined;
    global._dbReadyPromise = undefined;
    global._pgliteClient = undefined;
    for (const [key, val] of Object.entries(savedEnv)) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("initializes schema, isolates multiple schools completely, and maps friendly duplicate errors", async () => {
    const healthRes = await handleApiRequest(new Request("http://localhost:3000/api/health"));
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as { db: string; db_mode: string };
    expect(health.db).toBe("connected");
    expect(health.db_mode).toBe("local-embedded");

    const statusRes = await handleApiRequest(
      new Request("http://localhost:3000/api/auth/bootstrap-status"),
    );
    expect(statusRes.status).toBe(200);
    expect(await statusRes.json()).toEqual({ hasAdmin: false, schoolCount: 0 });

    const bootstrapRes = await handleApiRequest(
      new Request("http://localhost:3000/api/auth/bootstrap-admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schoolName: "Alpha Tech University",
          schoolCode: "ALPHA-1",
          fullName: "Alpha Admin",
          email: "admin@alpha.edu",
          password: "Password123",
        }),
      }),
    );
    expect(bootstrapRes.status).toBe(201);
    const alphaAdmin = (await bootstrapRes.json()) as {
      token: string;
      user: { role: string; email: string; organization_id: string; organization_code: string };
    };
    expect(alphaAdmin.user.role).toBe("admin");
    expect(alphaAdmin.user.organization_code).toBe("ALPHA-1");

    // Register a second independent school
    const betaRes = await handleApiRequest(
      new Request("http://localhost:3000/api/auth/register-school", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schoolName: "Beta Medical College",
          schoolCode: "BETA-2",
          fullName: "Beta Admin",
          email: "admin@beta.edu",
          password: "Password123",
        }),
      }),
    );
    expect(betaRes.status).toBe(201);
    const betaAdmin = (await betaRes.json()) as {
      token: string;
      user: { role: string; organization_id: string; organization_code: string };
    };
    expect(betaAdmin.user.role).toBe("admin");
    expect(betaAdmin.user.organization_code).toBe("BETA-2");
    expect(betaAdmin.user.organization_id).not.toBe(alphaAdmin.user.organization_id);

    // Create teachers in Alpha and Beta
    const alphaTeacherRes = await handleApiRequest(
      new Request("http://localhost:3000/api/admin/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${alphaAdmin.token}`,
        },
        body: JSON.stringify({
          fullName: "Alpha Teacher",
          email: "teacher@alpha.edu",
          password: "Password123",
          role: "teacher",
        }),
      }),
    );
    expect(alphaTeacherRes.status).toBe(200);
    const alphaTeacher = (await alphaTeacherRes.json()) as { id: string };

    const betaTeacherRes = await handleApiRequest(
      new Request("http://localhost:3000/api/admin/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${betaAdmin.token}`,
        },
        body: JSON.stringify({
          fullName: "Beta Teacher",
          email: "teacher@beta.edu",
          password: "Password123",
          role: "teacher",
        }),
      }),
    );
    expect(betaTeacherRes.status).toBe(200);
    const betaTeacher = (await betaTeacherRes.json()) as { id: string };

    // Both schools can create a course with the same course_code "CS-101"
    const alphaCourseRes = await handleApiRequest(
      new Request("http://localhost:3000/api/staff/courses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${alphaAdmin.token}`,
        },
        body: JSON.stringify({
          course_code: "CS-101",
          course_name: "Alpha Intro CS",
          teacher_id: alphaTeacher.id,
        }),
      }),
    );
    expect(alphaCourseRes.status).toBe(200);
    const alphaCourse = (await alphaCourseRes.json()) as { id: string };

    const betaCourseRes = await handleApiRequest(
      new Request("http://localhost:3000/api/staff/courses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${betaAdmin.token}`,
        },
        body: JSON.stringify({
          course_code: "CS-101",
          course_name: "Beta Medical Informatics",
          teacher_id: betaTeacher.id,
        }),
      }),
    );
    expect(betaCourseRes.status).toBe(200);

    // Student signup without schoolCode is rejected when >1 schools exist
    const missingCodeStudentRes = await handleApiRequest(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Lost Student",
          email: "lost@student.edu",
          password: "Password123",
        }),
      }),
    );
    expect(missingCodeStudentRes.status).toBe(400);

    // Student registers into Beta via BETA-2 schoolCode
    const betaStudentRes = await handleApiRequest(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Beta Student",
          email: "student@beta.edu",
          password: "Password123",
          schoolCode: "BETA-2",
        }),
      }),
    );
    expect(betaStudentRes.status).toBe(201);
    const betaStudentPayload = (await betaStudentRes.json()) as {
      user: { id: string; organization_id: string };
    };
    expect(betaStudentPayload.user.organization_id).toBe(betaAdmin.user.organization_id);

    // Alpha workspace only contains Alpha users and Alpha course
    const alphaWsRes = await handleApiRequest(
      new Request("http://localhost:3000/api/staff/workspace", {
        headers: { Authorization: `Bearer ${alphaAdmin.token}` },
      }),
    );
    expect(alphaWsRes.status).toBe(200);
    const alphaWs = (await alphaWsRes.json()) as {
      courses: Array<{ id: string; course_name: string }>;
      profiles: Array<{ id: string; email: string }>;
    };
    expect(alphaWs.courses).toHaveLength(1);
    expect(alphaWs.courses[0]?.course_name).toBe("Alpha Intro CS");
    expect(alphaWs.profiles.some((p) => p.email.includes("beta"))).toBe(false);

    // Alpha admin cannot enroll a Beta student into an Alpha course
    const crossEnrollRes = await handleApiRequest(
      new Request("http://localhost:3000/api/staff/enrollments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${alphaAdmin.token}`,
        },
        body: JSON.stringify({
          course_id: alphaCourse.id,
          student_id: betaStudentPayload.user.id,
        }),
      }),
    );
    expect(crossEnrollRes.status).toBe(400);

    // Duplicate email still returns friendly message rather than raw SQL
    const dupRes = await handleApiRequest(
      new Request("http://localhost:3000/api/admin/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${alphaAdmin.token}`,
        },
        body: JSON.stringify({
          fullName: "Duplicate User",
          email: "admin@alpha.edu",
          password: "Password123",
          role: "student",
        }),
      }),
    );
    expect(dupRes.status).toBe(409);
    const dupPayload = (await dupRes.json()) as { error: string };
    expect(dupPayload.error).toBe("An account with this email address already exists.");
  }, 25_000);
});
