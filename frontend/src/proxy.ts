import { type NextRequest, NextResponse } from "next/server";
import { oldStoryLocation, withdrawnResponse } from "@/lib/withdrawn-story";
import { decide } from "@/lib/admin-access";
import { webServerHeaders } from "@/lib/backend-fetch";

const backend = process.env.BACKEND_URL || "http://localhost:4000";
// Production uses the __Host- name, which only a secure same-host response can set.
const cookieNames = ["__Host-azt_session", "azt_session"];

function requestHeaders(request: NextRequest) {
  const headers = new Headers(request.headers);
  for (const name of request.headers.keys()) {
    // The two request ids are how `next dev` finishes an in-page navigation.
    if (/^x-(?:middleware-|nextjs-(?!(?:html-)?request-id$)|next-route-|invoke-|prerender-|now-route-matches$|matched-path$)/.test(name) || name === "next-resume") {
      headers.delete(name);
    }
  }
  return headers;
}

async function checkSession(request: NextRequest) {
  const path = request.nextUrl.pathname + request.nextUrl.search;
  const sent = cookieNames.flatMap((name) => request.cookies.get(name) ?? []);
  if (!sent.length) return decide(401, null, path);
  try {
    const result = await fetch(`${backend}/api/auth/me`, {
      headers: { Cookie: sent.map(({ name, value }) => `${name}=${encodeURIComponent(value)}`).join("; ") },
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    return decide(result.status, result.status === 200 ? await result.json() : null, path);
  } catch {
    return decide(503, null, path);
  }
}

function message(status: 403 | 503) {
  const title = status === 403 ? "इस पेज की अनुमति नहीं है" : "सेवा अभी उपलब्ध नहीं है";
  const text = status === 403 ? "अनुमति के लिए व्यवस्थापक से कहें।" : "थोड़ी देर बाद फिर कोशिश करें।";
  return new NextResponse(
    `<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><main style="max-width:36rem;margin:3rem auto;padding:1rem;font:1rem/1.6 system-ui"><h1>${title}</h1><p>${text}</p><a style="display:inline-flex;align-items:center;min-height:44px" href="/">मुखपृष्ठ पर लौटें</a></main></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/articles/")) {
    try {
      const slug = request.nextUrl.pathname.slice("/articles/".length);
      const result = await fetch(`${backend}/api/articles/${slug}`, {
        method: "HEAD", headers: webServerHeaders(), cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(5000),
      });
      if (result.status === 410) return withdrawnResponse(request.method === "HEAD");
      const id = result.headers.get("x-story-id");
      if (id && slug !== id) return NextResponse.redirect(new URL(`/articles/${id}${request.nextUrl.search}`, request.url), 308);
      if (result.status === 308) {
        const location = oldStoryLocation(result.headers.get("location"));
        if (location) return NextResponse.redirect(new URL(location + request.nextUrl.search, request.url), 308);
      }
    } catch {
      // The article page handles backend availability.
    }
    return NextResponse.next();
  }
  const decision = await checkSession(request);
  let response: NextResponse;
  switch (decision.kind) {
    case "redirect":
      response = NextResponse.redirect(new URL(decision.location, request.url), 307);
      break;
    case "missing":
      response = NextResponse.rewrite(new URL("/_not-found", request.url), {
        status: 404,
        request: { headers: requestHeaders(request) },
      });
      break;
    case "forbidden":
      response = message(403);
      break;
    case "unavailable":
      response = message(503);
      break;
    case "allow":
      response = NextResponse.next({ request: { headers: requestHeaders(request) } });
  }
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = { matcher: ["/admin", "/admin/:path*", "/articles/:slug"] };
