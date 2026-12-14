import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import {
  DEFAULT_GRADE_SCALE,
  DEFAULT_RISK_CONFIG,
  formatEventLabel,
  type RiskWeightRule,
} from "@/lib/proctoai-domain";
import { formatFriendlyError } from "@/lib/friendly-errors";
import { useAuthProfile } from "@/routes/_authenticated/route";

export const Route = createFileRoute("/_authenticated/admin/settings")({
  head: () => ({
    meta: [
      { title: "System Settings — ProctoAI Admin" },
      {
        name: "description",
        content:
          "Manage school details, risk scoring rules, camera rules, grading scale, and photo storage.",
      },
      { property: "og:title", content: "System Settings — ProctoAI Admin" },
      { property: "og:description", content: "Manage system rules and scoring settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminSettingsPage,
});

function AdminSettingsPage() {
  const profile = useAuthProfile();
  const queryClient = useQueryClient();
  const { data: settings } = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: async () => apiClient.get<Record<string, unknown>>("/api/admin/settings"),
  });

  const [instName, setInstName] = useState(profile.organization_name || "Apex State University");
  const [flagThreshold, setFlagThreshold] = useState(DEFAULT_RISK_CONFIG.flag_threshold);
  const [lowMax, setLowMax] = useState(DEFAULT_RISK_CONFIG.low_max);
  const [mediumMax, setMediumMax] = useState(DEFAULT_RISK_CONFIG.medium_max);
  const [cameraPolicy, setCameraPolicy] = useState<"block" | "allow_and_flag">("block");
  const [captureInterval, setCaptureInterval] = useState(10);
  const [retentionDays, setRetentionDays] = useState(30);
  const [gradeA, setGradeA] = useState(DEFAULT_GRADE_SCALE.A);
  const [gradeB, setGradeB] = useState(DEFAULT_GRADE_SCALE.B);
  const [gradeC, setGradeC] = useState(DEFAULT_GRADE_SCALE.C);
  const [gradeD, setGradeD] = useState(DEFAULT_GRADE_SCALE.D);
  const [saving, setSaving] = useState(false);
  const [weights, setWeights] = useState<Record<string, RiskWeightRule>>(
    DEFAULT_RISK_CONFIG.risk_weights,
  );

  useEffect(() => {
    if (!settings) return;
    const inst = settings["institution"] as { name?: string } | undefined;
    if (inst?.name) setInstName(inst.name);
    if (typeof settings["flag_threshold"] === "number")
      setFlagThreshold(settings["flag_threshold"]);
    if (typeof settings["low_max"] === "number") setLowMax(settings["low_max"]);
    if (typeof settings["medium_max"] === "number") setMediumMax(settings["medium_max"]);
    if (settings["camera_policy"] === "allow_and_flag" || settings["camera_policy"] === "block") {
      setCameraPolicy(settings["camera_policy"]);
    }
    if (typeof settings["capture_interval"] === "number")
      setCaptureInterval(settings["capture_interval"]);
    if (typeof settings["retention_days"] === "number")
      setRetentionDays(settings["retention_days"]);
    const rw = settings["risk_weights"];
    if (rw && typeof rw === "object" && !Array.isArray(rw)) {
      const parsed: Record<string, RiskWeightRule> = {};
      for (const [key, value] of Object.entries(rw)) {
        if (
          value &&
          typeof value === "object" &&
          "w" in value &&
          "c" in value &&
          typeof value.w === "number" &&
          typeof value.c === "number"
        )
          parsed[key] = { w: value.w, c: value.c };
      }
      if (Object.keys(parsed).length) setWeights(parsed);
    }
    const gs = settings["grade_scale"] as
      { A?: number; B?: number; C?: number; D?: number } | undefined;
    if (gs?.A) setGradeA(gs.A);
    if (gs?.B) setGradeB(gs.B);
    if (gs?.C) setGradeC(gs.C);
    if (gs?.D) setGradeD(gs.D);
  }, [settings]);

  function handleResetDefaults() {
    setFlagThreshold(DEFAULT_RISK_CONFIG.flag_threshold);
    setLowMax(DEFAULT_RISK_CONFIG.low_max);
    setMediumMax(DEFAULT_RISK_CONFIG.medium_max);
    setCameraPolicy("block");
    setCaptureInterval(10);
    setRetentionDays(30);
    setGradeA(DEFAULT_GRADE_SCALE.A);
    setGradeB(DEFAULT_GRADE_SCALE.B);
    setGradeC(DEFAULT_GRADE_SCALE.C);
    setGradeD(DEFAULT_GRADE_SCALE.D);
    setWeights(DEFAULT_RISK_CONFIG.risk_weights);
    toast.info("Default settings restored in form. Click Save Settings to apply.");
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (lowMax >= mediumMax) {
      toast.error("Low risk limit must be smaller than medium risk limit.");
      return;
    }
    if (!(gradeA > gradeB && gradeB > gradeC && gradeC > gradeD)) {
      toast.error("Grade percentages must go from highest (A) to lowest (D).");
      return;
    }
    if (
      Object.values(weights).some(
        (r) =>
          !Number.isFinite(r.w) ||
          r.w < 0 ||
          r.w > 100 ||
          !Number.isInteger(r.c) ||
          r.c < 1 ||
          r.c > 100,
      )
    ) {
      toast.error("Points per time must be 0–100 and max times counted must be 1–100.");
      return;
    }
    setSaving(true);
    try {
      const updates: Array<[string, unknown]> = [
        [
          "institution",
          { name: instName.trim(), code: profile.organization_code, timezone: "UTC" },
        ],
        ["flag_threshold", flagThreshold],
        ["low_max", lowMax],
        ["medium_max", mediumMax],
        ["camera_policy", cameraPolicy],
        ["capture_interval", captureInterval],
        ["retention_days", retentionDays],
        ["grade_scale", { A: gradeA, B: gradeB, C: gradeC, D: gradeD }],
        ["risk_weights", weights],
      ];
      for (const [key, value] of updates) {
        await apiClient.post("/api/admin/settings", { key, value });
      }
      toast.success("Settings saved. New rules apply to newly started exams.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "settings"] }),
        queryClient.invalidateQueries({ queryKey: ["auth", "me"] }),
      ]);
    } catch (err) {
      toast.error(formatFriendlyError(err, "Could not save settings. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">System Settings</h1>
        <p className="text-sm text-muted-foreground">
          Update school details, risk score limits, camera rules, and grade percentages. Changes
          apply to new exam attempts.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <div className="procto-card space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">School & Exam Rules</h2>
            <span className="rounded-md bg-brand-soft px-2.5 py-1 text-xs font-semibold text-primary">
              School Code: <span className="font-mono">{profile.organization_code}</span>
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>School / University Name</Label>
              <Input value={instName} onChange={(e) => setInstName(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>If Camera Is Blocked</Label>
              <Select
                value={cameraPolicy}
                onValueChange={(v) => setCameraPolicy(v as "block" | "allow_and_flag")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="block">Do Not Allow Exam Start (Default)</SelectItem>
                  <SelectItem value="allow_and_flag">
                    Allow Exam & Add Flag (+15 Risk Points)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Photo Check Interval (5–15 seconds)</Label>
              <Input
                type="number"
                min={5}
                max={15}
                value={captureInterval}
                onChange={(e) => setCaptureInterval(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Keep Exam Photos (Days after results)</Label>
              <Input
                type="number"
                min={1}
                max={365}
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value))}
              />
            </div>
          </div>
        </div>

        <div className="procto-card space-y-4 p-6">
          <h2 className="text-base font-semibold">Risk Score Limits</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Flag Student Automatically At Score</Label>
              <Input
                type="number"
                min={10}
                max={100}
                value={flagThreshold}
                onChange={(e) => setFlagThreshold(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Low Risk Limit (0–29 is Low)</Label>
              <Input
                type="number"
                min={5}
                max={90}
                value={lowMax}
                onChange={(e) => setLowMax(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Medium Risk Limit (30–59 is Medium)</Label>
              <Input
                type="number"
                min={10}
                max={99}
                value={mediumMax}
                onChange={(e) => setMediumMax(Number(e.target.value))}
              />
            </div>
          </div>
        </div>

        <div className="procto-card space-y-4 p-6">
          <h2 className="text-base font-semibold">Grading Scale</h2>
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Grade A (&ge; %)</Label>
              <Input
                type="number"
                min={1}
                max={100}
                value={gradeA}
                onChange={(e) => setGradeA(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Grade B (&ge; %)</Label>
              <Input
                type="number"
                min={1}
                max={100}
                value={gradeB}
                onChange={(e) => setGradeB(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Grade C (&ge; %)</Label>
              <Input
                type="number"
                min={1}
                max={100}
                value={gradeC}
                onChange={(e) => setGradeC(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Grade D (&ge; %)</Label>
              <Input
                type="number"
                min={1}
                max={100}
                value={gradeD}
                onChange={(e) => setGradeD(Number(e.target.value))}
              />
            </div>
          </div>
        </div>

        <section className="procto-card space-y-4 p-6">
          <div>
            <h2 className="text-base font-semibold">Risk Points by Event</h2>
            <p className="text-xs text-muted-foreground">
              Set how many points each action adds and the maximum number of times it is counted.
            </p>
          </div>
          <div className="space-y-3">
            {Object.entries(weights).map(([event, rule]) => (
              <div key={event} className="grid items-center gap-3 sm:grid-cols-[1fr_140px_140px]">
                <span className="text-sm font-medium">{formatEventLabel(event)}</span>
                <div className="space-y-1">
                  <Label htmlFor={`weight-${event}`}>Points Per Time</Label>
                  <Input
                    id={`weight-${event}`}
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={rule.w}
                    onChange={(e) =>
                      setWeights((prev) => ({
                        ...prev,
                        [event]: { ...rule, w: Number(e.target.value) },
                      }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`cap-${event}`}>Max Times Counted</Label>
                  <Input
                    id={`cap-${event}`}
                    type="number"
                    min={1}
                    max={100}
                    required
                    value={rule.c}
                    onChange={(e) =>
                      setWeights((prev) => ({
                        ...prev,
                        [event]: { ...rule, c: Number(e.target.value) },
                      }))
                    }
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="outline" onClick={handleResetDefaults}>
            Reset to Default Settings
          </Button>
          <Button type="submit" size="lg" disabled={saving}>
            {saving ? "Saving Settings..." : "Save Settings"}
          </Button>
        </div>
      </form>
    </div>
  );
}
