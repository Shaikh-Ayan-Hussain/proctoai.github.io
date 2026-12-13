import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/admin/audit")({
  head: () => ({
    meta: [
      { title: "Audit Logs — ProctoAI Admin" },
      { name: "description", content: "Immutable institutional audit trail of governance, review, evidence access, and settings actions." },
      { property: "og:title", content: "Audit Logs — ProctoAI Admin" },
      { property: "og:description", content: "Security and compliance audit logs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminAuditPage,
});

function AdminAuditPage() {
  const [search,setSearch] = useState("");
  const { data: logs, isPending, error } = useQuery({
    queryKey: ["admin", "audit-logs"],
    queryFn: async () => {
      const { data, error: logErr } = await supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (logErr) throw new Error(logErr.message);
      return data ?? [];
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Audit Logs</h1>
        <p className="text-sm text-muted-foreground">Complete security and compliance log of role changes, publications, reviews, evidence views, and purges (FR-74).</p>
      </div>
      {error && (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-danger-soft px-4 py-3 text-sm text-destructive">
          {error.message}
        </div>
      )}
      <Input aria-label="Search audit logs" placeholder="Filter action, target, or details..." value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-md" />
      <div className="procto-card overflow-x-auto">
        <table className="w-full min-w-[740px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-5 py-3">Timestamp (UTC)</th>
              <th className="px-5 py-3">Action</th>
              <th className="px-5 py-3">Target</th>
              <th className="px-5 py-3">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isPending ? (
              <tr><td colSpan={4} className="px-5 py-10 text-center text-muted-foreground">Loading audit logs...</td></tr>
            ) : (logs ?? []).length === 0 ? (
              <tr><td colSpan={4} className="px-5 py-10 text-center text-muted-foreground">No audit entries recorded yet.</td></tr>
            ) : (
              (logs ?? []).filter((log) => `${log.action} ${log.target_type} ${log.target_id} ${JSON.stringify(log.details)}`.toLowerCase().includes(search.toLowerCase())).map((log) => (
                <tr key={log.id}>
                  <td className="px-5 py-3 text-xs text-muted-foreground tnum">{format(new Date(log.created_at), "yyyy-MM-dd HH:mm:ss")}</td>
                  <td className="px-5 py-3 font-mono text-xs font-semibold text-primary">{log.action}</td>
                  <td className="px-5 py-3 text-xs text-muted-foreground">{log.target_type ?? "—"} {log.target_id ? `• ${log.target_id.slice(0, 8)}` : ""}</td>
                  <td className="px-5 py-3 font-mono text-[11px] text-muted-foreground">{JSON.stringify(log.details)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}