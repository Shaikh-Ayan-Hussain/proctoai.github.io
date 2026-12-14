import { createFileRoute } from "@tanstack/react-router";
import { AdminAccountDirectory } from "@/components/admin-account-directory";
export const Route = createFileRoute("/_authenticated/admin/accounts")({
  head: () => ({
    meta: [
      { title: "Accounts & Authority — ProctoAI Admin" },
      {
        name: "description",
        content:
          "Manage institutional student, teacher, and administrator accounts and role authority.",
      },
      { property: "og:title", content: "Accounts & Authority — ProctoAI Admin" },
      { property: "og:description", content: "Account lifecycle and protected role management." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminAccountDirectory,
});
