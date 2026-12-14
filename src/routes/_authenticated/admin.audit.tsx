import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import {
  formatAuditAction,
  formatAuditDetails,
  formatAuditTarget,
  formatFriendlyError,
} from "@/lib/friendly-errors";

interface AuditLogRow {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export const Route = createFileRoute("/_authenticated/admin/audit")({
  head: () => ({
    meta: [
      { title: "Audit Logs — ProctoAI Admin" },
      {
        name: "description",
        content: "History of important actions across user accounts, exams, results, and settings.",
      },
      { property: "og:title", content: "Audit Logs — ProctoAI Admin" },
      { property: "og:description", content: "Activity and security logs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminAuditPage,
});

function AdminAuditPage() {
  const [search, setSearch] = useState("");
  const {
    data: logs,
    isPending,
    error,
  } = useQuery({
    queryKey: ["admin", "audit-logs"],
    queryFn: async () => apiClient.get<AuditLogRow[]>("/api/admin/audit-logs"),
  });

  const rows = (logs ?? []).map((log) => {
    const actionLabel = formatAuditAction(log.action);
    const targetLabel = formatAuditTarget(log.target_type, log.target_id);
    const detailsLabel = formatAuditDetails(log.action, log.details, log.target_id);
    return { log, actionLabel, targetLabel, detailsLabel };
  });

  const filtered = rows.filter(({ log, actionLabel, targetLabel, detailsLabel }) =>
    `${actionLabel} ${targetLabel} ${detailsLabel} ${log.action}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Audit Logs</h1>
        <p className="text-sm text-muted-foreground">
          A clear record of account changes, grading, reviews, and system updates.
        </p>
      </div>
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-danger-soft px-4 py-3 text-sm text-destructive"
        >
          {formatFriendlyError(error, "Could not load audit logs.")}
        </div>
      )}
      <Input
        aria-label="Search audit logs"
        placeholder="Search by action, item, or details..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-md"
      />
      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[740px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Date & Time</th>
              <th className="px-5 py-3">Action</th>
              <th className="px-5 py-3">Item</th>
              <th className="px-5 py-3">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isPending ? (
              <tr>
                <td colSpan={4} className="px-5 py-10 text-center text-muted-foreground">
                  Loading audit logs...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-5 py-10 text-center text-muted-foreground">
                  No matching audit logs found.
                </td>
              </tr>
            ) : (
              filtered.map(({ log, actionLabel, targetLabel, detailsLabel }) => (
                <tr key={log.id}>
                  <td className="px-5 py-3 text-xs text-muted-foreground tnum">
                    {format(new Date(log.created_at), "MMM d, yyyy h:mm a")}
                  </td>
                  <td className="px-5 py-3 text-xs font-semibold text-primary">{actionLabel}</td>
                  <td className="px-5 py-3 text-xs text-muted-foreground">{targetLabel}</td>
                  <td className="px-5 py-3 text-xs text-foreground">{detailsLabel}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
