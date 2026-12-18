import { clearClaudeAi, importClaudeAi, MAX_IMPORT_BYTES } from "@/lib/server/claude-ai";
import { rejectIfNotLocal } from "@/lib/server/security";

/**
 * POST   /api/sessions/import  body: the Claude.ai export ZIP or conversations.json (raw bytes)
 *        → { imported, total }
 * DELETE /api/sessions/import  → removes all imported Claude.ai chats from this computer
 */
export async function POST(req: Request) {
  const bad = rejectIfNotLocal(req);
  if (bad) return bad;
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_IMPORT_BYTES) return Response.json({ error: "That file is too large to import (400 MB max)." }, { status: 413 });
  try {
    const bytes = Buffer.from(await req.arrayBuffer());
    if (!bytes.length) return Response.json({ error: "The file was empty." }, { status: 400 });
    if (bytes.length > MAX_IMPORT_BYTES) return Response.json({ error: "That file is too large to import (400 MB max)." }, { status: 413 });
    return Response.json(await importClaudeAi(bytes));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const bad = rejectIfNotLocal(req);
  if (bad) return bad;
  await clearClaudeAi();
  return Response.json({ ok: true });
}
