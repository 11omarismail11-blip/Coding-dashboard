import "server-only";

/**
 * These routes read the local disk and launch coding agents, so they must only ever answer
 * the local UI. The dev server is bound to 127.0.0.1; on top of that:
 *  - Host must be a loopback name (defeats DNS-rebinding).
 *  - Origin, when present, must be that same loopback host (defeats cross-site fetches).
 *  - A custom header is required, which forces a CORS preflight we never approve.
 */
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

export const CLIENT_HEADER = "x-lgcc-client";

export function rejectIfNotLocal(req: Request): Response | null {
  const host = req.headers.get("host") ?? "";
  if (!LOOPBACK.test(host)) return Response.json({ error: "Forbidden host" }, { status: 403 });

  const origin = req.headers.get("origin");
  if (origin) {
    try {
      const o = new URL(origin);
      if (!LOOPBACK.test(o.host)) return Response.json({ error: "Forbidden origin" }, { status: 403 });
    } catch {
      return Response.json({ error: "Bad origin" }, { status: 403 });
    }
  }

  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return Response.json({ error: "Cross-site request blocked" }, { status: 403 });
  }

  if (req.headers.get(CLIENT_HEADER) !== "1") return Response.json({ error: "Missing client header" }, { status: 403 });
  return null;
}
