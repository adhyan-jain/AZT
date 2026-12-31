import { fetchBackend } from "./backend-fetch.ts";
import { loginPath } from "./next-path";

/** Anything that can be withdrawn is read with no-store, so it disappears at once. */
async function read(path: string) {
  const res = await fetchBackend(`/api${path}`, { cache: "no-store" });
  if (!res.ok) throw new ApiError(`Request failed (${res.status})`, res.status);
  return res.json();
}

async function taxonomy(path: string) {
  const res = await fetchBackend(`/api${path}`, { next: { revalidate: 60 } });
  if (!res.ok) throw new ApiError(`Request failed (${res.status})`, res.status);
  return res.json();
}

export const fetchEditions = () => read("/editions");
/** Route params arrive percent-encoded (Hindi slugs), so decode before encoding once. */
const segment = (slug: string) => encodeURIComponent(decodeURIComponent(slug));
export const fetchEdition = (slug: string) => read(`/editions/${segment(slug)}`);
export const fetchCurrentIssue = () => read("/editions/current");
export const fetchDirectoryReleases = () => read("/directory");
export const fetchArticle = (slug: string) => read(`/articles/${segment(slug)}`);
export const fetchSearch = (query: string) => read(`/search?${query}`);

export const fetchListings = (query: string) => read(`/directory/listings?${query}`);
export const fetchListing = (slug: string) => read(`/directory/listings/${segment(slug)}`);
export const fetchSubjects = (query: string) => read(`/subjects?${query}`);
export async function fetchSubject(kind: string, slug: string, page: string) {
  const res = await fetchBackend(`/api/subjects/${kind}/${segment(slug)}?${new URLSearchParams({ page })}`, { cache: "no-store", redirect: "manual" });
  if (res.status === 308) return { redirect: res.headers.get("location") };
  if (!res.ok) throw new ApiError(`Request failed (${res.status})`, res.status);
  return res.json();
}

export async function fetchArticles(params?: { editionId?: string; regionId?: string; communityId?: string; featured?: boolean; limit?: number; page?: number; ids?: string; collection?: string; order?: "published"; recent?: "true" }) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) if (value) searchParams.set(key, String(value));
  return read(`/articles?${searchParams.toString()}`);
}

export const fetchRegions = () => taxonomy("/regions");
export const fetchCommunities = () => taxonomy("/communities");
export const fetchCategories = () => taxonomy("/categories");

/** Stored paths are relative to the API; the result is same-origin in the browser and in rendered HTML. */
export function getImageUrl(path: string) {
  if (path.startsWith("http") || path.startsWith("/api/")) return path;
  return `/api${path}`;
}

export const getPdfUrl = getImageUrl;

// --- Authenticated client: httpOnly session cookie plus a CSRF header on writes ---

export const sessionExpiredEvent = "azt-session-expired";
let csrf = "";
export const setCsrf = (token: string) => {
  csrf = token;
};

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const errorStatus = (err: unknown) => (err instanceof ApiError ? err.status : undefined);

export const errorMessage = (err: unknown, fallback: string) => (err instanceof ApiError && err.message) || fallback;

/** Contract shape `{error:{code,message,messageHi,details}}`, or the older flat one. */
export function toError(status: number, body: unknown): ApiError {
  const b = body as { error?: string | { code?: string; message?: string; messageHi?: string; details?: unknown }; message?: string } | null;
  const e = typeof b?.error === "object" ? b.error : undefined;
  const message = e?.messageHi || e?.message || (typeof b?.error === "string" ? b.error : b?.message) || `अनुरोध पूरा नहीं हुआ (${status})`;
  return new ApiError(message, status, e?.code, e?.details);
}

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

export type ReauthMethod = "password" | "code";
type ReauthPrompt = (methods: ReauthMethod[]) => Promise<boolean>;
let reauthPrompt: ReauthPrompt | undefined;
let pendingReauth: Promise<boolean> | undefined;

export function registerReauthPrompt(prompt: ReauthPrompt) {
  reauthPrompt = prompt;
  return () => { if (reauthPrompt === prompt) reauthPrompt = undefined; };
}

function requestReauth<T>(error: ApiError, retry: () => Promise<T>) {
  const details = error.details as { requires?: string; methods?: unknown } | undefined;
  if (details?.requires !== "reauth" || !Array.isArray(details.methods)) return;
  const methods = [...new Set(details.methods.filter((method): method is ReauthMethod => method === "password" || method === "code"))];
  if (!methods.length || !reauthPrompt) return;
  pendingReauth ??= reauthPrompt(methods).finally(() => { pendingReauth = undefined; });
  return pendingReauth.then((verified) => {
    if (!verified) throw error;
    return retry();
  });
}

const needsMfa = (err: ApiError) => !!(err.details as { mfa?: string } | undefined)?.mfa;

async function refreshCsrf() {
  const res = await fetch("/api/auth/me", { cache: "no-store" });
  if (res.ok) csrf = (await res.json()).csrfToken ?? "";
}

export type RequestOptions = {
  idempotencyKey?: string;
  signal?: AbortSignal;
  anonymous?: boolean;
  /** Keep the page on an MFA error, for work that must not be lost. */
  stay?: boolean;
};

async function apiRequest<T>(method: string, path: string, data?: unknown, options: RequestOptions = {}, retry: "none" | "csrf" | "reauth" = "none"): Promise<T> {
  const write = method !== "GET";
  if (write && !options.anonymous && !csrf && !/^\/api\/auth\/(login|register|google|invitations\/accept)$/.test(path)) await refreshCsrf();
  const raw = data instanceof FormData || data instanceof Blob;
  const headers: Record<string, string> = {};
  if (write && options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
  if (write && !options.anonymous && csrf) headers["X-CSRF-Token"] = csrf;
  if (data instanceof Blob) headers["Content-Type"] = "application/octet-stream";
  else if (write && !raw) headers["Content-Type"] = "application/json";

  const res = await fetch(path, {
    method,
    headers,
    signal: options.signal,
    cache: "no-store",
    credentials: options.anonymous ? "omit" : "same-origin",
    body: !write ? undefined : raw ? (data as BodyInit) : JSON.stringify(data ?? {}),
  });
  const body = parse(await res.text());
  if (res.ok) return body as T;

  const error = toError(res.status, body);
  if (!options.anonymous && res.status === 401 && !path.startsWith("/api/auth/")) {
    window.dispatchEvent(new Event(sessionExpiredEvent));
  }
  const details = error.details as { requires?: string } | undefined;
  if (details?.requires === "reauth") {
    if (retry !== "reauth" && path !== "/api/auth/reauth") {
      const pending = requestReauth(error, () => apiRequest<T>(method, path, data, options, "reauth"));
      if (pending) return pending;
    }
  } else if (needsMfa(error)) {
    if (window.location.pathname.startsWith("/admin")) window.dispatchEvent(new Event(sessionExpiredEvent));
    else if (!options.stay) window.location.assign(loginPath("/login/mfa", window.location.pathname + window.location.search));
  } else if (write && !options.anonymous && res.status === 403 && retry === "none") {
    // Another tab may have signed in again, which changes the token.
    const old = csrf;
    await refreshCsrf();
    if (csrf !== old) return apiRequest<T>(method, path, data, options, "csrf");
  }
  throw error;
}

export const api = {
  get: <T = unknown>(path: string, options?: RequestOptions) => apiRequest<T>("GET", path, undefined, options),
  post: <T = unknown>(path: string, data?: unknown, options?: RequestOptions) => apiRequest<T>("POST", path, data, options),
  put: <T = unknown>(path: string, data?: unknown, options?: RequestOptions) => apiRequest<T>("PUT", path, data, options),
  patch: <T = unknown>(path: string, data?: unknown) => apiRequest<T>("PATCH", path, data),
  delete: <T = unknown>(path: string, data?: unknown, options?: RequestOptions) => apiRequest<T>("DELETE", path, data, options),
};

export async function uploadFile(
  kind: "pdf" | "image",
  file: File,
  options?: {
    folder?: "directory" | "epaper";
    batchId?: string;
    onProgress?: (percent: number) => void;
  },
): Promise<string> {
  const formData = new FormData();
  formData.append("file", file);
  const params = new URLSearchParams();
  if (options?.folder) params.set("folder", options.folder);
  if (options?.batchId) params.set("batchId", options.batchId);
  const query = params.toString() ? `?${params.toString()}` : "";
  const body = await sendUpload<{ url: string }>(`/api/upload/${kind}${query}`, formData, options?.onProgress);
  if (!body.url) throw new ApiError("फ़ाइल का पता नहीं मिला।", 500);
  return body.url;
}

export async function sendUpload<T>(path: string, form: FormData, onProgress?: (percent: number) => void): Promise<T> {
  if (!csrf) await refreshCsrf();
  const send = () => new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", path);
    if (csrf) xhr.setRequestHeader("X-CSRF-Token", csrf);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    };

    xhr.onload = () => {
      const body = parse(xhr.responseText);
      if (xhr.status >= 200 && xhr.status < 300 && body) resolve(body as T);
      else reject(toError(xhr.status, body));
    };
    xhr.onerror = () => reject(new ApiError("अपलोड रुक गया। इंटरनेट देखकर फिर कोशिश करें।", 0));
    xhr.send(form);
  });

  try {
    return await send();
  } catch (err) {
    const pending = err instanceof ApiError && requestReauth(err, send);
    if (pending) return pending;
    throw err;
  }
}
