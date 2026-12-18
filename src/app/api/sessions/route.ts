import { listCodexSessions, listGeminiSessions, loadCodexSession, loadGeminiSession } from "@/lib/server/agent-history";
import { listClaudeAi, loadClaudeAi } from "@/lib/server/claude-ai";
import { listSessions, loadSession, SESSION_ID_RE } from "@/lib/server/history";
import { rejectIfNotLocal } from "@/lib/server/security";

/**
 * GET /api/sessions                    → { sessions: SessionSummary[] }  Claude Code + Codex + Gemini + imported Claude.ai, newest first
 * GET /api/sessions?id=<id>&source=<s> → SessionDetail                   full conversation (source: code | codex | gemini | claude-ai)
 */
export async function GET(req: Request) {
  const bad = rejectIfNotLocal(req);
  if (bad) return bad;
  const params = new URL(req.url).searchParams;
  const id = params.get("id");
  try {
    if (id === null) {
      // One broken source must never hide the others.
      const lists = await Promise.all([listSessions(), listCodexSessions(), listGeminiSessions(), listClaudeAi()].map((p) => p.catch(() => [])));
      return Response.json({ sessions: lists.flat().sort((a, b) => b.updatedAt - a.updatedAt) });
    }
    if (!SESSION_ID_RE.test(id)) return Response.json({ error: "Invalid session id" }, { status: 400 });
    const source = params.get("source");
    const detail =
      source === "claude-ai" ? await loadClaudeAi(id) : source === "codex" ? await loadCodexSession(id) : source === "gemini" ? await loadGeminiSession(id) : await loadSession(id);
    if (!detail) return Response.json({ error: "That conversation wasn't found. It may have been deleted." }, { status: 404 });
    return Response.json(detail);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
