import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { count, eq } from "drizzle-orm";
import type { DecodedIdToken } from "firebase-admin/auth";
import { DEFAULT_LOCAL_SETTINGS_ROWS } from "../db/bootstrap.ts";
import {
  db,
  ensureDbReady,
  getLocalDbDirectory,
  isExternalPostgresConfigured,
} from "../db/index.ts";
import { auditLogs, organizations, profiles, systemSettings, userRoles } from "../db/schema.ts";
import { adminAuth } from "../lib/firebase-admin.ts";
import type { UserRole } from "../lib/proctoai-domain.ts";

export interface AuthenticatedProfile {
  id: string;
  organization_id: string;
  organization_name: string;
  organization_code: string;
  email: string;
  full_name: string;
  user_code: string | null;
  department: string | null;
  semester: string | null;
  phone: string | null;
  status: "active" | "inactive";
  role: UserRole;
  hasPassword: boolean;
}

export class HttpError extends Error {
  status: number;
  code?: string;
  extra?: Record<string, unknown>;

  constructor(status: number, message: string, code?: string, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    if (code) this.code = code;
    if (extra) this.extra = extra;
  }
}

const SESSION_COOKIE_NAME = "procto_session";
const OWNER_BOOTSTRAP_EMAIL = "ayanhussain2132006@gmail.com";

declare global {
  var _proctoEphemeralSecret: string | undefined;
}

type DbOrTx = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export function normalizeSchoolCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .slice(0, 24);
}

export function generateSchoolJoinCode(schoolName: string): string {
  const letters = schoolName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 4);
  const prefix = letters.length >= 2 ? letters : "SCH";
  const num = crypto.randomInt(1000, 9999);
  return `${prefix}-${num}`;
}

export async function seedOrganizationSettings(
  executor: DbOrTx,
  organizationId: string,
  schoolName: string,
  joinCode: string,
): Promise<void> {
  for (const [settingKey, rawValue] of DEFAULT_LOCAL_SETTINGS_ROWS) {
    const settingValue =
      settingKey === "institution"
        ? {
            name: schoolName,
            code: joinCode,
            timezone: "UTC",
            contact: "",
          }
        : rawValue;
    await executor
      .insert(systemSettings)
      .values({
        organizationId,
        settingKey,
        settingValue,
      })
      .onConflictDoNothing({
        target: [systemSettings.organizationId, systemSettings.settingKey],
      });
  }
}

function getSessionSecret(): string {
  const envSecret = process.env["SESSION_SECRET"]?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;

  const dbUrl =
    process.env["DATABASE_URL"]?.trim() ||
    process.env["POSTGRES_URL"]?.trim() ||
    process.env["POSTGRES_PRISMA_URL"]?.trim();
  if (dbUrl) {
    return crypto.createHmac("sha256", dbUrl).update("proctoai-session-v1").digest("hex");
  }

  const sqlPassword = process.env["SQL_PASSWORD"]?.trim();
  if (sqlPassword) {
    const sqlHost = process.env["SQL_HOST"]?.trim() ?? "";
    const sqlDbName = process.env["SQL_DB_NAME"]?.trim() ?? "";
    return crypto
      .createHmac("sha256", sqlPassword)
      .update(`proctoai-session-v1:${sqlHost}:${sqlDbName}`)
      .digest("hex");
  }

  if (globalThis._proctoEphemeralSecret) {
    return globalThis._proctoEphemeralSecret;
  }

  const isTest = Boolean(process.env["VITEST"] || process.env["NODE_ENV"] === "test");
  if (!isTest && !isExternalPostgresConfigured()) {
    try {
      const localDir = getLocalDbDirectory();
      const secretFile = path.join(localDir, ".session-secret");
      if (fs.existsSync(secretFile)) {
        const stored = fs.readFileSync(secretFile, "utf8").trim();
        if (stored.length >= 32) {
          globalThis._proctoEphemeralSecret = stored;
          return stored;
        }
      }
      fs.mkdirSync(localDir, { recursive: true });
      const generated = crypto.randomBytes(32).toString("hex");
      fs.writeFileSync(secretFile, generated, { mode: 0o600 });
      globalThis._proctoEphemeralSecret = generated;
      return generated;
    } catch {
      // Fall back to in-memory ephemeral secret if filesystem is read-only
    }
  }

  globalThis._proctoEphemeralSecret = crypto.randomBytes(32).toString("hex");
  return globalThis._proctoEphemeralSecret;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = parts[1];
  const expectedHex = parts[2];
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

interface CustomTokenPayload {
  uid: string;
  iat: number;
  exp: number;
}

export function signSessionToken(userId: string, ttlSeconds = 86_400): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: CustomTokenPayload = {
    uid: userId,
    iat: now,
    exp: now + ttlSeconds,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payloadB64)
    .digest("base64url");
  return `${payloadB64}.${sig}`;
}

export function verifyCustomSessionToken(token: string): CustomTokenPayload | null {
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || token.indexOf(".", dotIdx + 1) !== -1) {
    return null;
  }
  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payloadB64)
    .digest("base64url");
  const a = Buffer.from(sigB64, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8"),
    ) as Partial<CustomTokenPayload>;
    if (typeof parsed.uid !== "string" || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { uid: parsed.uid, iat: Number(parsed.iat ?? 0), exp: parsed.exp };
  } catch {
    return null;
  }
}

export function signEvidenceUrlToken(evidenceId: string, expiresAtSec: number): string {
  const msg = `ev:${evidenceId}:${expiresAtSec}`;
  return crypto.createHmac("sha256", getSessionSecret()).update(msg).digest("base64url");
}

export function verifyEvidenceUrlToken(evidenceId: string, expRaw: string, sig: string): boolean {
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = signEvidenceUrlToken(evidenceId, exp);
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function buildSessionCookieHeader(
  request: Request,
  token: string,
  maxAgeSeconds = 86_400,
): string {
  const proto =
    request.headers.get("x-forwarded-proto") || new URL(request.url).protocol.replace(":", "");
  const isHttps = proto === "https";
  const sameSite = isHttps ? "SameSite=None; Secure" : "SameSite=Lax";
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; Max-Age=${maxAgeSeconds}; ${sameSite}`;
}

export function buildClearSessionCookieHeader(request: Request): string {
  const proto =
    request.headers.get("x-forwarded-proto") || new URL(request.url).protocol.replace(":", "");
  const isHttps = proto === "https";
  const sameSite = isHttps ? "SameSite=None; Secure" : "SameSite=Lax";
  return `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; Max-Age=0; ${sameSite}`;
}

export function extractBearerOrCookieToken(request: Request): string | null {
  const authHeader = request.headers.get("authorization") ?? request.headers.get("Authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookies(request.headers.get("cookie"));
  return cookies[SESSION_COOKIE_NAME] || null;
}

export async function getAdminCount(): Promise<number> {
  await ensureDbReady();
  const [row] = await db
    .select({ total: count() })
    .from(userRoles)
    .where(eq(userRoles.role, "admin"));
  return Number(row?.total ?? 0);
}

export async function getSchoolCount(): Promise<number> {
  await ensureDbReady();
  const [row] = await db.select({ total: count() }).from(organizations);
  return Number(row?.total ?? 0);
}

export async function loadProfileWithRoleById(
  userId: string,
): Promise<AuthenticatedProfile | null> {
  const [row] = await db
    .select({
      profile: profiles,
      orgName: organizations.name,
      orgCode: organizations.joinCode,
    })
    .from(profiles)
    .innerJoin(organizations, eq(organizations.id, profiles.organizationId))
    .where(eq(profiles.id, userId))
    .limit(1);
  if (!row) return null;
  const profile = row.profile;
  const [roleRow] = await db
    .select()
    .from(userRoles)
    .where(eq(userRoles.userId, profile.id))
    .limit(1);
  return {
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
    status: profile.status === "inactive" ? "inactive" : "active",
    role: roleRow?.role ?? "student",
    hasPassword: Boolean(profile.passwordHash),
  };
}

export async function getOrCreateGoogleProfile(
  decoded: DecodedIdToken,
  options?: { schoolCode?: string | undefined },
): Promise<AuthenticatedProfile> {
  await ensureDbReady();
  const normalizedEmail = (decoded.email ?? "").trim().toLowerCase();
  if (!normalizedEmail) {
    throw new HttpError(400, "Your Google account does not include a valid email address.");
  }

  return db.transaction(async (tx) => {
    let [profile] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.firebaseUid, decoded.uid))
      .limit(1);

    if (!profile) {
      [profile] = await tx
        .select()
        .from(profiles)
        .where(eq(profiles.email, normalizedEmail))
        .limit(1);
      if (profile && !profile.firebaseUid) {
        const [updated] = await tx
          .update(profiles)
          .set({ firebaseUid: decoded.uid, updatedAt: new Date() })
          .where(eq(profiles.id, profile.id))
          .returning();
        if (updated) profile = updated;
      }
    }

    let org: { id: string; name: string; joinCode: string } | undefined;

    if (profile) {
      const [foundOrg] = await tx
        .select({
          id: organizations.id,
          name: organizations.name,
          joinCode: organizations.joinCode,
        })
        .from(organizations)
        .where(eq(organizations.id, profile.organizationId))
        .limit(1);
      if (!foundOrg) {
        throw new HttpError(404, "Your school workspace could not be found.");
      }
      org = foundOrg;
    } else {
      const requestedCode = options?.schoolCode ? normalizeSchoolCode(options.schoolCode) : "";
      if (requestedCode) {
        const [matchedOrg] = await tx
          .select({
            id: organizations.id,
            name: organizations.name,
            joinCode: organizations.joinCode,
          })
          .from(organizations)
          .where(eq(organizations.joinCode, requestedCode))
          .limit(1);
        if (!matchedOrg) {
          throw new HttpError(
            404,
            "No school was found with that School Code. Please check the code with your school administrator.",
          );
        }
        org = matchedOrg;
      } else {
        const allOrgs = await tx
          .select({
            id: organizations.id,
            name: organizations.name,
            joinCode: organizations.joinCode,
          })
          .from(organizations)
          .limit(2);
        if (allOrgs.length === 0) {
          const [createdOrg] = await tx
            .insert(organizations)
            .values({ name: "Apex State University", joinCode: "ASU-1001" })
            .returning({
              id: organizations.id,
              name: organizations.name,
              joinCode: organizations.joinCode,
            });
          if (!createdOrg) throw new HttpError(500, "Could not create school workspace.");
          await seedOrganizationSettings(tx, createdOrg.id, createdOrg.name, createdOrg.joinCode);
          org = createdOrg;
        } else if (allOrgs.length === 1 && allOrgs[0]) {
          org = allOrgs[0];
        } else {
          throw new HttpError(
            400,
            "Please enter your School Code on the Student Registration page before continuing with Google, or register a new school.",
          );
        }
      }

      const displayName =
        typeof decoded["name"] === "string" && decoded["name"].trim().length >= 2
          ? decoded["name"].trim()
          : normalizedEmail.split("@")[0] || "User";

      const [created] = await tx
        .insert(profiles)
        .values({
          organizationId: org.id,
          firebaseUid: decoded.uid,
          email: normalizedEmail,
          fullName: displayName,
          status: "active",
        })
        .returning();

      if (!created) {
        throw new HttpError(500, "Could not create user profile.");
      }
      profile = created;

      const [adminCountRow] = await tx
        .select({ total: count() })
        .from(userRoles)
        .where(eq(userRoles.role, "admin"));
      const existingAdmins = Number(adminCountRow?.total ?? 0);
      const assignedRole: UserRole =
        existingAdmins === 0 && normalizedEmail === OWNER_BOOTSTRAP_EMAIL && !requestedCode
          ? "admin"
          : "student";

      await tx.insert(userRoles).values({
        userId: profile.id,
        role: assignedRole,
      });

      await tx.insert(auditLogs).values({
        organizationId: org.id,
        actorId: profile.id,
        action: "user.google_signup",
        targetType: "user",
        targetId: profile.id,
        details: { email: normalizedEmail, role: assignedRole },
      });
    }

    let [roleRow] = await tx
      .select()
      .from(userRoles)
      .where(eq(userRoles.userId, profile.id))
      .limit(1);
    if (!roleRow) {
      const [insertedRole] = await tx
        .insert(userRoles)
        .values({ userId: profile.id, role: "student" })
        .returning();
      roleRow = insertedRole;
    }

    return {
      id: profile.id,
      organization_id: org.id,
      organization_name: org.name,
      organization_code: org.joinCode,
      email: profile.email,
      full_name: profile.fullName,
      user_code: profile.userCode,
      department: profile.department,
      semester: profile.semester,
      phone: profile.phone,
      status: profile.status === "inactive" ? "inactive" : "active",
      role: roleRow?.role ?? "student",
      hasPassword: Boolean(profile.passwordHash),
    };
  });
}

export async function resolveRequestUser(request: Request): Promise<AuthenticatedProfile | null> {
  await ensureDbReady();
  const token = extractBearerOrCookieToken(request);
  if (!token) return null;

  const custom = verifyCustomSessionToken(token);
  if (custom) {
    return loadProfileWithRoleById(custom.uid);
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    return await getOrCreateGoogleProfile(decoded);
  } catch {
    return null;
  }
}

export async function requireAuthUser(
  request: Request,
  allowedRoles?: UserRole[],
): Promise<AuthenticatedProfile> {
  const user = await resolveRequestUser(request);
  if (!user) {
    throw new HttpError(401, "Please sign in to continue.");
  }
  if (user.status === "inactive") {
    throw new HttpError(
      403,
      "This account has been deactivated. Contact an administrator.",
      "ACCOUNT_INACTIVE",
    );
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    throw new HttpError(403, "You do not have permission to do this action.", "FORBIDDEN");
  }
  return user;
}
