import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Wifi,
  WifiOff,
  Camera,
  CameraOff,
} from "lucide-react";
import { cn } from "@/lib/utils";

export function ProctoLogo({
  subtitle,
  inverted = false,
  size = "md",
}: {
  subtitle?: string;
  inverted?: boolean;
  size?: "sm" | "md" | "lg";
}) {
  const boxSize = size === "lg" ? "h-10 w-10" : size === "sm" ? "h-8 w-8" : "h-9 w-9";
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={cn(
          "flex items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm",
          boxSize,
        )}
      >
        <svg viewBox="0 0 28 28" className="h-5 w-5" fill="none" aria-hidden="true">
          <path
            d="M14 2.5L4.5 6.5V13.3C4.5 19.2 8.55 24.4 14 25.8C19.45 24.4 23.5 19.2 23.5 13.3V6.5L14 2.5Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M9.5 13.8C10.9 11.7 12.4 10.8 14 10.8C15.6 10.8 17.1 11.7 18.5 13.8C17.1 15.9 15.6 16.8 14 16.8C12.4 16.8 10.9 15.9 9.5 13.8Z"
            stroke="currentColor"
            strokeWidth="1.7"
          />
          <circle cx="14" cy="13.8" r="1.7" fill="currentColor" />
        </svg>
      </div>
      <div className="leading-tight">
        <div
          className={cn(
            "font-bold tracking-tight",
            size === "lg" ? "text-xl" : "text-base",
            inverted ? "text-navy-foreground" : "text-foreground",
          )}
        >
          Procto<span className="text-primary">AI</span>
        </div>
        {subtitle && (
          <div
            className={cn(
              "text-[10px] font-semibold uppercase tracking-wider",
              inverted ? "text-navy-foreground/70" : "text-muted-foreground",
            )}
          >
            {subtitle}
          </div>
        )}
      </div>
    </div>
  );
}

export function RiskBadge({ level, score }: { level: string; score?: number }) {
  const normalized = level.toLowerCase();
  const styles =
    normalized === "high"
      ? "bg-danger-soft text-destructive border-destructive/25"
      : normalized === "medium"
        ? "bg-warning-soft text-warning-foreground border-warning/35"
        : "bg-success-soft text-success border-success/25";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tnum",
        styles,
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          normalized === "high"
            ? "bg-destructive animate-pulse"
            : normalized === "medium"
              ? "bg-warning"
              : "bg-success",
        )}
      />
      <span className="capitalize">{normalized}</span>
      {typeof score === "number" && <span>({score})</span>}
    </span>
  );
}

const STATUS_LABELS: Record<string, string> = {
  NotStarted: "Not Started",
  InProgress: "Test Attempting",
  Flagged: "Flagged",
  Submitted: "Attempted",
  PendingManualGrading: "Attempted",
  Graded: "Graded",
  Reviewed: "Reviewed",
  Published: "Published",
  flagged_confirmed: "Flag Confirmed",
  cleared: "Cleared",
};

export function StatusPill({
  status,
  tone,
}: {
  status: string;
  tone?: "success" | "warning" | "danger" | "info" | "neutral";
}) {
  const label = STATUS_LABELS[status] ?? status.replaceAll("_", " ");
  const inferred =
    tone ??
    ([
      "Published",
      "Graded",
      "Completed",
      "Cleared",
      "cleared",
      "Active",
      "Available",
      "Connected",
      "Verified",
      "Passed",
      "Reviewed",
    ].includes(status)
      ? "success"
      : [
            "Flagged",
            "Pending",
            "PendingManualGrading",
            "Attempted",
            "Unstable",
            "Upcoming",
            "Scheduled",
            "Open",
          ].includes(status)
        ? "warning"
        : [
              "flagged_confirmed",
              "High",
              "Closed",
              "Failed",
              "Inactive",
              "Disconnected",
              "Denied",
            ].includes(status)
          ? "danger"
          : "info");

  const cls =
    inferred === "success"
      ? "bg-success-soft text-success border-success/25"
      : inferred === "warning"
        ? "bg-warning-soft text-warning-foreground border-warning/35"
        : inferred === "danger"
          ? "bg-danger-soft text-destructive border-destructive/25"
          : inferred === "info"
            ? "bg-brand-soft text-brand-soft-foreground border-primary/20"
            : "bg-muted text-muted-foreground border-border";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        cls,
      )}
    >
      {inferred === "success" && <CheckCircle2 className="h-3 w-3" />}
      {inferred === "warning" && <Clock className="h-3 w-3" />}
      {inferred === "danger" && <AlertTriangle className="h-3 w-3" />}
      {label}
    </span>
  );
}

export function TelemetryMini({ camera, internet }: { camera: string; internet: string }) {
  const camOk = camera.toLowerCase() === "active" || camera.toLowerCase() === "granted";
  const netOk = internet.toLowerCase() === "connected";
  return (
    <div className="flex items-center gap-2 text-xs">
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium",
          camOk ? "bg-success-soft text-success" : "bg-warning-soft text-warning-foreground",
        )}
      >
        {camOk ? <Camera className="h-3 w-3" /> : <CameraOff className="h-3 w-3" />}
        {camera}
      </span>
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium",
          netOk ? "bg-brand-soft text-brand-soft-foreground" : "bg-danger-soft text-destructive",
        )}
      >
        {netOk ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
        {internet}
      </span>
    </div>
  );
}

export function HumanReviewNotice({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border border-primary/20 bg-brand-soft text-brand-soft-foreground",
        compact ? "px-3.5 py-2.5 text-xs" : "p-4 text-sm",
      )}
    >
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      <div>
        <span className="font-semibold">Teacher Review Note: </span>
        Warnings and risk scores only help teachers check exam activity — they never punish anyone
        automatically. A teacher always makes the final decision.
      </div>
    </div>
  );
}

export function PrivacyBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-brand-soft px-3 py-1 text-xs font-medium text-brand-soft-foreground">
      <ShieldCheck className="h-3.5 w-3.5 text-primary" />
      Camera with permission • Saved for 30 days • Tracked access
    </span>
  );
}
