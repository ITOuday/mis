# Master Industrial Supplies - Project Handoff

Updated: 2026-12-15

This document is a continuity note for anyone continuing work in this project,
including another AI assistant. Read it alongside `README.md` and `AGENTS.md`.

## Project snapshot

- Frontend for Master Industrial Supplies, an industrial-supplies storefront for Libya.
- Stack: TanStack Start, React, TypeScript, Vite, Tailwind CSS, and Supabase JS.
- English and Arabic are supported. The Arabic locale uses RTL layout.
- The catalog, prices, order examples, and admin dashboard are demo content. The
  app does not currently place live orders or take payments.
- The Supabase project is hosted in `eu-west-2`:
  - Project name: `master-industrial-supplies`
  - Project ref: `qjheeyqrabmqpbhtovft`
  - Project URL: `https://qjheeyqrabmqpbhtovft.supabase.co`

## Working locally

GitHub repository: `https://github.com/ITOuday/mis`

Current app directory in the repository:

```text
master-industrial-supplies\
```

Current branch for this sync: `sync/current-workspace`.

Original project workspace on this computer:

```text
C:\Users\ouday\Downloads\mis-arena-573a7c7c-mis\mis-arena-573a7c7c-mis\master-industrial-supplies
```

From the project root:

```sh
npm run dev
npm run build
npm run lint
npm test
```

To run on the currently configured local Auth callback port:

```sh
npm run dev -- --port 8084
```

The project has previously had Vite servers started on ports 8081 through 8084;
use the latest one at `http://localhost:8084` for the callback URLs documented
below. The package scripts are in `package.json`. Preserve the existing
`bun.lock` if installing or updating dependencies.

On this Windows PowerShell setup, invoking `npx` may be blocked by script
execution policy. Use `npx.cmd` for Supabase CLI commands, for example:

```powershell
npx.cmd supabase --version
npx.cmd supabase config diff --remote=qjheeyqrabmqpbhtovft
```

## Work completed

### Storefront and language

- Reworked the home-page "Shop by category" cards into independently expandable
  category accordions with localized category links.
- Fixed the Arabic navigation flash by initializing the locale from
  `localStorage` and synchronizing the document language/direction before paint.

### Public admin frontend

- Added `/admin`, a responsive English/Arabic dashboard shell with sample
  metrics, orders, inventory, and navigation.
- It is intentionally public and visual-only. It has no admin authentication,
  database access, or working management actions. Do not treat it as a secure
  admin surface until authorization and backend controls are implemented.

### User accounts

- Added Supabase Auth flows to the account page: email/password signup and
  sign-in, email verification resend, password reset and update, and sign-out.
- Signup stores the full name and company as Supabase Auth user metadata; no
  separate profile table was added.
- `AuthProvider` restores and tracks the client session. The account route
  supports `mode=register`, `mode=reset`, and `mode=update-password`.
- Relevant implementation: `src/features/company/SupportPages.tsx`,
  `src/features/auth/`, `src/routes/account.tsx`, and
  `src/routes/__root.tsx`.

## Supabase and Resend setup

- The Supabase CLI v3 is installed as a development dependency, and the local
  project is linked to the hosted project ref above.
- The Supabase plugin was installed, the user completed the CLI login flow, and
  VS Code was reloaded.
- CLI v3 created `supabase/config.jsonc` (not `config.toml`).
- Local frontend configuration is in the ignored `.env.local`. The client reads
  `VITE_SUPABASE_URL` and either `VITE_SUPABASE_ANON_KEY` or
  `VITE_SUPABASE_PUBLISHABLE_KEY` (`VITE_SUPABASE_ANON_KEY` takes precedence if
  both are set). Never print or copy values from `.env.local` into chat or
  documentation. Never put a service-role key or Resend secret in browser code.
- The supplied publishable key initially did not match the key registered on
  the project. `.env.local` was corrected to the active project key. The
  Supabase Auth settings endpoint then returned HTTP 200, and the local account
  page loaded with the corrected configuration.
- Email confirmation is enabled. Hosted Auth uses Resend SMTP. The configured
  SMTP host is `smtp.resend.com`, port `465`, username `resend`, and test sender
  `no-reply@resend.dev`. The Resend API key is stored only in Supabase's SMTP
  settings; it is not in this project. The sender is in Resend test mode, so
  production delivery may require verifying a sender domain and changing the
  sender address.

### Auth callback URLs

- Hosted Site URL: `https://masteris.ly`.
- Production callbacks:
  - `https://masteris.ly/account`
  - `https://masteris.ly/account?mode=update-password`
- Local callbacks are allowlisted for ports 8081, 8082, and 8084. The 8084
  signup and password-reset URLs were added to `supabase/config.jsonc` and
  pushed to hosted Auth with the user's approval:
  - `http://localhost:8084/account`
  - `http://localhost:8084/account?mode=update-password`
- The account code builds the email callback from `window.location.origin`.
  The earlier verification failure was traced to port 8084 not being in the
  allowlist; Auth could fall back to the production Site URL. The hosted config
  was rechecked after the update. The only remaining `config diff` entries
  were remote-only SMTP settings, which were intentionally left untouched.
- Before making any future changes to hosted Supabase configuration or data,
  explain the exact effect and get the user's explicit approval.

### Verification status at handoff

- The first signup and confirmation request appeared in Auth audit logs, but
  there was no confirmation event in the initial troubleshooting window. At
  that point verification could not be established.
- After the redirect allowlist was fixed, the shared local account page at
  `/account?mode=signin` displayed "You're signed in". This indicates that an
  Auth session is now active and the confirmation flow likely succeeded. Do
  not copy the account email address into notes or messages.
- If the user still reports a verification problem, use the app's
  **Resend verification email** action and click the newest email link. A link
  sent before the redirect fix may still use the old fallback destination.

## Database state and migration history

- The hosted project initially had no application tables in the public schema.
- For an approved connection check, a temporary `public.todos` table with RLS
  and one row was created, read successfully from the app, and then dropped
  after the user approved its removal. The hosted public schema is empty again.
- Historical create/drop migrations for that temporary check remain only in
  the original downloaded workspace; they are not present in this GitHub
  branch. Follow `AGENTS.md` for the approved database/schema workflow; do not
  make schema changes outside that process.

## P1 catalog foundation (applied to hosted Supabase on 2026-12-15)

- Branch: `claude/fervent-shannon-s72phu`, based on `sync/current-workspace`.
- The owner manages the Supabase project directly and explicitly authorised CLI
  migrations for this phase despite the database rule in `AGENTS.md`. `AGENTS.md`
  itself was left unchanged; reconcile it before further schema phases.
- Files:
  - `supabase/migrations/20261215120000_catalog_foundation.sql`: categories
    (exactly two levels), brands, products, variants (unique uppercase SKU,
    `price_lyd numeric(12,3)`), product media metadata, `staff_members` with
    roles `admin` and `catalog_manager`, column-level grants, and RLS.
  - `supabase/migrations/20261215120100_catalog_categories_seed.sql`: the 8
    departments and 32 subcategories from `translations.ts`. Whole-set conflict
    detection: inserts only into an empty table, an exact match is a no-op, and
    any difference raises with nothing applied. **Slugs are proposed and still
    pending owner review.**
  - `supabase/tests/catalog_foundation.test.sql`: 53 pgTAP assertions.
  - `supabase/rollback/20261215120000_catalog_foundation.rollback.sql`: manual
    rollback, deliberately outside `migrations/`. It refuses to run if catalog
    or staff tables hold data.
  - `src/test/category-seed.test.ts`: checks the seed rows against
    `translations.ts`.
- Security design: public visibility is stored on each row (`is_public`) and kept
  consistent by `ON UPDATE CASCADE` composite foreign keys, so no policy queries
  its own table and no `SECURITY DEFINER` function is used. `has_staff_role` is
  `SECURITY INVOKER` and can only see the caller's own staff row. `anon` can
  execute no app functions. Default privileges for new `public` tables are
  revoked from `anon` and `authenticated`.
- No products, brands, variants, media, storage buckets or staff rows are created.
- Verified first on a throwaway local PostgreSQL 17.12 with Supabase role and
  `auth.uid()` stand-ins: migrations apply, pgTAP 53/53 passes, seed conflict
  scenarios raise, and apply, rollback and reapply succeed.
- Applied to the hosted project on 2026-12-15, at the owner's request, through
  the Supabase Management API (`/v1/projects/{ref}/database/query`, running as
  `postgres`) from a cloud session:
  - Pre-checks (read-only): `public` was empty, and the migration history held
    only the two temporary `todos` versions (`20261215010537`, `20261215010938`).
  - A dry run in a transaction ending in `ROLLBACK` was confirmed to leave no
    trace. Then both files were applied in one committed transaction, and
    `supabase_migrations.schema_migrations` received versions `20261215120000`
    and `20261215120100`, matching the repo filenames, so `supabase migration
    list` and future `db push` stay in sync.
  - Hosted verification: 6 tables owned by `postgres` with RLS on, 21 policies,
    40 categories (8 + 32, all public), every other table empty, no
    `SECURITY DEFINER` functions, no app functions executable by `anon`, `anon`
    has SELECT only on the five catalog tables, and nobody has TRUNCATE.
  - The 53 pgTAP tests were also run against hosted in a batch that always rolls
    back: 53/53 passed, and row counts and installed extensions were unchanged
    afterwards (pgTAP was not left installed).
  - No schema backup was taken because `public` was empty before the change.
    The rollback script remains valid while the catalog and staff tables hold
    no data.
- The category slugs went live as proposed. Changing them now needs a new
  migration.
- A Supabase personal access token is saved as a network secret on the
  owner's personal cloud environment "mis" (for `api.supabase.com`). Remove or
  rotate it there when it is no longer needed.

## Not implemented yet

- Persistent product, inventory, order, customer, and admin data.
- Admin sign-in, roles, authorization, and protected admin routes.
- Live checkout or payment processing.
- Supabase Storage, Realtime, and Edge Functions. These were discussed as
  possible future features but were not set up.
- Production hosting environment variables/deployment verification. The local
  `.env.local` does not configure a deployed frontend; verify the hosting
  provider's public Supabase URL and publishable-key variables separately
  before launch.

## Validation history

- Focused category-card tests passed after the category interaction update.
- Four focused Auth tests, TypeScript checking, lint, and production build
  passed during Auth implementation.
- The admin route returned HTTP 200 and a production build passed.
- Supabase connectivity was verified against the hosted project; the temporary
  table was then removed and its removal confirmed.
- The latest redirect change was verified with `supabase config diff`; it
  showed no remaining declared config drift.

## Continuation cautions

- Follow `AGENTS.md`: preserve published Git history, use the project's
  approved database workflow, and do not commit secrets.
- The original downloaded workspace was not a Git checkout. This app is now
  being synced to the GitHub repository above; its branch does not reconstruct
  earlier commit history from that download.
- Treat all catalog/admin sample data as demo content.
- Never ask the user to paste a Supabase database password, Resend API key,
  service-role key, or other secret into chat.

## Claude workflow

Open `master-industrial-supplies/` in the repository as Claude's workspace.
Read `PROJECT_HANDOFF.md`, `README.md`, and `AGENTS.md` before making changes.

Recommended working habits:

1. Work one phase at a time. Begin by inspecting the current code and database
   state, then state the intended files and behavior before editing.
2. Keep the approved scope in view: the first catalog slice has no demo
   products or brands; the live storefront must not treat fixture prices or
   stock as real.
3. Never open, print, or paste `.env.local` values. Keep publishable browser
   keys separate from service-role and Resend secrets; secrets belong only in
   server-side or hosted secret settings.
4. Before any hosted database/config change, show the exact tables, seed data,
   grants, RLS policies, and impact, then wait for the user's explicit approval.
   Do not run `db push`, `config push`, SQL DDL, or deployment commands before
   that approval.
5. Apply the database workflow from `AGENTS.md`; do not bypass it by making
   direct database changes or editing generated files.
6. For each code phase, run the smallest relevant test first, then `npm run
   lint` and `npm run build` when practical. Report what passed and what could
   not be verified.
7. Preserve existing user changes. Before using Git commands, confirm this
   workspace is actually a Git repository and never rewrite published history.
8. Update this handoff when a phase is completed, noting the actual schema,
   policies, tests, and remaining work without including secrets or personal
   account details.

Starter prompt for Claude:

> Work in `master-industrial-supplies/` in `ITOuday/mis`, branch
> `sync/current-workspace`. Read `PROJECT_HANDOFF.md`, `README.md`, and
> `AGENTS.md` first. Continue the approved catalog-first plan, but do not
> change the hosted database until you show the exact schema, RLS/grants, and
> seed changes and receive explicit approval. Do not inspect `.env.local` or
> expose secrets. Start by reporting the current code/database state and the
> next safe step.
