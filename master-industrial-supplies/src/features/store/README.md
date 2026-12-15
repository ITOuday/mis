# Storefront frontend

## Pages

- `/shop`: category/subcategory browsing, stock filtering, price sorting and pagination.
- `/search?q=…`: search by English/Arabic name, brand, SKU or department; same filters as shop.
- `/product/:productId`: details, specifications, stock, quantity selector and related products.
- `/cart`: persistent quantities, removal, subtotal and stock validation.
- `/checkout`: signed-in, email-verified customers place real orders through
  `public.place_order()`. Only variant IDs and quantities are sent; prices, stock and minimums
  are re-validated on the server. A retry reuses the same idempotency key (kept per browser
  tab), so it cannot create a duplicate order. The cart is cleared only after the order commits;
  then the confirmation email is requested from the `send-order-confirmation` Edge Function.
  In local development without Supabase it falls back to the original demo preview.

Language and cart are saved in optional browser localStorage (`mis-lang`, `mis-cart`). The cart
is a convenience only; the order is the server's record.

## Catalog source

`catalog.ts` exposes `catalogService` (`list(query)`, `get(id)`) and `catalogSource`:

- `live`: Supabase is configured; `supabaseCatalog.ts` reads public products with their default
  public variant. Stock is shown as a band (`in_stock`, `low_stock`, `out_of_stock`), never a
  count.
- `demo`: local development without Supabase; the 18 illustrative fixtures.
- `none`: a production build without Supabase shows an empty catalog, never sample data.

Product specs are read from `products.specs` as
`[{label_en, label_ar?, value_en, value_ar?}]`.

## Additional frontend pages

Company pages (`../company/CompanyPages.tsx`): `/about`, `/services`, `/faq`, `/contact`.
Customer support pages (`../company/SupportPages.tsx`):

- `/account`: sign-in, registration and password-reset previews. No authentication occurs;
  passwords are never stored and form fields are reset on preview completion.
- `/quote`: manual project requirements, optional cart-reference import and editable preview.
- `/delivery`, `/returns`, `/privacy`, `/terms`: informational/demo notices. Commercial
  policies and verified business contact details must be approved before a live launch.

All forms are local demos. No enquiries, quotes, payments or accounts are submitted to an
API. Contact/quote drafts stay in page memory or uncontrolled fields and disappear when
leaving the page. Replace the explicit preview submission boundaries with services and
React Query mutations when endpoints exist, including pending, failure and retry states.
Never put passwords in URLs or browser storage. Use server-managed sessions for real auth,
secure password-reset tokens and appropriate validation/rate limiting on the backend.

`SiteHeader` and `SiteFooter` in `ui.tsx` are shared by the homepage and all content pages,
including a native mobile menu, account/quote links and keyboard skip navigation. Both
languages are supported. Only language and cart contents are written to localStorage.

## Checks

Run `npm test`, `npx tsc --noEmit` and `npm run build` from the project directory.
