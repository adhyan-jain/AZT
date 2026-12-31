export function safeNext(value: string | null | undefined): string | null {
  if (!value?.startsWith("/") || value.startsWith("//") || /[\\\s\p{Cc}]/u.test(value)) return null;

  try {
    const pathname = value.split(/[?#]/, 1)[0];
    if (/%(?:25)*(?:2f|5c)/i.test(pathname)) return null;
    const decoded = decodeURIComponent(pathname);
    if (/[\\\p{Cc}]/u.test(decoded) || decoded.startsWith("//")) return null;
    const base = "https://azt.invalid";
    const url = new URL(value, base);
    if (url.origin !== base || url.pathname.startsWith("//")) return null;
    if (new URL(decoded, base).pathname.startsWith("//")) return null;
    return value;
  } catch {
    return null;
  }
}

export const afterLogin = (next: string | null | undefined, staff: boolean) =>
  safeNext(next) ?? (staff ? "/admin" : "/");

export function loginPath(page: "/login" | "/login/mfa", next: string | null | undefined) {
  const path = safeNext(next);
  return path ? `${page}?next=${encodeURIComponent(path)}` : page;
}
