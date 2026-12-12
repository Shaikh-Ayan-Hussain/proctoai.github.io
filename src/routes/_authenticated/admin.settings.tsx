import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { DEFAULT_RISK_CONFIG, type RiskWeightRule } from "@/lib/proctoai-domain";
import { formatEventLabel } from "@/lib/proctoai-domain";

export const Route = createFileRoute("/_authenticated/admin/settings")({
  head: () => ({
    meta: [
      { title: "System & Compliance Settings — ProctoAI Admin" },
      { name: "description", content: "Configure institution info, risk thresholds, camera policy, grade scale, and retention." },
      { property: "og:title", content: "System & Compliance Settings — ProctoAI Admin" },
      { property: "og:description", content: "ProctoAI governance settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminSettingsPage,
});

function AdminSettingsPage() {
  const queryClient = useQueryClient();
  const { data: settings } = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: async () => {
      const { data: rows } = await supabase.from("system_settings").select("*");
      const map: Record<string, unknown> = {};
      for (const r of rows ?? []) map[r.setting_key] = r.setting_value;
      return map;
    },
  });

  const [instName, setInstName] = useState("Apex State University");
  const [flagThreshold, setFlagThreshold] = useState(60);
  const [lowMax, setLowMax] = useState(29);
  const [mediumMax, setMediumMax] = useState(59);
  const [cameraPolicy, setCameraPolicy] = useState<"block" | "allow_and_flag">("block");
  const [captureInterval, setCaptureInterval] = useState(10);
  const [retentionDays, setRetentionDays] = useState(30);
  const [gradeA, setGradeA] = useState(85);
  const [gradeB, setGradeB] = useState(70);
  const [gradeC, setGradeC] = useState(60);
  const [gradeD, setGradeD] = useState(50);
  const [saving, setSaving] = useState(false);
  const [weights, setWeights] = useState<Record<string, RiskWeightRule>>(DEFAULT_RISK_CONFIG.risk_weights);

  useEffect(() => {
    if (!settings) return;
    const inst = settings["institution"] as { name?: string } | undefined;
    if (inst?.name) setInstName(inst.name);
    if (typeof settings["flag_threshold"] === "number") setFlagThreshold(settings["flag_threshold"]);
    if (typeof settings["low_max"] === "number") setLowMax(settings["low_max"]);
    if (typeof settings["medium_max"] === "number") setMediumMax(settings["medium_max"]);
    if (settings["camera_policy"] === "allow_and_flag" || settings["camera_policy"] === "block") {
      setCameraPolicy(settings["camera_policy"]);
    }
    if (typeof settings["capture_interval"] === "number") setCaptureInterval(settings["capture_interval"]);
    if (typeof settings["retention_days"] === "number") setRetentionDays(settings["retention_days"]);
    const rw = settings["risk_weights"];
    if (rw && typeof rw === "object" && !Array.isArray(rw)) {
      const parsed: Record<string, RiskWeightRule> = {};
      for (const [key, value] of Object.entries(rw)) {
        if (value && typeof value === "object" && "w" in value && "c" in value && typeof value.w === "number" && typeof value.c === "number") parsed[key] = { w: value.w, c: value.c };
      }
      if (Object.keys(parsed).length) setWeights(parsed);
    }
    const gs = settings["grade_scale"] as { A?: number; B?: number; C?: number; D?: number } | undefined;
    if (gs?.A) setGradeA(gs.A);
    if (gs?.B) setGradeB(gs.B);
    if (gs?.C) setGradeC(gs.C);
    if (gs?.D) setGradeD(gs.D);
  }, [settings]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (lowMax >= mediumMax) {
      toast.error("Low risk boundary must be smaller than medium risk boundary.");
      return;
    }
    if (!(gradeA > gradeB && gradeB > gradeC && gradeC > gradeD)) { toast.error("Grade thresholds must descend from A to D."); return; }
    if (Object.values(weights).some((r) => !Number.isFinite(r.w) || r.w < 0 || r.w > 100 || !Number.isInteger(r.c) || r.c < 1 || r.c > 100)) { toast.error("Risk weights must be 0–100 and count caps 1–100."); return; }
    setSaving(true);
    try {
      const updates: Array<[string, unknown]> = [
        ["institution", { name: instName.trim(), code: "ASU-8042", timezone: "UTC" }],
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
        const { error } = await supabase.rpc("update_setting", {
          _key: key,
          _value: value as never,
        });
        if (error) throw error;
      }
      toast.success("Settings saved & audit-logged (applies to newly started attempts per BR-13)");
      queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update settings");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">System & Compliance Settings</h1>
        <p className="text-sm text-muted-foreground">
          Changes are recorded in audit_logs and apply only to newly started attempts via frozen configuration snapshots (FR-73, BR-13).
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <div className="procto-card space-y-4 p-6">
          <h2 className="text-base font-semibold">Institution & Proctoring Policy</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label>Institution Name</Label><Input value={instName} onChange={(e) => setInstName(e.target.value)} required /></div>
            <div className="space-y-1.5">
              <Label>Camera Denial Policy (FR-26 / BR-08)</Label>
              <Select value={cameraPolicy} onValueChange={(v) => setCameraPolicy(v as "block" | "allow_and_flag")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="block">Block Exam Start (Default)</SelectItem>
                  <SelectItem value="allow_and_flag">Allow & Flag (+15 Risk Points)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5"><Label>Capture Interval (5–15 seconds)</Label><Input type="number" min={5} max={15} value={captureInterval} onChange={(e) => setCaptureInterval(Number(e.target.value))} /></div>
            <div className="space-y-1.5"><Label>Evidence Retention (Days after publication)</Label><Input type="number" min={1} max={365} value={retentionDays} onChange={(e) => setRetentionDays(Number(e.target.value))} /></div>
          </div>
        </div>

        <div className="procto-card space-y-4 p-6">
          <h2 className="text-base font-semibold">Risk Thresholds & Boundaries (Section 7.1)</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5"><Label>Auto-Flag Threshold (0–100)</Label><Input type="number" min={10} max={100} value={flagThreshold} onChange={(e) => setFlagThreshold(Number(e.target.value))} /></div>
            <div className="space-y-1.5"><Label>Low Risk Max</Label><Input type="number" min={5} max={90} value={lowMax} onChange={(e) => setLowMax(Number(e.target.value))} /></div>
            <div className="space-y-1.5"><Label>Medium Risk Max</Label><Input type="number" min={10} max={99} value={mediumMax} onChange={(e) => setMediumMax(Number(e.target.value))} /></div>
          </div>
        </div>

        <div className="procto-card space-y-4 p-6">
          <h2 className="text-base font-semibold">Configurable Grading Scale (FR-62)</h2>
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-1.5"><Label>Grade A (&ge; %)</Label><Input type="number" min={1} max={100} value={gradeA} onChange={(e) => setGradeA(Number(e.target.value))} /></div>
            <div className="space-y-1.5"><Label>Grade B (&ge; %)</Label><Input type="number" min={1} max={100} value={gradeB} onChange={(e) => setGradeB(Number(e.target.value))} /></div>
            <div className="space-y-1.5"><Label>Grade C (&ge; %)</Label><Input type="number" min={1} max={100} value={gradeC} onChange={(e) => setGradeC(Number(e.target.value))} /></div>
            <div className="space-y-1.5"><Label>Grade D (&ge; %)</Label><Input type="number" min={1} max={100} value={gradeD} onChange={(e) => setGradeD(Number(e.target.value))} /></div>
          </div>
        </div>

        <section className="space-y-4 border-t border-border pt-6">
          <h2 className="text-base font-semibold">Event Risk Weights & Count Caps</h2>
          <div className="space-y-3">{Object.entries(weights).map(([event,rule]) => <div key={event} className="grid items-center gap-3 sm:grid-cols-[1fr_120px_120px]"><span className="text-sm">{formatEventLabel(event)}</span><div className="space-y-1"><Label htmlFor={`weight-${event}`}>Risk Weight</Label><Input id={`weight-${event}`} type="number" min={0} max={100} required value={rule.w} onChange={(e) => setWeights((prev) => ({...prev,[event]:{...rule,w:Number(e.target.value)}}))} /></div><div className="space-y-1"><Label htmlFor={`cap-${event}`}>Count Cap</Label><Input id={`cap-${event}`} type="number" min={1} max={100} required value={rule.c} onChange={(e) => setWeights((prev) => ({...prev,[event]:{...rule,c:Number(e.target.value)}}))} /></div></div>)}</div>
        </section>

        <div className="flex justify-end">
          <Button type="submit" size="lg" disabled={saving}>{saving ? "Saving Settings..." : "Save Governance Settings"}</Button>
        </div>
      </form>
    </div>
  );
}