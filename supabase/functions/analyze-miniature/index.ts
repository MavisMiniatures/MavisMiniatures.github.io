import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CREATURE_TYPES = [
  "Aberration",
  "Beast",
  "Celestial",
  "Construct",
  "Dragon",
  "Elemental",
  "Fey",
  "Fiend",
  "Giant",
  "Humanoid",
  "Monstrosity",
  "Ooze",
  "Plant",
  "Undead",
  "Terrain",
  "Other",
] as const;

const SIZES = [
  "Tiny",
  "Small",
  "Medium",
  "Large",
  "Huge",
  "Gargantuan",
] as const;

const FORBIDDEN_TAGS = [
  "fdm",
  "resin",
  "hard-plastic",
  "painted",
  "unpainted",
  "primed",
  "test",
] as const;

const FORBIDDEN_TAG_SET = new Set<string>(FORBIDDEN_TAGS);
const ALLOWED_MIME_TYPES = new Set<string>([
  "image/jpeg",
  "image/webp",
  "image/png",
]);
const MAX_BASE64_CHARS = 2_800_000;
const MAX_FETCH_BYTES = 2 * 1024 * 1024;
const MAX_EXISTING_TAGS = 150;
const DEFAULT_ORIGIN = "https://mavisminiatures.github.io";
const DEFAULT_HOURLY_RATE_LIMIT = 20;
const DEFAULT_DAILY_RATE_LIMIT = 60;

function parsePositiveIntEnv(name: string, fallback: number): number {
  const parsed = Number.parseInt((Deno.env.get(name) ?? "").trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function isMissingRpcError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = String(err.code ?? "").toUpperCase();
  const message = String(err.message ?? "").toLowerCase();
  return (
    code === "42883" ||
    code === "PGRST202" ||
    message.includes("could not find the function")
  );
}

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

function normalizeTag(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, "-")
    .replace(/[^a-z0-9/-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeTags(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
    ? raw.split(",")
    : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const clean = normalizeTag(item);
    if (!clean || FORBIDDEN_TAG_SET.has(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 10) break;
  }
  return out.sort((a, b) => a.localeCompare(b));
}

function matchAllowed(value: unknown, allowed: readonly string[]): string {
  const needle = String(value ?? "").trim().toLowerCase();
  if (!needle) return "";
  return allowed.find((item) => item.toLowerCase() === needle) ?? "";
}

function sanitizeSuggestion(raw: Record<string, unknown>) {
  const parsedQty = Number.parseInt(String(raw.quantity ?? 1), 10);
  const quantity = Number.isFinite(parsedQty)
    ? Math.min(99, Math.max(1, parsedQty))
    : 1;

  return {
    name: String(raw.name ?? "").trim().slice(0, 80),
    creature_type: matchAllowed(raw.creature_type, CREATURE_TYPES),
    size: matchAllowed(raw.size, SIZES),
    subtitle: String(raw.subtitle ?? "").trim().slice(0, 100),
    quantity,
    tags: normalizeTags(raw.tags),
    notes: String(raw.notes ?? "").trim().slice(0, 280),
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    let piece = "";
    for (let j = 0; j < chunk.length; j++) {
      piece += String.fromCharCode(chunk[j]);
    }
    binary += piece;
  }
  return btoa(binary);
}

function collectExistingTags(rows: Array<{ tags?: unknown }>): string[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!Array.isArray(row.tags)) continue;
    for (const rawTag of row.tags) {
      const clean = normalizeTag(rawTag);
      if (!clean || FORBIDDEN_TAG_SET.has(clean)) continue;
      counts.set(clean, (counts.get(clean) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_EXISTING_TAGS)
    .map(([tag]) => tag);
}

function sanitizeNameHint(raw: unknown): string {
  return String(raw ?? "")
    .replace(/[\x00-\x1F\x7F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

function buildPrompt(existingTags: string[], nameHint = ""): string {
  const tagList =
    existingTags.length > 0 ? existingTags.join(", ") : "(none yet)";
  const nameSection = nameHint
    ? [
        `Contributor-provided Name: "${nameHint}"`,
        "- Treat this contributor-provided Name as authoritative context for identifying the miniature (such as a specific D&D creature, character, or custom name).",
        "- Keep this Name as the `name` value and tailor `creature_type`, `size`, `subtitle`, `quantity`, `tags`, and `notes` to match both the photo and this Name.",
      ]
    : [
        "- name: Concise D&D name (plural if multiple miniatures of the same type are in the photo, e.g. 'Hyenas', 'Scarecrows').",
      ];
  return [
    "You are cataloging tabletop D&D 5e miniatures for a shared compendium.",
    "Inspect the photo carefully and propose accurate metadata for the form.",
    "",
    "Rules:",
    ...nameSection,
    `- creature_type: MUST be exactly one of: ${CREATURE_TYPES.join(", ")}.`,
    `- size: MUST be exactly one of: ${SIZES.join(", ")}.`,
    "- subtitle: D&D 5e stat-block subtitle (e.g. 'Medium humanoid (elf)', 'Large dragon', 'Tiny beast (familiar)').",
    "- quantity: Exact count of distinct miniatures visible in the photo (integer >= 1).",
    "- tags: 3 to 8 concise lowercase hyphenated tags.",
    "  * Prefer reusing matching tags from the existing compendium list below for consistency.",
    "  * You may create 1 to 3 concise new tags when useful for specific species, creatures, or equipment not in the list.",
    `  * NEVER use any of these forbidden tags: ${FORBIDDEN_TAGS.join(", ")}.`,
    "- notes: 1 short factual sentence describing visual appearance, weapons/gear, pose, or base. Do not mention 3D printing, FDM, resin, or whether it is painted/unpainted.",
    "",
    `Existing compendium tags (sorted by usage): ${tagList}`,
  ].join("\n");
}

function extractGeminiJsonText(payload: Record<string, unknown>): string {
  const candidates = Array.isArray(payload.candidates)
    ? payload.candidates
    : [];
  const first = candidates[0] as Record<string, unknown> | undefined;
  const content = first?.content as Record<string, unknown> | undefined;
  const parts = Array.isArray(content?.parts) ? content.parts : [];
  for (const part of parts) {
    const p = part as Record<string, unknown>;
    if (typeof p.text === "string" && p.text.trim()) {
      return p.text.trim();
    }
  }
  return "";
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req.headers.get("Origin"));

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405, corsHeaders);
  }

  try {
    const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").replace(
      /\/+$/,
      ""
    );
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    if (!supabaseUrl || !supabaseAnonKey) {
      return jsonResponse(
        { error: "Supabase environment variables are missing." },
        500,
        corsHeaders
      );
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) {
      return jsonResponse(
        { error: "Authentication required. Please sign in first." },
        401,
        corsHeaders
      );
    }
    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      return jsonResponse(
        { error: "Missing bearer token." },
        401,
        corsHeaders
      );
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser(token);
    if (userError || !user) {
      return jsonResponse(
        { error: "Invalid or expired session. Please sign in again." },
        401,
        corsHeaders
      );
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("approved")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profile?.approved) {
      return jsonResponse(
        { error: "Only approved contributors can use AI Auto-Fill." },
        403,
        corsHeaders
      );
    }

    const geminiApiKey = (Deno.env.get("GEMINI_API_KEY") ?? "").trim();
    if (!geminiApiKey) {
      return jsonResponse(
        {
          error:
            "AI Auto-Fill is not configured yet. Add GEMINI_API_KEY in Supabase Edge Function Secrets.",
        },
        503,
        corsHeaders
      );
    }

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, 400, corsHeaders);
    }

    let imageBase64 = "";
    let mimeType = "";

    const rawBase64 =
      typeof body.image_base64 === "string" ? body.image_base64.trim() : "";
    const rawMime =
      typeof body.mime_type === "string"
        ? body.mime_type.trim().toLowerCase()
        : "";
    const rawImageUrl =
      typeof body.image_url === "string" ? body.image_url.trim() : "";
    const nameHint = sanitizeNameHint(body.name_hint);

    if (rawBase64) {
      const dataUrlMatch = rawBase64.match(
        /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s
      );
      if (dataUrlMatch) {
        mimeType = dataUrlMatch[1].toLowerCase();
        imageBase64 = dataUrlMatch[2].replace(/\s+/g, "");
      } else {
        mimeType = rawMime;
        imageBase64 = rawBase64.replace(/\s+/g, "");
      }

      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        return jsonResponse(
          { error: "Unsupported image type. Use JPEG, WebP, or PNG." },
          400,
          corsHeaders
        );
      }
      if (!imageBase64 || imageBase64.length > MAX_BASE64_CHARS) {
        return jsonResponse(
          { error: "Image is empty or too large for AI analysis." },
          400,
          corsHeaders
        );
      }
    } else if (rawImageUrl) {
      const allowedPrefix = `${supabaseUrl}/storage/v1/object/public/miniature-images/`;
      if (!rawImageUrl.startsWith(allowedPrefix)) {
        return jsonResponse(
          {
            error:
              "Only uploaded compendium images or direct photo files can be analyzed.",
          },
          400,
          corsHeaders
        );
      }

      const imgRes = await fetch(rawImageUrl);
      if (!imgRes.ok) {
        return jsonResponse(
          { error: "Could not load the image from storage." },
          400,
          corsHeaders
        );
      }

      const contentType = (imgRes.headers.get("content-type") ?? "")
        .split(";")[0]
        .trim()
        .toLowerCase();
      if (!ALLOWED_MIME_TYPES.has(contentType)) {
        return jsonResponse(
          { error: "Unsupported storage image type." },
          400,
          corsHeaders
        );
      }

      const buffer = new Uint8Array(await imgRes.arrayBuffer());
      if (buffer.byteLength === 0 || buffer.byteLength > MAX_FETCH_BYTES) {
        return jsonResponse(
          { error: "Stored image is empty or exceeds the 2 MB analysis limit." },
          400,
          corsHeaders
        );
      }

      mimeType = contentType;
      imageBase64 = bytesToBase64(buffer);
    } else {
      return jsonResponse(
        { error: "Provide an image file or uploaded miniature image." },
        400,
        corsHeaders
      );
    }

    // Enforce per-user rate limiting after payload validation so invalid requests don't consume quota
    const hourlyLimit = parsePositiveIntEnv(
      "AI_RATE_LIMIT_PER_HOUR",
      DEFAULT_HOURLY_RATE_LIMIT
    );
    const dailyLimit = parsePositiveIntEnv(
      "AI_RATE_LIMIT_PER_DAY",
      DEFAULT_DAILY_RATE_LIMIT
    );
    let rateLimitInfo: Record<string, unknown> | null = null;
    const { data: rateData, error: rateError } = await supabase.rpc(
      "check_and_record_ai_usage",
      {
        p_hourly_limit: hourlyLimit,
        p_daily_limit: dailyLimit,
      }
    );
    if (rateError) {
      if (isMissingRpcError(rateError)) {
        console.warn(
          "[analyze-miniature] check_and_record_ai_usage RPC missing; apply latest migration to enable rate limiting."
        );
      } else {
        console.error("[analyze-miniature] Rate limit check failed:", rateError);
        return jsonResponse(
          { error: "Could not verify AI usage quota. Please try again." },
          500,
          corsHeaders
        );
      }
    } else if (rateData && typeof rateData === "object") {
      rateLimitInfo = rateData as Record<string, unknown>;
      if (rateLimitInfo.allowed === false) {
        const retryAfter = Math.max(
          60,
          Number.parseInt(String(rateLimitInfo.retry_after_seconds ?? 60), 10) ||
            60
        );
        const isDaily = rateLimitInfo.reason === "daily_limit";
        const waitText = isDaily
          ? `${Math.max(1, Math.ceil(retryAfter / 3600))} hour(s)`
          : `${Math.max(1, Math.ceil(retryAfter / 60))} minute(s)`;
        return new Response(
          JSON.stringify({
            error: isDaily
              ? `Daily AI Auto-Fill limit reached (${rateLimitInfo.daily_limit}/24h). Please try again in about ${waitText}.`
              : `Hourly AI Auto-Fill limit reached (${rateLimitInfo.hourly_limit}/hour). Please try again in about ${waitText}.`,
            code: "AI_USER_RATE_LIMIT",
            rate_limit: rateLimitInfo,
          }),
          {
            status: 429,
            headers: {
              ...corsHeaders,
              "Content-Type": "application/json",
              "Retry-After": String(retryAfter),
            },
          }
        );
      }
    }

    // Fetch live top existing tags via SQL RPC (avoids full-table scan & 1,000-row cap)
    let existingTags: string[] = [];
    const { data: topTagRows, error: topTagError } = await supabase.rpc(
      "get_top_miniature_tags",
      {
        p_limit: MAX_EXISTING_TAGS,
        p_forbidden: [...FORBIDDEN_TAGS],
      }
    );
    if (!topTagError && Array.isArray(topTagRows)) {
      existingTags = topTagRows
        .map((row) => normalizeTag((row as { tag?: unknown })?.tag))
        .filter((tag) => Boolean(tag) && !FORBIDDEN_TAG_SET.has(tag))
        .slice(0, MAX_EXISTING_TAGS);
    } else if (isMissingRpcError(topTagError)) {
      console.warn(
        "[analyze-miniature] get_top_miniature_tags RPC missing; falling back to limited table scan."
      );
      const { data: tagRows } = await supabase
        .from("miniatures")
        .select("tags")
        .limit(1000);
      if (Array.isArray(tagRows)) {
        existingTags = collectExistingTags(tagRows);
      }
    } else if (topTagError) {
      console.warn(
        "[analyze-miniature] get_top_miniature_tags failed:",
        topTagError.message
      );
    }

    const models = [
      ...new Set(
        [
          Deno.env.get("GEMINI_MODEL")?.trim(),
          "gemini-flash-lite-latest",
          "gemini-flash-latest",
          "gemini-3.5-flash-lite",
        ].filter((m): m is string => Boolean(m))
      ),
    ];

    const MODEL_TIMEOUT_MS = 15_000;

    const requestPayload = {
      contents: [
        {
          parts: [
            { text: buildPrompt(existingTags, nameHint) },
            {
              inline_data: {
                mime_type: mimeType,
                data: imageBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            name: { type: "STRING" },
            creature_type: { type: "STRING", enum: [...CREATURE_TYPES] },
            size: { type: "STRING", enum: [...SIZES] },
            subtitle: { type: "STRING" },
            quantity: { type: "INTEGER" },
            tags: { type: "ARRAY", items: { type: "STRING" } },
            notes: { type: "STRING" },
          },
          required: [
            "name",
            "creature_type",
            "size",
            "subtitle",
            "quantity",
            "tags",
            "notes",
          ],
        },
      },
    };

    let sawRateLimit = false;
    let sawTimeout = false;
    let lastErrorMessage = "AI service could not analyze the image.";
    let lastStatus = 502;

    for (const model of models) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent`;

      let aiRes: Response;
      try {
        aiRes = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": geminiApiKey,
          },
          body: JSON.stringify(requestPayload),
          signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(
          `[analyze-miniature] Model ${model} timed out or failed: ${msg}`
        );
        sawTimeout = true;
        lastStatus = 504;
        lastErrorMessage =
          "AI service took too long to respond. Please try again.";
        continue;
      }

      if (!aiRes.ok) {
        let errDetail = "";
        try {
          const errJson = (await aiRes.json()) as {
            error?: { message?: string };
          };
          errDetail = errJson?.error?.message ?? "";
        } catch {
          errDetail = await aiRes.text().catch(() => "");
        }
        console.warn(
          `[analyze-miniature] Model ${model} returned ${aiRes.status}: ${errDetail}`
        );

        if (aiRes.status === 429) {
          sawRateLimit = true;
          lastStatus = 429;
          lastErrorMessage =
            "Gemini free-tier rate limit reached. Please wait a minute and try again.";
          continue;
        }
        if (aiRes.status === 404 || aiRes.status === 503) {
          lastStatus = aiRes.status;
          lastErrorMessage = errDetail || "Model temporarily unavailable.";
          continue;
        }
        if (aiRes.status === 400 || aiRes.status === 401 || aiRes.status === 403) {
          return jsonResponse(
            {
              error:
                aiRes.status === 401 || aiRes.status === 403
                  ? "Gemini API key was rejected. Check GEMINI_API_KEY in Supabase Secrets."
                  : errDetail || "Gemini rejected the request.",
            },
            502,
            corsHeaders
          );
        }

        lastStatus = 502;
        lastErrorMessage = errDetail || lastErrorMessage;
        continue;
      }

      const aiJson = (await aiRes.json()) as Record<string, unknown>;
      const rawText = extractGeminiJsonText(aiJson);
      const parsed = parseJsonObject(rawText);
      if (!parsed) {
        console.warn(
          `[analyze-miniature] Model ${model} returned unparseable JSON`
        );
        lastStatus = 502;
        lastErrorMessage = "AI returned an invalid response format. Please try again.";
        continue;
      }

      return jsonResponse(
        {
          suggestion: sanitizeSuggestion(parsed),
          model,
          existing_tag_count: existingTags.length,
          used_name_hint: Boolean(nameHint),
          ...(rateLimitInfo ? { rate_limit: rateLimitInfo } : {}),
        },
        200,
        corsHeaders
      );
    }

    if (sawRateLimit) {
      return jsonResponse(
        {
          error:
            "Gemini free-tier rate limit reached. Please wait a minute and try again.",
        },
        429,
        corsHeaders
      );
    }

    if (sawTimeout && lastStatus === 504) {
      return jsonResponse(
        { error: "AI service took too long to respond. Please try again." },
        504,
        corsHeaders
      );
    }

    return jsonResponse({ error: lastErrorMessage }, lastStatus, corsHeaders);
  } catch (err) {
    console.error("[analyze-miniature] Unexpected error:", err);
    return jsonResponse(
      { error: "Unexpected error while analyzing miniature." },
      500,
      corsHeaders
    );
  }
});
