# Storefront frontend

## Pages

- `/shop`: category/subcategory browsing, stock filtering, price sorting and pagination.
- `/search?q=…`: search by English/Arabic name, brand, SKU or department; same filters as shop.
- `/product/:productId`: details, specifications, stock, quantity selector and related products.
- `/cart`: persistent quantities, removal, subtotal and stock validation.
- `/checkout`: validated customer/delivery form, editable review and demo completion.

Language and cart are saved in optional browser localStorage (`mis-lang`, `mis-cart`).
Customer details exist only in component state, not localStorage or a server. Demo completion
does not send a request, take payment, create an order or clear the cart.

## Connecting an API later

`catalog.ts` exposes a `CatalogService` interface with async `list(query)` and `get(id)`.
The current implementation wraps 18 illustrative product fixtures. Components consume this
adapter through React Query and include pending, failed, empty and missing-product states.
Replace the adapter implementation, keeping `Product`, localized names and query contracts
(or map API responses into those types). For browser requests use relative URLs such as
`/api/products`, with a same-origin backend/proxy; do not hard-code localhost.

Current list queries return a full array and paginate client-side. For a larger catalog,
change the adapter result to `{ items, total, page }` and move filtering/pagination to the API.
Category and subcategory numbers are stable fixture indices in `translations.ts`; map them
to backend category IDs when introducing an authoritative category endpoint.

`OrderDraft` in `CheckoutPage.tsx` describes customer details and product IDs/quantities for a
future orders endpoint. Introduce an order service and submission mutation at the explicit
review-confirmation boundary. Recheck the cart and availability, calculate prices, delivery
and taxes on the server, and use idempotency for order creation. Never trust browser totals.
Only clear the cart after the backend confirms success. Add pending/error/retry UI to the
mutation and replace demo-only messaging once real submission is enabled.

Illustrations are category icons, not product photography. Replace them and sample specs,
prices, stock and brand names with validated catalog data before launch.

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
