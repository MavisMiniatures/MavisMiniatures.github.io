# Mavis' Miniatures — Next Steps & Professionalization TODO List

Actionable checklist for improving code health, release automation, UX polish, and high-value features. Pick any section to tackle in a dedicated conversation.

---

## Priority 1: Engineering & Release Polish (Highest ROI)

- [x] **Add CI workflow for automated tests & linting**
  - Current state: `tests/filters.test.mjs` has 46 passing unit tests, but nothing runs them automatically on push or PR.
  - Action:
    - [x] Add a GitHub Actions workflow running `node --test tests/filters.test.mjs` on every push and pull request.
    - [x] Add a minimal `package.json` with scripts for testing, formatting (Prettier), and linting (ESLint).
- [x] **Split large monolith JS files into feature modules**
  - Current state: `js/app.js` is 3,385 lines and `js/store.js` is 1,975 lines.
  - Action:
    - [x] Split `js/app.js` into focused modules (e.g., `js/state.js`, `js/gallery.js`, `js/modals/detail.js`, `js/modals/editor.js`, `js/modals/loans.js`, `js/modals/account.js`, `js/modals/users.js`, `js/modals/roadmap.js`, `js/camera.js`).
    - [x] Split `js/store.js` into `js/stores/demo-store.js`, `js/stores/supabase-store.js`, and a small factory in `js/store.js`.
- [x] **Adopt a minimal Vite build (keep vanilla JS)**
  - Current state: Cache-busting query strings (`?v=20261226-3`) are bumped manually across `index.html`, `js/app.js`, and `js/store.js`, and `@supabase/supabase-js@2/+esm` is loaded unpinned from jsDelivr.
  - Action: Add a lightweight Vite build deployed via GitHub Actions for automatic hashed filenames, minified JS/CSS, and a pinned `@supabase/supabase-js` dependency.

---

## Priority 2: UX & Visual Finishing Touches

- [x] **Add loading skeletons & deduplicate startup fetches**
  - Current state: Initial load shows plain `"Loading miniatures..."` text (`index.html`), and `init()` in `js/app.js` fetches loans and availability twice.
  - Action: Render parchment-themed skeleton cards during startup load and remove the duplicate `listLoans()`/`listAvailability()` call in `init()`.
- [x] **Debounce search inputs & decouple accordion chip re-renders**
  - Action: Debounce `#searchInput` in `js/app.js` and avoid tearing down/rebuilding the gallery grid when only opening or searching inside the Owner/Tag filter drawers.
- [x] **Make active filters shareable via URL query params**
  - Current state: Modal deep links work (`?modal=mini&id=...`), but filters reset on refresh.
  - Action: Sync active `query`, `owners`, `creatureType`, `size`, `availability`, `tags`, `tagMode`, `sortBy`, and `page` to URL parameters so DMs can bookmark and share filtered views.
- [x] **Add Open Graph metadata & PWA installability**
  - Action: Add `og:title`, `og:description`, and `og:image` meta tags in `index.html` for clean Discord/WhatsApp previews, plus a `manifest.json`, app icons, and Apple touch icon so friends can install it to their phone home screen.
- [x] **Polish modal accessibility & confirm dialogs**
  - Action:
    - [x] Lock background body scrolling while a modal is open.
    - [x] Trap `Tab` focus inside open modals and restore focus to the triggering element on close.
    - [x] Replace native `window.confirm(...)` on delete (`js/app.js`) with a styled stat-block confirmation modal.
- [x] **Add branded HTML email templates**
  - Current state: `scripts/notification-templates.mjs` and `scripts/send-notifications.mjs` send plain-text-only emails.
  - Action: Add parchment-styled HTML email templates with a clear action button alongside the existing plain-text fallback.

---

## Priority 3: High-Value Features & Repo Hygiene

- [x] **Build Multi-Miniature "Borrow Bag" (Roadmap #1)**
  - Action: Let a DM queue multiple miniatures and submit one grouped borrow request per owner (generating a single summary email instead of one per mini).
- [ ] **Add "Save & Add Another" batch cataloging flow**
  - Action: Add a **"Save & Add Another"** button in the Add Miniature modal that keeps Owner (and optionally common tags) pre-filled to speed up cataloging boxes of minis.
- [ ] **Add geographic location & lending discovery for borrowers**
  - Current state: Borrowers who don't know each other have no way to tell where an owner's miniatures are located or how hand-offs work.
  - Action:
    - [ ] Store coarse location on user profiles (set once in Account Settings) rather than per miniature, with an optional per-miniature override only for exceptions (e.g., stored at a club).
    - [ ] Phase 1: Add structured region/city label (country, region/canton/state, city or postal prefix), optional pickup hubs (e.g., LGS / local clubs), and exchange preferences (local pickup, willing to ship, known players only). Display coarse location on the detail sheet (and optionally cards) and add a **Location** filter in the Filters drawer.
    - [ ] Keep exact meetup details private (exchanged in borrow-request notes / email after approval, matching the existing `miniature_availability` RLS privacy pattern).
    - [ ] Phase 2 (optional at larger scale): Map postal codes to rounded lat/lng centroids (never street addresses) for *"Within X km"* filtering and *"Nearest"* sorting, or add an optional clustered/approximate map view.
- [x] **Add "My Miniatures" quick filter / lightweight collection stats**
  - Action: Provide a one-click filter for a contributor's own miniatures and optional summary counts (total minis, painted/available breakdown, active loans).
- [x] **Improve live data freshness**
  - Action: Refetch loans/availability on window focus (or subscribe via Supabase Realtime) so loan badges and incoming requests stay up to date without manual refresh.
- [x] **Refresh `README.md` with current features & screenshots**
  - Current state: `README.md` reflects an early version and omits Lending, AI Auto-Fill, Account Settings, Email Notifications, Mobile Camera, and deep links.
  - Action: Update feature docs, architecture overview, and add screenshots/GIFs of the gallery, stat-block modal, and Lending Ledger.
- [x] **Clean up legacy code & add lightweight error monitoring**
  - Action:
    - [x] Retire obsolete legacy fallbacks once no longer needed (e.g., `update_own_contact_email` RPC / `contact_email` fallbacks).
    - [x] Add lightweight client error reporting (e.g., Sentry free tier) or privacy-friendly analytics to catch mobile camera, Safari, and auth callback edge cases in the wild.
