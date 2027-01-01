# Connecting Your Free Supabase Backend (5 Minutes)

Until you add your Supabase credentials, the site runs in **Local Demo Mode** (stored in your browser's `localStorage` so you can test everything right away). Follow these 5 steps to go live with shared uploads and admin-approved friend sign-ups.

---

## Step 1: Create a Free Supabase Project
1. Sign up or log in at [supabase.com](https://supabase.com/).
2. Click **New Project**, name it `mavis-miniatures`, choose a strong database password, and pick the region closest to you.
3. Wait ~1–2 minutes for the project to finish provisioning.

## Step 2: Create the Database Tables, Approval Trigger & Image Bucket
1. In your Supabase project, open **SQL Editor** in the left sidebar and click **New query**.
2. Copy the entire contents of [`supabase/schema.sql`](supabase/schema.sql) (or apply the migrations in [`supabase/migrations/`](supabase/migrations/)), paste it in, and click **Run**.
3. *(Optional)* Open another query, paste [`supabase/seed.sql`](supabase/seed.sql), and click **Run** to import your 8 existing miniatures.

> **Note:** Ongoing schema changes are managed as versioned SQL migrations in [`supabase/migrations/`](supabase/migrations/) and deployed automatically via GitHub Actions (see Step 6 below).

## Step 3: Enable Email Confirmation & Admin Approval
Friends can sign up with a username, email address, and password. New accounts require both **email confirmation** and **admin approval** before they can upload, edit, or borrow:
1. In Supabase, go to **Authentication -> Sign In / Providers -> Email**:
   - Keep **Allow new users to sign up** **enabled**.
   - **Enable "Confirm email"**.
   - **Disable "Secure email change" (Double confirm email changes)** so existing `@mavis.local` accounts can upgrade to a real email address in **Account Settings** without Supabase trying to mail `@mavis.local`.
2. Go to **Authentication -> URL Configuration**:
   - Set **Site URL** to `https://mavisminiatures.github.io` (or your custom domain).
   - Add **Redirect URLs**:
     - `https://mavisminiatures.github.io/**`
     - `http://localhost:**` *(for local testing)*
3. **Create your own account first** on the website (**Contributor Login -> Request Access**):
   - The very first user created in `public.profiles` is automatically marked `approved = true` and `is_admin = true`.
4. **Approve friends anytime:**
   - Friends click **Contributor Login -> Request Access** on the website, confirm their email via the link sent to their inbox, and wait for approval.
   - When you sign in as admin, a **Users** button (with a pending badge) appears in the header—click **Users -> Approve** (or **Revoke** later). You can also toggle `approved` directly in Supabase **Table Editor -> `profiles`**.

> *(Legacy `@mavis.local` accounts created earlier keep working with their username and password; once they confirm a real email in **Account Settings**, password reset and email notifications unlock automatically.)*

## Step 4: Connect the Frontend
1. In Supabase, go to **Project Settings -> API** (or **Data API** / **API Keys**).
2. Copy your **Project URL** and **anon / public key**.
3. Open [`js/config.js`](js/config.js) and replace the two placeholder strings:
   ```js
   SUPABASE_URL: 'https://your-project-id.supabase.co',
   SUPABASE_ANON_KEY: 'your-anon-public-key',
   ```
4. Commit and push to GitHub. GitHub Pages will serve the updated static site immediately (`.nojekyll` disables Jekyll builds).

> **Note:** Supabase's `anon` key is designed to be public in browser apps—access control is enforced by the Row Level Security (RLS) policies in `supabase/schema.sql`. Never put your `service_role` key in frontend files.

## Step 5: (Optional) Prevent Free-Tier 7-Day Pausing
Supabase pauses free-tier projects after 7 days with zero API requests. A scheduled workflow is already included at [`.github/workflows/supabase-keepalive.yml`](.github/workflows/supabase-keepalive.yml) to ping your database every 4 days:
1. In your GitHub repo, go to **Settings -> Secrets and variables -> Actions**.
2. Add two repository secrets:
   - `SUPABASE_URL` (same Project URL as above)
   - `SUPABASE_ANON_KEY` (same anon public key as above)

---

## Step 6: Automatic Database Schema Deployments (GitHub Actions)
Commits pushed to `master` that add or change files in [`supabase/migrations/`](supabase/migrations/) automatically run [`.github/workflows/supabase-migrations.yml`](.github/workflows/supabase-migrations.yml) using Supabase CLI v3 (`supabase db push --remote --yes`).

### One-Time GitHub Secrets Setup
In your GitHub repo, go to **Settings -> Secrets and variables -> Actions** and add:
- `SUPABASE_ACCESS_TOKEN`: Create a Personal Access Token at [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens).
  - Recommended: use a **scoped PAT** restricted to project `mavis-miniatures` (`quvznysxbtiwtaumkyko`) with **Project Settings** (Read), **Connection Pooling** (Read), **Database** (Read-write), and **Migrations** (Read-write) permissions (or a classic PAT if scoped tokens are not enabled on your account).
- `SUPABASE_DB_PASSWORD`: Your Supabase database password (from when you created the project, or reset under **Project Settings -> Database**).
- *(Optional)* `SUPABASE_PROJECT_ID`: Defaults to `quvznysxbtiwtaumkyko` if omitted.

### Making Future Schema Changes
1. Create a new timestamped SQL migration file in `supabase/migrations/<YYYYMMDDHHMMSS>_<short_description>.sql` (or run `npx supabase migration new <short_description>`).
2. **Never edit a migration file that has already been applied** — always add a new migration file for subsequent changes.
3. Commit and push to `master`. The **Deploy Supabase Migrations** workflow triggers automatically and applies any pending migrations to Supabase.
4. *(Optional)* To preview pending migrations without modifying the remote database, go to **Actions -> Deploy Supabase Migrations -> Run workflow** and check **Preview pending migrations without applying them (`dry_run`)**.

---

## Step 7: Gmail SMTP & Email Notifications Setup
Email confirmations, password resets, and borrow and account approval notifications all send from your Gmail address using a **Google App Password**—no extra server or paid email service required.

### 1. Create a Gmail App Password
1. In your Google Account, enable **2-Step Verification** if it isn't already enabled.
2. Go to **Google Account -> Security -> App passwords** (or search *"App passwords"* in your Google Account).
3. Create an app password named `Mavis Miniatures` and copy the 16-character password.

### 2. Configure Supabase Custom SMTP (Sign-Up Confirmation & Forgot Password)
1. In Supabase, go to **Project Settings -> Authentication -> SMTP Settings** and turn **Enable Custom SMTP** **ON**.
2. Fill in:
   - **Sender email:** your Gmail address (e.g. `you@gmail.com`)
   - **Sender name:** `Mavis' Miniatures`
   - **Host:** `smtp.gmail.com`
   - **Port:** `465` *(with SSL/TLS)*
   - **Username:** your Gmail address
   - **Password:** your 16-character Google App Password
3. *(Optional)* Under **Authentication -> Rate Limits**, raise the email rate limit if multiple friends register together.

### 3. Enable Automatic Borrow & Account Approval Notifications (Transactional Webhook + Fallback)
Database triggers automatically enqueue emails in `public.notification_queue` whenever:
- Someone requests to borrow a miniature (sent to the owner)
- A borrow request is approved, declined, or marked returned (sent to the borrower)
- A new user confirms their email and awaits approval (sent to opted-in admins)
- An admin approves a contributor account (sent to the user)

**Recommended (instant delivery, no Gmail daily cap):**
1. Choose a transactional provider (**Resend**, **Brevo**, or **Postmark**) on a custom domain with SPF/DKIM/DMARC configured.
2. Deploy [`supabase/functions/deliver-notification/index.ts`](supabase/functions/deliver-notification/index.ts):
   ```bash
   supabase functions deploy deliver-notification --no-verify-jwt
   ```
3. Set Supabase Edge Function Secrets: `EMAIL_PROVIDER` (`resend` | `brevo` | `postmark`), `EMAIL_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME`, and `NOTIFICATION_WEBHOOK_SECRET`.
4. Add a Supabase **Database Webhook** on `public.notification_queue` (`INSERT`) pointing to `deliver-notification` with header `x-webhook-secret: <your secret>`.
5. Add `EMAIL_PROVIDER`, `EMAIL_API_KEY`, and `EMAIL_FROM` to GitHub repository secrets so [`.github/workflows/send-notifications.yml`](.github/workflows/send-notifications.yml) uses the same transactional API for retries and automatically prunes old sent/skipped rows via `prune_notification_queue` (no `nodemailer` install needed).

**Legacy Gmail fallback (used only if `EMAIL_PROVIDER` is unset):**
1. In your GitHub repo, go to **Settings -> Secrets and variables -> Actions**.
2. Ensure `SUPABASE_URL` is set, and add `SUPABASE_SERVICE_ROLE_KEY`, `GMAIL_ADDRESS_EMAIL_SENDER`, and `GMAIL_PASSWORD_EMAIL_SENDER`.
3. You can also test delivery immediately from **Actions -> Send Email Notifications -> Run workflow**.

---

## Step 8: Enable AI Auto-Fill (Free Gemini API)
The **Add / Edit Miniature** form includes an **Auto-Fill with AI** button (plus an optional **Auto-fill on photo select** checkbox and 1-click **Undo**) powered by the Supabase Edge Function at [`supabase/functions/analyze-miniature/index.ts`](supabase/functions/analyze-miniature/index.ts).

It checks that the caller is an **approved contributor**, sends the live compendium tags (excluding material/paint tags like `fdm`, `resin`, `hard-plastic`, `painted`, `unpainted`, `primed`, and `test`) so existing tags are reused consistently, and asks Google's **Gemini Flash** API to propose a D&D name, type, size, subtitle, quantity, tags, and short visual note.

### 1. Get a Free Gemini API Key
1. Go to [Google AI Studio API Keys](https://aistudio.google.com/apikey) and sign in with your Google account.
2. Click **Create API key** (no credit card is required for the free tier) and copy the key.

### 2. Save the Key in Supabase Edge Function Secrets
1. In your Supabase project, open **Edge Functions -> Secrets** (or **Project Settings -> Edge Functions -> Secrets**).
2. Add a secret named `GEMINI_API_KEY` with your copied API key.
   - *(Optional)* Add `GEMINI_MODEL` if you want to pin a specific Gemini model ID (for example `gemini-3.5-flash-lite`); otherwise the function automatically tries the latest Flash / Flash-Lite models.
   - *(Optional)* Tune per-user rate limits with `AI_RATE_LIMIT_PER_HOUR` (default `20`) and `AI_RATE_LIMIT_PER_DAY` (default `60`). Usage is tracked in `public.ai_usage_log` via `check_and_record_ai_usage`, and top tags are loaded via the `get_top_miniature_tags` RPC instead of scanning the full `miniatures` table.
3. Never paste `GEMINI_API_KEY` into any frontend file (`js/config.js`, `index.html`, etc.).
4. Re-deploy `analyze-miniature` after updating `supabase/functions/analyze-miniature/index.ts`:
   ```bash
   supabase functions deploy analyze-miniature
   ```

> **Free-tier note:** Free Gemini API usage requires no billing setup and has generous daily limits for a friend group, though Google may use free-tier prompts and images to improve its models. If you hit free-tier quotas or want zero training usage and higher rate limits, link billing in Google AI Studio for Pay-As-You-Go.

---

## Step 9: (Optional) Enable Client Error Monitoring (Sentry Free Tier)
The frontend includes a zero-dependency, opt-in Sentry Envelope reporter in [`js/telemetry.js`](js/telemetry.js) to catch mobile camera, Safari, AI Auto-Fill, and auth callback edge cases in production.

- When unset, telemetry is completely inactive with zero network requests and zero third-party SDK overhead.
- Sensitive query/hash parameters (`code`, `access_token`, `refresh_token`, `token`, `password`, `email`, `error_description`) are automatically scrubbed before sending, and user context only includes an opaque ID and role (`admin`, `contributor`, or `pending`) — never usernames or email addresses.

To enable it:
1. Create a free Browser JavaScript project at [sentry.io](https://sentry.io/) and copy its **DSN**.
2. In your GitHub repository, go to **Settings -> Secrets and variables -> Actions -> Variables**.
3. Add a repository variable named `VITE_SENTRY_DSN` with your copied DSN.
4. Push to `master` (or re-run **Deploy to GitHub Pages**). The build workflow automatically injects `VITE_SENTRY_DSN` during `vite build`.

---

## Step 10: Hardened Username Sign-In & Password Reset (`auth-helper`)
To prevent unauthenticated email enumeration, `public.resolve_login_email` and `public.resolve_password_reset_email` are restricted to `service_role`. Username sign-in and password-reset requests go through the server-side Edge Function at [`supabase/functions/auth-helper/index.ts`](supabase/functions/auth-helper/index.ts), which returns generic password-reset responses.

Deploy it with JWT verification disabled (since callers are signed out):
```bash
supabase functions deploy auth-helper --no-verify-jwt
```
