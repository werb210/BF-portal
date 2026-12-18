import { getAuthToken } from "@/lib/authToken";
import { ApiError } from "@/api/http";
import { setApiStatus } from "@/state/apiStatus";
import { API_ERROR } from "@/lib/errors";
// BF_SILO_API_ROUTING_v43 — Block 43 — use resolveApiBase so /api/v1/* hits BI-Server
import { resolveApiBase, getActiveSilo, __apiBaseUrls } from "@/config/api";
import { announceSavedCopy, cacheKeyFor, readOfflineCopy, saveOfflineCopy } from "@/offline/readCache"; // BF_PORTAL_OFFLINE_READ_CACHE_v252
import { shouldLogoutOn401 } from "@/lib/apiAuth";
import { assertSiloScoped } from "@/api/siloGuard"; // BF_PORTAL_v789_SILO_GUARD
import { reportStrongSignInRequired } from "@/settingsPack/strongSignIn"; // BF_PORTAL_v869_SETTINGS_PACK_SECURITY

export type RequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
  params?: Record<string, string | number | boolean | null | undefined>;
};

type ApiFn = {
  <T = any>(path: string, options?: RequestOptions): Promise<T>;
  get<T = any>(path: string, options?: RequestOptions): Promise<T>;
  getList<T = any>(path: string, options?: RequestOptions): Promise<T[]>;
  post<T = any>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  patch<T = any>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  put<T = any>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  delete<T = any>(path: string, options?: RequestOptions): Promise<T>;
};

const PUBLIC_AUTH_PATHS = [
  "/api/auth/otp/start",
  "/api/auth/otp/verify",
  // BF_PORTAL_v825_PUBLIC_SIGNUP - the referrer / broker sign-up form is filled in by someone with no account yet.
  // Without these the request never left the browser and the form showed "API_ERROR" (staff never saw it because
  // a signed-in staff browser has a token).
  "/api/referrer/signup",
  "/api/referrer/signup/complete",
];

function requiresAuth(path: string) {
  return !PUBLIC_AUTH_PATHS.includes(path);
}

// BF_PORTAL_LENDER_PORTAL_AUTH_HEADER_v1
// The pre-flight guard below refuses to send a request when getAuthToken() is
// empty. getAuthToken() reads the STAFF token: localStorage["auth_token"].
//
// The lender portal (/lender-portal, src/pages/lender/LenderPortalPage.tsx) is
// a different identity entirely. It keeps its token in
// sessionStorage["lender_token"] and passes it explicitly via authHeader().
// A signed-in lender therefore has no staff token, the guard fired, and
// `new Error(API_ERROR)` was thrown BEFORE any HTTP request was made.
//
// Live symptoms this produced: the lender's Edit Company Information form
// rendered every field blank (the GET never left the browser) and Save showed a
// bare "API_ERROR" banner (the literal thrown message). Nothing appeared in the
// server logs, because the server was never contacted - which is exactly why it
// looked like a backend fault and was not.
//
// A caller that supplies its own Authorization header has already answered the
// question this guard asks. Let it through and let the server judge the token.
function hasExplicitAuthHeader(headers: RequestOptions["headers"]): boolean {
  if (!headers || typeof headers !== "object") return false;
  return Object.keys(headers as Record<string, string>).some(
    (key) => key.toLowerCase() === "authorization",
  );
}

function withQuery(path: string, params?: RequestOptions["params"]) {
  if (!params) return path;
  // BF_SILO_API_ROUTING_v43 — Block 43 — base depends on path
  const url = new URL(path, resolveApiBase(path));
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, String(value));
    }
  });
  return `${url.pathname}${url.search}`;
}


function buildUrl(path: string, explicitSilo?: "BF" | "BI" | "SLF"): string {
  // BF_PORTAL_BLOCK_1_19_BI_SILO_HARD_ISOLATION — when an explicit silo is
  // passed, use the matching server URL directly (BI -> BI-Server,
  // BF/SLF -> BF-Server). Otherwise fall back to the active silo from
  // sessionStorage via resolveApiBase().
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const base = explicitSilo
    ? __apiBaseUrls[explicitSilo === "BI" ? "bi" : explicitSilo === "SLF" ? "slf" : "bf"]
    : resolveApiBase(normalized);
  return `${base}${normalized}`;
}


function getSiloHeaders(path?: string): Record<string, string> {
  const silo = getActiveSilo(path); // BF_PORTAL_v850_KS_CRM
  return silo ? { "X-Silo": silo } : {};
}

function parsePayload<T>(json: any): T {
  if (json && typeof json === "object") {
    if ("data" in json) {
      return json.data as T;
    }
    if (json.status === "error") {
      if (json.error === "DB_NOT_READY") {
        setApiStatus("degraded");
        return { degraded: true } as T;
      }
      throw new Error(API_ERROR);
    }
  }
  return json as T;
}

// Browser guard complements the channel restrictions on BI and BF servers.
export function guardBiChannels(path: string, silo: string, body?: unknown) {
  if (silo.toUpperCase() !== "BI") return;
  const route = new URL(path, "https://portal.invalid").pathname;
  if (route === "/api/website-kit/settings" && body) {
    const settings = typeof body === "string" ? JSON.parse(body) : body;
    if (settings.chat_enabled) throw new Error("BI website chat is disabled.");
  }
  if (/^\/api\/(?:maya\/(?:message|escalate|pending-actions)|ai\/ai|social\/drafts|settings\/maya-tts|v1\/(?:bi\/)?(?:chat|voice|maya(?:-chat|-voice)?|linkedin-connect\/capture(?:-list)?))(?:\/|$)/i.test(route))
    throw new Error("Unavailable in BI. Use approved templates or human follow-up.");
}
export async function rawApiFetch(path: string, options: RequestOptions = {}) {
  guardBiChannels(path, getActiveSilo(path), options.body);
  guardBiChannels(path, explicitSiloHeader(options.headers) ?? "", options.body);
  const token = getAuthToken();

  // BF_PORTAL_LENDER_PORTAL_AUTH_HEADER_v1
  if (!token && !hasExplicitAuthHeader(options.headers) && requiresAuth(path)) {
    throw new Error(API_ERROR);
  }

  const headers: Record<string, string> = {
    ...getSiloHeaders(path),
    ...(options.headers as Record<string, string> | undefined),
  };

  if (!(options.body instanceof FormData)) {
    headers["Content-Type"] = headers["Content-Type"] || "application/json";
  }

  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const requestPath = withQuery(path, options.params);

  // BF_PORTAL_LIBRARY_BIG_UPLOAD_v772 - binary bodies (file pieces) go as they are; only plain objects become JSON.
  const isBinary = (typeof Blob !== "undefined" && options.body instanceof Blob) || options.body instanceof ArrayBuffer;
  const body =
    options.body && !(options.body instanceof FormData) && !isBinary
      ? typeof options.body === "string"
        ? options.body
        : JSON.stringify(options.body)
      : (options.body as BodyInit | null | undefined);

  return fetch(buildUrl(requestPath), {
    ...options,
    headers,
    credentials: "include",
    body,
  });
}

// BF_PORTAL_v864_KS_WIDGET_FIX - a call that names its silo (X-Silo in its own headers, e.g. the widget asking for the
// Keystone or Insurance summary while the topbar is on Financial) is checked against THAT silo. The silo guard used the
// topbar silo, so the Keystone widget summary ({ silo: "KS" }) was thrown away as a silo mismatch and the Keystone
// widget never got data ("Open the portal once to update").
export function explicitSiloHeader(headers: RequestOptions["headers"]): string | null {
  if (!headers) return null;
  let value: string | null | undefined;
  if (typeof Headers !== "undefined" && headers instanceof Headers) value = headers.get("X-Silo");
  else if (Array.isArray(headers)) value = headers.find(([k]) => k.toLowerCase() === "x-silo")?.[1];
  else {
    const rec = headers as Record<string, string>;
    const key = Object.keys(rec).find((k) => k.toLowerCase() === "x-silo");
    value = key ? rec[key] : null;
  }
  const v = String(value ?? "").trim().toUpperCase();
  return v === "BF" || v === "BI" || v === "SLF" || v === "KS" ? v : null;
}

export async function apiFetch<T = any>(path: string, options: RequestOptions = {}): Promise<T> {
  const requestedSilo = explicitSiloHeader(options.headers) ?? getActiveSilo(path);
  // BF_PORTAL_OFFLINE_READ_CACHE_v252 - saved copies for a few read-only GETs.
  const offlineKey = String(options.method ?? "GET").toUpperCase() === "GET" && options.cache !== "no-store" && !options.params
    ? cacheKeyFor(path, requestedSilo)
    : null;
  let res: Response;
  try {
    res = await rawApiFetch(path, options);
  } catch (networkError) {
    if (offlineKey) {
      const saved = readOfflineCopy(offlineKey);
      if (saved !== undefined) {
        announceSavedCopy();
        return saved as T;
      }
    }
    throw networkError;
  }
  if (!res.ok) {
    const url = res.url || buildUrl(withQuery(path, options.params));
    if (res.status === 401 && !shouldLogoutOn401(url)) {
      setApiStatus("degraded");
      console.warn("[api] non-session 401 from", url, "— not logging out");
    }

    let message = API_ERROR;
    let code: string | undefined;
    let details: unknown;
    try {
      const payload = await res.json();
      if (payload && typeof payload === "object") {
        const maybeMessage = (payload as { message?: unknown; error?: unknown }).message
          ?? (payload as { message?: unknown; error?: unknown }).error;
        if (typeof maybeMessage === "string" && maybeMessage.trim()) {
          message = maybeMessage;
        }
        if (typeof (payload as { code?: unknown }).code === "string") {
          code = (payload as { code?: string }).code;
        }
        details = payload;
      }
    } catch {
      // Ignore non-JSON error responses and preserve fallback message.
    }
    try { reportStrongSignInRequired(res.status, details); } catch { /* BF_PORTAL_v869_SETTINGS_PACK_SECURITY */ }
    throw new ApiError({
      status: res.status,
      message,
      code,
      details,
      requestId: res.headers.get("x-request-id") ?? undefined,
    });
  }

  // BF_PORTAL_V55_FIX_FOLLOWUP_v55a — handle empty bodies (204 / 200 with
  // no content) without throwing, while still surfacing real parse errors.
  // Order:
  //   1) If status is 204, return undefined immediately (no body to read).
  //   2) Try res.json() first — this is the common path and works for all
  //      Response-shaped objects, including the ones used in tests that
  //      mock { ok, json: async () => ... }.
  //   3) If res.json() throws, the body is either empty or non-JSON. Use
  //      res.text() (when available) to distinguish: empty → undefined;
  //      non-empty → re-throw the original parse error.
  if (res.status === 204) {
    return undefined as T;
  }
  const textProbe = typeof res.clone === "function" ? res.clone() : null;
  let json: unknown;
  try {
    json = await res.json();
  } catch (parseError) {
    // .text() may not exist on test mocks. If it doesn't, treat the empty
    // body as the cause and return undefined.
    if (!textProbe || typeof textProbe.text !== "function") {
      return undefined as T;
    }
    let text: string;
    try {
      text = await textProbe.text();
    } catch {
      return undefined as T;
    }
    if (!text || !text.trim()) {
      return undefined as T;
    }
    // Non-empty unparseable body — surface the original error.
    throw parseError;
  }
  const parsed = parsePayload<T>(json);
  assertSiloScoped(path, parsed, requestedSilo); // BF_PORTAL_v789_SILO_GUARD - before it is cached or shown
  if (offlineKey) saveOfflineCopy(offlineKey, parsed); // BF_PORTAL_OFFLINE_READ_CACHE_v252
  return parsed;
}

// BF_PORTAL_ENVELOPE_GET_v1 - apiFetch() runs parsePayload(), which returns json.data
// and THROWS AWAY the envelope. Any caller needing envelope `meta` (e.g. a pager that
// wants the real total row count) therefore silently got nothing and had to guess from
// rows.length. This returns the whole envelope untouched.
export async function apiGetEnvelope<T = any>(path: string, options: RequestOptions = {}): Promise<T> {
  const requestedSilo = explicitSiloHeader(options.headers) ?? getActiveSilo(path); // BF_PORTAL_v864_KS_WIDGET_FIX
  const res = await rawApiFetch(path, { ...options, method: "GET" });
  if (!res.ok) throw new Error(API_ERROR);
  const envelope = await res.json();
  // BF_PORTAL_v850_KS_CRM - the reused paged lists keep meta.total and must still reject non-KS rows.
  if (requestedSilo === "KS" || requestedSilo === "BI") {
    assertSiloScoped(path, envelope, requestedSilo);
    assertSiloScoped(path, parsePayload(envelope), requestedSilo);
  }
  return envelope as T;
}

export async function apiFetchWithRetry<T = any>(path: string, options: RequestOptions = {}, retries = 1) {
  try {
    return await apiFetch<T>(path, options);
  } catch (error) {
    if (retries > 0) {
      return apiFetchWithRetry<T>(path, options, retries - 1);
    }
    throw new Error(API_ERROR);
  }
}

const apiImpl = (async <T = any>(path: string, options: RequestOptions = {}) =>
  apiFetch<T>(path, options)) as ApiFn;

apiImpl.get = <T = any>(path: string, options: RequestOptions = {}) =>
  apiFetch<T>(path, { ...options, method: "GET" });
apiImpl.getList = <T = any>(path: string, options: RequestOptions = {}) =>
  apiFetch<T[]>(path, { ...options, method: "GET" });
apiImpl.post = <T = any>(path: string, body?: unknown, options: RequestOptions = {}) =>
  apiFetch<T>(path, { ...options, method: "POST", body });
apiImpl.patch = <T = any>(path: string, body?: unknown, options: RequestOptions = {}) =>
  apiFetch<T>(path, { ...options, method: "PATCH", body });
apiImpl.put = <T = any>(path: string, body?: unknown, options: RequestOptions = {}) =>
  apiFetch<T>(path, { ...options, method: "PUT", body });
apiImpl.delete = <T = any>(path: string, options: RequestOptions = {}) =>
  apiFetch<T>(path, { ...options, method: "DELETE" });

export const api = apiImpl;

// BF_PORTAL_BLOCK_1_19_BI_SILO_HARD_ISOLATION — explicit-silo helper for
// pages that fan out across silos (GlobalAdmin, AdminActivity, AuditLogs,
// CommissionDetail). Most callers should use the default `api` which
// follows the active silo. Use this only when you genuinely need to call a
// specific silo's server regardless of which silo the user is currently
// viewing.
export function apiForSilo(silo: "BF" | "BI" | "SLF"): ApiFn {
  const wrap = async <T>(path: string, options: RequestOptions = {}): Promise<T> => {
    const requestPath = withQuery(path, options.params);
    guardBiChannels(path, silo, options.body);
    const fullUrl = buildUrl(requestPath, silo);
    const token = getAuthToken();

    // BF_PORTAL_LENDER_PORTAL_AUTH_HEADER_v1 - same carve-out as rawApiFetch.
    if (!token && !hasExplicitAuthHeader(options.headers) && requiresAuth(path)) {
      throw new Error(API_ERROR);
    }

    const headers: Record<string, string> = {
      "X-Silo": silo,
      ...(options.headers as Record<string, string> | undefined),
    };

    if (!(options.body instanceof FormData)) {
      headers["Content-Type"] = headers["Content-Type"] || "application/json";
    }

    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }

    const body =
      options.body && !(options.body instanceof FormData)
        ? typeof options.body === "string"
          ? options.body
          : JSON.stringify(options.body)
        : (options.body as BodyInit | null | undefined);

    const res = await fetch(fullUrl, {
      ...options,
      headers,
      credentials: "include",
      body,
    });

    if (!res.ok) {
      const url = res.url || fullUrl;
      if (res.status === 401 && !shouldLogoutOn401(url)) {
        setApiStatus("degraded");
      }

      let message = API_ERROR;
      let code: string | undefined;
      let details: unknown;
      try {
        const payload = await res.json();
        if (payload && typeof payload === "object") {
          const maybeMessage = (payload as { message?: unknown; error?: unknown }).message
            ?? (payload as { message?: unknown; error?: unknown }).error;
          if (typeof maybeMessage === "string" && maybeMessage.trim()) {
            message = maybeMessage;
          }
          if (typeof (payload as { code?: unknown }).code === "string") {
            code = (payload as { code?: string }).code;
          }
          details = payload;
        }
      } catch {
        // ignore
      }
      try { reportStrongSignInRequired(res.status, details); } catch { /* BF_PORTAL_v869_SETTINGS_PACK_SECURITY */ }
      throw new ApiError({
        status: res.status,
        message,
        code,
        details,
        requestId: res.headers.get("x-request-id") ?? undefined,
      });
    }

    if (res.status === 204) return undefined as T;
    const textProbe = typeof res.clone === "function" ? res.clone() : null;
    let json: unknown;
    try {
      json = await res.json();
    } catch (parseError) {
      if (!textProbe || typeof textProbe.text !== "function") return undefined as T;
      const text = await textProbe.text().catch(() => "");
      if (!text || !text.trim()) return undefined as T;
      throw parseError;
    }
    const parsed = parsePayload<T>(json);
    assertSiloScoped(path, parsed, silo); // BF_PORTAL_v789_SILO_GUARD - the silo this call asked for
    return parsed;
  };

  const fn = ((path: string, options?: RequestOptions) => wrap(path, options)) as ApiFn;
  fn.get = (path, options = {}) => wrap(path, { ...options, method: "GET" });
  fn.getList = <T = any>(path: string, options: RequestOptions = {}) =>
    wrap<T[]>(path, { ...options, method: "GET" });
  fn.post = (path, body, options = {}) => wrap(path, { ...options, method: "POST", body });
  fn.patch = (path, body, options = {}) => wrap(path, { ...options, method: "PATCH", body });
  fn.put = (path, body, options = {}) => wrap(path, { ...options, method: "PUT", body });
  fn.delete = (path, options = {}) => wrap(path, { ...options, method: "DELETE" });
  return fn;
}
export const http = apiImpl;
export const apiPost = apiImpl.post;

export type LenderAuthTokens = {
  accessToken: string;
  refreshToken: string;
};

type LenderApiClientConfig = {
  tokenProvider?: () => LenderAuthTokens | null;
  onTokensUpdated?: (nextTokens: LenderAuthTokens | null) => void;
  onUnauthorized?: () => void;
};

let lenderConfig: LenderApiClientConfig = {};

export function configureLenderApiClient(config: LenderApiClientConfig) {
  lenderConfig = config;
}

function lenderHeaders() {
  const nextTokens = lenderConfig.tokenProvider?.();
  return nextTokens?.accessToken ? { Authorization: `Bearer ${nextTokens.accessToken}` } : undefined;
}

export const lenderApiClient = {
  get: apiImpl.get,
  getList: apiImpl.getList,
  post: <T = any>(path: string, body?: unknown) =>
    apiImpl.post<T>(path, body, {
      headers: lenderHeaders(),
    }),
  patch: <T = any>(path: string, body?: unknown) =>
    apiImpl.patch<T>(path, body, {
      headers: lenderHeaders(),
    }),
  delete: apiImpl.delete,
};

export { ApiError };

export default apiImpl;
