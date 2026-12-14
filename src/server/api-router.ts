import { sql, eq } from "drizzle-orm";
import { z } from "zod";
import { db, ensureDbReady, isExternalPostgresConfigured } from "../db/index.ts";
import { attempts, organizations, profiles, userRoles } from "../db/schema.ts";
import { adminAuth } from "../lib/firebase-admin.ts";
import { validatePasswordPolicy } from "../lib/proctoai-domain.ts";
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  generateSchoolJoinCode,
  getAdminCount,
  getOrCreateGoogleProfile,
  getSchoolCount,
  hashPassword,
  HttpError,
  normalizeSchoolCode,
  requireAuthUser,
  resolveRequestUser,
  seedOrganizationSettings,
  signSessionToken,
  verifyPassword,
} from "./auth.ts";
import { DEFAULT_SETTINGS_MAP, loadSettingsMap, mapPgError, writeAudit } from "./helpers.ts";
import {
  adminBulkImportUsersServer,
  adminCreateUserServer,
  adminDeleteUserServer,
  adminEditUserServer,
  adminUpdateUserRoleServer,
  deleteCourseStaff,
  deleteStaffExam,
  deleteStaffQuestion,
  duplicateStaffExam,
  enrollStudentStaff,
  evaluateProctoringEventServer,
  getAdminAuditLogs,
  getAdminSettingsMap,
  getAuthorizedEvidenceUrlServer,
  getStaffAttemptGrading,
  getStaffExamDetails,
  getStaffWorkspace,
  getSystemHealthServer,
  gradeShortAnswersStaff,
  grantRetakeStaff,
  publishAttemptResultStaff,
  publishExamResultsStaff,
  publishOrCloseExamStaff,
  purgeExpiredEvidenceAdmin,
  recordReviewStaff,
  respondAppealStaff,
  reviewEventStaff,
  saveCourseStaff,
  saveStaffExam,
  saveStaffQuestion,
  serveSignedEvidenceImage,
  setLegalHoldAdmin,
  unenrollStudentStaff,
  updateAdminSetting,
} from "./staff-service.ts";
import {
  getExamMetaForStudent,
  getStudentAttemptPaper,
  getStudentDashboardData,
  logStudentProctoringEvent,
  markStudentNotificationsRead,
  saveStudentAnswer,
  startStudentAttempt,
  submitStudentAppeal,
  submitStudentAttempt,
  uploadStudentEvidenceFrame,
  withdrawStudentCameraConsent,
} from "./student-service.ts";

function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
  });
}

async function readJson<T = Record<string, unknown>>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new HttpError(400, "Invalid JSON request body.");
  }
}

export async function handleApiRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  try {
    await ensureDbReady();

    // 1. Health & Public Config
    if (method === "GET" && path === "/api/health") {
      const started = Date.now();
      const [row] = await db
        .select({ activeCount: sql<number>`count(*)::int` })
        .from(attempts)
        .where(sql`${attempts.status} IN ('InProgress', 'Flagged')`);
      return json({
        status: "ok",
        db: "connected",
        db_mode: isExternalPostgresConfigured() ? "cloud-sql" : "local-embedded",
        model_version: "behavioral-baseline",
        active_mode: "rule-based",
        artifacts_loaded: false,
        db_latency_ms: Date.now() - started,
        active_sessions: Number(row?.activeCount ?? 0),
        checked_at: new Date().toISOString(),
      });
    }

    if (method === "GET" && path === "/api/public/settings") {
      const requestedCode = url.searchParams.get("school");
      let settings: Record<string, unknown> = DEFAULT_SETTINGS_MAP;
      if (requestedCode) {
        const [org] = await db
          .select({ id: organizations.id })
          .from(organizations)
          .where(eq(organizations.joinCode, normalizeSchoolCode(requestedCode)))
          .limit(1);
        if (org) {
          settings = await loadSettingsMap(org.id);
        }
      } else {
        const orgs = await db.select({ id: organizations.id }).from(organizations).limit(2);
        if (orgs.length === 1 && orgs[0]) {
          settings = await loadSettingsMap(orgs[0].id);
        }
      }
      return json({
        institution: settings["institution"],
        camera_policy: settings["camera_policy"],
        capture_interval: settings["capture_interval"],
      });
    }

    if (method === "GET" && path === "/api/evidence/file") {
      const id = url.searchParams.get("id") ?? "";
      const exp = url.searchParams.get("exp") ?? "";
      const sig = url.searchParams.get("sig") ?? "";
      return await serveSignedEvidenceImage(id, exp, sig);
    }

    // 2. Auth Routes
    if (method === "GET" && path === "/api/auth/bootstrap-status") {
      const [adminCount, schoolCount] = await Promise.all([getAdminCount(), getSchoolCount()]);
      return json({ hasAdmin: adminCount > 0, schoolCount });
    }

    if (method === "POST" && path === "/api/auth/register-school") {
      const body = z
        .object({
          schoolName: z.string().trim().min(2, "School or university name is required."),
          schoolCode: z.string().optional(),
          fullName: z.string().trim().min(2, "Administrator full name is required."),
          email: z.string().email("Please enter a valid email address."),
          password: z.string(),
        })
        .parse(await readJson(request));

      const policy = validatePasswordPolicy(body.password);
      if (!policy.valid) {
        throw new HttpError(400, policy.reason ?? "Password does not meet requirements.");
      }

      const customCode = body.schoolCode ? normalizeSchoolCode(body.schoolCode) : "";
      if (body.schoolCode?.trim() && customCode.length < 3) {
        throw new HttpError(
          400,
          "School Code must be at least 3 letters or numbers (e.g. HARV-101).",
        );
      }

      const normalizedEmail = body.email.trim().toLowerCase();
      const schoolName = body.schoolName.trim();

      let created: {
        id: string;
        email: string;
        orgId: string;
        orgName: string;
        orgCode: string;
      };
      try {
        created = await db.transaction(async (tx) => {
          let orgRow: { id: string; name: string; joinCode: string } | undefined;
          if (customCode) {
            const [insertedOrg] = await tx
              .insert(organizations)
              .values({ name: schoolName, joinCode: customCode })
              .returning({
                id: organizations.id,
                name: organizations.name,
                joinCode: organizations.joinCode,
              });
            orgRow = insertedOrg;
          } else {
            for (let attempt = 0; attempt < 5; attempt++) {
              const candidate = generateSchoolJoinCode(schoolName);
              const [existingOrg] = await tx
                .select({ id: organizations.id })
                .from(organizations)
                .where(eq(organizations.joinCode, candidate))
                .limit(1);
              if (!existingOrg) {
                const [insertedOrg] = await tx
                  .insert(organizations)
                  .values({ name: schoolName, joinCode: candidate })
                  .returning({
                    id: organizations.id,
                    name: organizations.name,
                    joinCode: organizations.joinCode,
                  });
                orgRow = insertedOrg;
                break;
              }
            }
          }

          if (!orgRow) {
            throw new HttpError(500, "Could not generate a unique School Code. Please try again.");
          }

          await seedOrganizationSettings(tx, orgRow.id, orgRow.name, orgRow.joinCode);

          const [insertedProfile] = await tx
            .insert(profiles)
            .values({
              organizationId: orgRow.id,
              email: normalizedEmail,
              passwordHash: hashPassword(body.password),
              fullName: body.fullName.trim(),
              userCode: "ADM-01",
              status: "active",
            })
            .returning({ id: profiles.id, email: profiles.email });

          if (!insertedProfile) throw new HttpError(500, "Could not create administrator account.");
          await tx.insert(userRoles).values({ userId: insertedProfile.id, role: "admin" });
          await writeAudit(
            tx,
            orgRow.id,
            insertedProfile.id,
            "school.registered",
            "organization",
            orgRow.id,
            {
              schoolName: orgRow.name,
              joinCode: orgRow.joinCode,
              adminEmail: normalizedEmail,
            },
          );

          return {
            id: insertedProfile.id,
            email: insertedProfile.email,
            orgId: orgRow.id,
            orgName: orgRow.name,
            orgCode: orgRow.joinCode,
          };
        });
      } catch (err) {
        throw mapPgError(err, "Could not register school workspace.");
      }

      const token = signSessionToken(created.id);
      return json(
        {
          token,
          user: {
            id: created.id,
            organization_id: created.orgId,
            organization_name: created.orgName,
            organization_code: created.orgCode,
            email: created.email,
            full_name: body.fullName.trim(),
            user_code: "ADM-01",
            department: null,
            semester: null,
            phone: null,
            status: "active",
            role: "admin",
            hasPassword: true,
          },
        },
        201,
        { "Set-Cookie": buildSessionCookieHeader(request, token) },
      );
    }

    if (method === "POST" && path === "/api/auth/bootstrap-admin") {
      const body = z
        .object({
          schoolName: z.string().trim().min(2).optional(),
          schoolCode: z.string().optional(),
          fullName: z.string().trim().min(2, "Full name is required"),
          email: z.string().email("Enter a valid email address"),
          password: z.string(),
        })
        .parse(await readJson(request));

      const policy = validatePasswordPolicy(body.password);
      if (!policy.valid)
        throw new HttpError(400, policy.reason ?? "Password does not meet requirements.");

      const normalizedEmail = body.email.trim().toLowerCase();
      const created = await db.transaction(async (tx) => {
        const [adminCountRow] = await tx
          .select({ total: sql<number>`count(*)::int` })
          .from(userRoles)
          .where(eq(userRoles.role, "admin"));
        if (Number(adminCountRow?.total ?? 0) > 0) {
          throw new HttpError(
            409,
            "An administrator account already exists. Please sign in normally or register a new school.",
          );
        }

        const schoolName = body.schoolName?.trim() || "Apex State University";
        const requestedCode = body.schoolCode ? normalizeSchoolCode(body.schoolCode) : "";
        let [org] = await tx
          .select({
            id: organizations.id,
            name: organizations.name,
            joinCode: organizations.joinCode,
          })
          .from(organizations)
          .limit(1);

        if (!org) {
          const codeToUse =
            requestedCode.length >= 3 ? requestedCode : generateSchoolJoinCode(schoolName);
          const [insertedOrg] = await tx
            .insert(organizations)
            .values({ name: schoolName, joinCode: codeToUse })
            .returning({
              id: organizations.id,
              name: organizations.name,
              joinCode: organizations.joinCode,
            });
          if (!insertedOrg) throw new HttpError(500, "Could not create school workspace.");
          await seedOrganizationSettings(
            tx,
            insertedOrg.id,
            insertedOrg.name,
            insertedOrg.joinCode,
          );
          org = insertedOrg;
        }

        const [existingProfile] = await tx
          .select()
          .from(profiles)
          .where(eq(profiles.email, normalizedEmail))
          .limit(1);

        let profileId: string;
        if (existingProfile) {
          await tx
            .update(profiles)
            .set({
              fullName: body.fullName,
              passwordHash: hashPassword(body.password),
              status: "active",
              updatedAt: new Date(),
            })
            .where(eq(profiles.id, existingProfile.id));
          await tx.delete(userRoles).where(eq(userRoles.userId, existingProfile.id));
          profileId = existingProfile.id;
        } else {
          const [inserted] = await tx
            .insert(profiles)
            .values({
              organizationId: org.id,
              email: normalizedEmail,
              fullName: body.fullName,
              passwordHash: hashPassword(body.password),
              status: "active",
            })
            .returning({ id: profiles.id });
          if (!inserted) throw new HttpError(500, "Could not create admin account.");
          profileId = inserted.id;
        }

        await tx.insert(userRoles).values({ userId: profileId, role: "admin" });
        await writeAudit(tx, org.id, profileId, "admin.bootstrapped", "user", profileId, {
          email: normalizedEmail,
          schoolName: org.name,
        });
        return {
          id: profileId,
          email: normalizedEmail,
          orgId: org.id,
          orgName: org.name,
          orgCode: org.joinCode,
        };
      });

      const token = signSessionToken(created.id);
      return json(
        {
          token,
          user: {
            id: created.id,
            organization_id: created.orgId,
            organization_name: created.orgName,
            organization_code: created.orgCode,
            email: created.email,
            full_name: body.fullName,
            user_code: null,
            department: null,
            semester: null,
            phone: null,
            status: "active",
            role: "admin",
            hasPassword: true,
          },
        },
        201,
        { "Set-Cookie": buildSessionCookieHeader(request, token) },
      );
    }

    if (method === "POST" && path === "/api/auth/login") {
      const body = z
        .object({
          email: z.string().email("Please enter a valid email address."),
          password: z.string().min(1, "Please enter your password."),
          expectedRole: z.enum(["student", "teacher", "admin"]).optional(),
        })
        .parse(await readJson(request));

      const normalizedEmail = body.email.trim().toLowerCase();
      const [row] = await db
        .select({
          profile: profiles,
          orgName: organizations.name,
          orgCode: organizations.joinCode,
        })
        .from(profiles)
        .innerJoin(organizations, eq(organizations.id, profiles.organizationId))
        .where(eq(profiles.email, normalizedEmail))
        .limit(1);
      const profile = row?.profile;

      if (!profile || !row || !verifyPassword(body.password, profile.passwordHash)) {
        if (profile && !profile.passwordHash && profile.firebaseUid) {
          throw new HttpError(401, "This account uses Google sign-in. Click Continue with Google.");
        }
        throw new HttpError(
          401,
          "Incorrect email or password. Please check your details and try again.",
        );
      }

      if (profile.status === "inactive") {
        throw new HttpError(
          403,
          "This account has been deactivated. Contact an administrator.",
          "ACCOUNT_INACTIVE",
        );
      }

      const [roleRow] = await db
        .select({ role: userRoles.role })
        .from(userRoles)
        .where(eq(userRoles.userId, profile.id))
        .limit(1);
      const role = roleRow?.role ?? "student";

      if (body.expectedRole && role !== body.expectedRole) {
        return json(
          {
            error: `Your account is registered as ${role}.`,
            code: "ROLE_MISMATCH",
            actualRole: role,
          },
          403,
        );
      }

      const token = signSessionToken(profile.id);
      return json(
        {
          token,
          user: {
            id: profile.id,
            organization_id: profile.organizationId,
            organization_name: row.orgName,
            organization_code: row.orgCode,
            email: profile.email,
            full_name: profile.fullName,
            user_code: profile.userCode,
            department: profile.department,
            semester: profile.semester,
            phone: profile.phone,
            status: "active",
            role,
            hasPassword: true,
          },
        },
        200,
        { "Set-Cookie": buildSessionCookieHeader(request, token) },
      );
    }

    if (method === "POST" && path === "/api/auth/register") {
      const body = z
        .object({
          fullName: z.string().trim().min(2, "Full name is required"),
          email: z.string().email("Please enter a valid email address."),
          password: z.string(),
          schoolCode: z.string().optional(),
          userCode: z.string().optional(),
          department: z.string().optional(),
          semester: z.string().optional(),
        })
        .parse(await readJson(request));

      const policy = validatePasswordPolicy(body.password);
      if (!policy.valid)
        throw new HttpError(400, policy.reason ?? "Password does not meet requirements.");

      const normalizedEmail = body.email.trim().toLowerCase();
      let created: {
        id: string;
        email: string;
        orgId: string;
        orgName: string;
        orgCode: string;
      };
      try {
        created = await db.transaction(async (tx) => {
          let org: { id: string; name: string; joinCode: string } | undefined;
          const requestedCode = body.schoolCode ? normalizeSchoolCode(body.schoolCode) : "";

          if (requestedCode) {
            const [matched] = await tx
              .select({
                id: organizations.id,
                name: organizations.name,
                joinCode: organizations.joinCode,
              })
              .from(organizations)
              .where(eq(organizations.joinCode, requestedCode))
              .limit(1);
            if (!matched) {
              throw new HttpError(
                404,
                "No school was found with that School Code. Please check the code with your school administrator.",
              );
            }
            org = matched;
          } else {
            const existingOrgs = await tx
              .select({
                id: organizations.id,
                name: organizations.name,
                joinCode: organizations.joinCode,
              })
              .from(organizations)
              .limit(2);
            if (existingOrgs.length === 1 && existingOrgs[0]) {
              org = existingOrgs[0];
            } else if (existingOrgs.length === 0) {
              throw new HttpError(
                400,
                "No school workspace exists yet. Please register your school first or enter a valid School Code.",
              );
            } else {
              throw new HttpError(
                400,
                "Please enter your School Code to join the right school or university.",
              );
            }
          }

          const [inserted] = await tx
            .insert(profiles)
            .values({
              organizationId: org.id,
              email: normalizedEmail,
              passwordHash: hashPassword(body.password),
              fullName: body.fullName.trim(),
              userCode: body.userCode?.trim() || null,
              department: body.department?.trim() || null,
              semester: body.semester?.trim() || null,
              status: "active",
            })
            .returning({ id: profiles.id, email: profiles.email });

          if (!inserted) throw new HttpError(500, "Could not create account.");
          await tx.insert(userRoles).values({ userId: inserted.id, role: "student" });
          await writeAudit(tx, org.id, inserted.id, "user.registered", "user", inserted.id, {
            email: normalizedEmail,
            role: "student",
          });
          return {
            id: inserted.id,
            email: inserted.email,
            orgId: org.id,
            orgName: org.name,
            orgCode: org.joinCode,
          };
        });
      } catch (err) {
        throw mapPgError(err, "Could not create account.");
      }

      const token = signSessionToken(created.id);
      return json(
        {
          token,
          user: {
            id: created.id,
            organization_id: created.orgId,
            organization_name: created.orgName,
            organization_code: created.orgCode,
            email: created.email,
            full_name: body.fullName.trim(),
            user_code: body.userCode?.trim() || null,
            department: body.department?.trim() || null,
            semester: body.semester?.trim() || null,
            phone: null,
            status: "active",
            role: "student",
            hasPassword: true,
          },
        },
        201,
        { "Set-Cookie": buildSessionCookieHeader(request, token) },
      );
    }

    if (method === "POST" && path === "/api/auth/google-session") {
      const authHeader = request.headers.get("authorization") ?? "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      if (!token) throw new HttpError(401, "Missing Google sign-in token.");

      const body = await readJson<{
        expectedRole?: "student" | "teacher" | "admin";
        schoolCode?: string;
      }>(request).catch(
        () => ({}) as { expectedRole?: "student" | "teacher" | "admin"; schoolCode?: string },
      );

      const decoded = await adminAuth.verifyIdToken(token);
      const user = await getOrCreateGoogleProfile(decoded, { schoolCode: body.schoolCode });
      if (user.status === "inactive") {
        throw new HttpError(
          403,
          "This account has been deactivated. Contact an administrator.",
          "ACCOUNT_INACTIVE",
        );
      }

      if (body.expectedRole && user.role !== body.expectedRole) {
        return json(
          {
            error: `Your account is registered as ${user.role}.`,
            code: "ROLE_MISMATCH",
            actualRole: user.role,
          },
          403,
        );
      }

      const sessionToken = signSessionToken(user.id);
      return json({ token: sessionToken, user }, 200, {
        "Set-Cookie": buildSessionCookieHeader(request, sessionToken),
      });
    }

    if (method === "GET" && path === "/api/auth/me") {
      const user = await resolveRequestUser(request);
      if (!user) {
        return json({ user: null }, 200);
      }
      if (user.status === "inactive") {
        return json(
          {
            error: "This account has been deactivated. Contact an administrator.",
            code: "ACCOUNT_INACTIVE",
          },
          403,
          { "Set-Cookie": buildClearSessionCookieHeader(request) },
        );
      }
      return json({ user });
    }

    if (method === "POST" && path === "/api/auth/logout") {
      return json({ ok: true }, 200, { "Set-Cookie": buildClearSessionCookieHeader(request) });
    }

    if (method === "POST" && path === "/api/auth/profile") {
      const user = await requireAuthUser(request);
      const body = z
        .object({
          full_name: z.string().trim().min(2),
          phone: z.string().nullable().optional(),
          department: z.string().nullable().optional(),
          semester: z.string().nullable().optional(),
        })
        .parse(await readJson(request));

      await db
        .update(profiles)
        .set({
          fullName: body.full_name,
          phone: body.phone?.trim() || null,
          department: body.department?.trim() || null,
          semester: body.semester?.trim() || null,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, user.id));

      return json({ ok: true });
    }

    if (method === "POST" && path === "/api/auth/change-password") {
      const user = await requireAuthUser(request);
      const body = z
        .object({
          currentPassword: z.string().optional(),
          newPassword: z.string(),
        })
        .parse(await readJson(request));

      const policy = validatePasswordPolicy(body.newPassword);
      if (!policy.valid)
        throw new HttpError(400, policy.reason ?? "Password does not meet requirements.");

      const [prof] = await db.select().from(profiles).where(eq(profiles.id, user.id)).limit(1);
      if (!prof) throw new HttpError(404, "Account not found.");

      if (prof.passwordHash) {
        if (!body.currentPassword || !verifyPassword(body.currentPassword, prof.passwordHash)) {
          throw new HttpError(400, "Your current password is incorrect.");
        }
        if (body.currentPassword === body.newPassword) {
          throw new HttpError(
            400,
            "Your new password must be different from your current password.",
          );
        }
      }

      await db
        .update(profiles)
        .set({ passwordHash: hashPassword(body.newPassword), updatedAt: new Date() })
        .where(eq(profiles.id, user.id));
      await writeAudit(
        db,
        user.organization_id,
        user.id,
        "user.password_changed",
        "user",
        user.id,
        {},
      );
      return json({ ok: true });
    }

    // 3. Student Routes
    if (method === "GET" && path === "/api/student/dashboard") {
      const user = await requireAuthUser(request);
      return json(await getStudentDashboardData(user));
    }

    if (method === "POST" && path === "/api/student/notifications/read") {
      const user = await requireAuthUser(request);
      const body = z.object({ id: z.string().uuid().optional() }).parse(await readJson(request));
      return json(await markStudentNotificationsRead(user, body.id));
    }

    const examMetaMatch = path.match(/^\/api\/student\/exams\/([^/]+)\/meta$/);
    if (method === "GET" && examMetaMatch?.[1]) {
      const user = await requireAuthUser(request);
      return json(await getExamMetaForStudent(user, examMetaMatch[1]));
    }

    const examStartMatch = path.match(/^\/api\/student\/exams\/([^/]+)\/start$/);
    if (method === "POST" && examStartMatch?.[1]) {
      const user = await requireAuthUser(request);
      const body = z
        .object({
          camera: z.enum(["granted", "denied"]),
          noticeVersion: z.string().min(1),
          userAgent: z.string(),
        })
        .parse(await readJson(request));
      return json(await startStudentAttempt(user, examStartMatch[1], body));
    }

    const attemptPaperMatch = path.match(/^\/api\/student\/attempts\/([^/]+)\/paper$/);
    if (method === "GET" && attemptPaperMatch?.[1]) {
      const user = await requireAuthUser(request);
      return json(await getStudentAttemptPaper(user, attemptPaperMatch[1]));
    }

    const attemptAnswerMatch = path.match(/^\/api\/student\/attempts\/([^/]+)\/answer$/);
    if (method === "POST" && attemptAnswerMatch?.[1]) {
      const user = await requireAuthUser(request);
      const body = z
        .object({
          questionId: z.string().uuid(),
          selectedOptionId: z.string().uuid().nullable(),
          answerText: z.string().nullable(),
          markedForReview: z.boolean(),
          clientSavedAt: z.string(),
        })
        .parse(await readJson(request));
      return json(await saveStudentAnswer(user, attemptAnswerMatch[1], body));
    }

    const attemptEventMatch = path.match(/^\/api\/student\/attempts\/([^/]+)\/proctoring-event$/);
    if (method === "POST" && attemptEventMatch?.[1]) {
      const user = await requireAuthUser(request);
      const body = z
        .object({
          eventType: z.string().min(1),
          source: z.string().default("browser"),
          severity: z.string().default("low"),
          metadata: z.record(z.string(), z.unknown()).default({}),
        })
        .parse(await readJson(request));
      return json(await logStudentProctoringEvent(user, attemptEventMatch[1], body));
    }

    if (method === "POST" && path === "/api/student/evidence/upload") {
      const user = await requireAuthUser(request);
      const body = z
        .object({
          attemptId: z.string().uuid(),
          eventId: z.string().uuid(),
          fileName: z.string().min(1),
          dataUrl: z.string().min(10),
        })
        .parse(await readJson(request));
      return json(await uploadStudentEvidenceFrame(user, body));
    }

    const withdrawConsentMatch = path.match(
      /^\/api\/student\/attempts\/([^/]+)\/withdraw-consent$/,
    );
    if (method === "POST" && withdrawConsentMatch?.[1]) {
      const user = await requireAuthUser(request);
      return json(await withdrawStudentCameraConsent(user, withdrawConsentMatch[1]));
    }

    const submitAttemptMatch = path.match(/^\/api\/student\/attempts\/([^/]+)\/submit$/);
    if (method === "POST" && submitAttemptMatch?.[1]) {
      const user = await requireAuthUser(request);
      return json(await submitStudentAttempt(user, submitAttemptMatch[1]));
    }

    const appealMatch = path.match(/^\/api\/student\/attempts\/([^/]+)\/appeal$/);
    if (method === "POST" && appealMatch?.[1]) {
      const user = await requireAuthUser(request);
      const body = z.object({ reason: z.string().min(10) }).parse(await readJson(request));
      return json(await submitStudentAppeal(user, appealMatch[1], body.reason));
    }

    // 4. Staff (Teacher + Admin) Routes
    if (method === "GET" && path === "/api/staff/workspace") {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      return json(await getStaffWorkspace(user));
    }

    if (method === "POST" && path === "/api/staff/courses") {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      const body = z
        .object({
          id: z.string().uuid().optional(),
          course_code: z.string().min(1),
          course_name: z.string().min(1),
          department: z.string().nullable().optional(),
          teacher_id: z.string().uuid().optional(),
        })
        .parse(await readJson(request));
      return json(await saveCourseStaff(user, body));
    }

    const deleteCourseMatch = path.match(/^\/api\/staff\/courses\/([^/]+)$/);
    if (method === "DELETE" && deleteCourseMatch?.[1]) {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      return json(await deleteCourseStaff(user, deleteCourseMatch[1]));
    }

    if (method === "POST" && path === "/api/staff/enrollments") {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      const body = z
        .object({ course_id: z.string().uuid(), student_id: z.string().uuid() })
        .parse(await readJson(request));
      return json(await enrollStudentStaff(user, body.course_id, body.student_id));
    }

    const deleteEnrollMatch = path.match(/^\/api\/staff\/enrollments\/([^/]+)$/);
    if (method === "DELETE" && deleteEnrollMatch?.[1]) {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      return json(await unenrollStudentStaff(user, deleteEnrollMatch[1]));
    }

    if (method === "POST" && path === "/api/staff/questions") {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      const body = z
        .object({
          id: z.string().uuid().nullable().optional(),
          course_id: z.string().uuid(),
          question_type: z.enum(["mcq", "true_false", "short"]),
          question_text: z.string().min(1),
          topic: z.string().nullable().optional(),
          difficulty: z.string().default("medium"),
          marks: z.number().positive(),
          options: z
            .array(z.object({ option_text: z.string(), is_correct: z.boolean() }))
            .optional(),
        })
        .parse(await readJson(request));
      return json(await saveStaffQuestion(user, body));
    }

    const deleteQMatch = path.match(/^\/api\/staff\/questions\/([^/]+)$/);
    if (method === "DELETE" && deleteQMatch?.[1]) {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      return json(await deleteStaffQuestion(user, deleteQMatch[1]));
    }

    const staffExamGetMatch = path.match(/^\/api\/staff\/exams\/([^/]+)$/);
    if (method === "GET" && staffExamGetMatch?.[1]) {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      return json(await getStaffExamDetails(user, staffExamGetMatch[1]));
    }

    if (method === "POST" && path === "/api/staff/exams") {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      const body = z
        .object({
          publish: z.boolean().default(false),
          exam: z.object({
            id: z.string().uuid().nullable().optional(),
            course_id: z.string().uuid(),
            title: z.string().min(1),
            description: z.string().nullable().optional(),
            instructions: z.string().nullable().optional(),
            start_time: z.string(),
            end_time: z.string(),
            duration_minutes: z.number().int().positive(),
            pass_percentage: z.number().min(1).max(100),
            shuffle_questions: z.boolean().optional(),
            shuffle_options: z.boolean().optional(),
            question_ids: z.array(z.string().uuid()),
          }),
        })
        .parse(await readJson(request));
      return json(await saveStaffExam(user, body.exam, body.publish));
    }

    const examStatusMatch = path.match(/^\/api\/staff\/exams\/([^/]+)\/status$/);
    if (method === "POST" && examStatusMatch?.[1]) {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      const body = z
        .object({ action: z.enum(["publish", "close"]) })
        .parse(await readJson(request));
      return json(await publishOrCloseExamStaff(user, examStatusMatch[1], body.action));
    }

    const examDupMatch = path.match(/^\/api\/staff\/exams\/([^/]+)\/duplicate$/);
    if (method === "POST" && examDupMatch?.[1]) {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      return json(await duplicateStaffExam(user, examDupMatch[1]));
    }

    const examDeleteMatch = path.match(/^\/api\/staff\/exams\/([^/]+)$/);
    if (method === "DELETE" && examDeleteMatch?.[1]) {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      return json(await deleteStaffExam(user, examDeleteMatch[1]));
    }

    const examPublishResultsMatch = path.match(/^\/api\/staff\/exams\/([^/]+)\/publish-results$/);
    if (method === "POST" && examPublishResultsMatch?.[1]) {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      return json(await publishExamResultsStaff(user, examPublishResultsMatch[1]));
    }

    const examRetakeMatch = path.match(/^\/api\/staff\/exams\/([^/]+)\/retake-grant$/);
    if (method === "POST" && examRetakeMatch?.[1]) {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      const body = z
        .object({ studentId: z.string().uuid(), reason: z.string().min(3) })
        .parse(await readJson(request));
      return json(await grantRetakeStaff(user, examRetakeMatch[1], body.studentId, body.reason));
    }

    const attemptGradingMatch = path.match(/^\/api\/staff\/attempts\/([^/]+)\/grading$/);
    if (method === "GET" && attemptGradingMatch?.[1]) {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      return json(await getStaffAttemptGrading(user, attemptGradingMatch[1]));
    }

    const attemptGradePostMatch = path.match(/^\/api\/staff\/attempts\/([^/]+)\/grade$/);
    if (method === "POST" && attemptGradePostMatch?.[1]) {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      const body = z
        .object({ marks: z.record(z.string(), z.number()) })
        .parse(await readJson(request));
      return json(await gradeShortAnswersStaff(user, attemptGradePostMatch[1], body.marks));
    }

    const attemptReviewMatch = path.match(/^\/api\/staff\/attempts\/([^/]+)\/review$/);
    if (method === "POST" && attemptReviewMatch?.[1]) {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      const body = z
        .object({
          decision: z.enum(["cleared", "flagged_confirmed"]),
          notes: z.string().nullable().optional(),
        })
        .parse(await readJson(request));
      return json(await recordReviewStaff(user, attemptReviewMatch[1], body.decision, body.notes));
    }

    const attemptPublishMatch = path.match(/^\/api\/staff\/attempts\/([^/]+)\/publish$/);
    if (method === "POST" && attemptPublishMatch?.[1]) {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      return json(await publishAttemptResultStaff(user, attemptPublishMatch[1]));
    }

    const eventReviewMatch = path.match(/^\/api\/staff\/events\/([^/]+)\/review$/);
    if (method === "POST" && eventReviewMatch?.[1]) {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      const body = z
        .object({
          status: z.enum(["reviewed", "dismissed", "pending"]),
          notes: z.string().nullable().optional(),
        })
        .parse(await readJson(request));
      return json(await reviewEventStaff(user, eventReviewMatch[1], body.status, body.notes));
    }

    const appealRespMatch = path.match(/^\/api\/staff\/appeals\/([^/]+)\/respond$/);
    if (method === "POST" && appealRespMatch?.[1]) {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      const body = z
        .object({
          status: z.enum(["upheld", "overturned"]),
          notes: z.string().nullable().optional(),
        })
        .parse(await readJson(request));
      return json(await respondAppealStaff(user, appealRespMatch[1], body.status, body.notes));
    }

    // 5. Admin Routes
    if (method === "GET" && path === "/api/admin/audit-logs") {
      const user = await requireAuthUser(request, ["admin"]);
      return json(await getAdminAuditLogs(user));
    }

    if (method === "GET" && path === "/api/admin/settings") {
      const user = await requireAuthUser(request, ["admin"]);
      return json(await getAdminSettingsMap(user));
    }

    if (method === "POST" && path === "/api/admin/settings") {
      const user = await requireAuthUser(request, ["admin"]);
      const body = z
        .object({ key: z.string().min(1), value: z.unknown() })
        .parse(await readJson(request));
      return json(await updateAdminSetting(user, body.key, body.value));
    }

    const legalHoldMatch = path.match(/^\/api\/admin\/attempts\/([^/]+)\/legal-hold$/);
    if (method === "POST" && legalHoldMatch?.[1]) {
      const user = await requireAuthUser(request, ["admin"]);
      const body = z.object({ hold: z.boolean() }).parse(await readJson(request));
      return json(await setLegalHoldAdmin(user, legalHoldMatch[1], body.hold));
    }

    if (method === "POST" && path === "/api/admin/evidence/purge") {
      const user = await requireAuthUser(request, ["admin"]);
      return json(await purgeExpiredEvidenceAdmin(user));
    }

    // Server-fn compatible endpoints if called directly
    if (method === "POST" && path === "/api/proctoring/evaluate") {
      const user = await requireAuthUser(request);
      const body = await readJson<Parameters<typeof evaluateProctoringEventServer>[1]>(request);
      return json(await evaluateProctoringEventServer(user, body));
    }

    if (method === "GET" && path === "/api/staff/health") {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      return json(await getSystemHealthServer(user));
    }

    if (method === "POST" && path === "/api/staff/evidence/signed-url") {
      const user = await requireAuthUser(request, ["teacher", "admin"]);
      const body = z.object({ evidenceId: z.string().uuid() }).parse(await readJson(request));
      return json(await getAuthorizedEvidenceUrlServer(user, body.evidenceId));
    }

    if (method === "POST" && path === "/api/admin/users") {
      const user = await requireAuthUser(request, ["admin"]);
      const body = await readJson<Parameters<typeof adminCreateUserServer>[1]>(request);
      return json(await adminCreateUserServer(user, body));
    }

    if (method === "POST" && path === "/api/admin/users/bulk-import") {
      const user = await requireAuthUser(request, ["admin"]);
      const body = await readJson<{ rows: Parameters<typeof adminBulkImportUsersServer>[1] }>(
        request,
      );
      return json(await adminBulkImportUsersServer(user, body.rows));
    }

    if (method === "POST" && path === "/api/admin/users/access") {
      const user = await requireAuthUser(request, ["admin"]);
      const body = await readJson<Parameters<typeof adminUpdateUserRoleServer>[1]>(request);
      return json(await adminUpdateUserRoleServer(user, body));
    }

    if (method === "POST" && path === "/api/admin/users/edit") {
      const user = await requireAuthUser(request, ["admin"]);
      const body = await readJson<Parameters<typeof adminEditUserServer>[1]>(request);
      return json(await adminEditUserServer(user, body));
    }

    if (method === "POST" && path === "/api/admin/users/delete") {
      const user = await requireAuthUser(request, ["admin"]);
      const body = z.object({ targetUserId: z.string().uuid() }).parse(await readJson(request));
      return json(await adminDeleteUserServer(user, body.targetUserId));
    }

    return json({ error: "API route not found." }, 404);
  } catch (err) {
    if (err instanceof HttpError) {
      return json(
        {
          error: err.message,
          ...(err.code ? { code: err.code } : {}),
          ...(err.extra ?? {}),
        },
        err.status,
      );
    }
    if (err instanceof z.ZodError) {
      return json({ error: err.issues[0]?.message ?? "Please check your inputs." }, 400);
    }
    console.error("API error:", err);
    return json({ error: "Something went wrong on the server. Please try again." }, 500);
  }
}
