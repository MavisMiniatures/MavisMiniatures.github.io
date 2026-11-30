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

## Step 3: Enable Self Sign-Up with Admin Approval
Friends can request access themselves on the website, and nothing can be uploaded, edited, or deleted until you approve them:
1. In Supabase, go to **Authentication -> Sign In / Providers -> Email**:
   - Keep **Allow new users to sign up** **enabled**.
   - **Disable "Confirm email"** so friends can sign up with a simple username (like `alex`) and password without needing a real email address (the app converts `alex` to `alex@mavis.local`).
2. **Create your own account first** on the website (**Contributor Login -> Request Access**):
   - The very first user created in `public.profiles` is automatically marked `approved = true` and `is_admin = true`.
3. **Approve friends anytime:**
   - Friends click **Contributor Login -> Request Access** on the website. They see a *"Pending Approval"* banner and cannot upload yet.
   - When you sign in as admin, a **Users** button (with a pending badge) appears in the header—click **Users -> Approve** (or **Revoke** later). You can also toggle `approved` directly in Supabase **Table Editor -> `profiles`**.

> *(If you created a user in Supabase before running `schema.sql`, promote yourself in SQL Editor with:* `update public.profiles set approved = true, is_admin = true where email = 'yourname@mavis.local';`*)*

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
