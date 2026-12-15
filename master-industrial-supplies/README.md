# Master Industrial Supplies

This folder contains the current runnable storefront and admin frontend.

## Run locally

Install Bun if needed, then from this folder:

```sh
bun install
bun run dev -- --port 8084
```

The app runs at `http://localhost:8084`. Other useful commands:

```sh
bun run test
bun run lint
bun run build
```

## Supabase configuration

Create an ignored `.env.local` file here with `VITE_SUPABASE_URL` and
`VITE_SUPABASE_PUBLISHABLE_KEY` for account authentication. The app also
supports `VITE_SUPABASE_ANON_KEY` for compatibility. Never commit `.env.local`,
a service-role key, or a Resend secret.

## Current status

The catalog, prices, stock, and admin dashboard examples are demo content. The
admin page is public and visual-only. The database does not yet contain
persistent catalog, inventory, customer, order, or quote tables.

See [PROJECT_HANDOFF.md](./PROJECT_HANDOFF.md) for completed work, setup
history, and safe next steps.
