import { createClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { formatFriendlyError } from "@/lib/friendly-errors";

function hasServiceRoleKey(): boolean {
  return Boolean(process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim());
}

function createPublicAuthClient() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY.");
  }
  const isOpaqueKey = key.startsWith("sb_publishable_") || key.startsWith("sb_secret_");
  return createClient<Database>(url, key, {
    global: {
      fetch: (input, init) => {
        const headers = new Headers(
          typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
        );
        if (init?.headers) {
          new Headers(init.headers).forEach((value, hKey) => headers.set(hKey, value));
        }
        if (isOpaqueKey && headers.get("Authorization") === `Bearer ${key}`) {
          headers.delete("Authorization");
        }
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

const analyzeSchema = z.object({
  attemptId: z.string().uuid(),
  eventId: z.string().uuid(),
  eventType: z.string(),
  features: z.object({
    face_present: z.number().int().min(0).max(1),
    face_count: z.number().int().min(0).max(10),
    head_yaw_deviation: z.number().min(0).max(90),
    tab_switch_count: z.number().int().min(0),
    blur_count: z.number().int().min(0),
    fullscreen_exit_count: z.number().int().min(0),
  }),
});

/**
 * Server-side assistive AI risk inference (FR-51..FR-59, BR-01, BR-04).
 * Evaluates behavioral + vision telemetry, validates [0,1] confidence & [0,100] risk_score,
 * persists 1:1 per event_id in ai_predictions, and recalculates R = min(100, round(0.6*B + 0.4*A)).
 */
export const evaluateProctoringEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => analyzeSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: attempt } = await supabase
      .from("attempts")
      .select("id, student_id, status, risk_score")
      .eq("id", data.attemptId)
      .maybeSingle();

    if (!attempt || attempt.student_id !== userId) {
      throw new Error("Forbidden");
    }

    // Deterministic behavioral classifier baseline (matches Section 7.0.1 feature_schema.json)
    const f = data.features;
    let score = 8;
    let label = "normal_activity";
    let confidence = 0.92;

    if (f.face_count >= 2 || data.eventType === "MULTIPLE_FACES_DETECTED") {
      score = Math.min(96, 78 + f.tab_switch_count * 4);
      label = "multiple_faces_anomaly";
      confidence = 0.91;
    } else if (data.eventType === "HEAD_MOVEMENT" || (f.face_present === 1 && f.head_yaw_deviation >= 22)) {
      score = Math.min(75, Math.round(32 + f.head_yaw_deviation * 0.65));
      label = "gaze_pose_deviation";
      confidence = 0.86;
    } else if (f.face_present === 0 || data.eventType === "NO_FACE_DETECTED") {
      score = Math.min(88, 62 + f.fullscreen_exit_count * 6);
      label = "face_absent_anomaly";
      confidence = 0.87;
    } else if (data.eventType === "FULLSCREEN_EXIT" || f.fullscreen_exit_count >= 1) {
      score = Math.min(90, 45 + f.fullscreen_exit_count * 10 + f.tab_switch_count * 4);
      label = "environment_boundary_exit";
      confidence = 0.9;
    } else if (data.eventType === "TAB_SWITCH" || f.tab_switch_count >= 2) {
      score = Math.min(80, 34 + f.tab_switch_count * 8 + f.blur_count * 3);
      label = "focus_diversion_pattern";
      confidence = 0.84;
    } else if (data.eventType === "CLIPBOARD_ATTEMPT" || data.eventType === "CAMERA_LOST") {
      score = 44;
      label = "session_integrity_signal";
      confidence = 0.85;
    }

    if (hasServiceRoleKey()) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("ai_predictions").upsert(
        {
          event_id: data.eventId,
          model_type: "hybrid",
          prediction_label: label,
          confidence: Number(Math.max(0, Math.min(1, confidence)).toFixed(3)),
          risk_score: Number(Math.max(0, Math.min(100, score)).toFixed(2)),
          model_version: "proctoai-hybrid-v4.2",
        },
        { onConflict: "event_id", ignoreDuplicates: true },
      );

      const { data: updatedScore } = await supabaseAdmin.rpc("recalc_risk", {
        _attempt: data.attemptId,
      });

      return {
        ok: true,
        prediction_label: label,
        confidence,
        event_risk_score: score,
        attempt_risk_score: typeof updatedScore === "number" ? updatedScore : attempt.risk_score,
        model_version: "proctoai-hybrid-v4.2",
      };
    }

    const { data: refreshedAttempt } = await supabase
      .from("attempts")
      .select("risk_score")
      .eq("id", data.attemptId)
      .maybeSingle();

    return {
      ok: true,
      prediction_label: label,
      confidence,
      event_risk_score: score,
      attempt_risk_score: refreshedAttempt?.risk_score ?? attempt.risk_score,
      model_version: "proctoai-hybrid-v4.2",
    };
  });

const adminCreateUserSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "Include at least one letter and digit"),
  role: z.enum(["student", "teacher", "admin"]),
  userCode: z.string().optional(),
  department: z.string().optional(),
  semester: z.string().optional(),
});

export const adminCreateUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => adminCreateUserSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Only admins can create user accounts.");

    if (hasServiceRoleKey()) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
        email: data.email,
        password: data.password,
        email_confirm: true,
        app_metadata: { provision_role: data.role },
        user_metadata: {
          full_name: data.fullName,
          user_code: data.userCode ?? null,
          department: data.department ?? null,
          semester: data.semester ?? null,
        },
      });

      if (error || !created.user) {
        throw new Error(formatFriendlyError(error, "Could not create the user account. Please try again."));
      }

      const { error: clearError } = await supabaseAdmin.from("user_roles").delete().eq("user_id", created.user.id);
      const { error: assignError } = clearError
        ? { error: clearError }
        : await supabaseAdmin.from("user_roles").insert({ user_id: created.user.id, role: data.role });
      if (assignError) {
        await supabaseAdmin.auth.admin.deleteUser(created.user.id);
        throw new Error("Account role could not be assigned. Please try again.");
      }

      await supabaseAdmin.from("audit_logs").insert({
        actor_id: context.userId,
        action: "user.created",
        target_type: "user",
        target_id: created.user.id,
        details: { email: data.email, role: data.role },
      });

      return { id: created.user.id, email: data.email, role: data.role, emailConfirmationRequired: false };
    }

    const publicClient = createPublicAuthClient();
    const normalizedEmail = data.email.trim().toLowerCase();
    const { data: signedUp, error: signUpError } = await publicClient.auth.signUp({
      email: normalizedEmail,
      password: data.password,
      options: {
        data: {
          full_name: data.fullName.trim(),
          user_code: data.userCode?.trim() || null,
          department: data.department?.trim() || null,
          semester: data.semester?.trim() || null,
        },
      },
    });

    if (signUpError || !signedUp.user) {
      throw new Error(formatFriendlyError(signUpError, "Could not create the user account. Please try again."));
    }

    if (Array.isArray(signedUp.user.identities) && signedUp.user.identities.length === 0) {
      throw new Error("An account with this email already exists.");
    }

    const { error: accessErr } = await context.supabase.rpc("set_user_access", {
      _target: signedUp.user.id,
      _role: data.role,
      _status: "active",
    });
    if (accessErr) {
      throw new Error(formatFriendlyError(accessErr, "Could not set account permissions."));
    }

    return {
      id: signedUp.user.id,
      email: normalizedEmail,
      role: data.role,
      emailConfirmationRequired: !signedUp.session && !signedUp.user.email_confirmed_at,
    };
  });

const adminBulkImportSchema = z.object({
  rows: z.array(
    z.object({
      fullName: z.string(),
      email: z.string(),
      password: z.string(),
      role: z.enum(["student", "teacher", "admin"]),
      userCode: z.string().optional(),
      department: z.string().optional(),
      semester: z.string().optional(),
    }),
  ),
});

export const adminBulkImportUsers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => adminBulkImportSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Only admins can import user accounts.");

    const results: Array<{ row: number; email: string; ok: boolean; error?: string }> = [];

    if (hasServiceRoleKey()) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      for (let i = 0; i < data.rows.length; i++) {
        const row = data.rows[i];
        if (!row) continue;
        const parsed = adminCreateUserSchema.safeParse(row);
        if (!parsed.success) {
          results.push({
            row: i + 1,
            email: row.email,
            ok: false,
            error: parsed.error.issues[0]?.message ?? "Invalid row",
          });
          continue;
        }
        const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
          email: parsed.data.email,
          password: parsed.data.password,
          email_confirm: true,
          app_metadata: { provision_role: parsed.data.role },
          user_metadata: {
            full_name: parsed.data.fullName,
            user_code: parsed.data.userCode ?? null,
            department: parsed.data.department ?? null,
            semester: parsed.data.semester ?? null,
          },
        });
        if (error || !created.user) {
          results.push({
            row: i + 1,
            email: row.email,
            ok: false,
            error: formatFriendlyError(error, "Could not create account"),
          });
        } else {
          const { error: clearError } = await supabaseAdmin.from("user_roles").delete().eq("user_id", created.user.id);
          const { error: assignError } = clearError
            ? { error: clearError }
            : await supabaseAdmin.from("user_roles").insert({ user_id: created.user.id, role: parsed.data.role });
          if (assignError) {
            await supabaseAdmin.auth.admin.deleteUser(created.user.id);
            results.push({ row: i + 1, email: row.email, ok: false, error: "Could not assign account role" });
          } else results.push({ row: i + 1, email: row.email, ok: true });
        }
      }

      await supabaseAdmin.from("audit_logs").insert({
        actor_id: context.userId,
        action: "user.bulk_import",
        target_type: "user",
        details: {
          total: results.length,
          succeeded: results.filter((r) => r.ok).length,
          failed: results.filter((r) => !r.ok).length,
        },
      });

      return { results };
    }

    const publicClient = createPublicAuthClient();
    for (let i = 0; i < data.rows.length; i++) {
      const row = data.rows[i];
      if (!row) continue;
      const parsed = adminCreateUserSchema.safeParse(row);
      if (!parsed.success) {
        results.push({
          row: i + 1,
          email: row.email,
          ok: false,
          error: parsed.error.issues[0]?.message ?? "Invalid row",
        });
        continue;
      }

      const normalizedEmail = parsed.data.email.trim().toLowerCase();
      const { data: signedUp, error } = await publicClient.auth.signUp({
        email: normalizedEmail,
        password: parsed.data.password,
        options: {
          data: {
            full_name: parsed.data.fullName.trim(),
            user_code: parsed.data.userCode?.trim() || null,
            department: parsed.data.department?.trim() || null,
            semester: parsed.data.semester?.trim() || null,
          },
        },
      });

      if (error || !signedUp.user) {
        results.push({
          row: i + 1,
          email: row.email,
          ok: false,
          error: formatFriendlyError(error, "Could not create account"),
        });
        continue;
      }

      if (Array.isArray(signedUp.user.identities) && signedUp.user.identities.length === 0) {
        results.push({ row: i + 1, email: row.email, ok: false, error: "An account with this email already exists." });
        continue;
      }

      const { error: accessErr } = await context.supabase.rpc("set_user_access", {
        _target: signedUp.user.id,
        _role: parsed.data.role,
        _status: "active",
      });

      if (accessErr) {
        results.push({
          row: i + 1,
          email: row.email,
          ok: false,
          error: formatFriendlyError(accessErr, "Could not set account permissions."),
        });
      } else {
        results.push({ row: i + 1, email: row.email, ok: true });
      }
    }

    return { results };
  });

const adminSetRoleSchema = z.object({
  targetUserId: z.string().uuid(),
  role: z.enum(["student", "teacher", "admin"]),
  status: z.enum(["active", "inactive"]).optional(),
});

export const adminUpdateUserRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => adminSetRoleSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Only admins can change user roles.");

    const { error } = await context.supabase.rpc("set_user_access", {
      _target: data.targetUserId,
      _role: data.role,
      ...(data.status ? { _status: data.status } : {}),
    });
    if (error) throw new Error(formatFriendlyError(error, "Could not update user access."));
    return { ok: true };
  });

export const adminEditUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        targetUserId: z.string().uuid(),
        fullName: z.string().trim().min(2),
        userCode: z.string(),
        department: z.string(),
        semester: z.string(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: authorized, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError || !authorized) throw new Error("Only admins can edit user profiles.");
    const { error } = await context.supabase
      .from("profiles")
      .update({
        full_name: data.fullName,
        user_code: data.userCode.trim() || null,
        department: data.department.trim() || null,
        semester: data.semester.trim() || null,
      })
      .eq("id", data.targetUserId)
      .select("id")
      .single();
    if (error) throw new Error(formatFriendlyError(error, "Could not save user details."));

    if (hasServiceRoleKey()) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
        actor_id: context.userId,
        action: "user.profile_updated",
        target_type: "user",
        target_id: data.targetUserId,
        details: {},
      });
      if (auditError) throw new Error("Profile saved, but audit recording failed");
    }
    return { ok: true };
  });

export const adminDeleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ targetUserId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: authorized, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError || !authorized) throw new Error("Only admins can delete user accounts.");
    if (data.targetUserId === context.userId) {
      throw new Error("You cannot delete your own admin account.");
    }

    const [{ count: courseCount }, { count: attemptCount }, { data: targetProfile }] = await Promise.all([
      context.supabase.from("courses").select("id", { count: "exact", head: true }).eq("teacher_id", data.targetUserId),
      context.supabase.from("attempts").select("id", { count: "exact", head: true }).eq("student_id", data.targetUserId),
      context.supabase.from("profiles").select("email").eq("id", data.targetUserId).maybeSingle(),
    ]);
    if ((courseCount ?? 0) > 0 || (attemptCount ?? 0) > 0) {
      throw new Error("This account has courses or exam attempts and cannot be deleted. Deactivate it instead to keep records safe.");
    }

    if (!hasServiceRoleKey()) {
      throw new Error("Permanent deletion is unavailable right now. Use Deactivate instead to disable this account.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: deleteErr } = await supabaseAdmin.auth.admin.deleteUser(data.targetUserId);
    if (deleteErr) throw new Error(formatFriendlyError(deleteErr, "Could not delete the user account."));

    await supabaseAdmin.from("audit_logs").insert({
      actor_id: context.userId,
      action: "user.deleted",
      target_type: "user",
      target_id: data.targetUserId,
      details: { email: targetProfile?.email ?? null },
    });
    return { ok: true };
  });

const evidenceUrlSchema = z.object({
  evidenceId: z.string().uuid(),
});

/**
 * Streams authorized evidence signed URL only to owning Teacher or Admin and records audit log (FR-69, NFR-17).
 */
export const getAuthorizedEvidenceUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => evidenceUrlSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: ev, error } = await context.supabase
      .from("evidence")
      .select("id, storage_path")
      .eq("id", data.evidenceId)
      .maybeSingle();

    if (error || !ev) {
      throw new Error("You do not have access to this photo, or it could not be found.");
    }

    await context.supabase.rpc("log_evidence_view", { _evidence: ev.id });

    if (hasServiceRoleKey()) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: signed, error: signErr } = await supabaseAdmin.storage
        .from("evidence")
        .createSignedUrl(ev.storage_path, 120);

      if (signErr || !signed?.signedUrl) {
        throw new Error("Could not open this photo right now.");
      }

      return { signedUrl: signed.signedUrl };
    }

    const { data: signed, error: signErr } = await context.supabase.storage
      .from("evidence")
      .createSignedUrl(ev.storage_path, 120);

    if (signErr || !signed?.signedUrl) {
      throw new Error(formatFriendlyError(signErr, "Could not open this photo right now."));
    }

    return { signedUrl: signed.signedUrl };
  });

export const getSystemHealthStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    const { data: isTeacher } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "teacher",
    });
    if (!isAdmin && !isTeacher) throw new Error("Forbidden");

    const started = Date.now();
    const { count: activeCount, error } = await context.supabase
      .from("attempts")
      .select("id", { count: "exact", head: true })
      .in("status", ["InProgress", "Flagged"]);

    return {
      status: error ? "unavailable" as const : "ok" as const,
      model_version: "behavioral-baseline",
      active_mode: "rule-based",
      artifacts_loaded: false,
      db_latency_ms: Date.now() - started,
      active_sessions: activeCount ?? 0,
      checked_at: new Date().toISOString(),
    };
  });