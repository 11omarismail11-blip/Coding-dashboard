import { listSessions, loadSession, SESSION_ID_RE } from "@/lib/server/history";
import { rejectIfNotLocal } from "@/lib/server/security";

/**
 * GET /api/sessions         → { sessions: SessionSummary[] }   (newest first)
 * GET /api/sessions?id=<id> → SessionDetail                    (full conversation)
 */
export async function GET(req: Request) {
  const bad = rejectIfNotLocal(req);
  if (bad) return bad;
  const id = new URL(req.url).searchParams.get("id");
  try {
    if (id === null) return Response.json({ sessions: await listSessions() });
    if (!SESSION_ID_RE.test(id)) return Response.json({ error: "Invalid session id" }, { status: 400 });
    const detail = await loadSession(id);
    if (!detail) return Response.json({ error: "That conversation wasn't found. It may have been deleted." }, { status: 404 });
    return Response.json(detail);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
