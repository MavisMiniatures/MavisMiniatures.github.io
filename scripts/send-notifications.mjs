import { appendFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderNotificationEmail } from './notification-templates.mjs';

const MAX_BATCH = 25;
const MAX_ATTEMPTS = 3;
const BORROW_EVENTS = new Set([
  'borrow_requested',
  'borrow_approved',
  'borrow_declined',
  'borrow_returned',
]);

function writeGithubOutput(key, value) {
  const outPath = process.env.GITHUB_OUTPUT;
  if (!outPath) return;
  appendFileSync(outPath, `${key}=${value}\n`, 'utf8');
}

function getMissingEnv() {
  const required = [
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'GMAIL_ADDRESS_EMAIL_SENDER',
    'GMAIL_PASSWORD_EMAIL_SENDER',
  ];
  return required.filter((name) => !String(process.env[name] ?? '').trim());
}

function isRealEmail(email) {
  const clean = String(email ?? '')
    .trim()
    .toLowerCase();
  return (
    clean.length > 0 &&
    clean.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) &&
    !clean.endsWith('@mavis.local')
  );
}

export function buildSupabaseRestUrl(baseUrl, path) {
  const cleanBase = String(baseUrl ?? '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/rest\/v1$/i, '');
  const cleanPath = String(path ?? '').replace(/^\/+/, '');
  return `${cleanBase}/rest/v1/${cleanPath}`;
}

export function buildSupabaseRestHeaders(serviceKey, extraHeaders = {}) {
  const key = String(serviceKey ?? '').trim();
  const headers = {
    apikey: key,
    'Content-Type': 'application/json',
    ...(extraHeaders || {}),
  };
  if (!key.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

async function supabaseRest(baseUrl, serviceKey, path, options = {}) {
  const url = buildSupabaseRestUrl(baseUrl, path);
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers: buildSupabaseRestHeaders(serviceKey, options.headers),
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Supabase REST ${res.status}: ${text || res.statusText}`);
  }

  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function shouldSendToProfile(profile, eventType) {
  if (!profile) return { ok: false, reason: 'Recipient profile not found.' };
  if (!isRealEmail(profile.email) || !profile.email_confirmed_at) {
    return { ok: false, reason: 'Recipient email is not confirmed.' };
  }
  if (eventType === 'admin_approval_request') {
    if (profile.is_admin !== true) {
      return { ok: false, reason: 'Recipient is not an admin.' };
    }
    if (profile.notify_admin_approvals === false) {
      return {
        ok: false,
        reason: 'Recipient opted out of admin approval notifications.',
      };
    }
    return { ok: true, reason: '' };
  }
  if (eventType === 'feedback_submitted') {
    if (profile.is_admin !== true) {
      return { ok: false, reason: 'Recipient is not an admin.' };
    }
    return { ok: true, reason: '' };
  }
  if (BORROW_EVENTS.has(eventType)) {
    if (profile.notify_borrow_requests === false) {
      return { ok: false, reason: 'Recipient opted out of borrow notifications.' };
    }
    return { ok: true, reason: '' };
  }
  return { ok: true, reason: '' };
}

async function runCheck() {
  const missing = getMissingEnv();
  if (missing.length > 0) {
    console.log(`Notification worker skipped: missing env/secrets (${missing.join(', ')}).`);
    writeGithubOutput('has_pending', 'false');
    return;
  }

  const baseUrl = process.env.SUPABASE_URL.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
  const rows = await supabaseRest(
    baseUrl,
    serviceKey,
    `notification_queue?status=eq.pending&attempts=lt.${MAX_ATTEMPTS}&select=id&limit=1`
  );

  const hasPending = Array.isArray(rows) && rows.length > 0;
  console.log(
    hasPending ? 'Pending email notifications found.' : 'No pending email notifications.'
  );
  writeGithubOutput('has_pending', hasPending ? 'true' : 'false');
}

async function runSend() {
  const missing = getMissingEnv();
  if (missing.length > 0) {
    console.log(`Notification worker skipped: missing env/secrets (${missing.join(', ')}).`);
    return;
  }

  const baseUrl = process.env.SUPABASE_URL.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
  const gmailUser = process.env.GMAIL_ADDRESS_EMAIL_SENDER.trim();
  const gmailPass = process.env.GMAIL_PASSWORD_EMAIL_SENDER.trim();

  const queue = await supabaseRest(
    baseUrl,
    serviceKey,
    `notification_queue?status=eq.pending&attempts=lt.${MAX_ATTEMPTS}&order=created_at.asc&limit=${MAX_BATCH}&select=id,recipient_id,event_type,subject,body_text,payload,attempts`
  );

  if (!Array.isArray(queue) || queue.length === 0) {
    console.log('No pending notifications to deliver.');
    return;
  }

  const recipientIds = Array.from(new Set(queue.map((item) => item.recipient_id).filter(Boolean)));
  const profiles =
    recipientIds.length > 0
      ? await supabaseRest(
          baseUrl,
          serviceKey,
          `profiles?id=in.(${recipientIds.join(',')})&select=id,username,email,email_confirmed_at,is_admin,notify_borrow_requests,notify_admin_approvals`
        )
      : [];

  const profilesById = new Map((profiles || []).map((p) => [p.id, p]));

  const require = createRequire(import.meta.url);
  const nodemailer = require('nodemailer');
  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: gmailUser,
      pass: gmailPass,
    },
  });

  let sentCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const item of queue) {
    const profile = profilesById.get(item.recipient_id);
    const check = shouldSendToProfile(profile, item.event_type);

    if (!check.ok) {
      await supabaseRest(
        baseUrl,
        serviceKey,
        `notification_queue?id=eq.${encodeURIComponent(item.id)}`,
        {
          method: 'PATCH',
          body: {
            status: 'skipped',
            last_error: check.reason,
          },
        }
      );
      skippedCount += 1;
      continue;
    }

    try {
      const rendered = renderNotificationEmail(item, profile);
      await transporter.sendMail({
        from: `"Mavis' Miniatures" <${gmailUser}>`,
        to: profile.email,
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
      });

      await supabaseRest(
        baseUrl,
        serviceKey,
        `notification_queue?id=eq.${encodeURIComponent(item.id)}`,
        {
          method: 'PATCH',
          body: {
            status: 'sent',
            sent_at: new Date().toISOString(),
            last_error: null,
          },
        }
      );
      sentCount += 1;
    } catch (err) {
      const nextAttempts = (Number(item.attempts) || 0) + 1;
      await supabaseRest(
        baseUrl,
        serviceKey,
        `notification_queue?id=eq.${encodeURIComponent(item.id)}`,
        {
          method: 'PATCH',
          body: {
            attempts: nextAttempts,
            status: nextAttempts >= MAX_ATTEMPTS ? 'failed' : 'pending',
            last_error: String(err?.message || err).slice(0, 500),
          },
        }
      );
      failedCount += 1;
      console.error(`Failed notification ${item.id}:`, err?.message || err);
    }
  }

  console.log(
    `Notification batch complete: sent=${sentCount}, skipped=${skippedCount}, failed=${failedCount}.`
  );
  if (failedCount > 0 && sentCount === 0) {
    process.exitCode = 1;
  }
}

function isDirectExecution() {
  if (!process.argv[1]) return false;
  const entry = resolve(process.argv[1]);
  const self = resolve(fileURLToPath(import.meta.url));
  return process.platform === 'win32' ? entry.toLowerCase() === self.toLowerCase() : entry === self;
}

if (isDirectExecution()) {
  const isCheckMode = process.argv.includes('--check');
  Promise.resolve(isCheckMode ? runCheck() : runSend()).catch((err) => {
    console.error('Notification worker error:', err?.message || err);
    process.exitCode = 1;
  });
}
