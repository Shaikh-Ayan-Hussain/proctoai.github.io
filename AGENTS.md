<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.

<!-- LOVABLE:END -->

## Project Architecture Rules

- **Role-based access control.** Store user roles exclusively in `public.user_roles` checked via `public.has_role()`, never on `profiles` or client state, so students cannot self-escalate privileges.
- **Server-only answer keys.** Keep `question_options.is_correct` inaccessible to students via RLS and serve active exam papers exclusively through `public.get_attempt_paper()`, which omits answer keys.
- **Checked exam lifecycle.** Execute exam start, auto-save (with 30-second grace window), proctoring event logging, risk recalculation, grading, dual-path result publishing, human review decisions, and appeals through `SECURITY DEFINER` Postgres RPCs and authenticated TanStack server functions (`src/lib/proctoring.functions.ts`).
- **Frozen risk snapshots.** Copy active risk weights, thresholds, camera policy, and grade scale into `attempts.risk_config_snapshot` at attempt start so admin settings edits never alter running or completed attempts.
- **Route layout boundaries.** Keep all signed-in portals under `src/routes/_authenticated/` (with `ssr: false` in `route.tsx`) and public marketing/auth/demo pages at top-level SSR routes.
- **Shared staff authoring.** Reuse staff exam, question, and course tools across teacher/admin leaf routes; checked database RPCs persist exam/question edits atomically and freeze content after the first attempt to preserve grading integrity.
- **Provisioned authority.** Explicitly assign protected role rows after administrator account creation; atomic role changes use `set_user_access` to prevent missing roles and administrator self-lockout.
- **Public staff sign-in.** Staff login leaves use un-nested public routes outside the protected layouts and a shared login form so signed-out users can reach their role's sign-in screen.
- **Staff reports.** Generate downloadable integrity reports from authorized workspace rows and escape all text; report score medians using both middle values for even-size cohorts.
- **Health reporting.** Report measured database availability and the actual behavioral-baseline mode; never claim an external model or artifacts are loaded without a connected inference service.
