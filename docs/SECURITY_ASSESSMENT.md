# Security Assessment (ticket #59)

Scope: static review of `supabase/schema.sql`, `supabase/migrations/`, the three Edge Functions and the
client code. **Not** a penetration test: nothing was run against the live database, so each finding
below should be verified there before it is treated as confirmed.

## 1. Are admin and moderator functions properly protected?

**Yes, enforcement is server-side.** The UI hides admin/moderator controls, but that is cosmetic; the
real checks live in Postgres.

| Area | Finding |
| --- | --- |
| Row Level Security | Enabled on all 20 public tables (`profiles`, `miniatures`, `loans`, `forum_*`, `dm_*`, `painting_contest*`, `notification_queue`, ...). |
| Role changes / approval | `authenticated` has `update` on `profiles`, but the only update policy is `Admins can update profiles` (`is_admin_user()`). Users change their own data only via dedicated RPCs (`update_own_username`, `update_own_profile_decorations`, ...), so a user cannot set their own `role` or `approved` flag. |
| Moderation | `moderate_user_account` is a `security definer` RPC, granted to `authenticated` only, and rejects moderating your own account. |
| Internal helpers | A `private` schema holds trigger and helper functions; `revoke all ... from public, anon, authenticated` is applied. |
| `security definer` | Functions set `search_path` (`''` or `public`), which prevents search-path hijacking. |
| Notification queue | `revoke all on notification_queue from public, anon, authenticated`; only `service_role` reads it. |
| Edge Functions | `analyze-miniature` requires a Bearer token; `deliver-notification` requires a shared secret compared in constant time; CORS uses an allow-list helper; `auth-helper` returns generic responses to prevent account enumeration. |
| Email enumeration | Closed by migration `20270101101000_close_email_enumeration_rpcs.sql`. |
| Storage | Bucket `miniature-images` is public-read; writes require an approved user; limit 5 MB per file; MIME allow-list (webp/jpeg/png/gif). |
| Publishable key in `config.js` | Expected: it is a public key and is protected by RLS. Make sure the `service_role` key never ships to the client. |

## 2. Can the site be crashed by distributed uploads or traffic?

**Partly.** Writes are gated, reads and signups are the weak points.

- **Uploads:** only approved contributors can upload, which limits abuse. However there is **no per-user
  quota or rate limit** on uploads, forum posts, DMs, loan requests, LFG posts or votes. Only AI
  auto-fill is limited (`ai_usage_log`, 20/hour and 60/day). A single approved (or compromised) account
  can still fill storage or spam content.
- **Anonymous reads:** `search_miniatures`, `get_miniature_facets`, `get_public_contributor_profiles`
  and several tables are callable by `anon`. Nothing limits request rate per IP, so a scraper or flood
  can exhaust the Supabase plan (requests, DB CPU, egress). Public image URLs add egress pressure.
- **Signup flood:** every new confirmed signup enqueues an admin-approval email
  (`enqueue_admin_approval_request`). Bots can therefore flood the admin inbox and the notification
  queue.
- **`sync_painting_contest_phases()`** is executable by `anon`. It is idempotent, but it is a
  write-capable function that anyone can call repeatedly.
- **Static hosting:** GitHub Pages absorbs front-end traffic well (soft limits apply), so the
  bottleneck is Supabase, not the site.

## 3. Other findings and recommendations

Priority: H = do soon, M = plan, L = nice to have.

1. **H:** Enable CAPTCHA on Supabase Auth sign-up and sign-in (Cloudflare Turnstile or hCaptcha are supported), and rate-limit the admin-approval email (batch it into a digest).
2. **H:** Add generic per-user rate limits (a small `rate_limits` table or trigger, like `ai_usage_log`) for uploads, posts, DMs, loan requests and votes, plus a storage quota per user.
3. **M:** Put a CDN/WAF (for example Cloudflare) in front of the Supabase API and storage URLs to cap per-IP request rates and cache images.
4. **M:** Restrict `sync_painting_contest_phases()` to `authenticated` or run it with `pg_cron`; set a `statement_timeout` for the `anon` role and cap `pageSize` inside `search_miniatures`.
5. **M:** Add automated RLS tests (for example with pgTAP) that try privilege escalation as `anon`, a normal user and a moderator, to guard against regressions across the ~41 `security definer` functions.
6. **M:** Turn on Supabase spend caps and usage alerts so a flood degrades gracefully instead of causing a surprise bill or outage.
7. **L:** Add a Content-Security-Policy (`<meta>` or via CDN) and review user-generated text rendering (it uses `textContent`, which is good); keep it that way.
8. **L:** Confirm Supabase Auth settings: minimum password length, leaked-password protection, email-confirmation required, redirect URL allow-list.
9. **L:** Run `get_advisors` (security) in Supabase and `npm audit` periodically.

## Verification to do on the live project

- Run the Supabase security advisor and check for tables without RLS or views exposed to `anon`.
- Attempt as a normal user: `update profiles set role='admin' where id = auth.uid()` (expect failure).
- Attempt as `anon`: call each granted RPC listed in `schema.sql` and confirm the output exposes no private fields.
