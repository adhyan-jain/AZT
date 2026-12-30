const API_ROOT = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
const API_BASE = `${API_ROOT}/api`;

export async function fetchEditions() {
  const res = await fetch(`${API_BASE}/editions`, { next: { revalidate: 60 } });
  if (!res.ok) throw new Error("Failed to fetch editions");
  return res.json();
}

export async function fetchEdition(slug: string) {
  const res = await fetch(`${API_BASE}/editions/${slug}`, { next: { revalidate: 60 } });
  if (!res.ok) throw new Error("Failed to fetch edition");
  return res.json();
}

export async function fetchDirectoryReleases() {
  const res = await fetch(`${API_BASE}/directory`, { next: { revalidate: 60 } });
  if (!res.ok) throw new Error("Failed to fetch directory releases");
  return res.json();
}

export async function fetchArticles(params?: { editionId?: string; regionId?: string; communityId?: string; featured?: boolean; limit?: number; page?: number }) {
  const searchParams = new URLSearchParams();
  if (params?.editionId) searchParams.set("editionId", params.editionId);
  if (params?.regionId) searchParams.set("regionId", params.regionId);
  if (params?.communityId) searchParams.set("communityId", params.communityId);
  if (params?.featured) searchParams.set("featured", "true");
  if (params?.limit) searchParams.set("limit", String(params.limit));
  if (params?.page) searchParams.set("page", String(params.page));
  const res = await fetch(`${API_BASE}/articles?${searchParams.toString()}`, { next: { revalidate: 60 } });
  if (!res.ok) throw new Error("Failed to fetch articles");
  return res.json();
}

export async function fetchArticle(slug: string) {
  const res = await fetch(`${API_BASE}/articles/${slug}`, { next: { revalidate: 60 } });
  if (!res.ok) throw new Error("Failed to fetch article");
  return res.json();
}

export async function fetchRegions() {
  const res = await fetch(`${API_BASE}/regions`, { next: { revalidate: 300 } });
  if (!res.ok) throw new Error("Failed to fetch regions");
  return res.json();
}

export async function fetchCommunities() {
  const res = await fetch(`${API_BASE}/communities`, { next: { revalidate: 300 } });
  if (!res.ok) throw new Error("Failed to fetch communities");
  return res.json();
}

export async function fetchCategories() {
  const res = await fetch(`${API_BASE}/categories`, { next: { revalidate: 300 } });
  if (!res.ok) throw new Error("Failed to fetch categories");
  return res.json();
}

export function getImageUrl(path: string) {
  if (path.startsWith("http")) return path;
  return `${API_BASE}${path}`;
}

export function getPdfUrl(path: string) {
  if (path.startsWith("http")) return path;
  return `${API_BASE}${path}`;
}

// --- Authenticated JSON API client (used by the admin panel & auth) ---

const TOKEN_KEY = "azt_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_KEY);
}

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const errorStatus = (err: unknown) => (err instanceof ApiError ? err.status : undefined);

export const errorMessage = (err: unknown, fallback: string) => (err instanceof Error && err.message) || fallback;

/** Reads the message from an error body, in the contract shape or the older flat one. */
function bodyMessage(body: unknown): string | undefined {
  const b = body as { error?: string | { message?: string; messageHi?: string }; message?: string } | null;
  if (typeof b?.error === "string") return b.error;
  return b?.error?.messageHi || b?.error?.message || b?.message;
}

async function apiRequest<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  const isFormData = options.body instanceof FormData;
  if (!isFormData) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_ROOT}${path}`, { ...options, headers });

  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  if (!res.ok) {
    const message = bodyMessage(body) || `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }

  return body as T;
}

export const api = {
  get: <T = unknown>(path: string) => apiRequest<T>(path, { method: "GET" }),
  post: <T = unknown>(path: string, data?: unknown) =>
    apiRequest<T>(path, {
      method: "POST",
      body: data instanceof FormData ? data : JSON.stringify(data ?? {}),
    }),
  put: <T = unknown>(path: string, data?: unknown) =>
    apiRequest<T>(path, {
      method: "PUT",
      body: data instanceof FormData ? data : JSON.stringify(data ?? {}),
    }),
  delete: <T = unknown>(path: string) => apiRequest<T>(path, { method: "DELETE" }),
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
  const token = getToken();

  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_ROOT}/api/upload/${kind}${query}`);
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && options?.onProgress) {
        options.onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      let body: { url?: string } | null = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // non-JSON response, fall through to status check below
      }
      if (xhr.status >= 200 && xhr.status < 300 && body?.url) {
        resolve(body.url);
      } else {
        reject(new ApiError(bodyMessage(body) || `Upload failed (${xhr.status})`, xhr.status));
      }
    };

    xhr.onerror = () => reject(new ApiError("Upload failed — network error", 0));

    xhr.send(formData);
  });
}
