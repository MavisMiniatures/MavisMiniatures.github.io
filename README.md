# Mavis' Miniatures

A collaborative D&D tabletop miniature compendium hosted on **GitHub Pages** with classic D&D 5e stat-block styling, multi-facet filtering, lending marketplace workflows, AI Auto-Fill, mobile camera uploads, and branded HTML email notifications backed by **Supabase**.

![Mavis' Miniatures Gallery](docs/screenshots/gallery.png)

## Features

### Gallery & Discovery
- **D&D Stat-Block Gallery:** Responsive parchment stat-block cards with owner badges, quantity badges, availability pills, clickable tags, parchment loading skeletons, and pagination.
- **Multi-Facet Filtering & Shareable URLs:**
  - Debounced search across names, owners, creature types, sizes, tags, and notes.
  - Collapsible multi-select **Owner** and **Tag** chip drawers with live chip search and counts.
  - **Match ALL (AND)** / **Match ANY (OR)** tag matching toggle, plus **Type**, **Size**, **Availability**, and **Sort Order** selectors.
  - All active filters, sort order, and page number sync to URL query parameters so DMs can bookmark and share filtered views.
- **My Miniatures & Collection Stats:**
  - One-click **My Miniatures** quick filter for signed-in contributors.
  - Collapsible **Collection Stats** bar showing total entries & units, painted percentage, lendable/display-only breakdown, and active loans (with clickable stat cards to jump straight into matching filters).
- **Detail Stat-Block Modal & Deep Links:**
  - Full-size image lightbox, Prev/Next keyboard & button navigation across the visible page, and canonical share links (`?mini=<id>`, `?modal=loans&tab=incoming`, `?modal=faq`, `?modal=faq&tab=disclaimer`, `?modal=faq&tab=feedback`, `?modal=users`, `?modal=account`).

![Detail Stat-Block Modal](docs/screenshots/detail-modal.png)

### Lending Marketplace & Borrow Bag
- **Multi-Miniature Borrow Bag:** Queue multiple lendable miniatures from gallery cards (**+ Bag**) or the detail sheet (**+ Add to Bag**), adjust quantities with live availability caps, and submit one grouped borrow request per owner (generating a single summary email per owner instead of one per mini).
- **Lending Ledger:** Dedicated modal with **Incoming**, **Lent Out**, and **My Borrows** tabs. Grouped multi-miniature requests appear together with one-click **Approve All** / **Decline All** controls. Owners can also log in-person hand-offs directly.
- **Live Data Freshness:** Subscribes to **Supabase Realtime** updates on `miniature_availability` and `loans` (plus throttled window-focus/visibility refetches) so loan badges and incoming requests stay current without manual page refreshes.
- **Branded Email Notifications:** Automatic parchment-styled HTML emails (with plain-text fallback) for single and grouped borrow requests, approvals, declines, returns, account approvals, and new contributor requests via GitHub Actions + Gmail SMTP.

````carousel
![Multi-Miniature Borrow Bag](docs/screenshots/borrow-bag.png)
<!-- slide -->
![Lending Ledger](docs/screenshots/lending-ledger.png)
````

### Cataloging, Accounts & Mobile Polish
- **AI Auto-Fill (Google Gemini):** Analyze an uploaded miniature photo (with an optional name hint) via a Supabase Edge Function to suggest D&D creature type, size, subtitle, quantity, tags, and notes, reusing existing compendium tags with 1-click **Undo**.
- **Mobile Camera & Compression:** Built-in in-app camera viewfinder on touch devices plus drag-and-drop uploads with automatic client-side resizing and WebP/JPEG compression before saving to Supabase Storage.
- **Self Sign-Up, Email Confirmation & Admin Approval:** Friends request access with a username, email, and password. Both email confirmation and admin approval are required before uploading, editing, or borrowing, enforced by Supabase Row Level Security.
- **Account Settings:** Update username (cascades across owned miniature labels and loans), upgrade/confirm email address, toggle notification preferences, and reset passwords.
- **PWA, Open Graph & Accessibility:** Installable web app (`manifest.json`, app icons, Apple touch icon), Open Graph/Twitter preview metadata for clean Discord/WhatsApp embeds, focus-trapped modals with scroll locking, and styled stat-block confirmation dialogs.
- **Opt-In Error Monitoring:** Zero-dependency, privacy-scrubbed Sentry Envelope reporting (`VITE_SENTRY_DSN`) for catching mobile camera, Safari, and auth callback edge cases when enabled.
- **Local Demo Mode:** Works immediately out of the box using `localStorage` with seeded miniatures, demo loans, and demo accounts (`mavis` admin / `alex` pending contributor) when Supabase is not configured.

## Architecture Overview

```text
index.html                  App shell, semantic modals, Open Graph & PWA metadata
css/styles.css              Parchment stat-block theme & responsive layout
js/
  app.js                    Startup, auth sync, modal routing, live refresh wiring
  config.js                 Supabase/AI/pagination/telemetry configuration
  state.js                  Shared reactive state, DOM refs, URL/toast helpers
  filters.js                Pure filtering, sorting, Borrow Bag, stats & routing helpers
  gallery.js                Gallery grid, skeletons, facets, stats bar & pagination
  camera.js                 In-app mobile camera viewfinder
  image-utils.js            Client-side resize & WebP/JPEG compression
  modal-a11y.js             Focus trapping, scroll lock & focus restoration
  telemetry.js              Zero-dependency opt-in Sentry error reporting
  store.js                  Factory selecting Supabase or Demo store
  stores/
    shared.js               Record sanitizers & error matchers
    supabase-store.js       Live Supabase client, RPCs, Storage, Realtime & AI invoke
    demo-store.js           Offline localStorage store with cross-tab updates
  modals/
    detail.js               Stat-block detail modal & full-size lightbox
    borrow-bag.js           Multi-miniature Borrow Bag modal
    loans.js                Lending Ledger modal (single & grouped requests)
    editor.js               Add/Edit Miniature modal & AI Auto-Fill UI
    account.js              Login, Request Access, Password Recovery & Account Settings
    users.js                Admin contributor approval panel
    faq.js                  FAQ, AI usage info, photo tips, Disclaimer & Bug/Feature Feedback
    confirm.js              Styled stat-block confirmation dialog
scripts/
  notification-templates.mjs  Branded parchment HTML & plain-text email templates
  send-notifications.mjs      GitHub Actions email queue worker (Gmail SMTP)
supabase/
  migrations/               Versioned SQL migrations (auto-deployed on push to master)
  functions/analyze-miniature/  Gemini Flash Edge Function for AI Auto-Fill
  schema.sql                Reference database schema snapshot
tests/
  filters.test.mjs          Automated Node unit tests
.github/workflows/
  ci.yml                    ESLint, Prettier, unit tests & Vite build on push/PR
  deploy.yml                Vite production build & GitHub Pages deployment
  supabase-migrations.yml   Automatic remote migration deployment
  send-notifications.yml    Scheduled email queue delivery
  supabase-keepalive.yml    Prevents free-tier 7-day pausing
```

## Local Development

Install dependencies and start the Vite dev server:

```bash
npm install
npm run dev
```

Run all quality checks (ESLint, Prettier, unit tests, and production build):

```bash
npm run check
```

Individual commands:

```bash
npm test              # Node unit tests (tests/**/*.test.mjs)
npm run lint          # ESLint
npm run format:check  # Prettier check
npm run format        # Auto-format JS/MJS files
npm run build         # Production Vite build to dist/
```

## Connecting Supabase & Optional Integrations

See [`SETUP.md`](SETUP.md) for step-by-step instructions covering Supabase tables & migrations, Email Confirmation & Admin Approval, GitHub Actions auto-deployment, Gmail SMTP notifications, AI Auto-Fill (`GEMINI_API_KEY`), and optional Sentry error monitoring (`VITE_SENTRY_DSN`).

## License

MIT — see [`LICENSE`](LICENSE).
