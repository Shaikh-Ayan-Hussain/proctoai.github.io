export function summarizeScores(scores: number[]) {
  const sorted = scores.filter(Number.isFinite).sort((a, b) => a - b);
  const size = sorted.length;
  const mid = Math.floor(size / 2);
  const median =
    size === 0
      ? 0
      : size % 2
        ? (sorted[mid] ?? 0)
        : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  return {
    mean: size ? sorted.reduce((sum, v) => sum + v, 0) / size : 0,
    median,
    highest: sorted[size - 1] ?? 0,
    lowest: sorted[0] ?? 0,
  };
}

export function escapeReportText(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}

export function downloadIntegrityReport(report: {
  student: string;
  exam: string;
  status: string;
  risk: number;
  events: Array<{
    event_type: string;
    event_time: string;
    review_status: string;
    reviewer_notes: string | null;
  }>;
  decisions: Array<{ decision: string; notes: string | null; decided_at: string }>;
}) {
  const e = escapeReportText;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>ProctoAI Integrity Report</title></head><body><h1>ProctoAI Attempt Integrity Report</h1><p>Student: ${e(report.student)} · Examination: ${e(report.exam)}</p><p>Status: ${e(report.status)} · Assistive risk score: ${e(report.risk)}</p><p>Proctoring indicators require human review and are not standalone proof of misconduct.</p><h2>Chronological Event Timeline</h2><table><thead><tr><th>Time</th><th>Event</th><th>Review status</th><th>Notes</th></tr></thead><tbody>${[
    ...report.events,
  ]
    .sort((a, b) => new Date(a.event_time).getTime() - new Date(b.event_time).getTime())
    .map(
      (v) =>
        `<tr><td>${e(v.event_time)}</td><td>${e(v.event_type)}</td><td>${e(v.review_status)}</td><td>${e(v.reviewer_notes)}</td></tr>`,
    )
    .join(
      "",
    )}</tbody></table><h2>Human Review Decisions</h2>${report.decisions.map((v) => `<p>${e(v.decided_at)} · ${e(v.decision)} · ${e(v.notes)}</p>`).join("") || "<p>No formal decision recorded.</p>"}</body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "proctoai-integrity-report.html";
  link.click();
  URL.revokeObjectURL(url);
}
