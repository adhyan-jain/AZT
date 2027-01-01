export function xmlText(text: string) {
  const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
  return text.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/[&<>"']/g, (char) => escapes[char]);
}

export const xml = (body: string, contentType = "application/xml") => new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${body}`, {
  headers: { "Content-Type": `${contentType}; charset=utf-8`, "Cache-Control": "no-store" },
});

export const syndicationUnavailable = () => new Response("Information is unavailable right now. Please try again later.", {
  status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
});
