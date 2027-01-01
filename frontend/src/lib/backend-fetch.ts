type FetchInit = RequestInit;

/** Lets the API tell our own page rendering apart from visitors. Server only: never in the browser bundle. */
export function webServerHeaders(headers?: HeadersInit) {
  const all = new Headers(headers);
  if (process.env.WEB_SERVER_KEY) all.set("x-web-server-key", process.env.WEB_SERVER_KEY);
  return all;
}

export function backendRedirect(origin: string, location: string) {
  try {
    const url = new URL(location, origin);
    return url.origin === origin && url.pathname.startsWith("/api/") && !url.hash && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export async function fetchBackend(path: string, init: FetchInit = {}) {
  const browser = typeof window !== "undefined";
  const backend = new URL(browser ? window.location.origin : process.env.BACKEND_URL || "http://localhost:4000");
  if (!["http:", "https:"].includes(backend.protocol) || backend.username || backend.password) throw new Error("Invalid backend URL");
  if (!path.startsWith("/api/")) throw new Error("Invalid API path");

  let url = backendRedirect(backend.origin, path);
  for (let redirects = 0; url && redirects < 4; redirects++) {
    const response = await fetch(url, { ...init, ...(browser ? {} : { headers: webServerHeaders(init.headers) }), redirect: "manual" });
    if (init.redirect === "manual" || ![301, 302, 303, 307, 308].includes(response.status)) return response;
    const location = response.headers.get("location");
    if (!location) return response;
    url = backendRedirect(backend.origin, location);
  }
  throw new Error("Invalid backend redirect");
}
