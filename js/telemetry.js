import { CONFIG } from './config.js';

const MAX_EVENTS_PER_SESSION = 10;
const SENSITIVE_PARAMS = new Set([
  'code',
  'access_token',
  'refresh_token',
  'token',
  'password',
  'email',
  'error_description',
]);

let activeDsnInfo = null;
let activeRelease = CONFIG.APP_RELEASE;
let activeStoreMode = '';
let activeUser = null;
let listenersAttached = false;
let sentCount = 0;
const seenFingerprints = new Set();

/**
 * Parses a Sentry DSN into components and an Envelope ingest URL.
 * Returns null for empty or invalid DSNs.
 * @param {string} dsn
 * @returns {{ publicKey: string, host: string, projectId: string, envelopeUrl: string } | null}
 */
export function parseSentryDsn(dsn) {
  const raw = String(dsn ?? '').trim();
  if (!raw) return null;

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const publicKey = parsed.username;
  if (!publicKey || !parsed.host) return null;

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length === 0) return null;
  const projectId = segments[segments.length - 1];
  if (!projectId) return null;

  const basePath = segments.length > 1 ? `/${segments.slice(0, -1).join('/')}` : '';
  const envelopeUrl = `${parsed.protocol}//${parsed.host}${basePath}/api/${projectId}/envelope/?sentry_key=${encodeURIComponent(publicKey)}&sentry_version=7`;

  return {
    publicKey,
    host: parsed.host,
    projectId,
    envelopeUrl,
  };
}

/**
 * Removes sensitive auth tokens, codes, passwords, and emails from a URL string
 * before sending telemetry.
 * @param {string} rawUrl
 * @returns {string}
 */
export function scrubUrlForTelemetry(rawUrl) {
  const raw = String(rawUrl ?? '').trim();
  if (!raw) return '';

  try {
    const parsed = new URL(raw);
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.set(key, '[redacted]');
      }
    }

    if (parsed.hash && parsed.hash.includes('=')) {
      const hashBody = parsed.hash.slice(1);
      const hashParams = new URLSearchParams(hashBody);
      let scrubbed = false;
      for (const key of Array.from(hashParams.keys())) {
        if (SENSITIVE_PARAMS.has(key.toLowerCase())) {
          hashParams.set(key, '[redacted]');
          scrubbed = true;
        }
      }
      if (scrubbed) {
        parsed.hash = `#${hashParams.toString()}`;
      }
    }

    return parsed.toString();
  } catch {
    return '';
  }
}

function generateEventId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
}

/**
 * Serializes a Sentry Envelope string containing a single event item.
 * @param {{ dsnInfo: { envelopeUrl: string }, event: object }} params
 * @returns {string}
 */
export function buildSentryEnvelope({ dsnInfo, event }) {
  const eventId = event?.event_id || generateEventId();
  const payload = JSON.stringify({
    ...event,
    event_id: eventId,
  });
  const header = JSON.stringify({
    event_id: eventId,
    sent_at: new Date().toISOString(),
    ...(dsnInfo?.dsn ? { dsn: dsnInfo.dsn } : {}),
  });
  const itemHeader = JSON.stringify({ type: 'event', length: payload.length });
  return `${header}\n${itemHeader}\n${payload}`;
}

function buildEnvironmentTags(extraTags = {}) {
  const standalonePwa =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const viewport =
    typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'unknown';

  return {
    storeMode: activeStoreMode || 'unknown',
    standalonePwa: String(Boolean(standalonePwa)),
    viewport,
    ...extraTags,
  };
}

function sendEnvelope(event) {
  if (!activeDsnInfo) return;
  if (sentCount >= MAX_EVENTS_PER_SESSION) return;

  const fingerprint = `${event.level}|${event.message || event.exception?.values?.[0]?.type || ''}|${event.exception?.values?.[0]?.value || ''}|${event.tags?.area || ''}`;
  if (seenFingerprints.has(fingerprint)) return;
  seenFingerprints.add(fingerprint);
  sentCount += 1;

  const body = buildSentryEnvelope({ dsnInfo: activeDsnInfo, event });
  const url = activeDsnInfo.envelopeUrl;

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'text/plain;charset=UTF-8' });
      if (navigator.sendBeacon(url, blob)) return;
    }
    if (typeof fetch === 'function') {
      fetch(url, {
        method: 'POST',
        body,
        keepalive: true,
        mode: 'cors',
        credentials: 'omit',
      }).catch(() => {});
    }
  } catch {
    // Telemetry must never break the application
  }
}

function buildBaseEvent(level, extra = {}) {
  const url =
    typeof window !== 'undefined' && window.location
      ? scrubUrlForTelemetry(window.location.href)
      : '';
  return {
    event_id: generateEventId(),
    timestamp: Math.floor(Date.now() / 1000),
    platform: 'javascript',
    level,
    release: activeRelease,
    environment: activeStoreMode === 'demo' ? 'demo' : 'production',
    ...(activeUser ? { user: activeUser } : {}),
    ...(url ? { request: { url } } : {}),
    tags: buildEnvironmentTags(extra.tags),
    extra: extra.context || {},
  };
}

function normalizeError(error) {
  if (error instanceof Error) {
    return {
      name: error.name || 'Error',
      message: error.message || 'Unknown error',
      stack: typeof error.stack === 'string' ? error.stack.slice(0, 2000) : '',
    };
  }
  return {
    name: 'Error',
    message: String(error ?? 'Unknown error').slice(0, 500),
    stack: '',
  };
}

/**
 * Initializes opt-in error monitoring. No-ops cleanly when DSN is unset.
 */
export function initTelemetry({
  dsn = CONFIG.SENTRY_DSN,
  release = CONFIG.APP_RELEASE,
  storeMode = '',
} = {}) {
  activeRelease = release || CONFIG.APP_RELEASE;
  activeStoreMode = storeMode || '';
  activeDsnInfo = parseSentryDsn(dsn);
  if (!activeDsnInfo) return false;

  activeDsnInfo.dsn = String(dsn).trim();

  if (!listenersAttached && typeof window !== 'undefined') {
    listenersAttached = true;
    window.addEventListener('error', (event) => {
      captureError(event.error || event.message || 'Unhandled window error', {
        area: 'window.error',
        filename: event.filename || '',
        lineno: event.lineno || 0,
      });
    });
    window.addEventListener('unhandledrejection', (event) => {
      captureError(event.reason || 'Unhandled promise rejection', {
        area: 'window.unhandledrejection',
      });
    });
  }

  return true;
}

/**
 * Updates non-PII opaque user context (never stores email or username).
 */
export function setMonitoringUser(profile) {
  if (!profile || !profile.id) {
    activeUser = null;
    return;
  }
  const role = profile.is_admin ? 'admin' : profile.approved ? 'contributor' : 'pending';
  activeUser = { id: String(profile.id), role };
}

/**
 * Reports an error to Sentry when monitoring is enabled.
 */
export function captureError(error, context = {}) {
  if (!activeDsnInfo) return;
  const { area = 'app', ...rest } = context || {};
  const err = normalizeError(error);
  const event = buildBaseEvent('error', {
    tags: { area: String(area) },
    context: {
      ...rest,
      ...(err.stack ? { stack: err.stack } : {}),
    },
  });
  event.exception = {
    values: [
      {
        type: err.name,
        value: err.message,
      },
    ],
  };
  sendEnvelope(event);
}

/**
 * Reports a warning or informational message to Sentry when monitoring is enabled.
 */
export function captureMessage(message, context = {}) {
  if (!activeDsnInfo) return;
  const { area = 'app', level = 'warning', ...rest } = context || {};
  const event = buildBaseEvent(level, {
    tags: { area: String(area) },
    context: rest,
  });
  event.message = String(message ?? '').slice(0, 500);
  sendEnvelope(event);
}
