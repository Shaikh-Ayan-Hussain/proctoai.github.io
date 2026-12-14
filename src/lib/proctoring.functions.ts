import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { formatFriendlyError } from "@/lib/friendly-errors";

const requireAppAuth = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const request = getRequest();
  if (!request) {
    throw new Error("Unauthorized: No request available");
  }
  const { requireAuthUser } = await import("@/server/auth");
  const authUser = await requireAuthUser(request);
  return next({
    context: { authUser },
  });
});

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

export const evaluateProctoringEvent = createServerFn({ method: "POST" })
  .middleware([requireAppAuth])
  .inputValidator((input) => analyzeSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { evaluateProctoringEventServer } = await import("@/server/staff-service");
    return evaluateProctoringEventServer(context.authUser, data);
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
  .middleware([requireAppAuth])
  .inputValidator((input) => adminCreateUserSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { adminCreateUserServer } = await import("@/server/staff-service");
      return await adminCreateUserServer(context.authUser, data);
    } catch (err) {
      throw new Error(
        formatFriendlyError(err, "Could not create the user account. Please try again."),
      );
    }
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
  .middleware([requireAppAuth])
  .inputValidator((input) => adminBulkImportSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { adminBulkImportUsersServer } = await import("@/server/staff-service");
    return adminBulkImportUsersServer(context.authUser, data.rows);
  });

const adminSetRoleSchema = z.object({
  targetUserId: z.string().uuid(),
  role: z.enum(["student", "teacher", "admin"]),
  status: z.enum(["active", "inactive"]).optional(),
});

export const adminUpdateUserRole = createServerFn({ method: "POST" })
  .middleware([requireAppAuth])
  .inputValidator((input) => adminSetRoleSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { adminUpdateUserRoleServer } = await import("@/server/staff-service");
      return await adminUpdateUserRoleServer(context.authUser, data);
    } catch (err) {
      throw new Error(formatFriendlyError(err, "Could not update user access."));
    }
  });

export const adminEditUser = createServerFn({ method: "POST" })
  .middleware([requireAppAuth])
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
    try {
      const { adminEditUserServer } = await import("@/server/staff-service");
      return await adminEditUserServer(context.authUser, data);
    } catch (err) {
      throw new Error(formatFriendlyError(err, "Could not save user details."));
    }
  });

export const adminDeleteUser = createServerFn({ method: "POST" })
  .middleware([requireAppAuth])
  .inputValidator((input) => z.object({ targetUserId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { adminDeleteUserServer } = await import("@/server/staff-service");
      return await adminDeleteUserServer(context.authUser, data.targetUserId);
    } catch (err) {
      throw new Error(formatFriendlyError(err, "Could not delete this account."));
    }
  });

export const getAuthorizedEvidenceUrl = createServerFn({ method: "POST" })
  .middleware([requireAppAuth])
  .inputValidator((input) => z.object({ evidenceId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    try {
      const { getAuthorizedEvidenceUrlServer } = await import("@/server/staff-service");
      return await getAuthorizedEvidenceUrlServer(context.authUser, data.evidenceId);
    } catch (err) {
      throw new Error(formatFriendlyError(err, "Could not open this photo right now."));
    }
  });

export const getSystemHealthStatus = createServerFn({ method: "GET" })
  .middleware([requireAppAuth])
  .handler(async ({ context }) => {
    const { getSystemHealthServer } = await import("@/server/staff-service");
    return getSystemHealthServer(context.authUser);
  });
