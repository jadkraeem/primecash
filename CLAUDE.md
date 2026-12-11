# PrimeCash — برايم كاش

Accounting + POS product of PrimeView (برايم فيو). Sold to many business types (cafe, restaurant, shop, flowers, warehouse, school).

## Rules
- All user-facing text in clear simple فصحى Arabic. Code comments in Arabic. RTL, logical properties.
- Same Supabase project as PrimeView (wsgpvqwapdpmpqsdjbks); same auth storageKey `pv-app-auth` (shared session on jadkraeem.github.io) and `pv-cafe` / `pv-theme` keys. Never add secrets; publishable key only.
- DB rules are PrimeView's (migrations live in the primeview repo `supabase/migrations/pv_*`). Prices/stock computed on server. Locks are has_module + RLS; client lists are display only.
- Business types: `src/business/profiles.ts` (vocabulary) + `dineIn`/kinds filters in `src/lib/tools.ts`. Never hard-code cafe wording in shared screens; use the profile. Missing `kind` = cafe.
- Self-sufficient since 2026-12-11: activation, staff join, password reset, PIN login and hall screen live here (`src/pages/Activate|Password|Pin|Hall.tsx`, layout + captcha hook in `src/ui/auth.tsx`). Nothing may link to `/primeview/app/` except `RESET_REDIRECT` (allow-listed in Supabase; go.js there forwards to `/primecash/reset` with the hash).
- Manifest `id` is the absolute `/primecash/`, scope `/primecash/`. Cache Storage is shared by the whole origin: sw.js may delete only `primecash-*` caches.
- Colors only from `src/styles/tokens.css`, both themes. Lucide icons, no emoji. PrimeView credit (`<Credit/>`) on every screen.
- Check every screen at 320–1920 (doc width = viewport) in both themes before shipping; `npm run build` must pass (tsc strict).
- Deploy = push to main (GitHub Actions → Pages). Commit only explicit files.
- **Per-kind identity (2026-12-12):** never write cafe wording (صنف/قسم/منيو/طاولة/قهوة/فنجان) in a shared screen. Ask `identityOf(business.kind)` (src/business/identity.ts): item/section words, quick sections, allowed statuses, image/barcode rules, public page, receipt icon/labels/footer/sample. Receipt design defaults come from `receiptDefault(kind)`; `print_settings` and `public_menu` return `kind`. Tools that only fit some kinds carry `kinds: [...]` in tools.ts. New kind = one block in identity.ts + profiles.ts + tools.ts.
- Inputs/selects/textareas must be ≥16px on touch (see the `pointer: coarse` block at the end of app.css): iPhone zooms the page on focus otherwise. Test mobile fit with Puppeteer `isMobile: true`.
