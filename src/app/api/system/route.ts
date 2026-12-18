import { autostartStatus, setAutostart } from "@/lib/server/autostart";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { isAgentId } from "@/lib/agents";
import { geminiSessionCwd } from "@/lib/server/agent-history";
import { chatHome, detectClis, killAllChildren } from "@/lib/server/cli";
import { openCliWindow, resumeArgs } from "@/lib/server/open-terminal";
import { rejectIfNotLocal } from "@/lib/server/security";

/**
 * GET  /api/system                                 → { background, platform, autostart }
 * POST /api/system { action: "autostart", enabled } → { autostart }
 * POST /api/system { action: "stop" }              → { ok }, then the server shuts down
 * POST /api/system { action: "open-cli", agent, cwd?, sessionId? } → { ok }, after opening the AI in a terminal window
 */

const SESSION_RE = /^[A-Za-z0-9-]{8,80}$/;

const isDir = (p: string) => {
  try {
    return existsSync(p) && statSync(p).isDirectory();
  } catch {
    return false;
  }
};
export async function GET(req: Request) {
  const bad = rejectIfNotLocal(req);
  if (bad) return bad;
  return Response.json({ background: process.env.LGCC_BACKGROUND === "1", platform: process.platform, autostart: autostartStatus() });
}

export async function POST(req: Request) {
  const bad = rejectIfNotLocal(req);
  if (bad) return bad;
  let body: { action?: unknown; enabled?: unknown; agent?: unknown; cwd?: unknown; sessionId?: unknown };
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
  if (body.action === "open-cli") {
    if (!isAgentId(body.agent)) return Response.json({ error: "Unknown agent" }, { status: 400 });
    const agent = body.agent;
    const info = (await detectClis())[agent];
    if (!info.installed || !info.path) return Response.json({ error: `${agent} isn't installed on this computer yet.` }, { status: 424 });
    const sessionId = typeof body.sessionId === "string" && SESSION_RE.test(body.sessionId) ? body.sessionId : null;
    let cwd = typeof body.cwd === "string" && path.isAbsolute(body.cwd) && isDir(body.cwd) ? path.resolve(body.cwd) : chatHome();
    // Gemini keeps chats per folder: open it where this chat was started so it can be found.
    if (agent === "gemini" && sessionId) cwd = (await geminiSessionCwd(sessionId).catch(() => null)) ?? cwd;
    try {
      await openCliWindow(agent, info.path, resumeArgs(agent, sessionId), cwd);
      return Response.json({ ok: true, cwd, resumed: !!sessionId });
    } catch (e) {
      return Response.json({ error: `Couldn't open a terminal window: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 });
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
