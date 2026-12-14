// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function loadFinalSelectPolicy(table: "courses" | "system_settings"): {
  rlsEnabled: boolean;
  policySql: string;
} {
  const dir = path.resolve(process.cwd(), "drizzle/migrations");
  const sqlFiles = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  let rlsEnabled = false;
  let policySql = "";
  const rlsRe = new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`, "i");
  const policyRe = new RegExp(
    `CREATE POLICY\\s+"[^"]+"\\s+ON\\s+public\\.${table}\\s+FOR\\s+SELECT[\\s\\S]*?;`,
    "gi",
  );
  for (const file of sqlFiles) {
    const content = fs.readFileSync(path.join(dir, file), "utf8");
    if (rlsRe.test(content)) rlsEnabled = true;
    for (const match of content.matchAll(policyRe)) {
      policySql = match[0];
    }
  }
  return { rlsEnabled, policySql };
}

describe("RLS & API access policy regression", () => {
  it("restricts public.courses SELECT to admins, assigned teachers, and enrolled students in SQL migrations", () => {
    const { rlsEnabled, policySql } = loadFinalSelectPolicy("courses");
    expect(rlsEnabled).toBe(true);
    expect(policySql).toMatch(/TO\s+authenticated/i);
    expect(policySql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    expect(policySql).toMatch(/teacher_id\s*=\s*auth\.uid\(\)/i);
    expect(policySql).toMatch(/public\.is_enrolled\(id\)/i);
    expect(policySql).toMatch(/public\.has_role\(auth\.uid\(\),\s*'admin'\)/i);
  });

  it("restricts public.system_settings SELECT to admins plus camera_policy in SQL migrations", () => {
    const { rlsEnabled, policySql } = loadFinalSelectPolicy("system_settings");
    expect(rlsEnabled).toBe(true);
    expect(policySql).toMatch(/TO\s+authenticated/i);
    expect(policySql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    expect(policySql).toMatch(/public\.has_role\(auth\.uid\(\),\s*'admin'\)/i);
    expect(policySql).toMatch(/setting_key\s*=\s*'camera_policy'/i);
  });

  it("keeps restricted admin settings out of public/non-admin API endpoints", () => {
    const routerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/server/api-router.ts"),
      "utf8",
    );
    expect(routerSrc).toContain('path === "/api/admin/settings"');
    expect(routerSrc).toContain('requireAuthUser(request, ["admin"])');
    expect(routerSrc).toContain('path === "/api/public/settings"');
  });
});
