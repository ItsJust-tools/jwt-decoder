/**
 * JWT Decoder — pure state + parsing logic.
 *
 * Everything in this file is 100% client-side and dependency-free so it can be
 * unit-tested without a DOM. The decoder intentionally does NOT verify
 * signatures (no key material is available client-side); it clearly labels the
 * signature part as unverified.
 */

export interface JwtPart<T = unknown> {
  /** Raw decoded text of the part (pretty-printed JSON for JSON parts). */
  text: string;
  /** Structured value when the part parsed as JSON, otherwise undefined. */
  value: T | undefined;
  /** Length in bytes of the decoded UTF-8 content. */
  byteLength: number;
  /** True when the raw text parsed as a JSON object. */
  isJson: boolean;
  /** Parse error message for this part, when the raw text is not valid JSON. */
  error: string | null;
}

export type ExpiryStatus = 'valid' | 'expired' | 'not-yet-valid' | 'never' | 'invalid' | 'none';

export interface ExpiryInfo {
  status: ExpiryStatus;
  /** ISO timestamp for `exp`, when present and valid. */
  expIso: string | null;
  /** ISO timestamp for `nbf`, when present and valid. */
  nbfIso: string | null;
  /** Human summary, e.g. "Expires in 77 years, 4 months". */
  summary: string;
}

export interface JwtDecodeResult {
  /** Structured per-part results; `null` entries are parts that are absent. */
  header: JwtPart | null;
  payload: JwtPart | null;
  signature: JwtPart | null;
  /** True when the token has all three parts (signature part may be empty). */
  wellFormed: boolean;
  /** True when the header `alg` is "none" (unsigned token). */
  unsigned: boolean;
  /** Normalized algorithm from the header (e.g. "HS256"), or null. */
  algorithm: string | null;
  /** True when the header `typ` is "JWT". */
  isJwtTyp: boolean;
  /** Overall structural error for the token, or null when well-formed. */
  error: string | null;
  /** Expiry analysis based on payload `exp`/`nbf` claims. */
  expiry: ExpiryInfo;
}

export interface JwtClaim {
  key: string;
  value: unknown;
  type: string;
  /** ISO timestamp when the claim is an epoch-seconds number, else undefined. */
  asTimestamp: string | undefined;
}

export interface JwtPreset {
  id: string;
  label: string;
  description: string;
  token: string;
}

export interface ToolState {
  /** The JWT the user is currently decoding. */
  token: string;
  /** Whether the pretty-print toggle was on when last used (persisted). */
  pretty: boolean;
}

/** Sample tokens (fake signatures — never real credentials) for one-click demos. */
export const SAMPLE_PRESETS: JwtPreset[] = [
  {
    id: 'hs256-valid',
    label: 'HS256 · valid',
    description: 'HS256 token with sub, name, iat, nbf and a far-future exp.',
    token:
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
      'eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkphbmUgRG9lIiwiZW1haWwiOiJqYW5lLmRvZUBleGFtcGxlLmNvbSIsImlhdCI6MTczMzA1NTYwMCwibmJmIjoxNzMzMDU1MDAwLCJleHAiOjQxMDI0NDQ4MDB9.' +
      'YzJGdGNHeGxMV2h0WVdOckxXUnBaMlZ6ZEMxbVlXdGw',
  },
  {
    id: 'rs256-aud',
    label: 'RS256 · issuer',
    description: 'RS256 token with iss, aud, scope and expiry claims.',
    token:
      'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.' +
      'eyJpc3MiOiJodHRwczovL2F1dGguZXhhbXBsZS5jb20iLCJzdWIiOiJ1c2VyLTg4NDIiLCJhdWQiOiJhcGkuZXhhbXBsZS5jb20iLCJzY29wZSI6InJlYWQgd3JpdGUiLCJpYXQiOjE3MzMwNTU2MDAsImV4cCI6NDEwMjQ0NDgwMH0.' +
      'Y25NdE1qVTJMV1poYTJVdGMybG4',
  },
  {
    id: 'expired',
    label: 'Expired',
    description: 'HS512 token whose exp claim is in the past (2023-11-14).',
    token:
      'eyJhbGciOiJIUzUxMiIsInR5cCI6IkpXVCJ9.' +
      'eyJzdWIiOiJsZWdhY3kiLCJpYXQiOjE2MDAwMDAwMDAsIm5iZiI6MTYwMDAwMDEwMCwiZXhwIjoxNzAwMDAwMDAwfQ.' +
      'YTJXNUxXWWhhMlV0YzJsbkxXVjRjQQ',
  },
  {
    id: 'unsigned',
    label: 'alg = none',
    description: 'Unsigned token (alg "none") with an empty signature part.',
    token: 'eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.' + 'eyJzdWIiOiJhbm9uIiwiZXhwIjo0MTAyNDQ0ODAwfQ.',
  },
];

export const DEFAULT_STATE: ToolState = {
  token: SAMPLE_PRESETS[0]?.token ?? '',
  pretty: true,
};

/**
 * Decode a base64url segment to its UTF-8 text.
 * Returns null when the segment is not valid base64url or contains
 * non-UTF-8 bytes.
 */
export function base64UrlDecode(segment: string): string | null {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    return null;
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Encode UTF-8 text to a base64url segment (no padding). */
export function base64UrlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Parse JSON when the text looks like a JSON object; null otherwise. */
function tryParseJsonObject(text: string): { value: Record<string, unknown> } | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return { value: parsed as Record<string, unknown> };
    }
    return null;
  } catch {
    return null;
  }
}

function prettyJson(text: string, pretty: boolean): string {
  const parsed = tryParseJsonObject(text);
  if (!parsed) return text;
  return pretty ? JSON.stringify(parsed.value, null, 2) : text;
}

function partFromText(raw: string, pretty: boolean, isSignature: boolean): JwtPart {
  const text = pretty ? (isSignature ? raw : prettyJson(raw, pretty)) : raw;
  const parsed = isSignature ? null : tryParseJsonObject(raw);
  return {
    text,
    value: parsed?.value,
    byteLength: new TextEncoder().encode(raw).length,
    isJson: parsed !== null,
    error: !isSignature && !parsed && raw.trim() !== '' ? 'Not valid JSON in this part' : null,
  };
}

const CLAIM_KEYS = ['exp', 'nbf', 'iat'] as const;

function asEpochNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const n = Number(value.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Analyze `exp` and `nbf` claims of a payload object relative to `now`. */
export function analyzeExpiry(payload: Record<string, unknown> | undefined, now: Date): ExpiryInfo {
  if (!payload) {
    return { status: 'none', expIso: null, nbfIso: null, summary: 'No payload claims found.' };
  }
  const expRaw = asEpochNumber(payload.exp);
  const nbfRaw = asEpochNumber(payload.nbf);
  if (expRaw === null && nbfRaw === null) {
    return {
      status: 'none',
      expIso: null,
      nbfIso: null,
      summary: 'No exp or nbf claims in payload.',
    };
  }
  const expIso = expRaw !== null ? new Date(expRaw * 1000).toISOString() : null;
  const nbfIso = nbfRaw !== null ? new Date(nbfRaw * 1000).toISOString() : null;
  const nowMs = now.getTime();

  if (nbfRaw !== null && nowMs < nbfRaw * 1000) {
    return {
      status: 'not-yet-valid',
      expIso,
      nbfIso,
      summary: `Not valid yet — becomes valid on ${new Date(nbfRaw * 1000).toUTCString()}.`,
    };
  }
  if (expRaw !== null) {
    if (nowMs >= expRaw * 1000) {
      return {
        status: 'expired',
        expIso,
        nbfIso,
        summary: `Expired on ${new Date(expRaw * 1000).toUTCString()}.`,
      };
    }
    return {
      status: 'valid',
      expIso,
      nbfIso,
      summary: `Valid — expires on ${new Date(expRaw * 1000).toUTCString()}.`,
    };
  }
  return {
    status: 'never',
    expIso: null,
    nbfIso,
    summary: 'No exp claim — this token never expires.',
  };
}

/** Decode a full JWT token into structured parts + analysis. */
export function decodeJwt(token: string, now: Date = new Date()): JwtDecodeResult {
  const trimmed = token.trim();
  const empty: JwtDecodeResult = {
    header: null,
    payload: null,
    signature: null,
    wellFormed: false,
    unsigned: false,
    algorithm: null,
    isJwtTyp: false,
    error: null,
    expiry: { status: 'none', expIso: null, nbfIso: null, summary: 'Paste a JWT to decode.' },
  };
  if (!trimmed) {
    return empty;
  }
  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    return {
      ...empty,
      error:
        parts.length < 3
          ? `A JWT has 3 dot-separated parts (header.payload.signature); found ${parts.length}.`
          : `A JWT has exactly 3 dot-separated parts; found ${parts.length}.`,
    };
  }
  const [headerSeg, payloadSeg, signatureSeg] = parts as [string, string, string];

  const headerText = base64UrlDecode(headerSeg);
  const payloadText = base64UrlDecode(payloadSeg);
  if (headerText === null) {
    return {
      ...empty,
      error: 'Header part is not valid base64url-encoded data.',
    };
  }
  if (payloadText === null) {
    return {
      ...empty,
      error: 'Payload part is not valid base64url-encoded data.',
    };
  }

  const header = partFromText(headerText, true, false);
  const payload = partFromText(payloadText, true, false);
  const signature = partFromText(signatureSeg, true, true);

  const headerObj = header.value as Record<string, unknown> | undefined;
  const algRaw = headerObj ? headerObj.alg : undefined;
  const typRaw = headerObj ? headerObj.typ : undefined;
  const algorithm = typeof algRaw === 'string' ? algRaw : null;
  const unsigned = algorithm === 'none';
  const isJwtTyp = typRaw === 'JWT' || typRaw === 'jwt';

  let error: string | null = null;
  if (!header.isJson) {
    error = 'Header is not a JSON object — this is not a standard JWT.';
  } else if (unsigned && signatureSeg !== '') {
    error = 'alg is "none" but a non-empty signature is present — inconsistent token.';
  }

  const payloadObj = payload.value as Record<string, unknown> | undefined;
  const wellFormed = error === null;

  return {
    header,
    payload,
    signature,
    wellFormed,
    unsigned,
    algorithm,
    isJwtTyp,
    error,
    expiry: analyzeExpiry(payloadObj, now),
  };
}

/** Flatten payload claims into a display list with derived metadata. */
export function listClaims(result: JwtDecodeResult): JwtClaim[] {
  const payload = result.payload?.value as Record<string, unknown> | undefined;
  if (!payload) return [];
  const claims: JwtClaim[] = [];
  for (const [key, value] of Object.entries(payload)) {
    let type: string;
    if (value === null) type = 'null';
    else if (Array.isArray(value)) type = 'array';
    else if (typeof value === 'object') type = 'object';
    else type = typeof value;
    const epoch = CLAIM_KEYS.includes(key as (typeof CLAIM_KEYS)[number])
      ? asEpochNumber(value)
      : null;
    claims.push({
      key,
      value,
      type,
      asTimestamp: epoch !== null ? new Date(epoch * 1000).toISOString() : undefined,
    });
  }
  return claims;
}

/** One-line summary for the status bar / copy actions. */
export function summaryText(state: ToolState, now: Date = new Date()): string {
  const result = decodeJwt(state.token, now);
  if (!state.token.trim()) return 'Paste a JWT to decode it';
  if (result.error) return result.error;
  const alg = result.algorithm ?? 'unknown alg';
  const sub = (result.payload?.value as Record<string, unknown> | undefined)?.sub;
  const exp =
    result.expiry.status === 'valid'
      ? ` · ${result.expiry.summary}`
      : result.expiry.status !== 'none'
        ? ` · ${result.expiry.summary}`
        : '';
  return `alg=${alg}${result.unsigned ? ' (unsigned)' : ''}${typeof sub === 'string' ? ` · sub=${sub}` : ''}${exp}`;
}

/** Text block for the "Copy result" action. */
export function resultText(state: ToolState, now: Date = new Date()): string {
  const result = decodeJwt(state.token, now);
  const lines: string[] = [];
  if (result.header) lines.push('Header:', result.header.text);
  if (result.payload) lines.push('Payload:', result.payload.text);
  if (result.signature) lines.push('Signature:', result.signature.text || '(empty — unsigned)');
  if (result.error) lines.push(`Note: ${result.error}`);
  return lines.join('\n\n');
}
