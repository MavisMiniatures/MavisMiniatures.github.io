import { appendFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderNotificationEmail } from './notification-templates.mjs';

const MAX_BATCH = 25;
const MAX_ATTEMPTS = 3;
const SEND_CONCURRENCY = 5;
const DEFAULT_PRUNE_DAYS = 30;
const BORROW_EVENTS = new Set([
  'borrow_requested',
  'borrow_approved',
  'borrow_declined',
  'borrow_returned',
]);

export function buildTransactionalEmailRequest({
  provider,
  apiKey,
  from,
  fromName = "Mavis' Miniatures",
  to,
  subject,
  text,
  html,
}) {
  const cleanProvider = String(provider ?? '')
    .trim()
    .toLowerCase();
  const cleanKey = String(apiKey ?? '').trim();
  const cleanFrom = String(from ?? '').trim();
  const cleanFromName = String(fromName ?? "Mavis' Miniatures").trim() || "Mavis' Miniatures";
  const cleanTo = String(to ?? '').trim();

  if (!cleanKey || !cleanFrom || !cleanTo) {
    throw new Error('Transactional email requires apiKey, from, and to.');
  }

  if (cleanProvider === 'resend') {
    return {
      url: 'https://api.resend.com/emails',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cleanKey}`,
      },
      body: {
        from: `${cleanFromName} <${cleanFrom}>`,
        to: [cleanTo],
        subject,
        text,
        html,
      },
    };
  }

  if (cleanProvider === 'brevo') {
    return {
      url: 'https://api.brevo.com/v3/smtp/email',
      headers: {
        'Content-Type': 'application/json',
        'api-key': cleanKey,
      },
      body: {
        sender: { name: cleanFromName, email: cleanFrom },
        to: [{ email: cleanTo }],
        subject,
        textContent: text,
        htmlContent: html,
      },
    };
  }

  if (cleanProvider === 'postmark') {
    return {
      url: 'https://api.postmarkapp.com/email',
      headers: {
        'Content-Type': 'application/json',
        'X-Postmark-Server-Token': cleanKey,
      },
      body: {
        From: `${cleanFromName} <${cleanFrom}>`,
        To: cleanTo,
        Subject: subject,
        TextBody: text,
        HtmlBody: html,
      },
    };
  }

  throw new Error(
    `Unsupported EMAIL_PROVIDER: "${cleanProvider}". Use resend, brevo, or postmark.`
  );
}

function getEmailTransportMode() {
  const provider = String(process.env.EMAIL_PROVIDER ?? '')
    .trim()
    .toLowerCase();
  const apiKey = String(process.env.EMAIL_API_KEY ?? '').trim();
  const fromEmail = String(process.env.EMAIL_FROM ?? '').trim();
  if (provider && apiKey && fromEmail) {
    return 'transactional';
  }
  const gmailUser = String(process.env.GMAIL_ADDRESS_EMAIL_SENDER ?? '').trim();
  const gmailPass = String(process.env.GMAIL_PASSWORD_EMAIL_SENDER ?? '').trim();
  if (gmailUser && gmailPass) {
    return 'gmail';
  }
  return 'none';
}

function writeGithubOutput(key, value) {
  const outPath = process.env.GITHUB_OUTPUT;
  if (!outPath) return;
  appendFileSync(outPath, `${key}=${value}\n`, 'utf8');
}

function getMissingEnv({ requireTransport = true } = {}) {
  const missing = [];
  if (!String(process.env.SUPABASE_URL ?? '').trim()) missing.push('SUPABASE_URL');
  if (!String(process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim()) {
    missing.push('SUPABASE_SERVICE_ROLE_KEY');
  }
  if (requireTransport && getEmailTransportMode() === 'none') {
    missing.push(
      'EMAIL_PROVIDER+EMAIL_API_KEY+EMAIL_FROM (or legacy GMAIL_ADDRESS_EMAIL_SENDER+GMAIL_PASSWORD_EMAIL_SENDER)'
    );
  }
  return missing;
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

async function runPrune() {
  const missing = getMissingEnv({ requireTransport: false });
  if (missing.length > 0) {
    console.log(`Notification prune skipped: missing env/secrets (${missing.join(', ')}).`);
    return 0;
  }
  const baseUrl = process.env.SUPABASE_URL.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
  const retentionDays = Math.min(
    365,
    Math.max(
      1,
      Number.parseInt(process.env.NOTIFICATION_RETENTION_DAYS || '', 10) || DEFAULT_PRUNE_DAYS
    )
  );
  try {
    const deleted = await supabaseRest(baseUrl, serviceKey, 'rpc/prune_notification_queue', {
      method: 'POST',
      body: { p_retention_days: retentionDays },
    });
    const count = Number(deleted) || 0;
    console.log(`Pruned ${count} old notification_queue row(s) (retention=${retentionDays}d).`);
    return count;
  } catch (err) {
    const msg = String(err?.message || err);
    if (msg.includes('404') || msg.includes('PGRST202')) {
      console.log('Notification prune skipped: prune_notification_queue RPC not deployed yet.');
      return 0;
    }
    throw err;
  }
}

async function runCheck() {
  const missing = getMissingEnv();
  if (missing.length > 0) {
    console.log(`Notification worker skipped: missing env/secrets (${missing.join(', ')}).`);
    writeGithubOutput('has_pending', 'false');
    writeGithubOutput('transport', 'none');
    return;
  }

  const transport = getEmailTransportMode();
  const baseUrl = process.env.SUPABASE_URL.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
  const rows = await supabaseRest(
    baseUrl,
    serviceKey,
    `notification_queue?status=eq.pending&attempts=lt.${MAX_ATTEMPTS}&select=id&limit=1`
  );

  const hasPending = Array.isArray(rows) && rows.length > 0;
  console.log(
    hasPending
      ? `Pending email notifications found (transport=${transport}).`
      : `No pending email notifications (transport=${transport}).`
  );
  writeGithubOutput('has_pending', hasPending ? 'true' : 'false');
  writeGithubOutput('transport', transport);
}

async function runSend() {
  const missing = getMissingEnv();
  if (missing.length > 0) {
    console.log(`Notification worker skipped: missing env/secrets (${missing.join(', ')}).`);
    return;
  }

  const transport = getEmailTransportMode();
  const baseUrl = process.env.SUPABASE_URL.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY.trim();

  const queue = await supabaseRest(
    baseUrl,
    serviceKey,
    `notification_queue?status=eq.pending&attempts=lt.${MAX_ATTEMPTS}&order=created_at.asc&limit=${MAX_BATCH}&select=id,recipient_id,event_type,subject,body_text,payload,attempts`
  );

  if (!Array.isArray(queue) || queue.length === 0) {
    console.log('No pending notifications to deliver.');
    await runPrune();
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

  let sendEmail = null;
  if (transport === 'transactional') {
    const provider = process.env.EMAIL_PROVIDER.trim().toLowerCase();
    const apiKey = process.env.EMAIL_API_KEY.trim();
    const fromEmail = process.env.EMAIL_FROM.trim();
    const fromName = (process.env.EMAIL_FROM_NAME || "Mavis' Miniatures").trim();
    sendEmail = async ({ to, subject, text, html }) => {
      const req = buildTransactionalEmailRequest({
        provider,
        apiKey,
        from: fromEmail,
        fromName,
        to,
        subject,
        text,
        html,
      });
      const res = await fetch(req.url, {
        method: 'POST',
        headers: req.headers,
        body: JSON.stringify(req.body),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(`${provider} API ${res.status}: ${detail || res.statusText}`);
      }
    };
  } else {
    const gmailUser = process.env.GMAIL_ADDRESS_EMAIL_SENDER.trim();
    const gmailPass = process.env.GMAIL_PASSWORD_EMAIL_SENDER.trim();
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
    sendEmail = ({ to, subject, text, html }) =>
      transporter.sendMail({
        from: `"Mavis' Miniatures" <${gmailUser}>`,
        to,
        subject,
        text,
        html,
      });
  }

  let sentCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  const processItem = async (item) => {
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
      return;
    }

    try {
      const rendered = renderNotificationEmail(item, profile);
      await sendEmail({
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
  };

  for (let i = 0; i < queue.length; i += SEND_CONCURRENCY) {
    await Promise.all(queue.slice(i, i + SEND_CONCURRENCY).map(processItem));
  }

  console.log(
    `Notification batch complete (transport=${transport}): sent=${sentCount}, skipped=${skippedCount}, failed=${failedCount}.`
  );
  await runPrune();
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
  const isPruneMode = process.argv.includes('--prune');
  Promise.resolve(isCheckMode ? runCheck() : isPruneMode ? runPrune() : runSend()).catch((err) => {
    console.error('Notification worker error:', err?.message || err);
    process.exitCode = 1;
  });
}
