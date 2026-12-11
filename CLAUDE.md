# PrimeCash — برايم كاش

Accounting + POS product of PrimeView (برايم فيو). Sold to many business types (cafe, restaurant, shop, flowers, warehouse, school).

## Rules
- All user-facing text in clear simple فصحى Arabic. Code comments in Arabic. RTL, logical properties.
- Same Supabase project as PrimeView (wsgpvqwapdpmpqsdjbks); same auth storageKey `pv-app-auth` (shared session on jadkraeem.github.io) and `pv-cafe` / `pv-theme` keys. Never add secrets; publishable key only.
- DB rules are PrimeView's (migrations live in the primeview repo `supabase/migrations/pv_*`). Prices/stock computed on server. Locks are has_module + RLS; client lists are display only.
- Business types: `src/business/profiles.ts` (vocabulary) + `dineIn`/kinds filters in `src/lib/tools.ts`. Never hard-code cafe wording in shared screens; use the profile. `kind` column not in DB yet (missing = cafe).
- Tools not yet ported keep `classic:` links to the PrimeView app pages; port one at a time to a `path:` route.
- Colors only from `src/styles/tokens.css`, both themes. Lucide icons, no emoji. PrimeView credit (`<Credit/>`) on every screen.
- Check every screen at 320–1920 (doc width = viewport) in both themes before shipping; `npm run build` must pass (tsc strict).
- Deploy = push to main (GitHub Actions → Pages). Commit only explicit files.
