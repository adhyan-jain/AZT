export const runtime = "nodejs";

export async function POST(request: Request) {
  const headers = new Headers();
  for (const name of ["content-type", "content-length", "idempotency-key", "x-forwarded-for"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const backend = process.env.BACKEND_URL || "http://localhost:4000";
  try {
    const init: RequestInit & { duplex: "half" } = {
      method: "POST", headers, body: request.body, duplex: "half", cache: "no-store", signal: request.signal,
    };
    const response = await fetch(`${backend}/api/submissions`, init);
    const output = new Headers({ "Cache-Control": "private, no-store" });
    for (const name of ["content-type", "retry-after"]) {
      const value = response.headers.get(name);
      if (value) output.set(name, value);
    }
    return new Response(response.body, { status: response.status, headers: output });
  } catch {
    return Response.json(
      { error: { code: "INTERNAL", messageHi: "संदेश भेजा नहीं जा सका। फिर कोशिश करें।" } },
      { status: 502, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
