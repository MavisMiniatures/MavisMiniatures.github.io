# Mavis' Miniatures

A collaborative D&D tabletop miniature compendium hosted on **GitHub Pages** with classic D&D 5e stat-block styling, multi-tag filtering, owner badges, and browser-based image uploads backed by **Supabase**.

## Features
- **D&D Stat-Block Gallery:** Responsive parchment stat-block cards and full detail modal with photo, owner badge, quantity, creature type, size, notes, and clickable tags.
- **Multi-Facet Filtering & Search:**
  - Instant search across names, owners, creature types, sizes, tags, and notes.
  - Multi-select **Owner** filter chips with counts.
  - Multi-select **Tag** filter chips with **Match ALL (AND)** / **Match ANY (OR)** toggle and a tag search box.
  - Dropdown filters for **Creature Type**, **Size**, and **Sort Order**.
- **Self Sign-Up with Admin Approval (No GitHub Required for Friends):**
  - Friends can request an account with a simple username + password right from the **Contributor Access** modal.
  - Uploads, edits, and deletes are enforced by Supabase Row Level Security until an admin approves the contributor in the **Users** management modal.
- **Contributor Upload UI:**
  - Drag-and-drop / mobile camera image picker with automatic client-side resizing & WebP/JPEG compression before upload.
  - Interactive tag builder with suggestions and custom tag creation.
- **Local Demo Mode:** Works immediately out of the box using `localStorage` pre-seeded with the 8 original miniatures (plus demo admin `mavis` and pending contributor `alex`) until you connect Supabase.

## Preview Locally
Because the site uses native ES modules (`<script type="module">`), serve the directory over HTTP rather than opening `index.html` via `file://`:

```bash
npx serve .
# or
python -m http.server 8080
```

Then open `http://localhost:3000` (for `serve`) or `http://localhost:8080`.

## Connecting Supabase (Live Collaboration)
See [`SETUP.md`](SETUP.md) for the 5-minute step-by-step setup guide.
