# Customer Portal (crm.mvgreentech.com)

Self-service portal for customers: registration, login, password reset, online purchase orders,
quotation requests, and mobile-app install. It lives in the same repo/deployments as the staff CRM.

## What changed
- `backend/prisma/schema.prisma`: new `CustomerAccount`, `CustomerTurnover`, `PortalQuotationRequest`, `OrderAttachment`;
  new fields on `Customer` (district, panNumber, registeredViaPortal) and `Order` (source, subtotal/freight/gst amounts, hasAttachment); `OrderItem.deliveryDate`.
- `backend/src/middleware/portalAuth.ts`: customer tokens are signed with a **separate secret**, so they can never open staff routes.
- `backend/src/routes/portal.routes.ts`: `/api/v1/portal/*` (register, login, forgot/reset password, me, items, orders, quotation-requests).
- `frontend/src/pages/portal/*`, `frontend/src/lib/portalApi.ts`, routes wired in `App.tsx`.

## Behaviour
- **Registration (two steps):** (1) public *Basic Register* form: first name, last name, email, phone, password (`POST /portal/register`). Creates a `Customer` (placeholder name "First Last", code e.g. `MVC-0001`), one primary contact and the login (User ID = email). Staff get an in-app + email alert. (2) After login the customer fills the *Customer Registration Form* (no password): company name, contacts, address, GSTIN/PAN (required for India), turnover (`PUT /portal/registration`). "Profile completed" is derived from address, city, state, country and postal code; `/me` returns `profileCompleted`. Placing purchase orders is blocked until complete (`403 PROFILE_INCOMPLETE`); quotation requests are not.
- **Purchase order:** customer details auto-fetched from the CRM; products from Item Master; totals and GST computed on the server (18% for Indian customers, configurable). Creates an `Order` with `PENDING_APPROVAL` / `approvalStatus=PENDING`, `source=PORTAL`. Director/Admin approve it in the existing **Sales Orders** screen (`PUT /orders/:id/approval`), after which the normal ERP flow runs.
- **Prices:** by default the portal does **not** reveal Item Master prices; the customer enters the price per piece and your team verifies it on approval. Set `PORTAL_SHOW_PRICES=true` to prefill list prices.
- **Freight:** not entered by the customer; shown as "Confirmed on approval" for Freight Paid.
- **One currency per PO** (INR or USD).
- **Emails:** welcome, order confirmation, quotation-request confirmation, password reset link (valid 1 hour) via the existing `email.service`.

## Deploy
1. Backend env (Render): `PORTAL_URL=https://crm.mvgreentech.com`, `PORTAL_JWT_SECRET=<long random, different from JWT_SECRET>`, optionally `STAFF_CRM_URL`, `PORTAL_GST_RATE`, `PORTAL_SHOW_PRICES`.
2. Database: `cd backend && npx prisma db push` (additive changes only, no existing data is altered).
3. Vercel (frontend project): Settings → Domains → add `crm.mvgreentech.com`.
   The app detects a `crm.` / `customer-crm.` / `portal.` subdomain and serves only the portal (or set `VITE_PORTAL_ONLY=true` on a dedicated project).
   `frontend/vercel.json` already proxies `/api/*` and `/v1/*` to the backend, so no CORS changes are needed.
4. DNS (where mvgreentech.com's DNS is managed): add `CNAME  crm  →  cname.vercel-dns.com` (or the exact value Vercel shows).
5. Website button: paste `docs/website-button.html` into the mvgreentech.com header/menu.
