import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE_URL = "https://mavisminiatures.github.io";
const MAX_ATTEMPTS = 3;
const BORROW_EVENTS = new Set([
  "borrow_requested",
  "borrow_approved",
  "borrow_declined",
  "borrow_returned",
]);

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function isRealEmail(email: unknown): boolean {
  const clean = String(email ?? "")
    .trim()
    .toLowerCase();
  return (
    clean.length > 0 &&
    clean.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) &&
    !clean.endsWith("@mavis.local")
  );
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderEmailHtml(subject: string, greeting: string, bodyText: string, ctaUrl: string): string {
  const paragraphs = bodyText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map(
      (line) =>
        `<p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#241c15;">${escapeHtml(line)}</p>`
    )
    .join("");
  return [
    "<!DOCTYPE html>",
    '<html lang="en"><head><meta charset="utf-8" /></head>',
    '<body style="margin:0;padding:0;background:#f6efe0;font-family:Georgia,Times New Roman,serif;color:#241c15;">',
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f6efe0;padding:24px 12px;"><tr><td align="center">',
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;background:#fdf1dc;border:1px solid #cbb799;border-top:5px solid #7a200d;border-bottom:5px solid #7a200d;">',
    '<tr><td style="height:4px;background:#e69a28;font-size:0;line-height:0;">&nbsp;</td></tr>',
    `<tr><td style="padding:0;background:#7a200d;text-align:center;"><a href="${SITE_URL}/"><img src="${SITE_URL}/brand/email-banner.png" alt="Mavis&#39; Miniatures" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0;" /></a></td></tr>`,
    '<tr><td style="padding:22px 26px 24px;">',
    `<h1 style="margin:0 0 12px;font-size:21px;color:#7a200d;">${escapeHtml(subject)}</h1>`,
    `<p style="margin:0 0 12px;font-size:15px;color:#241c15;">${escapeHtml(greeting)}</p>`,
    paragraphs,
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 8px;"><tr><td style="background:#7a0505;border-radius:3px;"><a href="${escapeHtml(ctaUrl)}" style="display:inline-block;padding:10px 20px;font-family:system-ui,sans-serif;font-size:14px;font-weight:700;color:#f8dcc3;text-decoration:none;">Open Mavis&#39; Miniatures</a></td></tr></table>`,
    "</td></tr>",
    '<tr><td style="padding:12px 26px;background:#faf5ea;border-top:1px solid #cbb799;font-family:system-ui,sans-serif;font-size:12px;color:#625344;">Mavis&#39; Miniatures &mdash; Collaborative D&amp;D Miniature Compendium</td></tr>',
    "</table></td></tr></table></body></html>",
  ].join("\n");
}

function shouldSendToProfile(
  profile: Record<string, unknown> | null,
  eventType: string
): { ok: boolean; reason: string } {
  if (!profile) return { ok: false, reason: "Recipient profile not found." };
  if (!isRealEmail(profile.email) || !profile.email_confirmed_at) {
    return { ok: false, reason: "Recipient email is not confirmed." };
  }
  if (eventType === "admin_approval_request") {
    if (profile.is_admin !== true) return { ok: false, reason: "Recipient is not an admin." };
    if (profile.notify_admin_approvals === false) {
      return { ok: false, reason: "Recipient opted out of admin approval notifications." };
    }
    return { ok: true, reason: "" };
  }
  if (eventType === "feedback_submitted") {
    if (profile.is_admin !== true) return { ok: false, reason: "Recipient is not an admin." };
    return { ok: true, reason: "" };
  }
  if (BORROW_EVENTS.has(eventType) && profile.notify_borrow_requests === false) {
    return { ok: false, reason: "Recipient opted out of borrow notifications." };
  }
  return { ok: true, reason: "" };
}

function resolveCtaUrl(eventType: string): string {
  if (eventType === "borrow_requested") return `${SITE_URL}/?modal=loans&tab=incoming`;
  if (eventType === "borrow_approved" || eventType === "borrow_returned") {
    return `${SITE_URL}/?modal=loans&tab=mine`;
  }
  if (eventType === "admin_approval_request") return `${SITE_URL}/?modal=users`;
  if (eventType === "feedback_submitted") return `${SITE_URL}/?modal=faq&tab=feedback`;
  return `${SITE_URL}/`;
}

async function sendTransactionalEmail({
  provider,
  apiKey,
  from,
  fromName,
  to,
  subject,
  text,
  html,
}: {
  provider: string;
  apiKey: string;
  from: string;
  fromName: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<void> {
  const cleanProvider = provider.trim().toLowerCase();
  let url = "";
  let headers: Record<string, string> = { "Content-Type": "application/json" };
  let body: Record<string, unknown> = {};

  if (cleanProvider === "resend") {
    url = "https://api.resend.com/emails";
    headers.Authorization = `Bearer ${apiKey}`;
    body = { from: `${fromName} <${from}>`, to: [to], subject, text, html };
  } else if (cleanProvider === "brevo") {
    url = "https://api.brevo.com/v3/smtp/email";
    headers["api-key"] = apiKey;
    body = {
      sender: { name: fromName, email: from },
      to: [{ email: to }],
      subject,
      textContent: text,
      htmlContent: html,
    };
  } else if (cleanProvider === "postmark") {
    url = "https://api.postmarkapp.com/email";
    headers["X-Postmark-Server-Token"] = apiKey;
    body = {
      From: `${fromName} <${from}>`,
      To: to,
      Subject: subject,
      TextBody: text,
      HtmlBody: html,
    };
  } else {
    throw new Error(`Unsupported EMAIL_PROVIDER: ${cleanProvider}`);
  }

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`${cleanProvider} API ${res.status}: ${detail || res.statusText}`);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  const expectedSecret = (Deno.env.get("NOTIFICATION_WEBHOOK_SECRET") ?? "").trim();
  const providedSecret = (req.headers.get("x-webhook-secret") ?? "").trim();
  if (!expectedSecret || !providedSecret || !constantTimeEquals(providedSecret, expectedSecret)) {
    return jsonResponse({ error: "Unauthorized webhook request." }, 401);
  }

  const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
  const serviceRoleKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
  const provider = (Deno.env.get("EMAIL_PROVIDER") ?? "").trim().toLowerCase();
  const apiKey = (Deno.env.get("EMAIL_API_KEY") ?? "").trim();
  const fromEmail = (Deno.env.get("EMAIL_FROM") ?? "").trim();
  const fromName = (Deno.env.get("EMAIL_FROM_NAME") ?? "Mavis' Miniatures").trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Supabase service role credentials missing." }, 500);
  }
  if (!provider || !apiKey || !fromEmail) {
    return jsonResponse(
      {
        error:
          "Transactional email not configured. Set EMAIL_PROVIDER, EMAIL_API_KEY, and EMAIL_FROM.",
      },
      503
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body." }, 400);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const deliverRow = async (rawId: string): Promise<"sent" | "skipped" | "failed"> => {
    const { data: claimed, error: claimErr } = await supabase.rpc(
      "claim_notification_for_delivery",
      { p_notification_id: rawId }
    );
    if (claimErr || !claimed || !(claimed as { id?: string }).id) {
      return "skipped";
    }
    const item = claimed as Record<string, unknown>;
    const { data: profile } = await supabase
      .from("profiles")
      .select(
        "id, username, email, email_confirmed_at, is_admin, notify_borrow_requests, notify_admin_approvals"
      )
      .eq("id", item.recipient_id)
      .maybeSingle();

    const check = shouldSendToProfile(
      profile as Record<string, unknown> | null,
      String(item.event_type ?? "")
    );
    if (!check.ok) {
      await supabase
        .from("notification_queue")
        .update({ status: "skipped", last_error: check.reason })
        .eq("id", rawId);
      return "skipped";
    }

    const recipient = profile as Record<string, unknown>;
    const subject = String(item.subject ?? "Mavis' Miniatures Notice").trim();
    const text = String(item.body_text ?? "").trim();
    const greeting = `Hi ${String(recipient.username ?? "").trim() || "Adventurer"},`;
    const html = renderEmailHtml(subject, greeting, text, resolveCtaUrl(String(item.event_type ?? "")));

    try {
      await sendTransactionalEmail({
        provider,
        apiKey,
        from: fromEmail,
        fromName,
        to: String(recipient.email),
        subject,
        text,
        html,
      });
      await supabase
        .from("notification_queue")
        .update({ status: "sent", sent_at: new Date().toISOString(), last_error: null })
        .eq("id", rawId);
      return "sent";
    } catch (err) {
      const attempts = Number(item.attempts ?? 1);
      await supabase
        .from("notification_queue")
        .update({
          status: attempts >= MAX_ATTEMPTS ? "failed" : "pending",
          last_error: String((err as Error)?.message ?? err).slice(0, 500),
        })
        .eq("id", rawId);
      console.error(`[deliver-notification] Failed ${rawId}:`, err);
      return "failed";
    }
  };

  if (body.mode === "flush_pending") {
    const { data: pending } = await supabase
      .from("notification_queue")
      .select("id")
      .eq("status", "pending")
      .lt("attempts", MAX_ATTEMPTS)
      .order("created_at", { ascending: true })
      .limit(25);
    const ids = (pending || []).map((r) => String(r.id));
    let sent = 0;
    let skipped = 0;
    let failed = 0;
    for (let i = 0; i < ids.length; i += 5) {
      const results = await Promise.all(ids.slice(i, i + 5).map(deliverRow));
      for (const r of results) {
        if (r === "sent") sent += 1;
        else if (r === "skipped") skipped += 1;
        else failed += 1;
      }
    }
    const pruneDays = Math.min(365, Math.max(1, Number.parseInt(String(body.prune_days ?? 30), 10) || 30));
    const { data: pruned } = await supabase.rpc("prune_notification_queue", {
      p_retention_days: pruneDays,
    });
    return jsonResponse({ ok: true, sent, skipped, failed, pruned: pruned ?? 0 });
  }

  if (
    body.type === "INSERT" &&
    body.table === "notification_queue" &&
    body.record &&
    typeof body.record === "object"
  ) {
    const id = String((body.record as { id?: unknown }).id ?? "").trim();
    if (!id) return jsonResponse({ ok: true, skipped: true });
    const outcome = await deliverRow(id);
    return jsonResponse({ ok: outcome !== "failed", outcome }, outcome === "failed" ? 502 : 200);
  }

  return jsonResponse({ ok: true, skipped: true, reason: "ignored_event" });
});
