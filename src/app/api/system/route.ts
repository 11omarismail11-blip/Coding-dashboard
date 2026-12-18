import { autostartStatus, setAutostart } from "@/lib/server/autostart";
import { killAllChildren } from "@/lib/server/cli";
import { rejectIfNotLocal } from "@/lib/server/security";

/**
 * GET  /api/system                                 → { background, platform, autostart }
 * POST /api/system { action: "autostart", enabled } → { autostart }
 * POST /api/system { action: "stop" }              → { ok }, then the server shuts down
 */
export async function GET(req: Request) {
  const bad = rejectIfNotLocal(req);
  if (bad) return bad;
  return Response.json({ background: process.env.LGCC_BACKGROUND === "1", platform: process.platform, autostart: autostartStatus() });
}

export async function POST(req: Request) {
  const bad = rejectIfNotLocal(req);
  if (bad) return bad;
  let body: { action?: unknown; enabled?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (body.action === "autostart") {
    if (typeof body.enabled !== "boolean") return Response.json({ error: "enabled must be true or false" }, { status: 400 });
    try {
      return Response.json({ autostart: await setAutostart(body.enabled) });
    } catch (e) {
      return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
    }
  }
  if (body.action === "stop") {
    // Answer first, then exit so the page can show "stopped".
    setTimeout(() => {
      killAllChildren();
      process.exit(0);
    }, 300);
    return Response.json({ ok: true });
  }
  return Response.json({ error: "Unknown action" }, { status: 400 });
}
