import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const DEFAULT_ORIGIN = "https://mavisminiatures.github.io";
const DEFAULT_REDIRECT = `${DEFAULT_ORIGIN}/?auth=recovery`;
const USERNAME_EMAIL_DOMAIN = "mavis.local";

function resolveAllowedOrigin(origin: string | null): string {
  if (!origin) return DEFAULT_ORIGIN;
  if (origin === DEFAULT_ORIGIN) return origin;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    return origin;
  }
  return DEFAULT_ORIGIN;
}

function buildCorsHeaders(origin: string | null): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": resolveAllowedOrigin(origin),
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function sanitizeRedirectTo(rawUrl: unknown): string {
  const clean = String(rawUrl ?? "").trim();
  if (!clean) return DEFAULT_REDIRECT;
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return DEFAULT_REDIRECT;
  }
  if (parsed.origin === DEFAULT_ORIGIN) {
    return parsed.toString();
  }
  if (
    parsed.protocol === "http:" &&
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
  ) {
    return parsed.toString();
  }
  return DEFAULT_REDIRECT;
}

function usernameToSyntheticEmail(username: string): string {
  const slug = username
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "user"}@${USERNAME_EMAIL_DOMAIN}`;
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req.headers.get("Origin"));

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405, corsHeaders);
  }

  const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").replace(
    /\/+$/,
    ""
  );
  const supabaseAnonKey = (Deno.env.get("SUPABASE_ANON_KEY") ?? "").trim();
  const serviceRoleKey = (
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
  ).trim();

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse(
      { error: "Supabase environment variables are missing." },
      500,
      corsHeaders
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body." }, 400, corsHeaders);
  }

  const action = String(body.action ?? "")
    .trim()
    .toLowerCase();
  const identifier = String(body.identifier ?? "").trim();

  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const anonClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (action === "sign_in") {
    const password = typeof body.password === "string" ? body.password : "";
    if (!identifier || !password) {
      return jsonResponse(
        { error: "Username/email and password are required." },
        400,
        corsHeaders
      );
    }

    const isEmailInput = identifier.includes("@");
    let email = "";
    if (isEmailInput) {
      email = identifier.toLowerCase();
    } else {
      const { data: resolvedEmail } = await serviceClient.rpc(
        "resolve_login_email",
        { login_identifier: identifier }
      );
      if (typeof resolvedEmail === "string" && resolvedEmail.includes("@")) {
        email = resolvedEmail.trim().toLowerCase();
      } else {
        email = usernameToSyntheticEmail(identifier);
      }
    }

    const { data, error } = await anonClient.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data?.session) {
      const msg = String(error?.message ?? "").toLowerCase();
      if (msg.includes("email not confirmed")) {
        return jsonResponse(
          {
            error: "Please confirm your email address before signing in.",
            code: "EMAIL_NOT_CONFIRMED",
            ...(isEmailInput ? { email } : {}),
          },
          403,
          corsHeaders
        );
      }
      return jsonResponse(
        {
          error: "Invalid login credentials.",
          code: "INVALID_CREDENTIALS",
        },
        401,
        corsHeaders
      );
    }

    return jsonResponse(
      {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      },
      200,
      corsHeaders
    );
  }

  if (action === "password_reset") {
    if (!identifier) {
      return jsonResponse(
        { error: "Please enter your username or email address." },
        400,
        corsHeaders
      );
    }

    const redirectTo = sanitizeRedirectTo(body.redirect_to);
    try {
      const { data: eligibility } = await serviceClient.rpc(
        "resolve_password_reset_email",
        { login_identifier: identifier }
      );
      if (
        eligibility &&
        typeof eligibility === "object" &&
        (eligibility as { eligible?: boolean; email?: string }).eligible &&
        typeof (eligibility as { email?: string }).email === "string"
      ) {
        const targetEmail = (eligibility as { email: string }).email
          .trim()
          .toLowerCase();
        const { error } = await anonClient.auth.resetPasswordForEmail(
          targetEmail,
          { redirectTo }
        );
        if (error) {
          console.warn("[auth-helper] resetPasswordForEmail failed:", error.message);
        }
      }
    } catch (err) {
      console.warn("[auth-helper] password_reset lookup error:", err);
    }

    // Always return a generic 200 response so callers cannot enumerate accounts.
    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  return jsonResponse({ error: "Unsupported action." }, 400, corsHeaders);
});
