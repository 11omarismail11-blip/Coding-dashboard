import "server-only";
import { existsSync } from "node:fs";
import { open, readFile, readdir, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { HistoryMessage, HistoryPart, SessionDetail, SessionSummary } from "@/lib/history-types";
import { claudeToolView, str, toolResultText, truncate } from "./claude-format";
import { chatHome } from "./cli";

/**
 * Reads Claude Code's own conversation logs: <config>/projects/<encoded-cwd>/<sessionId>.jsonl.
 * Each line is one JSON entry (user / assistant / ai-title / …). Read-only: never writes there.
 */

export const SESSION_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST_LIMIT = 150;
const HEAD_BYTES = 192 * 1024;
const TAIL_BYTES = 64 * 1024;
const MAX_DETAIL_BYTES = 60 * 1024 * 1024;
const MAX_MESSAGES = 300;
const DENIAL_RE = /(haven't granted|has not been granted|requires approval|permission to use|was blocked)/i;
const IS_WIN = process.platform === "win32";

type Entry = Record<string, unknown>;

export function projectsRoot(): string {
  const base = process.env.CLAUDE_CONFIG_DIR?.trim() || path.join(os.homedir(), ".claude");
  return path.join(base, "projects");
}

const norm = (p: string) => {
  const r = path.resolve(p);
  return IS_WIN ? r.toLowerCase() : r;
};

function parseLines(chunk: string): Entry[] {
  const out: Entry[] = [];
  for (const line of chunk.split("\n")) {
    if (!line || line[0] !== "{") continue;
    try {
      const o = JSON.parse(line);
      if (o && typeof o === "object") out.push(o as Entry);
    } catch {
      /* partial line at a chunk edge */
    }
  }
  return out;
}

/** Text a person actually typed, or null for tool results, meta entries and CLI plumbing. */
function promptText(e: Entry): string | null {
  if (e.type !== "user" || e.isMeta === true || e.isSidechain === true || e.isCompactSummary === true) return null;
  const msg = e.message as { content?: unknown } | undefined;
  const c = msg?.content;
  let text = "";
  if (typeof c === "string") text = c;
  else if (Array.isArray(c)) {
    if (c.some((b) => b && (b as Entry).type === "tool_result")) return null;
    text = c
      .map((b) => {
        const blk = b as Entry;
        if (blk?.type === "text") return str(blk.text);
        if (blk?.type === "image") return "[image]";
        return "";
      })
      .join("\n");
  }
  return cleanPrompt(text);
}

/** First message of a continued Claude.ai chat: the app prepends the old transcript (see buildCarry). */
const CARRY_RE = /^This continues a conversation I had with Claude on Claude\.ai, titled "([\s\S]*?)"\.[\s\S]*?<\/previous_conversation>\s*My new message:\s*/;

function parseCarry(text: string): { title: string; message: string } | null {
  const m = text.match(CARRY_RE);
  return m ? { title: m[1], message: text.slice(m[0].length).trim() } : null;
}

function cleanPrompt(raw: string): string | null {
  let t = raw
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "")
    .replace(/<\/?pasted_content[^>]*>/g, "")
    .trim();
  const cmd = t.match(/<command-name>([\s\S]*?)<\/command-name>/);
  if (cmd) {
    const args = t.match(/<command-args>([\s\S]*?)<\/command-args>/)?.[1]?.trim() ?? "";
    const name = cmd[1].trim();
    return `${name.startsWith("/") ? name : `/${name}`}${args ? ` ${args}` : ""}`;
  }
  const carry = parseCarry(t);
  if (carry) t = carry.message;
  if (!t || t.startsWith("<local-command") || t.startsWith("Caveat: The messages below") || t.startsWith("[Request interrupted")) return null;
  // Our own attachment wrapper: keep only what the person typed.
  t = t.replace(/\n*Attached files \(read them as needed\):(\n- [^\n]*)+\s*$/, "").trim();
  return t || null;
}

function carryTitle(e: Entry): string | null {
  const c = (e.message as { content?: unknown } | undefined)?.content;
  const raw = typeof c === "string" ? c : Array.isArray(c) ? c.map((b) => ((b as Entry)?.type === "text" ? str((b as Entry).text) : "")).join("\n") : "";
  return parseCarry(raw.trim())?.title ?? null;
}

const oneLine = (s: string, n = 90) => {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > n ? `${flat.slice(0, n - 1)}…` : flat;
};

const tsOf = (e: Entry) => {
  const t = typeof e.timestamp === "string" ? Date.parse(e.timestamp) : NaN;
  return Number.isFinite(t) ? t : 0;
};

function titleFrom(entries: Entry[]): string | null {
  let custom: string | null = null;
  let ai: string | null = null;
  let summary: string | null = null;
  for (const e of entries) {
    if (typeof e.customTitle === "string" && e.customTitle.trim()) custom = e.customTitle.trim();
    if (e.type === "ai-title" && typeof e.aiTitle === "string" && e.aiTitle.trim()) ai = e.aiTitle.trim();
    if (e.type === "summary" && typeof e.summary === "string" && e.summary.trim()) summary = e.summary.trim();
  }
  return custom ?? ai ?? summary;
}

async function readSlice(file: string, start: number, length: number): Promise<string> {
  const fh = await open(file, "r");
  try {
    const buf = Buffer.alloc(length);
    const { bytesRead } = await fh.read(buf, 0, length, start);
    return buf.subarray(0, bytesRead).toString("utf8");
  } finally {
    await fh.close();
  }
}

const summaryCache = new Map<string, { key: string; summary: SessionSummary | null }>();

async function summarize(file: string, size: number, mtimeMs: number, chatHomeNorm: string): Promise<SessionSummary | null> {
  const cacheKey = `${size}:${mtimeMs}`;
  const hit = summaryCache.get(file);
  if (hit && hit.key === cacheKey) return hit.summary;

  const head = parseLines(await readSlice(file, 0, Math.min(size, HEAD_BYTES)));
  const tail = size > HEAD_BYTES ? parseLines(await readSlice(file, Math.max(HEAD_BYTES, size - TAIL_BYTES), TAIL_BYTES)) : [];

  let cwd: string | null = null;
  let preview: string | null = null;
  let continuedFrom: string | null = null;
  let createdAt = 0;
  for (const e of head) {
    if (!cwd && typeof e.cwd === "string" && e.cwd) cwd = e.cwd;
    if (!createdAt) createdAt = tsOf(e);
    if (!preview) {
      preview = promptText(e);
      if (preview && !continuedFrom) continuedFrom = carryTitle(e);
    }
    if (cwd && preview && createdAt) break;
  }
  let lastPrompt: string | null = null;
  for (const e of [...head, ...tail]) if (e.type === "last-prompt" && typeof e.lastPrompt === "string") lastPrompt = e.lastPrompt;
  if (!preview && lastPrompt) preview = cleanPrompt(lastPrompt);

  let summary: SessionSummary | null = null;
  if (preview) {
    const id = path.basename(file, ".jsonl");
    summary = {
      id,
      source: "code",
      title: oneLine(titleFrom([...head, ...tail]) ?? (continuedFrom ? `${continuedFrom} (continued)` : preview), 80),
      preview: oneLine(preview, 160),
      cwd,
      cwdExists: !!cwd && existsSync(/*turbopackIgnore: true*/ cwd),
      isChat: !!cwd && norm(cwd) === chatHomeNorm,
      createdAt: createdAt || mtimeMs,
      updatedAt: mtimeMs,
    };
  }
  summaryCache.set(file, { key: cacheKey, summary });
  return summary;
}

/** Most recent conversations across every project, newest first. */
export async function listSessions(): Promise<SessionSummary[]> {
  const root = projectsRoot();
  let dirs: string[];
  try {
    dirs = (await readdir(root, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return []; // Claude Code never ran on this machine yet
  }
  const files: { file: string; size: number; mtimeMs: number }[] = [];
  await Promise.all(
    dirs.map(async (d) => {
      try {
        for (const f of await readdir(path.join(root, d), { withFileTypes: true })) {
          if (!f.isFile() || !f.name.endsWith(".jsonl") || !SESSION_ID_RE.test(f.name.slice(0, -6))) continue;
          const file = path.join(root, d, f.name);
          const st = await stat(file);
          if (st.size > 0) files.push({ file, size: st.size, mtimeMs: st.mtimeMs });
        }
      } catch {
        /* unreadable project dir */
      }
    }),
  );
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const home = norm(chatHome());
  const out = await Promise.all(files.slice(0, LIST_LIMIT).map((f) => summarize(f.file, f.size, f.mtimeMs, home).catch(() => null)));
  return out.filter((s): s is SessionSummary => !!s);
}

async function findSessionFile(id: string): Promise<string | null> {
  const root = projectsRoot();
  let dirs: string[];
  try {
    dirs = (await readdir(root, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return null;
  }
  for (const d of dirs) {
    const file = path.join(root, d, `${id}.jsonl`);
    if (existsSync(/*turbopackIgnore: true*/ file)) return file;
  }
  return null;
}

/** Full conversation, converted to the same parts the live chat renders. */
export async function loadSession(id: string): Promise<SessionDetail | null> {
  if (!SESSION_ID_RE.test(id)) return null;
  const file = await findSessionFile(id);
  if (!file) return null;
  const st = await stat(file);
  if (st.size > MAX_DETAIL_BYTES) throw new Error("This conversation is too large to open here.");
  const entries = parseLines(await readFile(file, "utf8"));

  const messages: HistoryMessage[] = [];
  const toolParts = new Map<string, Extract<HistoryPart, { kind: "tool" }>>();
  let current: HistoryMessage | null = null;
  let seq = 0;
  const pid = () => `h${(seq++).toString(36)}`;

  for (const e of entries) {
    if (e.isSidechain === true) continue;
    if (e.type === "user") {
      if (e.isCompactSummary === true) {
        current = null;
        messages.push({ id: pid(), role: "assistant", createdAt: tsOf(e), parts: [{ kind: "notice", id: pid(), level: "info", text: "Earlier messages were summarized by Claude Code to save space." }] });
        continue;
      }
      const content = (e.message as { content?: unknown } | undefined)?.content;
      if (Array.isArray(content) && content.some((b) => (b as Entry)?.type === "tool_result")) {
        for (const b of content as Entry[]) {
          if (b?.type !== "tool_result") continue;
          const part = toolParts.get(str(b.tool_use_id));
          if (!part) continue;
          const text = toolResultText(b.content);
          part.output = truncate(text);
          part.status = b.is_error === true ? (DENIAL_RE.test(text) ? "denied" : "error") : "done";
        }
        continue;
      }
      const text = promptText(e);
      if (!text) continue;
      current = null;
      const from = carryTitle(e);
      if (from) messages.push({ id: pid(), role: "assistant", createdAt: tsOf(e), parts: [{ kind: "notice", id: pid(), level: "info", text: `Continued from the Claude.ai chat “${from}”. Claude has that earlier conversation as context.` }] });
      messages.push({ id: str(e.uuid) || pid(), role: "user", createdAt: tsOf(e), parts: [{ kind: "text", id: pid(), text }] });
      continue;
    }
    if (e.type !== "assistant" || e.isMeta === true) continue;
    const msg = e.message as { content?: unknown; model?: unknown } | undefined;
    if (!msg || !Array.isArray(msg.content)) continue;
    if (!current) {
      current = { id: str(e.uuid) || pid(), role: "assistant", createdAt: tsOf(e), parts: [], model: str(msg.model) || null };
      messages.push(current);
    }
    if (e.isApiErrorMessage === true) {
      current.parts.push({ kind: "notice", id: pid(), level: "error", text: toolResultText(msg.content) || "The request failed." });
      continue;
    }
    for (const b of msg.content as Entry[]) {
      if (b?.type === "text") {
        const t = str(b.text);
        if (!t.trim()) continue;
        const last = current.parts[current.parts.length - 1];
        if (last?.kind === "text") last.text += (last.text.endsWith("\n") ? "\n" : "\n\n") + t;
        else current.parts.push({ kind: "text", id: pid(), text: t });
      } else if (b?.type === "tool_use") {
        const part: Extract<HistoryPart, { kind: "tool" }> = {
          kind: "tool",
          id: str(b.id) || pid(),
          tool: claudeToolView(str(b.name), (b.input as Record<string, unknown>) ?? {}),
          status: "done",
          output: "",
        };
        toolParts.set(part.id, part);
        current.parts.push(part);
      }
    }
  }

  const visible = messages.filter((m) => m.parts.length > 0);
  const truncated = visible.length > MAX_MESSAGES;
  const st2 = await stat(file);
  const summary = (await summarize(file, st2.size, st2.mtimeMs, norm(chatHome()))) ?? {
    id,
    source: "code",
    title: "Conversation",
    preview: "",
    cwd: null,
    cwdExists: false,
    isChat: false,
    createdAt: st2.mtimeMs,
    updatedAt: st2.mtimeMs,
  };
  return { summary, messages: truncated ? visible.slice(-MAX_MESSAGES) : visible, truncated };
}
