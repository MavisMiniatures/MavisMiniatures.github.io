# Mavis' Miniatures — Brand Guidelines ("The Painter's Guild")

The visual identity of **Mavis' Miniatures** pairs classic D&D 5e stat-block styling with a collector's heraldic crest: a deep crimson shield bearing a sculpted ivory serif **"M"**, backed by a crossed gold-dipped miniature paintbrush and medieval shortsword.

## Core Color Palette

### Light Theme (Parchment Stat-Block)
| Role | Hex | CSS Variable |
| :--- | :--- | :--- |
| Deep Crimson (Primary) | `#7a200d` | `--crimson` |
| Bright Crimson (Accent / Links) | `#922610` | `--crimson-bright` |
| Button Crimson | `#7a0505` | `--crimson-btn` |
| Burnished Gold | `#e69a28` | `--gold` |
| Soft Gold | `#f5dfb5` | `--gold-soft` |
| Parchment Surface | `#fdf1dc` | `--bg-parchment` |
| Page Cream | `#f6efe0` | `--bg-page` |
| Parchment Alt | `#faf5ea` | `--bg-parchment-alt` |
| Espresso Ink | `#241c15` | `--ink` |
| Muted Ink | `#625344` | `--ink-muted` |
| Warm Border | `#cbb799` | `--border-warm` |

### Dark Theme (`html[data-theme='dark']`)
| Role | Hex | CSS Variable |
| :--- | :--- | :--- |
| Page Base | `#161310` | `--bg-page` |
| Surface | `#1f1b18` | `--bg-parchment` |
| Elevated Surface | `#27221e` | `--bg-parchment-alt` |
| Crimson Accent | `#e3745b` | `--crimson` |
| Burnished Gold | `#e69a28` | `--gold` |
| Light Ink | `#f5efe6` | `--ink` |

## Typography
- **Display / Headings:** `Cinzel` (`600`, `700`), fallback `Georgia, serif`
- **Body / Editorial:** `Crimson Pro` (`400`, `600`, `700`, italic `400`), fallback `Georgia, serif`
- **UI Controls & Metadata:** `system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`

## Asset Inventory

### Browser & PWA Icons (`public/`)
| File | Size | Purpose |
| :--- | :--- | :--- |
| `public/favicon.svg` | Vector (`64×64` viewBox) | Primary browser tab icon (simplified shield + ivory `M` for crispness at 16px) |
| `public/favicon-32x32.png` | `32×32` PNG | PNG fallback for browsers/bookmarks |
| `public/favicon.ico` | Multi-res (`16`, `32`, `48`) | Legacy/Windows favicon replacing the old unicorn |
| `public/apple-touch-icon.png` | `180×180` PNG | iOS home-screen icon (full-bleed parchment, no rounded corners) |
| `public/icon-192.png` | `192×192` PNG | Android / PWA manifest icon |
| `public/icon-512.png` | `512×512` PNG | Android / PWA splash & maskable icon |
| `public/og-preview.png` | `1200×630` PNG | Open Graph & Twitter/X link preview card (Discord, WhatsApp, Slack) |

### Brand Pack (`public/brand/`)
| File | Size | Purpose |
| :--- | :--- | :--- |
| `public/brand/crest-transparent.png` | `512×512` PNG | Navbar header lockup & dark/light overlay use (transparent background) |
| `public/brand/crest-parchment.png` | `1024×1024` PNG | Master crest on `#fdf1dc` parchment |
| `public/brand/crest-mark.svg` | Vector (`128×128` viewBox) | Scalable vector crest for print, merch, or large web graphics |
| `public/brand/discord-icon.png` | `1024×1024` PNG | Circular-safe Discord server icon & webhook bot avatar |
| `public/brand/discord-banner.png` | `1920×1080` PNG | Discord server banner & invite splash (with wordmark & gold filigree) |
| `public/brand/discord-banner-960x540.png` | `960×540` PNG | Lightweight Discord banner export |
| `public/brand/discord-banner-notext.png` | `1920×1080` PNG | Text-free Discord banner / invite splash (clean left area for overlays) |
| `public/brand/email-banner.png` | `1120×336` PNG | 2× retina email communication masthead (`560×168` in HTML templates) |

## Usage Guidelines
- **Small sizes (≤ 32px):** Use `favicon.svg` (the simplified crimson/gold shield + `M`) rather than the full crossed-tool crest so strokes never blur at tab size.
- **Dark backgrounds:** Use `crest-transparent.png` (clean alpha edge, zero white halo) or `discord-icon.png` (parchment medallion pops crisply against dark sidebars).
- **Email communications:** `scripts/notification-templates.mjs` automatically embeds `https://mavisminiatures.github.io/brand/email-banner.png` at the top of every transactional email with descriptive alt text.
- **Discord webhooks:** `supabase/functions/discord-notify/index.ts` sends `avatar_url: https://mavisminiatures.github.io/brand/discord-icon.png` with every automated announcement.
- **Uploading to Discord Server Settings:** Upload `public/brand/discord-icon.png` as the Server Icon, and choose either `discord-banner.png` (with wordmark) or `discord-banner-notext.png` (if Discord overlays your server title in the top-left corner).
