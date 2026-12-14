// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handleApiRequest } from "@/server/api-router";

describe("Zero-config local embedded PostgreSQL fallback", () => {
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

  it("initializes schema, bootstraps first admin, enforces roles, and maps friendly duplicate errors with zero env config", async () => {
    const healthRes = await handleApiRequest(new Request("http://localhost:3000/api/health"));
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as { db: string; db_mode: string };
    expect(health.db).toBe("connected");
    expect(health.db_mode).toBe("local-embedded");

    const statusRes = await handleApiRequest(
      new Request("http://localhost:3000/api/auth/bootstrap-status"),
    );
    expect(statusRes.status).toBe(200);
    expect(await statusRes.json()).toEqual({ hasAdmin: false });

    const bootstrapRes = await handleApiRequest(
      new Request("http://localhost:3000/api/auth/bootstrap-admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Local Admin",
          email: "admin@local.test",
          password: "Password123",
        }),
      }),
    );
    expect(bootstrapRes.status).toBe(201);
    const bootstrapPayload = (await bootstrapRes.json()) as {
      token: string;
      user: { role: string; email: string };
    };
    expect(bootstrapPayload.user.role).toBe("admin");
    expect(bootstrapPayload.token).toBeTruthy();

    const wsRes = await handleApiRequest(
      new Request("http://localhost:3000/api/staff/workspace", {
        headers: { Authorization: `Bearer ${bootstrapPayload.token}` },
      }),
    );
    expect(wsRes.status).toBe(200);
    const ws = (await wsRes.json()) as {
      profiles: Array<{ id: string; email: string }>;
      userRoles: Array<{ user_id: string; role: string }>;
    };
    const adminProfile = ws.profiles.find((a) => a.email === "admin@local.test");
    expect(adminProfile).toBeDefined();
    expect(ws.userRoles.some((r) => r.user_id === adminProfile?.id && r.role === "admin")).toBe(
      true,
    );

    const settingsRes = await handleApiRequest(
      new Request("http://localhost:3000/api/admin/settings", {
        headers: { Authorization: `Bearer ${bootstrapPayload.token}` },
      }),
    );
    expect(settingsRes.status).toBe(200);
    const settingsPayload = (await settingsRes.json()) as Record<string, unknown>;
    expect(settingsPayload["camera_policy"]).toBe("block");

    // Duplicate email returns friendly error message rather than raw SQL
    const dupRes = await handleApiRequest(
      new Request("http://localhost:3000/api/admin/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${bootstrapPayload.token}`,
        },
        body: JSON.stringify({
          fullName: "Duplicate User",
          email: "admin@local.test",
          password: "Password123",
          role: "student",
        }),
      }),
    );
    expect(dupRes.status).toBe(409);
    const dupPayload = (await dupRes.json()) as { error: string };
    expect(dupPayload.error).toBe("An account with this email address already exists.");
  }, 20_000);
});
