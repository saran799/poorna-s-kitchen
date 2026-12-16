# Poorna's Kitchen — Staff Console

Counter console for Poorna's Kitchen's loyalty programme, built with vanilla HTML/CSS/JS and Supabase. Staff sign in with their staff account, look up or register customers by phone number, record counter visits, complete loyalty rewards, and review monthly reports.

---

## Architecture & Tech Stack

- **Frontend:** Static SPA (`index.html`, `styles.css`, `script.js`) with zero build step or framework dependencies.
- **Backend & Auth:** Supabase Auth + PostgreSQL + Row Level Security (RLS) + `SECURITY DEFINER` RPCs (`assets/js/supabase.min.js`).
- **Hosting:** Vercel (migrating from Netlify; `vercel.json` included).

---

## Folder Structure

```text
poorna-s-kitchen/
├── index.html                                    # All screens, login shell, modals, icon sprite
├── styles.css                                    # Design tokens, layout, responsive cards
├── script.js                                     # Supabase client, auth, routing, loyalty workflows
├── vercel.json                                   # Vercel static headers & asset caching
├── supabase/
│   └── migrations/
│       ├── 000_inspect_live_schema.sql           # Read-only diagnostic & schema inspection queries
│       └── 001_production_hardening.sql          # Proposed SQL migration (review before applying)
├── assets/
│   ├── js/supabase.min.js                        # Self-hosted Supabase JS client
│   ├── poornas-kitchen-logo.png
│   └── poornas-kitchen-logo-original.png
├── CASE-STUDY.md                                 # Design rationale and production handover
└── README.md                                     # This file
```

---

## Running Locally

Serve the folder over a local HTTP server so `window.location.origin` and Supabase Auth redirects work cleanly:

```powershell
npx serve .
```

Then open the printed `http://localhost:...` URL in Chrome, Edge, Firefox, or Safari.

---

## Key Features

- **Authentication & Session Persistence:** Email/password sign-in, `Remember me` (`localStorage` vs `sessionStorage`), automatic session restoration without login-screen flicker, `staff_profiles` active-status verification, password reset (`Forgot password?`), password update (`PASSWORD_RECOVERY`), and state-clearing sign-out.
- **Browser Navigation:** Hash-based history routing (`#dashboard`, `#customers`, `#profile/<id>`, etc.—no PII in URLs) with `popstate` support for Back, Forward, and Refresh.
- **Customer & Loyalty Workflows:**
  - 10-digit Indian mobile number (`6–9`) search with archived-customer detection and restore.
  - Debounced customer name autocomplete on **Add customer** to prevent duplicates.
  - Atomic customer + first visit creation, intermediate visit recording, and reward completion with server-side numeric calculations.
  - Paginated Customers, Visit history, and Rewards lists (`50` rows per page + `Load more`).
- **Reports & CSV Export:** Monthly visits, rewards issued, total discounts given, repeat customer rate, and formula-injection-safe `.csv` download.
- **Settings:** Reads `loyalty_settings` from Supabase (falling back to 5 visits / 10% defaults if the migration has not been applied yet) with owner-only editing.

---

## Database Setup & Staff Provisioning

1. **Inspect Live Schema First:** Run [000_inspect_live_schema.sql](file:///c:/Users/Saranraj/Downloads/poorna-s-kitchen/supabase/migrations/000_inspect_live_schema.sql) in the Supabase SQL Editor (read-only) to verify existing columns, policies, RPC signatures, `pg_trgm` availability, and zero duplicate phone/reward rows.
2. **Apply Hardening Migration:** Test [001_production_hardening.sql](file:///c:/Users/Saranraj/Downloads/poorna-s-kitchen/supabase/migrations/001_production_hardening.sql) in a staging Supabase project first, then apply to production.
3. **Provision Staff / Owner Accounts:**
   - Create the user in **Supabase Auth → Users** (email + password, confirmed).
   - Insert a matching row in `public.staff_profiles` with `user_id = <auth_user_uuid>`, `full_name`, `role` (`'staff'` or `'owner'`), and `is_active = true`.
4. **Security:** Never expose a `service_role` key in frontend files or Vercel browser env vars; only `SUPABASE_PUBLISHABLE_KEY` is used in `script.js`.

---

## Vercel Deployment & Netlify-to-Vercel Cutover

1. **Import to Vercel:** In Vercel → *Add New Project* → import `saran799/poorna-s-kitchen`.
   - **Framework Preset:** `Other`
   - **Root Directory:** `./`
   - **Build Command:** *(leave empty)*
   - **Output Directory:** *(leave empty / `.`)*
   - **Install Command:** *(leave empty)*
2. **Verify Preview Deployment:**
   - Add the Vercel preview URL (and final production domain) to **Supabase → Authentication → URL Configuration → Redirect URLs**.
   - Test login, Remember me, refresh, Back/Forward, Forgot password, Add customer + autocomplete, Add visit, Complete reward, Settings, Reports/CSV, and Sign out.
3. **Cutover & Rollback:**
   - Keep `https://poornas-kitchen.netlify.app/` online during preview verification.
   - Switch DNS / custom domain to Vercel only after all live checks pass.
   - If any issue occurs, point DNS back to Netlify (instant frontend rollback) and keep Supabase backups enabled.

---

## Backup & Recovery Recommendations

- Enable **Supabase Daily Backups / Point-in-Time Recovery (PITR)** before production cutover.
- Export `pg_get_functiondef` outputs from `000_inspect_live_schema.sql` before applying any RPC changes so prior function definitions can be restored immediately if needed.
- Never run `DROP TABLE` or `TRUNCATE` on `customers`, `visits`, `rewards`, or `staff_profiles`.
