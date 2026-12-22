# Master Industrial Supplies - Project Handoff

Updated: 2026-12-22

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

### Admin order area (replaces the former public demo dashboard)

- `/admin` now shows orders only to an active `admin` in `public.staff_members`.
  The page asks for sign-in and shows "Access denied" to everyone else, but the
  real enforcement is server-side: row level security returns other customers'
  orders only to admins, and `public.mark_order_shipped()` re-checks the role.
- Admins can list orders, open one (items, contact and delivery details), and
  run one action: "Mark as shipped & notify customer". It requires a dispatch
  confirmation, accepts optional carrier, tracking number and https tracking
  link, and sends a localized (English/Arabic) shipped email once. If the email
  fails, the page says so and offers a retry that never repeats the status
  change, stock movement or email.
- No other admin actions (refunds, deletes, cancellations, catalog editing).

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
  `no-reply@resend.dev` (until 2026-12-16; now `no-reply@masteris.ly`, see
  "Domain, DNS and email (masteris.ly)"). The Resend API key is stored only in
  Supabase's SMTP settings; it is not in this project.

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

## P1b orders, inventory, email and admin shipping (2026-12-15)

Files:

- Migration `supabase/migrations/20261215200000_orders_inventory_email.sql`
  (applied to hosted on 2026-12-15 and recorded in the migration history).
  It adds:
  - `inventory_levels` (exact stock, staff-only) and the public
    `product_variants.stock_status` band;
  - `orders`, `order_items` (SKU/name/price snapshots), the append-only
    `stock_movements` ledger, and the `order_emails` outbox (one row per order
    and kind: `confirmation`, `shipped`);
  - `public.place_order(items, contact, idempotency_key)`: signed-in,
    email-verified customers only. It recalculates prices, checks minimums,
    reserves stock atomically (no overselling), is idempotent per key, and
    queues the confirmation to the account email;
  - `public.mark_order_shipped(...)`: admin only, idempotent; it moves stock
    from reserved to shipped and queues the shipped email;
  - `claim_order_email` / `complete_order_email`: `service_role` only.
- Tests: `supabase/tests/orders_checkout.test.sql` (93 pgTAP tests) and the
  updated `catalog_foundation.test.sql` (53). Both pass locally and against
  hosted in rolled-back runs.
- Edge Functions (deployed to hosted, `verify_jwt` on):
  - `send-order-confirmation` sends the confirmation for an order the caller
    can read;
  - `ship-order` is the admin "mark as shipped & notify" action.
  - Both share `supabase/functions/_shared/` (runtime-neutral logic that Vitest
    also tests).
- Frontend:
  - `src/features/store/supabaseCatalog.ts` loads the live catalog when
    Supabase is configured. Fixtures are used only in local development, and
    production shows an empty catalog rather than sample data.
  - `CheckoutPage` places real orders. It needs a signed-in, verified account,
    reuses one idempotency key per attempt, clears the cart only after commit,
    and offers email status and retry.
  - The account page lists "My orders" and supports `?redirect=/checkout`.
  - Services live in `src/features/orders/`.
- Live end-to-end test: `e2e/checkout.live.test.ts`. Run it explicitly with
  `npx vitest run --config e2e/vitest.config.ts` and the `E2E_*` variables. It
  is not part of `npm test`.

Hosted test data (2026-12-15):

- One test product, now archived and hidden: slug `test-only-do-not-purchase`,
  "TEST ONLY — DO NOT PURCHASE", SKU `TEST-ONLY-0001`, placeholder price
  1.000 LYD, 1 unit (reserved by the test order).
- One test account, `delivered+mis-checkout-test@resend.dev` (Resend's test
  inbox). It signed up through the real Auth API; its email was then marked
  verified in SQL because that inbox cannot be opened.
- One test order, `MIS-000003`, status `placed`. It is not paid and must not be
  shipped. Its confirmation email was delivered once to the
  test inbox on 2026-12-15; a retry returned `already_sent`.
  Numbers 1 and 2 were used up by rolled-back test runs, because sequences do
  not roll back.
- The live suite `e2e/checkout.live.test.ts` passed 8/8 against hosted. It
  covered browsing, sign-in, the order, idempotent retry, oversell refusal,
  snapshots, RLS, customers being denied the admin action, and email
  not_configured with no attempts used.

Resend (testing setup, 2026-12-15):

- The Edge Function secrets are set:
  - `RESEND_API_KEY`: a send-only key named
    "mis-order-emails-testing (Supabase Edge Functions)";
  - `ORDER_EMAIL_FROM`: `Master Industrial Supplies <onboarding@resend.dev>`.
- `onboarding@resend.dev` is Resend's sandbox sender. It delivers only to the
  Resend account owner and Resend test addresses (`delivered@resend.dev`),
  not to real customers.
- Before launch, verify a real domain in Resend and change `ORDER_EMAIL_FROM`
  to an address on it.

Setup still needed by the owner:

1. Resend for order emails. Add these in Supabase Dashboard → Edge Functions →
   Secrets:
   - `RESEND_API_KEY`
   - `ORDER_EMAIL_FROM`, a sender on a domain verified in Resend, e.g.
     `Master Industrial Supplies <orders@masteris.ly>`
   - optionally `ORDER_EMAIL_REPLY_TO`

   Until then the functions answer `not_configured`, send nothing, and keep
   the email job pending so it can be sent later. Auth SMTP currently uses
   Resend's sandbox `resend.dev` sender, which can deliver only to the Resend
   account owner and test addresses.
2. First admin (one-time, SQL editor, as the project owner):
   `insert into public.staff_members (user_id, role, granted_by) select id, 'admin', id from auth.users where email = '<owner email>' and email_confirmed_at is not null;`.
   Never put a user ID in the repository. To revoke an admin:
   `update public.staff_members set is_active = false, revoked_at = now() where user_id = ...`.

## P2 staff catalog management (applied to hosted on 2026-12-15)

Branch: `claude/youthful-hamilton-5bzk0r`, based on `main` at dd47b83.

Files:

- Migration `supabase/migrations/20261215230000_admin_catalog_management.sql` (forward-only;
  the applied migrations are unchanged). It adds:
  - `public.adjust_stock(variant, on_hand, low_stock_threshold, reason, expected_on_hand)`:
    active `admin`/`catalog_manager` only, `SECURITY DEFINER`. A reason (3–500 chars) is
    required; values must be whole numbers 0–1,000,000; on-hand can never go below reserved;
    a stale `expected_on_hand` is refused (`stock_changed`). Every real change writes an
    `adjustment` row (with the reason and the editor) to `stock_movements`; a no-op writes
    nothing. The ledger gained `threshold_before`/`threshold_after`, so threshold-only changes
    are logged too. Nobody has direct write grants on `inventory_levels` or `stock_movements`;
    the public stock band is still set only by the existing trigger.
  - Status lifecycle trigger: draft→active (publish; needs an active default variant, sets
    `published_at`), active→draft (unpublish), draft/active→archived, archived→draft.
    Anything else raises `invalid_status_transition`. A restrictive RLS policy makes staff
    inserts drafts only. There is still no DELETE grant on products, variants or brands.
  - `created_by`/`updated_by` are forced to `auth.uid()` for API writes (trigger).
  - `products_specs_shape` check: at most 50 `{label_en, value_en, label_ar?, value_ar?}`
    rows of non-empty strings ≤ 200 chars (the admin UI requires both languages).
  - `SECURITY INVOKER` helpers that keep the caller's RLS and grants:
    `set_default_variant`, `reorder_product_media`, `set_primary_product_media`.
  - Storage: private bucket `product-images` (5 MB limit, JPEG/PNG/WebP only) and policies on
    `storage.objects`. Anyone may read an object only while a `product_media` row they can see
    points at it, so anon sees images of public products only; staff read all. Only staff may
    upload, and only to `products/<existing product uuid>/<[a-z0-9_-] name>.(jpg|jpeg|png|webp)`,
    with no `..` and no sub-folders. There is no UPDATE policy, so objects can't be overwritten.
    Staff may delete an object only once no `product_media` row references it. A restrictive
    policy requires an image `product_media` row to point at an uploaded object.
  - Orders are untouched: catalog managers still cannot read orders, items or customer
    emails, or ship.
- Rollback: `supabase/rollback/20261215230000_admin_catalog_management.rollback.sql` (manual;
  refuses if images, image metadata or threshold-only ledger rows exist).
- Tests:
  - `supabase/tests/admin_catalog.test.sql`: 93 pgTAP tests covering anon, customer with forged
    metadata, revoked staff, catalog manager and admin; orders staying admin-only; stock
    ledger and invalid values; lifecycle; images and storage policies.
  - `catalog_foundation.test.sql`: the `SECURITY DEFINER` allow-list now includes
    `public.adjust_stock`.
  - Local results on PostgreSQL 17.12 with `supabase/local-test/supabase_stub.sql`, which
    mirrors the hosted Storage tables and the `protect_delete` trigger: 93/93, 53/53, 93/93.
    Apply → rollback → reapply is clean.
- Frontend:
  - `/admin` now loads the caller's staff role. Admins get the Orders and Catalog tabs;
    catalog managers get Catalog only and never load orders.
  - `src/features/admin/catalog/`:
    - `CatalogAdmin.tsx`: list with search and status/category filters; editor for EN/AR
      details, subcategory, brand (pick or create), bilingual specs, variants (SKU, 3-decimal
      LYD price, minimum order, unit, default, active), stock adjustment with a reason, images
      (upload, reorder, primary, delete with confirmation) and publish/unpublish/archive/restore.
    - `service.ts`: Supabase calls plus error mapping.
    - `validation.ts`: client checks and image-type sniffing.
  - Tests: `src/test/admin-catalog.test.tsx` (21).
- Image upload flow: the type, size and magic bytes are checked in the browser. The object is
  uploaded to a generated path, never the file name, then the metadata row is inserted; if
  that insert fails, the object is removed. Delete removes the metadata first, then the object.
- The storefront does not display product images yet. The bucket is private, so showing them
  needs signed URLs or authenticated downloads (the read policy already allows anon for
  public products).

Hosted pre-checks (read-only, 2026-12-15): migrations up to `20261215200000`; no buckets and
no storage policies; Storage tables are owned by `supabase_storage_admin`, and `postgres` can
insert buckets; direct storage DELETEs need `storage.allow_delete_query`; the one product's
specs satisfy the new check; the one `adjustment` ledger row has a note.

Hosted rollout (2026-12-15, approved by the owner):

- Dry run: the migration and each pgTAP suite ran in batches that always abort with a final
  RAISE, so nothing persisted. `admin_catalog` passed 93/93.
- Two existing suites have failures on hosted with or without this migration, so they are not
  regressions. They come from the recorded test data:
  - `catalog_foundation`: 51/53. Test 6 expects an empty catalog, and test 39 expects 2
    products where the archived TEST product makes 3.
  - `orders_checkout` aborts on a scalar subquery over all orders, because order MIS-000003
    exists. It passes 93/93 locally.
  - Making those suites independent of hosted data is a follow-up.
- Follow-up done (2026-12-15, tests only, no migration changed): the affected assertions are
  now scoped to each suite's own fixture IDs. `catalog_foundation` test 6 counts only catalog
  and staff rows at least as old as the category seed (anything a migration seeded), and
  test 39 counts the two fixture products. In `orders_checkout`, the owner and admin queries
  and the direct-write checks on `orders`, `order_items`, `order_emails`, `stock_movements` and
  `inventory_levels` now filter on the suite's orders or variants. Verified locally on
  PostgreSQL 17.12 with the stub, both on an empty database and with a local stand-in for the
  hosted TEST data (archived product + variant, one admin, 2 ledger rows, order MIS-000003):
  `admin_catalog` 93/93, `catalog_foundation` 53/53, `orders_checkout` 93/93 in both cases.
  Re-run against hosted the same day, with the owner's approval, through the Management API
  query endpoint: each suite was one batch whose TAP output was collected in a temp table and
  returned by a final RAISE, so every batch aborted. Hosted results: `admin_catalog` 93/93,
  `catalog_foundation` 53/53, `orders_checkout` 93/93. A read-only snapshot before and after
  matched on every row count, on MIS-000003 (still `placed`, 1.000 LYD, same `updated_at`), its
  sent confirmation, the TEST inventory (1/1) and the installed extensions (pgTAP not left
  installed). Only `order_number_seq` moved (7 -> 11), because sequences do not roll back.
- Applied in one committed transaction. `schema_migrations` records version `20261215230000`,
  name `admin_catalog_management`.
- Verified after applying:
  - the bucket is private, 5 MB, JPEG/PNG/WebP;
  - the 4 storage policies exist;
  - `SECURITY DEFINER` functions are exactly `sync_variant_stock_status`, `place_order`,
    `mark_order_shipped` and `adjust_stock`;
  - anon can execute 0 app functions; nobody can write inventory or the ledger directly;
    there are no DELETE grants on products, variants or brands;
  - row counts are unchanged and pgTAP was not left installed;
  - `admin_catalog` 93/93 and `catalog_foundation` 51/53 (same two) against the live schema.
- The test suites advanced `order_number_seq`, so some order numbers were skipped.

Still open:

- No live UI check yet. Use the admin account, or create a TEST ONLY catalog-manager
  account (ask the owner first).
- The storefront does not display images yet; that needs signed URLs.

## P1c pay on delivery, delivery, and satisfaction survey (2026-12-15)

Order lifecycle, end to end:

1. **Customer places the order** (`/checkout`). Cash on delivery is the only
   payment method. It is shown as a fixed choice, sent as
   `payment_method: "cash_on_delivery"`, and validated by `place_order`; any
   other value is rejected. The review and confirmation screens show the amount
   to pay on delivery, which is the server-confirmed total. A notice appears if
   it differs from the cart. Placing is blocked if the cart changed (for example
   in another tab) after the review screen opened.
   → **Order confirmation email**, which states the amount due in cash.
2. **Admin marks it shipped** (`/admin`, `ship-order`).
   → **Shipping notice**, which repeats the amount due.
3. **Admin marks it delivered and paid** (`/admin`, "Mark as delivered &
   payment collected"). Two confirmations are required: the order was handed
   over, and the full amount was collected in cash. The `deliver-order` Edge
   Function calls `public.mark_order_delivered(order_id, true, true)`, which:
   - re-checks the admin role in the database;
   - requires the order to be shipped;
   - sets `status = delivered`, `payment_status = paid`, `paid_at`, and
     `amount_collected_lyd = total_lyd`;
   - creates the survey token;
   - queues two emails.

   A retry is safe: it changes nothing twice.
   → **Delivery receipt email**, sent immediately ("payment received").
4. **Satisfaction survey email** ("enquête"), sent `survey_delay` after delivery
   (2 days, in `app_private.order_settings`). It links to
   `${PUBLIC_SITE_URL}/survey?token=<64 hex>`. The `/survey` page needs no
   sign-in. It shows only the order number, takes a 1–5 rating and an optional
   comment (≤ 2000 characters), and accepts one answer per order. Customers can
   read their own survey row, and admins all of them. The token is readable only
   by `service_role` (the email sender), never through the customer API.

Scheduled sending:
- pg_cron job `mis-dispatch-order-emails` runs every 10 minutes and calls
  `app_private.dispatch_order_emails()`.
- That function uses pg_net to POST to the `dispatch-order-emails` Edge
  Function. The function is deployed with `verify_jwt = false` and authorized
  by the `x-dispatch-secret` header, compared in constant time.
- The function sends every due job from `claim_due_order_emails()`: surveys
  whose delay has passed, and retries of failed emails (fewer than 8 attempts).
- A job is never claimable before its `send_after` (the claim answers
  `not_due`).

Secrets and configuration (values never in the repository or chat):
- Edge Function secret `DISPATCH_SECRET`. The same value is in Vault as
  `mis_dispatch_secret`.
- Vault `mis_functions_url` is
  `https://qjheeyqrabmqpbhtovft.supabase.co/functions/v1`.
- **`PUBLIC_SITE_URL` (Edge Function secret) is not set yet.** Survey links
  default to `https://masteris.ly`. Set it to the real public site URL before
  the first survey is due.

Files:
- Migrations: `supabase/migrations/20261216090000_order_delivery_payment_survey.sql`
  and `supabase/migrations/20261216090100_order_email_dispatch_schedule.sql`.
- Tests: `supabase/tests/order_delivery_survey.test.sql` (45 assertions).
- Functions: `supabase/functions/deliver-order` and
  `supabase/functions/dispatch-order-emails`.
- Pages: `src/features/survey/SurveyPage.tsx` and `src/routes/survey.tsx`.

Hosted rollout (2026-12-15, after the Supabase maintenance window):
- Both migrations were applied in one transaction, after checking that the
  history matched exactly. They were recorded in
  `supabase_migrations.schema_migrations`.
- The pg_net and pg_cron extensions were enabled.
- Deployed `send-order-confirmation` v5, `ship-order` v5, `deliver-order` v1
  and `dispatch-order-emails` v1.
- Smoke tests:
  - the dispatcher answers 401 without the secret or with a wrong one;
  - the scheduled database call reached it and got 200 (`due: 0`);
  - anon `get_order_survey` with an unknown token answers `not_found`;
  - anon cannot read `order_surveys`.
- pgTAP on hosted (rolled back):
  - `order_delivery_survey` 45/45;
  - the fixture-scoped `orders_checkout` 93/93 and `admin_catalog` 93/93 from
    branch `claude/optimistic-pasteur-x12271`.
- End-to-end test on hosted (2026-12-15, approved by the owner), using test
  order MIS-000003:
  - The test customer was made a temporary admin and revoked afterwards
    (`staff_members.is_active = false`).
  - Through `/admin` in a browser: shipped, then delivered with payment
    collected (1.000 LYD). The shipping notice and delivery receipt were sent.
  - The survey `send_after` was moved to now, then the scheduled dispatcher
    sent the survey email (Resend `last_event: delivered`).
  - The link from that email opened `/survey`; a rating of 5 was submitted.
    Reopening it showed "already answered".
  - MIS-000003 is now `delivered` / `paid`. All of its records are TEST data.

Merge note: branch `claude/optimistic-pasteur-x12271` (admin catalog management)
was merged with this work. `catalog_foundation` tests 50 and 51 now list the
functions of both, and `AdminPage.tsx` combines the catalog and order areas.

## P1d cancel order and failed delivery (2026-12-15)

Admin actions on `/admin` → order. Both are enforced in the database (admin role, order state) and
are safe to retry.

- **Record failed delivery attempt** (shipped orders). Calls `record-failed-delivery` →
  `public.record_failed_delivery(order_id, expected_attempts, note)`.
  - Counts the attempt and stores an optional staff note.
  - The order stays `shipped`, so it can be delivered later or cancelled.
  - After the first failure the customer is emailed ("we couldn't deliver; our team will contact
    you on <phone> to arrange a new delivery", with the amount due). Later attempts are logged
    only.
  - `expected_attempts` makes a retried click harmless.
- **Cancel order** (placed or shipped, never delivered). Calls `cancel-order` →
  `public.cancel_order(order_id, reason, confirmed, restock, note)`.
  - Reasons: `customer_request`, `delivery_failed`, `out_of_stock`, or `other` (a note is
    required).
  - A placed order releases its stock reservation (a `release` movement).
  - For a shipped order the admin must answer whether the goods came back. Yes puts them back on
    hand (a `return` movement); no leaves stock reduced (lost or damaged).
  - Unsent emails of the order are stopped, and the customer gets a cancellation email (en/ar)
    with a customer-friendly reason and "no payment has been taken".
  - Ship and deliver refuse cancelled orders (`order_cancelled`). A delivered order cannot be
    cancelled.
- **Staff notes** are stored in `public.order_events`, readable by admins only. Customers can read
  their own order rows, so notes are not stored there. Customers see the status `Cancelled` and
  the reason.

Files:
- Migration: `supabase/migrations/20261216120000_order_cancel_failed_delivery.sql`.
- Tests: `supabase/tests/order_cancel.test.sql` (53 assertions).
- Functions: `supabase/functions/cancel-order` and `supabase/functions/record-failed-delivery`.

Hosted rollout (2026-12-15):
- The migration was applied in one transaction after the history guard, and recorded.
- All six order functions were (re)deployed. The new ones answer 401 without auth.
- pgTAP on hosted, rolled back: 337/337 across all five suites. `order_delivery_survey` was
  scoped to its own fixture order so it passes beside the hosted test survey.
- The actions have not yet been clicked through on hosted: no open (placed or shipped) order
  exists there.

## P3 brands on the storefront (2026-12-15, branch `claude/brands-storefront`)

Owner decisions (2026-12-15):
- Henkel is a parent brand; LOCTITE, BONDERITE and TEROSON are separate brands linked to it.
  No other Henkel brands for now.
- Confirmed readings: "TEROSAN" = TEROSON, "BESSE" = BESSEY, Bosch = Bosch Professional,
  MICROTECH = MICROTECH precision measuring instruments.
- Intersystem is left out for now (company not identified); staff can add it from `/admin`.
- KNIPEX VDE gets no separate feature: VDE products are simply KNIPEX products.

Files:
- Migration `supabase/migrations/20261216150000_brands_storefront.sql` (forward-only):
  - `brands` gains `parent_id` (one level only: a sub-brand cannot be a parent and a brand with
    sub-brands cannot get a parent; enforced by the `SECURITY INVOKER` trigger
    `app_private.check_brand_parent`, errors `brand_parent_too_deep`, `brand_has_sub_brands`,
    `brand_parent_not_found`), `logo_path`, `website_url` (https only), `sort_order` (0–9999),
    and length checks on name (100), name_ar (100) and slug (80). Staff get UPDATE on the new
    columns; the audit trigger now also fires for them. Still no DELETE grant.
  - Storage: PUBLIC bucket `brand-logos` (1 MB, PNG/WebP/SVG). Logos are served by public URL.
    Staff only may upload, only to `brands/<existing brand uuid>/<[a-z0-9_-] name>.(png|webp|svg)`;
    no overwrite (no UPDATE policy); delete only once no brand points at the object; listing is
    staff only. Restrictive policies require `logo_path` to point at an uploaded object.
  - No `SECURITY DEFINER` function; anon can execute nothing new.
- Seed `supabase/migrations/20261216150100_brands_seed.sql`: Henkel (10), LOCTITE (11),
  BONDERITE (12), TEROSON (13), KNIPEX (20), Wera (30), SHOWA (40), HAZET (50),
  Bosch Professional (60), MICROTECH (70), BESSEY (80), with Arabic names. No logos and no
  websites. Re-running is a no-op; a slug that exists with different values raises.
- Rollback: `supabase/rollback/20261216150000_brands_storefront.rollback.sql` (manual; refuses if
  logos, websites, staff-made parent links or products using a seeded brand exist).
- Tests: `supabase/tests/brands.test.sql` (53 pgTAP). `catalog_foundation` test 6 now ignores the
  reviewed brand seed. Local results on PostgreSQL 16.15 with the stub: admin_catalog 93/93,
  brands 53/53, catalog_foundation 53/53, order_cancel 53/53, order_delivery_survey 45/45,
  orders_checkout 93/93; also when both new files are applied in one transaction; rollback then
  reapply is clean.
- Storefront: `/brands` page (logo tiles, sub-brands under their parent, trademark note); "Our
  brands" strip on the home page; "Our brands" in the footer; `/shop?brand=<slug>` filter
  with a brand banner (logo, parent link, sub-brands, website). A parent brand's page includes
  its sub-brands' products. The brand on product pages links to its products. Files:
  `src/features/store/brands.ts`, `BrandsPage.tsx`, `src/routes/brands.tsx`.
- Admin: `/admin` → Catalog → Brands (`src/features/admin/catalog/BrandsAdmin.tsx`): create and
  edit names, Arabic name, parent, display order and website; upload/replace/remove the logo;
  archive/restore. It lists the logos still missing. The client checks logo type by content and
  rejects SVGs with scripts, event handlers, embedded content or external links.
  Shared helpers moved to `src/features/admin/catalog/shared.ts` and `fields.tsx`.
- Vitest: `src/test/brands.test.tsx` (10) and brand cases in `src/test/admin-catalog.test.tsx`.

Hosted rollout (2026-12-15, approved by the owner):
- Pre-checks (read-only): history was the expected 9 versions ending at `20261216120000`;
  0 brands; only the `product-images` bucket.
- Dry run of both files in one transaction ending in a RAISE: 11 brands, 3 with a parent, bucket
  as designed, 9 brand policies; nothing persisted.
- Applied both files in one committed transaction behind a history guard, and recorded
  `20261216150000 brands_storefront` and `20261216150100 brands_seed` in
  `supabase_migrations.schema_migrations`.
- Verified: 11 brands (LOCTITE, BONDERITE, TEROSON under Henkel); public `brand-logos` bucket,
  1 MB, PNG/WebP/SVG; 9 brand policies; no new SECURITY DEFINER function; anon can still execute
  only the two survey functions; no DELETE grant on brands; other row counts unchanged.
- pgTAP on hosted in batches that always abort (TAP collected in a temp table, returned by a
  final RAISE): `brands` 53/53, `admin_catalog` 93/93, `catalog_foundation` 50/53. The 3 failures
  (tests 30, 31, 35) are pre-existing and unrelated to brands: they count all public products and
  variants, and the TEST product was re-published for preview testing (see "Vercel preview
  hosting"). A read-only snapshot before and after the runs matched exactly.

Logos: none are uploaded yet. The cloud environment cannot reach brand websites, so the owner
will provide the official files (SVG or transparent PNG from each brand's site or media kit)
for all 11 brands, to upload unaltered from `/admin` → Catalog → Brands.

## Search, product images and more TEST products (2026-12-15, branch `claude/brands-storefront`)

- Search (`src/features/store/search.ts`): text is normalized (case, Latin accents, Arabic
  diacritics and letter variants أ/إ/آ→ا, ة→ه, ى→ي, Arabic-Indic digits); every word must match
  somewhere in the name (EN/AR), SKU, brand, parent brand, department, subcategory or spec values,
  in any order; "50ml" finds "50 ml" and "mis0002" finds "MIS-0002". Without an explicit price
  sort, results are ranked (exact SKU, name starts with, name contains, word starts).
- Header search (`src/features/store/SearchBox.tsx`): still a plain GET form to `/search`; with
  JavaScript it suggests up to 5 products (photo or department icon, brand, SKU, price), matching
  brands and departments/subcategories, plus "See all results". WAI-ARIA combobox (arrow keys,
  Enter, Escape), clear button, empty searches are not submitted, and the box shows the current
  term on `/search`. The catalog is fetched once on first focus and searched in the browser.
- Product images on the storefront: the catalog query embeds `product_media` and signs the photo
  URLs of the private `product-images` bucket in one request (1 hour). Cards show the primary
  photo; the product page shows a gallery with thumbnails. Products without photos keep the
  department icon.
- Shared class names and department icons moved to `src/features/store/styles.ts` (re-exported
  from `ui.tsx`).
- Hosted TEST data added on 2026-12-15 (owner request), all `TEST ONLY` and public, each with an
  inventory row and an `adjustment` ledger row ("TEST ONLY: initial stock for preview testing"):
  `test-only-combination-pliers` (KNIPEX, TEST-ONLY-0002, 45.500, 20),
  `test-only-screwdriver-set` (Wera, TEST-ONLY-0003, 62.000, 4 → low stock),
  `test-only-nitrile-work-gloves` (SHOWA, TEST-ONLY-0004, 8.750, 100),
  `test-only-threadlocker` (LOCTITE, TEST-ONLY-0005, 38.250, 12). Archive them before launch.
  Their sample images ("TEST ONLY · SAMPLE IMAGE") must be uploaded by staff in `/admin`: the
  cloud session has no staff login and must not use the service-role key.
- Tests: `src/test/search.test.tsx` (10).

## Quote requests (2026-12-15, branch `claude/brands-storefront`)

Flow agreed with the owner: anyone (no account needed) sends a request from `/quote`; it appears
in `/admin` → Quotes; an admin reviews it, which emails the customer once that the request is
being handled and that the team will contact them soon; the team follows up by hand (phone or
email, notes kept in the request) and closes it with an outcome. No team email alert (admin list
only).

- Migration `supabase/migrations/20261216170000_quote_requests.sql` (forward-only):
  - `quote_requests` (reference `Q-000001`, contact details, requirements, optional cart snapshot
    `[{sku,name,quantity}]` ≤ 100 lines, locale, status `new → in_review → closed`, outcome
    `won | lost | no_response | spam`, admin-only `staff_note` ≤ 2000, idempotency key) and the
    `quote_emails` outbox (one "being handled" email per request).
  - `submit_quote_request(jsonb, uuid)`: anon + authenticated, SECURITY DEFINER; validates and
    normalizes input, links `customer_id` when signed in, rate limits (5 per email per 24 h,
    60 overall per 10 min), idempotent per key. Sends no email.
  - `review_quote_request(uuid)` (admin, SECURITY DEFINER): `new → in_review`, queues the email
    once; repeat calls change nothing. `close_quote_request(uuid, outcome, note)` (admin):
    closes from new/in_review, appends the closing note, stops an unsent email.
  - `claim_quote_email` / `complete_quote_email`: service_role only (same lease rules as orders).
  - RLS: only active admins read requests/emails and may update `staff_note`; catalog managers,
    customers and anon read nothing.
- Edge Function `supabase/functions/review-quote` (`verify_jwt` on): calls `review_quote_request`
  as the caller, then sends the email with Resend through `_shared/quote-email.ts` (EN/AR,
  escaped, Idempotency-Key `quote-in-review/<id>`). 200 when sent, 207 when reviewed but the email
  was not sent (the admin screen offers "Retry the email").
- Frontend: `src/features/quotes/` (`QuotePage.tsx` form with spam trap, cart items checkbox and
  pre-fill for signed-in customers; `QuotesAdmin.tsx` list/filters/detail with review, notes,
  close; `service.ts`). `/admin` shows a Quotes tab (with the count of new requests) to admins.
- Tests: `supabase/tests/quote_requests.test.sql` (56 pgTAP); the allowlists in
  `catalog_foundation.test.sql` now include the three quote functions. Vitest:
  `src/test/quote-email.test.ts`, `src/test/admin-quotes.test.tsx`, quote cases in
  `src/test/support-pages.test.tsx`.
- Rollback: `supabase/rollback/20261216170000_quote_requests.rollback.sql` (refuses if any
  request exists).
- Hosted rollout (2026-12-15, approved by the owner): history guard (11 versions ending at
  `20261216150100`), dry run ending in a RAISE (2 tables, 5 functions, 3 policies; nothing
  persisted), then applied in one transaction and recorded as `20261216170000 quote_requests`.
  Verified: RLS on both tables, anon has no table grants, anon can execute only the two survey
  functions and `submit_quote_request`, only service_role can claim quote emails. pgTAP on hosted
  (always aborted): `quote_requests` 56/56; `catalog_foundation` 48/53, where tests 30, 31, 35, 48
  and 49 count all public products and fail because of the TEST products (none involve quotes;
  the allowlist tests 50 and 51 pass). The aborted runs advanced `quote_number_seq`, so the
  first real reference will not be Q-000001. Edge Function `review-quote` v1 deployed
  (`verify_jwt` on; 401 without a token).
- Emails use the same Resend secrets as orders (`RESEND_API_KEY`, `ORDER_EMAIL_FROM`, optional
  `ORDER_EMAIL_REPLY_TO`). While the sender is Resend's sandbox, emails reach only the Resend
  account owner and Resend test addresses.

## Catalog import tools (2026-12-16, branch `claude/catalog-import-tools`)

Reusable code from the BESSEY demo, without its data:

- Placeholder prices: a price ≤ 0.100 LYD means "Price on request" (`isPriceOnRequest` in
  `src/features/store/catalog.ts`). Cards and product pages show a Quote button (adds the product
  to the quotation cart) instead of the price; such products cannot be added to the cart.
  The database does not enforce this: `place_order` would accept a 0.100 price if stock were
  added, so set real prices before adding stock.
- Product pages list every public reference (variant SKU); search matches any reference. The
  storefront catalog query reads up to 2000 products.
- Admin: Catalog → "Upload photos by reference" (`BulkImages.tsx`, `matchImageFile`): files are
  matched to products by URL ending or SKU (`TG-2K.jpg` → `…-tg-2k`; a `-2`/`_2` suffix adds an
  extra photo), previewed, products that already have photos are skipped, uploads go one by one
  through the normal image upload.

BESSEY demo (not official): 241 BESSEY products with 870 references were imported to hosted on
2026-12-15 to show the owner's boss how products are added (branch `claude/bessey-import`, never
merged; converter scripts in `data/imports/bessey/` on that branch). They were **deleted from
hosted on 2026-12-16** at the owner's request (products, variants, inventory rows and photo
records, in one guarded transaction after a rolled-back dry run; no orders, quotes or stock
history referenced them; the BESSEY brand was kept). The 240 photo files (46 MB) are still in
the `product-images` bucket, unreferenced and not readable by visitors: delete the `products`
folder from Supabase Dashboard → Storage → product-images (it held only BESSEY photos).

## Store reviews (2026-12-17, branch `claude/customer-reviews`)

Owner's choices: reviews of the shop overall (not per product); only signed-in customers with
at least one **delivered** order may review; every review is hidden until an admin publishes it;
the section is on the home page; a rare pop-up invites delivered customers who have not reviewed.

- **Database** (`supabase/migrations/20261217090000_store_reviews.sql`, applied to hosted on
  2026-12-17 with the owner's approval, see "Hosted rollout" below):
  - enum `public.review_status` (`pending`, `approved`, `hidden`);
  - table `public.store_reviews`: one row per customer (`customer_id` unique, cascade on user
    delete), `rating` 1-5, `comment` 10-1000 chars, optional `display_name` / `company` / `city`
    (what the customer chooses to show), `locale`, `status`, `submitted_at`, `moderated_at/by`.
    RLS on; only `authenticated` has a SELECT grant and the only policy is active admins. No
    INSERT/UPDATE/DELETE grants: writes go through the functions below.
  - `list_store_reviews(p_limit)` (anon + authenticated, SECURITY DEFINER): approved reviews
    only (max 24), with count and average; never returns `customer_id`.
  - `my_store_review()` (authenticated): eligibility (a delivered order), the caller's review and
    pre-fill values from their latest delivered order.
  - `submit_store_review(p_review jsonb)` (authenticated): requires a delivered order
    (`not_eligible`), validates/trims input (`invalid_review` + field in `detail`), creates or
    replaces the caller's review and always sets it back to `pending`.
  - `moderate_store_review(p_review_id, p_status)` (authenticated, re-checks the admin role).
  - Rollback: `supabase/rollback/20261217090000_store_reviews.rollback.sql` (refuses if any
    review exists).
- **Tests:** `supabase/tests/store_reviews.test.sql` (41 pgTAP); `catalog_foundation` allowlists
  (tests 50, 51) now include the four review functions. Local PostgreSQL 16.15 with the stub: all
  8 suites pass (store_reviews 41/41, catalog_foundation 53/53, others unchanged); rollback and
  re-apply are clean. Vitest: `src/test/reviews.test.tsx` (20).
- **Frontend** (`src/features/reviews/`):
  - `ReviewsSection.tsx`: home page block "What our customers say" (average, up to 6 approved
    reviews, "Leave a review" button opening the form in a dialog). Anchor `/#reviews`.
  - `ReviewForm.tsx`: sign-in link for visitors, a note for customers without a delivered order,
    otherwise stars + comment + optional name/company/city (pre-filled, can be cleared; with none
    the review shows as "Verified customer"). Editing an existing review re-submits it for approval.
  - `ReviewPrompt.tsx` + `prompt.ts`: the pop-up, mounted in `src/routes/__root.tsx`. Shown only
    to signed-in customers with a delivered order and no review, only on browsing pages (`/`,
    `/shop`, `/search`, `/brands`, `/about`, `/services`, `/product/*`; never checkout, cart,
    account, quote, contact, survey or admin), after 20 s on the page and never while the visitor
    is typing. At most once per 30 days and twice in total; "Don't ask again" or submitting a
    review stops it. The cap is stored per user in the browser (`localStorage`,
    `mis.reviewPrompt.<userId>`), so another device can show it again (still max twice there);
    the server-side "already reviewed" check applies everywhere.
  - `ReviewsAdmin.tsx`: `/admin` → **Reviews** tab (admins only): filter Waiting / Published /
    Hidden / All; Publish or Hide.
  - The satisfaction survey's thank-you screen now links to `/#reviews` ("Share a public review").
- Hosted rollout (2026-12-17, approved by the owner), through the Management API query endpoint:
  - History guard: 12 versions ending at `20261216170000`; no `store_reviews` or `review_status`.
  - Dry runs (migration + suite in one batch, TAP lines captured in a temp table and returned by a
    final RAISE, so nothing persisted): `store_reviews` 41/41; `catalog_foundation` 48/53 with
    the same 5 known TEST-data failures (30, 31, 35, 48, 49); allowlist tests 50/51 pass.
  - Applied in one transaction (with the history guard) and recorded as
    `20261217090000 store_reviews`.
  - Verified: RLS on, one policy (`store_reviews_admin_read`), anon has no table grants,
    authenticated only SELECT; anon can execute exactly `get_order_survey`,
    `list_store_reviews`, `submit_order_survey`, `submit_quote_request`; anon
    `list_store_reviews()` returns `{count: 0, average: null, reviews: []}` and a direct anon
    read is refused; 0 rows; pgTAP not left installed. The dry runs advanced `order_number_seq`
    (sequences do not roll back), so some order numbers are skipped.
- Not done: no email when a review arrives (admins check the tab); no per-product reviews.

## Filters without reload; language cookie (2026-12-17, branch `claude/filters-language`)

- **Shop/search filters** (`CatalogPage.tsx`, `routes/shop.tsx`, `routes/search.tsx`): the filter
  form now calls `onApply`, which updates the URL with the router (`navigate({ search })`)
  instead of a full page load. The URL still holds every filter, so links, refresh and the back
  button work. The current products stay visible (dimmed) while the new list loads
  (`placeholderData: keepPreviousData`); the page number resets on every filter change. Without
  `onApply` (tests) the form still submits normally.
- **Language / hydration fix**: the language was read from localStorage during the first
  browser render, while the server always rendered English, causing a hydration mismatch.
  Now the choice is stored in a cookie `mis-lang` (1 year, `SameSite=Lax`, plus the
  localStorage copy). The root route loader reads it with `getPreferredLang()`
  (`createIsomorphicFn`: `getCookie` on the server, `document.cookie` in the browser) and
  passes it to `StoreProvider initialLang` and `<html lang dir>`, so the server renders the
  right language. Visitors with only the old localStorage value are switched once after
  hydration.
- **Signed-in customers**: `LanguageAccountSync` saves the choice in Supabase user metadata
  `preferred_lang` and applies it on sign-in, so it follows them across devices. No database
  change.
- Privacy page text updated (cookie + account). Tests: `src/test/filters-language.test.tsx`
  (11); `src/test/setup.ts` clears the language cookie between tests.

## Private live site on masteris.ly (2026-12-17, approved by the owner)

- Vercel Deployment Protection → Vercel Authentication scope changed from "Standard"
  (`all_except_custom_domains`) to **All Deployments** (`all`). Every URL, including
  `masteris.ly` and `www.masteris.ly`, now asks for a Vercel login; only team members and people
  granted access can view. Changed before the first production build, so the domain was never public.
- Env vars `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` now target Preview **and Production**.
- The Ignored Build Step was **removed** (`commandForIgnoringBuildStep = null`): every push to
  `main` now builds and publishes production (still behind the login).
- First production deployment: `dpl_45ffBCcMuJQoFcFuSiTerTKtFoH6` from main `5a300dc`, READY,
  aliased to `masteris.ly`, `www.masteris.ly`, `master-industrial-supplies.vercel.app`.
- Supabase Auth already had Site URL `https://masteris.ly` and the `/account` redirect URLs; no change.
- Inviting viewers: they need a (free) Vercel account, open masteris.ly, "Request access", and the
  owner approves in Vercel. Hobby plan limits: 1 external user per account and 1 shareable link.
  More viewers need Vercel Pro (also needed before a commercial launch).
- To open the site to the public at launch: set the protection back to Standard
  (`all_except_custom_domains`) in Vercel → Project → Settings → Deployment Protection.
- Orders placed on masteris.ly are real orders in the production database (real emails).

## Vercel preview hosting (2026-12-15)

- Vercel project `master-industrial-supplies` (team `itouday`, Hobby), Root Directory
  `master-industrial-supplies`, linked to GitHub `ITOuday/mis`.
- The former "Ignored Build Step" (skip production builds) was removed on 2026-12-17; see
  "Private live site on masteris.ly".
- Env vars (Preview only): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (public key).
- Previews use Vercel Authentication (visitors must be signed in to Vercel on the team).
- Supabase Auth redirect allow list includes `/account` and `/account?mode=update-password`
  for the preview hosts in use. Per-deployment URLs change on every deploy; the stable
  per-branch alias is `master-industrial-supplies-git-<branch>-itouday.vercel.app`.
- The previews talk to the PRODUCTION Supabase project. The archived test product
  (`test-only-do-not-purchase`, 1 LYD) was re-published with stock 1 for preview testing:
  archive it (or set stock to 0) before launch.

## Domain, DNS and email (masteris.ly) (2026-12-16)

- **Registrar:** reg.ly (Libya). reg.ly has no DNS record editor, only nameservers. The
  nameservers were changed to `ns1.vercel-dns.com` / `ns2.vercel-dns.com`, so **all DNS
  records are managed in Vercel** (team `itouday` → Domains → masteris.ly → DNS Records).
  The owner enabled Vercel DNS for the domain in the dashboard (the API refused records
  until then). Advice given: turn on Registrar Lock at reg.ly; leave DNSSEC off.
- **Vercel project domains:** `masteris.ly` (main) and `www.masteris.ly` (308 redirect to
  masteris.ly) on project `master-industrial-supplies`. Production builds are still skipped
  by the Ignored Build Step, so the domain shows a Vercel "not found" page until launch.
  SSL certificates are issued and renewed automatically by Vercel. The team is on the
  **Hobby** plan (non-commercial): upgrade to Pro before launch.
- **Mailboxes: Zoho Mail Lite** (2 users, 10 GB each, about $12/user/year, renews 2027-12-16).
  - `it@masteris.ly`: Zoho super admin (keep private). Free aliases on it: `info@`,
    `sales@`, `orders@`.
  - `contact@masteris.ly`: its own user (role Membre), so it can be given to staff. It is
    the reply-to of the website's order emails (`ORDER_EMAIL_REPLY_TO`).
  - To give staff an address: add a user licence, remove the alias from `it@` in the admin
    console (Utilisateurs → user → Alias d'e-mail), then create the user right away.
  Outlook/IMAP needs "Accès IMAP" enabled in Zoho settings
  (paid plan servers: `imappro.zoho.com:993` SSL, `smtppro.zoho.com:465` SSL or 587 TLS;
  username is the full address).
- **Website email: Resend**, domain `masteris.ly` (region eu-west-1), status **verified**.
  Return-path/bounce subdomain is `send.masteris.ly`, so it does not clash with Zoho's MX.
- **Supabase (production) changes, approved by the owner:**
  - Edge Function secrets: `ORDER_EMAIL_FROM` = `Master Industrial Supplies <orders@masteris.ly>`,
    `ORDER_EMAIL_REPLY_TO` = `contact@masteris.ly`, `PUBLIC_SITE_URL` = `https://masteris.ly`.
  - Auth SMTP sender: `no-reply@masteris.ly`, name "Master Industrial Supplies" (host,
    port, user and key unchanged).
  - Test send from `orders@masteris.ly` to `delivered@resend.dev` was **delivered**.
- **DNS records in Vercel** (besides Vercel's automatic CAA/ALIAS records):

  | Name | Type | Value | Purpose |
  |---|---|---|---|
  | `@` | MX 10 / 20 / 50 | `mx.zoho.com` / `mx2.zoho.com` / `mx3.zoho.com` | Zoho incoming mail |
  | `@` | TXT | `v=spf1 include:zohomail.com ~all` | Zoho SPF |
  | `@` | TXT | `zoho-verification=zb23820419.zmverify.zoho.com` | Zoho ownership |
  | `zmail._domainkey` | TXT | `v=DKIM1; k=rsa; p=...` (Zoho key) | Zoho DKIM |
  | `resend._domainkey` | TXT | `p=...` (Resend key) | Resend DKIM |
  | `send` | MX 10 | `feedback-smtp.eu-west-1.amazonses.com` | Resend bounces |
  | `send` | TXT | `v=spf1 include:amazonses.com ~all` | Resend SPF |
  | `rsend` | CNAME | `send.forge.rmta.net` | Resend |
  | `_dmarc` | TXT | `v=DMARC1; p=none; rua=mailto:it@masteris.ly` | DMARC, monitor only |

- Do not add a second SPF TXT record on `@`; if another sender is added later, merge it
  into the existing one.
- **Launch checklist (not done):** owner's go-ahead; real catalog imported and TEST
  products archived; Vercel Pro; consider Supabase Pro; Production env vars; remove the
  Ignored Build Step; first production deploy; test signup, password reset and an order
  email on https://masteris.ly. Later, DMARC can move from `p=none` to `p=quarantine`.

## Work on 2026-12-18 — summary

Everything below was done on 2026-12-18 and is live on `main` (masteris.ly, still private behind
Vercel Authentication). Details are in the sections that follow.

| PR | What | Production changes (all approved by the owner) |
|---|---|---|
| #16 | Customer contacts (CRM) + win-back email | migration `20261218090000`; Edge Functions `dispatch-marketing-emails`, `marketing-unsubscribe`; cron `mis-dispatch-marketing-emails` |
| #17 | Reports tab (basic BI) + anonymous search log | migration `20261219090000` |
| #18 | Vercel Web Analytics | Web Analytics enabled on the Vercel project |
| #19 | Monthly report email | migration `20261220090000`; Edge Function `dispatch-report-emails`; cron `mis-dispatch-report-emails`; report settings ON with one recipient (the owner's IT address) |
| #20 | Branded email design with the MIS logo | the 9 email-sending Edge Functions re-deployed |

Migration version numbers are sequence labels; all three were applied on 2026-12-18. Each
followed the usual rollout: history guard, dry run ending in a RAISE (pgTAP captured), apply in
one transaction, record in `supabase_migrations.schema_migrations`, verify.

Owner decisions taken today:
- **Contacts:** one contact per person from accounts, orders and quote requests; guests who only
  asked for a quote are listed but never get the win-back email.
- **Win-back email:** after 90 days without an order, at most once every 6 months, never with an
  open order; no discount; **opt-out** consent (box ticked by default at sign-up and checkout,
  editable in the account page, one-click unsubscribe). The campaign is **OFF** and should stay
  off until masteris.ly is public (the `/unsubscribe` page is behind the Vercel login).
- **Reports:** sales, products & stock, customers & quotes, website searches. No weekly email.
- **Visitor statistics:** Vercel Web Analytics (cookie-free), viewed in the Vercel dashboard.
- **Cookies:** keep essential cookies only (language cookie; cart and sign-in are in browser
  storage); no tracking or advertising cookies, so no consent banner. Revisit only if paid ads
  (Meta/Google) are started, together with a consent banner and a privacy page update.
- **Monthly report email:** on the 1st of each month after 08:00 Libya time to the owner's IT
  address (stored in the database settings, editable in /admin → Reports).
- **Email design:** shared branded layout with the logo on a white header. A transparent logo was
  tried and **declined** (black lettering becomes hard to read in phone dark mode).

Emails sent today (all delivered according to Resend):
- a test win-back email to the owner's account email (Gmail filed it outside the inbox at first;
  the owner found it with `in:anywhere from:orders@masteris.ly`; Resend DKIM/SPF verified);
- the November 2026 monthly report, sent on request;
- five `[SAMPLE]` emails in the new design (order confirmation, Arabic shipping notice, quote,
  win-back, monthly report) to the owner's IT address.

Tests at the end of the day: 11 pgTAP suites pass on local PostgreSQL 16 with the stub (new:
`customer_contacts_winback` 86, `reports` 39, `report_email` 30); Vitest 284/284; typecheck and
build pass. `npm run lint` still reports pre-existing problems in files not touched today
(e.g. `src/components/ui/`); every file changed today lints clean.

Before launch (related to today's work): make masteris.ly public, then switch the win-back
campaign on if wanted; upgrade Vercel to Pro (Web Analytics free-plan limit, commercial use);
consider moving DMARC from `p=none` to `p=quarantine` after some weeks of normal sending.

## Customer contacts and win-back email (2026-12-18, PR #16)

Owner's choices: one contact per person built from accounts, orders and quote requests (guests who
only asked for a quote are listed but never get the win-back email); win-back email after **90
days** without an order, at most **once every 6 months**; **opt-out** consent model (box ticked by
default at sign-up/checkout, editable in the account page, unsubscribe link in every marketing
email); no discount; campaign **starts switched off**.

- **Database** (`supabase/migrations/20261218090000_customer_contacts_winback.sql`):
  - `public.customer_contacts`: one row per lower-case email, linked to the account
    (`customer_id`, set null if the account is deleted). Name, phone, company, city, language,
    first source (`account | order | quote`), staff `notes` (≤ 4000) and `tags` (≤ 20 × 40 chars),
    `marketing_opt_out` (+ `_at`, `_source`: signup, account, checkout, unsubscribe_link, admin),
    a private 64-hex `unsubscribe_token`, `first_seen_at`, `last_activity_at`. Kept up to date by
    triggers: confirmed `auth.users` rows (name/company/`preferred_lang` fill blanks; email
    changes follow; the sign-up metadata `marketing_opt_in = false` records an opt-out; errors only
    raise a warning so sign-up never breaks), `orders` and `quote_requests` inserts (newest details
    win), `store_reviews` / `order_surveys` answers (activity only). Existing data is backfilled.
    Order counts, money collected, first/last order, quotes, review and survey ratings are computed
    live by `admin_list_contacts`, so they never go stale.
  - `public.marketing_emails`: outbox (`pending → sending → sent | failed | skipped` with
    `skip_reason`), ≤ 5 attempts.
  - `app_private.marketing_settings` (one row): `winback_enabled` (false), `winback_after`
    (90 days), `winback_repeat` (6 months), `daily_cap` (50).
  - Rules (`app_private.winback_candidates`): account + ≥ 1 delivered order + no order (any status)
    in 90 days + no placed/shipped order + not unsubscribed + not active staff + no win-back email
    in 6 months. `queue_winback_emails` (service_role) queues only while switched on, 09:00-17:59
    Africa/Tripoli, never on Friday, ≤ 50 per 24 h.
    `claim_marketing_email` re-checks everything at send time and marks the job `skipped`
    otherwise. Switching off, unsubscribing (any way) cancels unsent emails.
  - RLS on both tables (admins read only); no writes except through functions. Admin functions
    (re-check the role): `admin_list_contacts(search, filter, limit ≤ 5000, offset)`,
    `admin_update_contact(id, notes, tags)`, `admin_unsubscribe_contact(id)` (admins can record an
    opt-out but never re-subscribe), `admin_winback_overview()`, `admin_set_winback_enabled(bool)`.
    Customer: `my_marketing_preference()`, `set_my_marketing_preference(bool, 'account'|'checkout')`.
    Anyone with the email link: `unsubscribe_marketing(token)` (returns a masked email) and
    `resubscribe_marketing(token)` (undo). service_role only: `queue_winback_emails`,
    `claim_due_marketing_emails`, `claim_marketing_email`, `complete_marketing_email`.
  - pg_cron job `mis-dispatch-marketing-emails` (`17 * * * *`) → `app_private.dispatch_marketing_emails()`
    → POST `/dispatch-marketing-emails` with the same Vault secrets (`mis_functions_url`,
    `mis_dispatch_secret`) as the order dispatcher.
  - Rollback: `supabase/rollback/20261218090000_customer_contacts_winback.rollback.sql` (refuses if
    an email was sent or a contact has notes, tags or an opt-out).
- **Edge Functions** (both `verify_jwt = false`; no new secrets — they reuse `DISPATCH_SECRET`,
  `RESEND_API_KEY`, `ORDER_EMAIL_FROM`, `ORDER_EMAIL_REPLY_TO`, `PUBLIC_SITE_URL`):
  - `dispatch-marketing-emails`: secret-checked like the order dispatcher; queues then sends due
    jobs. Without Resend configured it queues nothing.
  - `marketing-unsubscribe`: POST `?token=` — the RFC 8058 one-click target of the
    `List-Unsubscribe` / `List-Unsubscribe-Post` headers (mail apps' "Unsubscribe" button).
  - Email (`_shared/marketing-email.ts`): EN/AR by the contact's language, escaped HTML,
    "It's been a while" + links to `/shop` and `/quote`, reply-to contact@, footer with the
    `/unsubscribe?token=` link; Idempotency-Key `marketing-winback/<id>`; never sent without a valid
    token. `createResendSender` now passes optional extra `headers`.
- **Frontend:** `/admin` → **Customers** tab (`src/features/customers/CustomersAdmin.tsx`):
  Contacts (search, filters All / Customers / Quote requests only / Accounts without order /
  Inactive (win-back ready) / Unsubscribed, 50 per page, detail with notes/tags and "Record
  unsubscribe request", **Export CSV** of the whole filtered list — UTF-8 BOM, formula cells
  neutralized) and **Win-back email** (rules, ON/OFF switch with confirmation, counters, last 100
  emails with skip reasons). `/unsubscribe?token=` (`UnsubscribePage.tsx`): unsubscribes on
  opening (no sign-in), shows a masked email in the contact's language, "Undo". Sign-up form
  checkbox (metadata `marketing_opt_in`), account page and checkout checkbox
  (`MarketingPreference.tsx`, saved on change). Privacy page: new "Customer records & news emails".
- **Tests:** pgTAP `supabase/tests/customer_contacts_winback.test.sql` (86); `catalog_foundation`
  allowlists (tests 50, 51) include the new functions. Vitest `src/test/marketing-email.test.ts`
  (15) and `src/test/customers.test.tsx` (13). Local PostgreSQL 16.15 with the stub: all 9 suites
  pass; rollback and backfill checked.
- **Important while the site is private:** the `/unsubscribe` page is behind Vercel
  Authentication, so customers could only unsubscribe with their mail app's button (the Edge
  Function) or by replying. Keep the campaign **off** until masteris.ly is public.
- **Hosted rollout (2026-12-18, approved by the owner)**, through the Management API:
  - History guard: 13 versions ending at `20261217090000`; no `customer_contacts`.
  - Dry runs (migration + suite in one batch, TAP lines in a temp table, final RAISE; nothing
    persisted): `customer_contacts_winback` 86/86 (the `auth.users` trigger works on hosted);
    `catalog_foundation` 48/53 with the same 5 known TEST-data failures (30, 31, 35, 48, 49); the
    allowlist tests 50/51 pass. The dry runs advanced the order and quote number sequences.
  - Applied in one transaction (with the guard) and recorded as
    `20261218090000 customer_contacts_winback`.
  - Verified: RLS on both tables with one admin read policy each; anon has no table rights;
    authenticated only SELECT (RLS: admins); anon can execute exactly `get_order_survey`,
    `list_store_reviews`, `resubscribe_marketing`, `submit_order_survey`, `submit_quote_request`,
    `unsubscribe_marketing`; queue/claim/complete only service_role; cron jobs
    `mis-dispatch-order-emails` and `mis-dispatch-marketing-emails` (`17 * * * *`); campaign OFF;
    backfill created 4 contacts (the TEST accounts; the one quote belongs to an account); 0
    marketing emails; pgTAP not left installed.
  - Edge Functions deployed (`verify_jwt = false`): `dispatch-marketing-emails` v1,
    `marketing-unsubscribe` v1. Smoke tests: dispatcher 401 without or with a wrong secret;
    unsubscribe 400 for a malformed token, 404 for an unknown one; one manual
    `app_private.dispatch_marketing_emails()` call got 200 `{queued: 0, due: 0}`.
  - Merged into `main` as PR #16 (production deploy succeeded). The campaign is OFF: no win-back
    email has been sent by the campaign. One test win-back email was sent by hand to the owner.

## Reports / basic BI (2026-12-18, PR #17)

Owner's choices: a **Reports** tab in /admin with sales, products & stock, customers & quotes and
website searches; no visitor analytics for now (site is private; Vercel Web Analytics can be added
at launch); no weekly summary email.

- **Database** (`supabase/migrations/20261219090000_reports.sql`):
  - `public.search_log` (id, normalized `query` 2-100 chars, `results`, `locale`, `searched_at`):
    anonymous on purpose (no user, IP or session). RLS on, admins read; no direct writes.
    `log_search(query, results, locale)` (anon + authenticated, SECURITY DEFINER) ignores text
    shorter than 2 characters and floods (> 300 searches site-wide in the last minute), and now
    and then deletes rows older than 400 days.
  - `admin_reports(p_from date, p_to date)` (authenticated, SECURITY DEFINER, re-checks admin;
    `invalid_period` if inverted or > 3 years): one JSON with `period` (+ the previous period of
    the same length), `sales` (orders, order value, cash collected by payment date, average,
    items, delivered, cancelled + reasons, failed deliveries, open orders now, per-day or (> 62
    days) per-month series, top 10 cities), `products` (top 10 by quantity and value, products
    sold vs active, up to 20 active products without a sale, low/out-of-stock alerts now),
    `customers` (buyers, new vs returning, new contacts by source, top 10 customers, quotes
    received/open/won/lost/no response/spam, average hours to review, waiting now, survey and
    review averages) and `searches` (total, distinct terms, no-result count, top 20 terms, top 20
    terms with no result). Cancelled orders never count as sales. Days are Africa/Tripoli.
  - Rollback: `supabase/rollback/20261219090000_reports.rollback.sql`.
- **Frontend:** `src/features/reports/` — `ReportsAdmin.tsx` (period buttons: last 7/30/90 days,
  this year, last year; summary cards with % change; order-value bar chart with hover numbers and
  a table view; tables) and `service.ts` (parsing, `presetRange`, `change`, `winRate`,
  `logSearch`). `/admin` shows a Reports tab to admins. `CatalogPage` logs each search (`q`) once
  with its result count; errors are ignored. Privacy page: new "Search statistics" section.
- **Tests:** pgTAP `supabase/tests/reports.test.sql` (39; fixtures dated March 2020 so real data
  never falls in the tested period); `catalog_foundation` allowlists include `admin_reports` and
  `log_search`. Vitest `src/test/reports.test.tsx` (9). Local: all 10 pgTAP suites pass; Vitest
  266/266; typecheck and build pass. Screens checked at 1280 px and 390 px (no sideways scroll).
- **Hosted rollout (2026-12-18, approved by the owner):** history guard (14 versions ending at
  `20261218090000`); dry runs with a final RAISE (nothing persisted): `reports` 39/39,
  `catalog_foundation` 48/53 with the same 5 known TEST-data failures and allowlists 50/51
  passing; applied in one transaction and recorded as `20261219090000 reports`. Verified: RLS on
  `search_log` with one admin read policy; anon/authenticated have no insert or (anon) select
  rights; anon can execute exactly `get_order_survey`, `list_store_reviews`, `log_search`,
  `resubscribe_marketing`, `submit_order_survey`, `submit_quote_request`,
  `unsubscribe_marketing`; anon cannot run `admin_reports`; 0 rows; pgTAP not left installed.
  Merged into `main` as PR #17 the same day.

## Vercel Web Analytics (2026-12-18, PR #18)

- `@vercel/analytics` (React `<Analytics />` in `src/routes/__root.tsx`, `mode` production only in
  production builds). Cookie-free, aggregated page views: pages, referrers, countries, device,
  browser and OS. Viewed in Vercel → project → Analytics (not in /admin).
- `src/lib/analytics.ts` `analyticsBeforeSend`: `/admin` pages are not counted; the private
  `token` parameter (survey and unsubscribe links) is removed before sending. Tests:
  `src/test/analytics.test.ts` (3).
- Privacy page: new "Visitor statistics" section (the old "no analytics" sentence was removed).
- Web Analytics was enabled on the Vercel project on 2026-12-18 with the owner's approval
  (`webAnalytics.enabledAt` set; Deployment Protection unchanged). While the site is behind
  Vercel Authentication, only signed-in viewers are counted. Free-plan event limits apply.

## Monthly report email (2026-12-18, PR #19)

Owner's request: a monthly report email to the owner (address saved in the database settings,
not in the code).

- **Database** (`supabase/migrations/20261220090000_monthly_report_email.sql`):
  - `app_private.build_report(from, to)`: the report document, moved out of `admin_reports` (which
    now only checks the admin role and calls it), so the email and the Reports tab match.
  - `app_private.report_settings` (one row): `monthly_enabled` (default false), `recipients`
    (≤ 5). `public.report_emails` outbox (`period_start` = first day of the month; one automatic
    row per month via a partial unique index; `manual` rows from "send now"; ≤ 5 attempts).
  - `queue_monthly_report(p_now)` (service_role): last month's report, from the 1st at 08:00
    Africa/Tripoli until the 7th. `claim_due_report_emails`, `claim_report_email` (returns the
    recipients and `build_report` of that month), `complete_report_email` (service_role).
  - Admin (re-check the role): `admin_report_email_settings()`, `admin_set_report_email(enabled,
    recipients[])` (trimmed, lower-cased, de-duplicated, ≤ 5; `recipients_required` to switch on),
    `admin_send_report_now()` (last month, ≤ 3 per hour).
  - pg_cron `mis-dispatch-report-emails` (`41 * * * *`) → `app_private.dispatch_report_emails()`
    → `/dispatch-report-emails` (same Vault secrets as the other dispatchers).
  - Rollback: `supabase/rollback/20261220090000_monthly_report_email.rollback.sql`.
- **Edge Function** `dispatch-report-emails` (`verify_jwt = false`, `DISPATCH_SECRET`):
  `_shared/report-handler.ts` + `_shared/report-email.ts` (English, escaped; sales with
  month-on-month change, best sellers, stock alerts, customers and quotes, searches that found
  nothing, link to /admin; customer emails are not included). `createResendSender` now accepts
  several recipients.
- **Frontend:** /admin → Reports → "Monthly report email" panel (`ReportEmailPanel.tsx`): switch,
  addresses, "Send last month's report now", last 12 report emails.
- **Tests:** pgTAP `report_email.test.sql` (30); allowlists updated. Vitest
  `src/test/report-email.test.tsx` (10). Local: 11 pgTAP suites pass; Vitest 279/279; build passes.
- **Hosted rollout (2026-12-18, approved by the owner):** history guard (15 versions ending at
  `20261219090000`); dry runs with a final RAISE: `report_email` 30/30, `reports` 39/39,
  `catalog_foundation` 48/53 (same 5 known TEST-data failures; allowlists pass). Applied in one
  transaction and recorded as `20261220090000 monthly_report_email`. Verified RLS (admin read
  policy), no anon access, queue is service_role only, cron `mis-dispatch-report-emails`
  (`41 * * * *`). Settings set at the owner's request: ON, one recipient (the owner's IT address;
  see /admin → Reports). Edge Function `dispatch-report-emails` v1 deployed (401 without the
  secret). A November 2026 report was sent on request and delivered (Resend `delivered`).
  First automatic report: 1 January 2027 (December).

## Email design (2026-12-18, PR #20)

- One shared look for every email (`supabase/functions/_shared/email-layout.ts`): logo header
  with a red bar (#C50516), title, content, red "bulletproof" buttons, grey info boxes, a dark
  footer (company, contact@masteris.ly, website), hidden preheader, RTL for Arabic, narrower
  padding under 480 px. Helpers: `emailLayout`, `emailButton`, `infoBox`, `callout`,
  `sectionHeading`, `note`, `paragraph`. `esc` moved to `_shared/escape.ts` (re-exported).
- Logo: `_shared/email-logo.ts` (PNG 480x89, 16 colours, about 8 KB, from `public/mis-logo.jpg`),
  attached to each email as an inline image `cid:mis-logo` by `createResendSender` when the HTML
  uses it, so it shows while the website is private. Resend accepted the attachment format
  (test send to `delivered@resend.dev`).
- Applied to: all order emails (confirmation, shipped, delivered, survey, delivery failed,
  cancelled; items as product + "qty × unit price" + line total), the quote email, the win-back
  email (unsubscribe moved to the footer) and the monthly report (headline tiles). Plain-text
  versions are unchanged.
- Tests: `src/test/email-layout.test.ts` (5); existing email tests pass. Previews checked at
  680 px and 390 px (no sideways scroll), English and Arabic.
- Deployed 2026-12-18 with the owner's approval: `send-order-confirmation` v8, `ship-order` v8,
  `deliver-order` v4, `cancel-order` v3, `record-failed-delivery` v3, `review-quote` v3,
  `dispatch-order-emails` v4, `dispatch-marketing-emails` v2, `dispatch-report-emails` v2
  (`verify_jwt` unchanged: on for the user-called functions, off for the three dispatchers and
  `marketing-unsubscribe`). Checks: the three dispatchers answered 200 when called by their
  scheduled database functions; `ship-order` and `review-quote` answer 401 without a token.
  `marketing-unsubscribe` sends no email and was not re-deployed.
- When changing any file in `supabase/functions/_shared/`, re-deploy every function that imports
  it, or the live emails keep the old version.

## Pre-launch sign-up page and launch gate (2026-12-22, branch `claude/prelaunch-signup`)

Owner's request: a pre-launch form to learn what clients want and collect interested clients'
details so they can be contacted at launch. Owner's choices: **launch gate** in the app (one
site on masteris.ly; the public sees only the sign-up page until launch), a short branded
**thank-you email** (single opt-in, explicit consent box never pre-ticked), launch announcement
email **later**, short required fields plus a required "What do you need most?" question.

- **Page `/join`** (`src/features/prelaunch/PrelaunchPage.tsx`, options in `options.ts`): name*,
  company, email / phone (one of the two required), city*, sector, product categories* (the 8
  live departments + "Something else"), "What do you need most?"*, optional how often / typical
  order size (LYD bands) / where they buy today / "what do you wish a supplier offered?", best
  way to reach them, language, consent*. Spam trap field, idempotency key, EN/AR with RTL,
  mobile-first (checked at 390 px and 1280 px, no sideways scroll). After sign-up the page calls
  the `prelaunch-email` function once.
- **Launch gate** (`src/features/launch/gate.ts`, `LaunchGate.tsx`, wired in `__root.tsx`):
  while `VITE_SITE_LAUNCHED` is not `true`, only `/join`, `/privacy`, `/terms`, `/unsubscribe`,
  `/survey`, `/account` and `/admin` open for everyone; every other page (`/` included) sends the
  visitor to `/join`, except signed-in active staff (admin or catalog manager), who see the whole
  site. The server renders closed pages as an empty placeholder (visitor unknown there). Public
  visitors get a reduced header/footer (logo, language, "Join the early list", legal links). The
  gate only hides pages: catalog data stays readable through the public API as before.
  **To open the shop:** set `VITE_SITE_LAUNCHED=true` for Production in Vercel and redeploy
  (and the Deployment Protection must already be "Standard" for the public to reach masteris.ly).
- **Database** (`supabase/migrations/20261222090000_prelaunch_signups.sql`):
  `public.prelaunch_signups` (answers, consent time + version `prelaunch-v1`, `contact_id`,
  status `new | contacted | spam`, staff note, thank-you email state). One sign-up per email and
  per phone number (digits); a repeat changes nothing and sends nothing. RLS: admins read; no
  direct writes. `customer_contacts.source` now also allows `prelaunch`.
  - `submit_prelaunch_signup(jsonb, uuid)` (anon + authenticated, SECURITY DEFINER): validates,
    requires `consent: true`, categories must be active departments or `other`, rate limits (60
    per 10 min, 500 per 24 h overall), creates/updates the contact with `upsert_contact` **without
    overwriting** existing details or language, never re-subscribes an unsubscribed contact (email
    then `skipped`).
  - `claim_prelaunch_email` / `complete_prelaunch_email` (service_role only): one email per
    sign-up, ≤ 5 attempts, within 2 days, skipped if unsubscribed.
  - `admin_update_prelaunch_signup(id, status, note)`, `admin_delete_prelaunch_signup(id)`
    (admins, re-check the role). Deleting keeps the contact.
  - Rollback: `supabase/rollback/20261222090000_prelaunch_signups.rollback.sql` (refuses if any
    sign-up or `prelaunch` contact exists).
- **Edge Function `prelaunch-email`** (deploy with `verify_jwt = false`, i.e. `--no-verify-jwt`):
  `_shared/prelaunch-handler.ts` + `_shared/prelaunch-email.ts` (EN/AR, shared layout, escaped,
  unsubscribe link + List-Unsubscribe headers, Idempotency-Key `prelaunch-thanks/<id>`). Same
  secrets as the other emails. New `_shared` files only: no other function needs re-deploying.
- **Admin:** /admin → **Pre-launch** tab (count of new): totals, counts per category, sector, city,
  frequency, order size, channel, contact method; search and filters; detail with status, note,
  delete (with confirmation); **Export CSV** (BOM, formulas neutralized). Reports tab: "Pre-launch
  sign-ups (all time)" summary. Customers tab: source label "Pre-launch sign-up".
- **Privacy page:** new "Pre-launch sign-ups" section. The privacy page's older "frontend demo"
  texts should be reviewed by the owner before the page is public.
- **Tests:** pgTAP `supabase/tests/prelaunch_signups.test.sql` (67); `catalog_foundation`
  allowlists 50/51 updated. Vitest `src/test/prelaunch-email.test.ts` (10) and
  `src/test/prelaunch.test.tsx` (20). Local: 12 pgTAP suites pass; Vitest 314/314; typecheck,
  build and lint of changed files pass; rollback and re-apply checked.
- **Hosted rollout of the database change (2026-12-22, approved by the owner):** history guard (16
  versions ending at `20261220090000`); dry runs in batches that always end with a RAISE (one suite
  per batch, TAP lines captured in a temp table; nothing persisted, pgTAP not left installed):
  `prelaunch_signups` 67/67, `catalog_foundation` 48/53 with the same 5 known TEST-data failures
  (30, 31, 35, 48, 49) and allowlists 50/51 passing. Applied in one transaction with the guard and
  recorded as `20261222090000 prelaunch_signups`. Verified: RLS on with one admin read policy;
  anon cannot read, authenticated cannot insert/update; anon can execute exactly
  `get_order_survey`, `list_store_reviews`, `log_search`, `resubscribe_marketing`,
  `submit_order_survey`, `submit_prelaunch_signup`, `submit_quote_request`,
  `unsubscribe_marketing`; claim/complete only service_role; admin functions authenticated only
  (role re-checked inside); contact source check includes `prelaunch`; 0 sign-ups.
- **Edge Function `prelaunch-email` v1 deployed (2026-12-22, approved by the owner)**, `verify_jwt =
  false`, no new secrets. Smoke tests: OPTIONS 200, GET 405, malformed id 400, unknown id 404 (the
  claim ran, so the Resend settings are present; no email sent). No other function re-deployed.
- **Businesses and individuals (owner, 2026-12-22, branch `claude/prelaunch-b2c`):** the shop serves
  B2B and B2C. The form now asks "Who are you buying for?" (business or organization / myself),
  required on the page and stored as `customer_type` (migration `20261222120000_prelaunch_customer_type`,
  nullable so older pages keep working; rollback in `supabase/rollback/`). Company and sector are
  marked "(if any)". Wording updated on `/join`, its meta description, the thank-you email (needs a
  re-deploy of `prelaunch-email`), the store footer, the account page and the delivery page. Admin:
  "Buying for" count, filter, detail line and CSV column `buying_for`. pgTAP `prelaunch_signups` 69/69.
  Hosted rollout (approved by the owner): guard (17 versions ending at `20261222090000`, no column,
  0 sign-ups); dry run 69/69, nothing persisted; applied in one transaction and recorded as
  `20261222120000 prelaunch_customer_type`; verified (check constraint, SECURITY DEFINER kept, anon
  can still execute exactly the same 8 functions, RLS on, 0 sign-ups). `prelaunch-email` re-deployed
  as v2 (`verify_jwt = false`); smoke tests 400/404, no email sent.
- **Privacy and terms wording (2026-12-22, branch `claude/privacy-wording`):** the two legal pages
  that are public before launch no longer describe a "frontend demo". Privacy now covers pre-launch
  sign-ups, accounts, orders/quotes/customer records (surveys, reviews, news emails), browser
  storage, search and visitor statistics, service providers (Supabase, Resend, Vercel, Google
  Fonts) and how to ask for access/correction/deletion (contact@masteris.ly). Terms now say the shop
  is not open, sign-up creates no obligation, and the terms of sale will be published before orders
  are accepted. Not legal advice: the owner should have both reviewed. The delivery and returns
  pages (hidden before launch) still carry demo wording and need the owner's real policies.
- **`/join` opened to the public (2026-12-22, approved by the owner):** Vercel Deployment Protection
  → Vercel Authentication scope changed from **All Deployments** (`all`) back to **Standard**
  (`all_except_custom_domains`). `masteris.ly` (and `www`, 308 to the apex) is now public; preview
  and `*.vercel.app` deployment URLs stay behind the Vercel login. Checked in a browser at 390 px
  and 1280 px: `/`, `/shop` and `/cart` go to `/join`; `/join`, `/privacy`, `/terms` load; no cart
  link. `VITE_SITE_LAUNCHED` is not set, so the launch gate stays on. Undo: set the scope back to
  All Deployments. Reminder: the Hobby plan is for non-commercial use; move to Pro before (or as
  part of) the commercial launch.
- **Arabic by default (owner, 2026-12-22, branch `claude/arabic-default`):** visitors with no saved
  language now get Arabic (RTL) on every page, from the server's first render
  (`DEFAULT_LANG = "ar"` in `src/features/store/lang.ts`, used by `getPreferredLang`). A visitor who
  switches to English keeps English (cookie `mis-lang`); signed-in customers keep the language
  saved in their account. The owner chose to keep the pre-launch consent box **unticked**.
- **Older phones fix (2026-12-22, branch `claude/uuid-fallback`):** `/join`, `/quote` and checkout
  crashed ("This page didn't load") on browsers without `crypto.randomUUID()` (Android WebView /
  Chrome before 92, Safari before 15.4, some in-app browsers such as Facebook's on older phones).
  New `src/lib/uuid.ts` (`newUuid()`) falls back to `crypto.getRandomValues`; used by the pre-launch
  page, quote page, checkout and admin uploads. Found while recording the sign-up tutorial and
  Facebook ad videos (made with Playwright against a local copy whose database calls were answered
  in the browser; nothing reached production; the videos are not in the repository).

## Not implemented yet

- Online payment processing (intentionally not connected; cash on delivery
  only), delivery fees and taxes. Today the cash collected is recorded as the
  order total; a delivery fee would need its own column and admin input.
- Refunds (not needed while payment is cash on delivery) and customer-initiated cancellation
  (customers ask the team; an admin cancels).
- A detailed survey answers list for admins (the Reports tab and monthly email show the average
  and count; individual answers and comments are in `public.order_surveys`, readable via SQL).
- Supabase Realtime. Storefront display of product images (signed URLs).
- Public launch: masteris.ly builds and deploys from `main`, but stays private behind Vercel
  Authentication (see "Private live site on masteris.ly"). Opening it to the public is the
  owner's decision.
- Visitor statistics inside /admin (they are only in the Vercel dashboard); tracking or
  advertising cookies (deliberately not used).

## Validation history

- Focused category-card tests passed after the category interaction update.
- Four focused Auth tests, TypeScript checking, lint, and production build
  passed during Auth implementation.
- The admin route returned HTTP 200 and a production build passed.
- Supabase connectivity was verified against the hosted project; the temporary
  table was then removed and its removal confirmed.
- The latest redirect change was verified with `supabase config diff`; it
  showed no remaining declared config drift.
- 2026-12-18: 11 pgTAP suites pass locally (and the new suites also passed in hosted dry runs);
  Vitest 284/284; typecheck and production build pass; each production deploy of PRs #16-#20
  reported success on the merge commit.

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
