// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const supabaseUrl = process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"];
const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const hasLiveSupabase = Boolean(supabaseUrl && publishableKey && serviceRoleKey);

function createPublishableClient(): SupabaseClient<Database> {
  const key = publishableKey!;
  const customFetch: typeof fetch = (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) new Headers(init.headers).forEach((v, k) => headers.set(k, v));
    if ((key.startsWith("sb_publishable_") || key.startsWith("sb_secret_")) && headers.get("Authorization") === `Bearer ${key}`) {
      headers.delete("Authorization");
    }
    headers.set("apikey", key);
    return fetch(input, { ...init, headers });
  };
  return createClient<Database>(supabaseUrl!, key, {
    global: { fetch: customFetch },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

function loadFinalSelectPolicy(table: "courses" | "system_settings"): { rlsEnabled: boolean; policySql: string } {
  const dir = path.resolve(process.cwd(), "drizzle/migrations");
  const sqlFiles = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  let rlsEnabled = false;
  let policySql = "";
  const rlsRe = new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`, "i");
  const policyRe = new RegExp(`CREATE POLICY\\s+"[^"]+"\\s+ON\\s+public\\.${table}\\s+FOR\\s+SELECT[\\s\\S]*?;`, "gi");
  for (const file of sqlFiles) {
    const content = fs.readFileSync(path.join(dir, file), "utf8");
    if (rlsRe.test(content)) rlsEnabled = true;
    for (const match of content.matchAll(policyRe)) {
      policySql = match[0];
    }
  }
  return { rlsEnabled, policySql };
}

describe("RLS migration policy regression", () => {
  it("restricts public.courses SELECT to admins, assigned teachers, and enrolled students", () => {
    const { rlsEnabled, policySql } = loadFinalSelectPolicy("courses");
    expect(rlsEnabled).toBe(true);
    expect(policySql).toMatch(/TO\s+authenticated/i);
    expect(policySql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    expect(policySql).toMatch(/teacher_id\s*=\s*auth\.uid\(\)/i);
    expect(policySql).toMatch(/public\.is_enrolled\(id\)/i);
    expect(policySql).toMatch(/public\.has_role\(auth\.uid\(\),\s*'admin'\)/i);
  });

  it("restricts public.system_settings SELECT to admins plus camera_policy", () => {
    const { rlsEnabled, policySql } = loadFinalSelectPolicy("system_settings");
    expect(rlsEnabled).toBe(true);
    expect(policySql).toMatch(/TO\s+authenticated/i);
    expect(policySql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    expect(policySql).toMatch(/public\.has_role\(auth\.uid\(\),\s*'admin'\)/i);
    expect(policySql).toMatch(/setting_key\s*=\s*'camera_policy'/i);
  });
});

describe.runIf(hasLiveSupabase)("Live RLS regression: courses & system_settings", () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const password = `RlsTest!${runId}9`;
  const createdUserIds: string[] = [];
  const createdCourseIds: string[] = [];
  const createdEnrollmentIds: string[] = [];

  let courseId = "";
  let otherCourseId = "";
  let adminClient!: SupabaseClient<Database>;
  let assignedTeacherClient!: SupabaseClient<Database>;
  let unassignedTeacherClient!: SupabaseClient<Database>;
  let enrolledStudentClient!: SupabaseClient<Database>;
  let unenrolledStudentClient!: SupabaseClient<Database>;
  let anonClient!: SupabaseClient<Database>;

  async function provisionAndSignIn(role: Database["public"]["Enums"]["app_role"], tag: string) {
    const email = `rls-${tag}-${runId}@proctoai-test.invalid`;
    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { provision_role: role },
      user_metadata: { full_name: `RLS ${tag} ${runId}` },
    });
    if (createErr || !created.user) throw createErr ?? new Error(`Failed to create ${tag}`);
    createdUserIds.push(created.user.id);

    const { error: roleErr } = await supabaseAdmin
      .from("user_roles")
      .update({ role })
      .eq("user_id", created.user.id);
    if (roleErr) throw roleErr;

    const client = createPublishableClient();
    const { error: signInErr } = await client.auth.signInWithPassword({ email, password });
    if (signInErr) throw signInErr;
    return { userId: created.user.id, client };
  }

  beforeAll(async () => {
    anonClient = createPublishableClient();
    const [admin, assignedTeacher, unassignedTeacher, enrolledStudent, unenrolledStudent] =
      await Promise.all([
        provisionAndSignIn("admin", "admin"),
        provisionAndSignIn("teacher", "teacher-assigned"),
        provisionAndSignIn("teacher", "teacher-other"),
        provisionAndSignIn("student", "student-enrolled"),
        provisionAndSignIn("student", "student-other"),
      ]);

    adminClient = admin.client;
    assignedTeacherClient = assignedTeacher.client;
    unassignedTeacherClient = unassignedTeacher.client;
    enrolledStudentClient = enrolledStudent.client;
    unenrolledStudentClient = unenrolledStudent.client;

    const { data: course, error: courseErr } = await supabaseAdmin
      .from("courses")
      .insert({
        course_code: `RLS-${runId.toUpperCase()}`,
        course_name: `RLS Regression Course ${runId}`,
        department: "QA",
        teacher_id: assignedTeacher.userId,
      })
      .select("id")
      .single();
    if (courseErr || !course) throw courseErr ?? new Error("Failed to create test course");
    courseId = course.id;
    createdCourseIds.push(course.id);

    const { data: otherCourse, error: otherCourseErr } = await supabaseAdmin
      .from("courses")
      .insert({
        course_code: `RLS-B-${runId.toUpperCase()}`,
        course_name: `RLS Other Course ${runId}`,
        department: "QA",
        teacher_id: unassignedTeacher.userId,
      })
      .select("id")
      .single();
    if (otherCourseErr || !otherCourse) throw otherCourseErr ?? new Error("Failed to create second test course");
    otherCourseId = otherCourse.id;
    createdCourseIds.push(otherCourse.id);

    const { data: enrollment, error: enrollErr } = await supabaseAdmin
      .from("enrollments")
      .insert({ course_id: course.id, student_id: enrolledStudent.userId })
      .select("id")
      .single();
    if (enrollErr || !enrollment) throw enrollErr ?? new Error("Failed to create test enrollment");
    createdEnrollmentIds.push(enrollment.id);
  }, 30_000);

  afterAll(async () => {
    if (createdEnrollmentIds.length > 0) {
      await supabaseAdmin.from("enrollments").delete().in("id", createdEnrollmentIds);
    }
    if (createdCourseIds.length > 0) {
      await supabaseAdmin.from("courses").delete().in("id", createdCourseIds);
    }
    for (const userId of createdUserIds) {
      await supabaseAdmin.auth.admin.deleteUser(userId);
    }
  }, 30_000);

  it("allows admin, assigned teacher, and enrolled student to view the course", async () => {
    for (const client of [adminClient, assignedTeacherClient, enrolledStudentClient]) {
      const { data, error } = await client.from("courses").select("id, course_code").eq("id", courseId);
      expect(error).toBeNull();
      expect(data?.map((c) => c.id)).toEqual([courseId]);
    }

    const adminBoth = await adminClient.from("courses").select("id").in("id", [courseId, otherCourseId]);
    expect(adminBoth.error).toBeNull();
    expect((adminBoth.data ?? []).map((c) => c.id).sort()).toEqual([courseId, otherCourseId].sort());
  });

  it("blocks unassigned teachers, unenrolled students, and anonymous callers from viewing the course", async () => {
    for (const client of [unassignedTeacherClient, unenrolledStudentClient]) {
      const { data, error } = await client.from("courses").select("id").eq("id", courseId);
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }

    for (const client of [assignedTeacherClient, enrolledStudentClient]) {
      const { data, error } = await client.from("courses").select("id").eq("id", otherCourseId);
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }

    const anonRes = await anonClient.from("courses").select("id").eq("id", courseId);
    expect(anonRes.data ?? []).toEqual([]);
  });

  it("allows admins to view all system settings including restricted configuration keys", async () => {
    const { data, error } = await adminClient.from("system_settings").select("setting_key");
    expect(error).toBeNull();
    const keys = (data ?? []).map((r) => r.setting_key);
    expect(keys).toContain("camera_policy");
    expect(keys).toContain("institution");
    expect(keys).toContain("risk_weights");
    expect(keys).toContain("flag_threshold");
    expect(keys).toContain("retention_days");
  });

  it("limits non-admin authenticated users to camera_policy and blocks anonymous callers", async () => {
    for (const client of [enrolledStudentClient, unenrolledStudentClient, assignedTeacherClient]) {
      const { data, error } = await client.from("system_settings").select("setting_key");
      expect(error).toBeNull();
      expect((data ?? []).map((r) => r.setting_key)).toEqual(["camera_policy"]);

      const restricted = await client
        .from("system_settings")
        .select("setting_key")
        .in("setting_key", ["institution", "risk_weights", "flag_threshold", "retention_days"]);
      expect(restricted.error).toBeNull();
      expect(restricted.data).toEqual([]);
    }

    const anonRes = await anonClient.from("system_settings").select("setting_key");
    expect(anonRes.data ?? []).toEqual([]);
  });
});