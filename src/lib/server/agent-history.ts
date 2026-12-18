import "server-only";
import { existsSync } from "node:fs";
import { open, readFile, readdir, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { classifyTool, type ToolView } from "@/lib/agent-events";
import type { HistoryMessage, HistoryPart, SessionDetail, SessionSummary } from "@/lib/history-types";
import { str, truncate } from "./claude-format";
import { chatHome } from "./cli";

/**
 * Read-only readers for Codex CLI and Gemini CLI conversation logs, in the same shape as Claude Code history.
 *   Codex : $CODEX_HOME/sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl   (titles in $CODEX_HOME/session_index.jsonl)
 *   Gemini: ~/.gemini/tmp/<project-hash>/chats/session-*.jsonl (or legacy .json)
 * Directory walks are fixed-depth (never recursive), capped, and ignore anything that isn't a plain file.
 */

const LIST_LIMIT = 100;
const MAX_FILES_SCANNED = 2000;
const HEAD_BYTES = 256 * 1024;
const MAX_DETAIL_BYTES = 60 * 1024 * 1024;
const MAX_MESSAGES = 300;
const IS_WIN = process.platform === "win32";
const ID_IN_NAME = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i;

type Entry = Record<string, unknown>;

const norm = (p: string) => (IS_WIN ? path.resolve(p).toLowerCase() : path.resolve(p));
const dirExists = (p: string | null) => {
  try {
    return !!p && existsSync(/*turbopackIgnore: true*/ p);
  } catch {
    return false;
  }
};

function parseLines(text: string): Entry[] {
  const out: Entry[] = [];
  for (const line of text.split("\n")) {
    if (!line || line[0] !== "{") continue;
    try {
      out.push(JSON.parse(line) as Entry);
    } catch {
      /* partial line */
    }
  }
  return out;
}

async function readHead(file: string, bytes: number): Promise<string> {
  const fh = await open(file, "r");
  try {
    const buf = Buffer.alloc(bytes);
    const { bytesRead } = await fh.read(buf, 0, bytes, 0);
    return buf.subarray(0, bytesRead).toString("utf8");
  } finally {
    await fh.close();
  }
}

async function listDirs(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir, { withFileTypes: true })).filter((d) => d.isDirectory() && !d.isSymbolicLink()).map((d) => d.name);
  } catch {
    return [];
  }
}

const oneLine = (s: string, n = 140) => {
  const t = s.replace(/<\/?(pasted_content|system-reminder)[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

const toolView = (name: string, target: string): ToolView => ({ kind: classifyTool(name), label: name, target });

const cache = new Map<string, { key: string; summary: SessionSummary | null }>();

// ───────────────────────────── Codex ─────────────────────────────

function codexHome() {
  return process.env.CODEX_HOME?.trim() || path.join(os.homedir(), ".codex");
}

/** Text a person actually typed (Codex wraps context in pseudo-messages). */
function codexUserText(content: unknown): string {
  if (!Array.isArray(content)) return "";
  const texts = (content as Entry[]).filter((c) => c.type === "input_text").map((c) => str(c.text));
  const real = texts.filter((t) => !/^\s*<(environment_context|user_instructions|image|\/image)|^\s*# AGENTS\.md|^\s*<INSTRUCTIONS>/.test(t));
  const text = real.join("\n").trim();
  // Messages with attachments look like "# Files mentioned by the user: … ## My request for Codex: <text>".
  const req = /## My request for Codex:\s*([\s\S]*)$/.exec(text);
  return (req ? req[1] : text).trim();
}

async function codexTitles(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    for (const e of parseLines(await readFile(path.join(codexHome(), "session_index.jsonl"), "utf8"))) {
      const id = str(e.id);
      if (id && typeof e.thread_name === "string") map.set(id, e.thread_name);
    }
  } catch {
    /* no index */
  }
  return map;
}

async function codexFiles(): Promise<{ file: string; id: string; mtimeMs: number; size: number }[]> {
  const root = path.join(codexHome(), "sessions");
  const out: { file: string; id: string; mtimeMs: number; size: number }[] = [];
  let scanned = 0;
  // sessions/YYYY/MM/DD/*.jsonl, newest folders first so the cap keeps recent chats.
  for (const y of (await listDirs(root)).sort().reverse()) {
    for (const m of (await listDirs(path.join(root, y))).sort().reverse()) {
      for (const d of (await listDirs(path.join(root, y, m))).sort().reverse()) {
        let names: string[] = [];
        try {
          names = (await readdir(path.join(root, y, m, d), { withFileTypes: true })).filter((f) => f.isFile()).map((f) => f.name);
        } catch {
          continue;
        }
        for (const name of names) {
          const match = ID_IN_NAME.exec(name);
          if (!match || ++scanned > MAX_FILES_SCANNED) continue;
          const file = path.join(root, y, m, d, name);
          try {
            const st = await stat(file);
            if (st.size > 0) out.push({ file, id: match[1].toLowerCase(), mtimeMs: st.mtimeMs, size: st.size });
          } catch {
            /* vanished */
          }
        }
        if (scanned > MAX_FILES_SCANNED) return out;
      }
    }
  }
  return out;
}

async function summarizeCodex(f: { file: string; id: string; mtimeMs: number; size: number }, titles: Map<string, string>, home: string): Promise<SessionSummary | null> {
  const key = `${f.size}:${f.mtimeMs}:${titles.get(f.id) ?? ""}`;
  const hit = cache.get(f.file);
  if (hit?.key === key) return hit.summary;
  const entries = parseLines(await readHead(f.file, Math.min(f.size, HEAD_BYTES)));
  let cwd: string | null = null;
  let createdAt = 0;
  let firstPrompt = "";
  let internal = false;
  for (const e of entries) {
    const p = (e.payload ?? {}) as Entry;
    if (e.type === "session_meta") {
      cwd = str(p.cwd) || null;
      createdAt = Date.parse(str(p.timestamp) || str(e.timestamp)) || 0;
      // Codex's automatic reviewer threads are not conversations the user had.
      if (/review|subagent/i.test(str(p.thread_source)) && !/user|composer|cli/i.test(str(p.thread_source))) internal = true;
    } else if (!firstPrompt && e.type === "response_item" && p.type === "message" && p.role === "user") {
      firstPrompt = codexUserText(p.content);
    }
    if (cwd && firstPrompt) break;
  }
  const title = titles.get(f.id);
  let summary: SessionSummary | null = null;
  if (!internal && title !== "Guardian review" && (firstPrompt || title)) {
    summary = {
      id: f.id,
      source: "codex",
      title: oneLine(title || firstPrompt, 80),
      preview: oneLine(firstPrompt || title || ""),
      cwd,
      cwdExists: dirExists(cwd),
      isChat: !!cwd && norm(cwd) === home,
      createdAt: createdAt || f.mtimeMs,
      updatedAt: f.mtimeMs,
    };
  }
  cache.set(f.file, { key, summary });
  return summary;
}

export async function listCodexSessions(): Promise<SessionSummary[]> {
  const [files, titles] = await Promise.all([codexFiles(), codexTitles()]);
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const home = norm(chatHome());
  const out = await Promise.all(files.slice(0, LIST_LIMIT * 2).map((f) => summarizeCodex(f, titles, home).catch(() => null)));
  return out.filter((s): s is SessionSummary => !!s).slice(0, LIST_LIMIT);
}

export async function loadCodexSession(id: string): Promise<SessionDetail | null> {
  const files = await codexFiles();
  const f = files.find((x) => x.id === id.toLowerCase());
  if (!f) return null;
  if (f.size > MAX_DETAIL_BYTES) throw new Error("This conversation is too large to open here.");
  const summary = await summarizeCodex(f, await codexTitles(), norm(chatHome()));
  if (!summary) return null;
  const entries = parseLines(await readFile(f.file, "utf8"));
  const messages: HistoryMessage[] = [];
  const tools = new Map<string, Extract<HistoryPart, { kind: "tool" }>>();
  let cur: HistoryMessage | null = null;
  let n = 0;
  const assistant = (ts: number) => {
    if (!cur || cur.role !== "assistant") {
      cur = { id: `c${n++}`, role: "assistant", parts: [], createdAt: ts };
      messages.push(cur);
    }
    return cur;
  };
  for (const e of entries) {
    if (e.type !== "response_item") continue;
    const p = (e.payload ?? {}) as Entry;
    const ts = Date.parse(str(e.timestamp)) || 0;
    if (p.type === "message" && p.role === "user") {
      const text = codexUserText(p.content);
      if (!text) continue;
      cur = { id: `c${n++}`, role: "user", parts: [{ kind: "text", id: `t${n}`, text }], createdAt: ts };
      messages.push(cur);
    } else if (p.type === "message" && p.role === "assistant") {
      const text = Array.isArray(p.content) ? (p.content as Entry[]).filter((c) => c.type === "output_text").map((c) => str(c.text)).join("\n") : "";
      if (text.trim()) assistant(ts).parts.push({ kind: "text", id: `t${n++}`, text });
    } else if (p.type === "function_call" || p.type === "custom_tool_call" || p.type === "local_shell_call") {
      const name = str(p.name) || (p.type === "local_shell_call" ? "shell" : "tool");
      let target = "";
      const raw = str(p.arguments) || str(p.input);
      try {
        const args = JSON.parse(raw) as Entry;
        const cmd = args.command ?? args.cmd;
        target = Array.isArray(cmd) ? cmd.join(" ") : str(cmd) || str(args.path) || str(args.file_path) || str(args.query);
      } catch {
        target = oneLine(raw, 200);
      }
      const part: Extract<HistoryPart, { kind: "tool" }> = { kind: "tool", id: str(p.call_id) || `x${n++}`, tool: toolView(name, target), status: "done", output: "" };
      tools.set(part.id, part);
      assistant(ts).parts.push(part);
    } else if (p.type === "function_call_output" || p.type === "custom_tool_call_output") {
      const part = tools.get(str(p.call_id));
      if (!part) continue;
      const out = p.output;
      part.output = truncate(Array.isArray(out) ? (out as Entry[]).map((o) => str(o.text)).join("\n") : typeof out === "string" ? out : str((out as Entry | null)?.content));
    }
  }
  const truncated = messages.length > MAX_MESSAGES;
  return { summary, messages: truncated ? messages.slice(-MAX_MESSAGES) : messages, truncated };
}

// ───────────────────────────── Gemini ─────────────────────────────

function geminiTmp() {
  return path.join(process.env.GEMINI_CLI_HOME?.trim() || os.homedir(), ".gemini", "tmp");
}

/** Gemini stores message content as a string or a list of parts ({ text }). */
function partsText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((c) => (typeof c === "string" ? c : str((c as Entry)?.text))).join("");
  if (content && typeof content === "object") return str((content as Entry).text);
  return "";
}

interface GeminiRecord {
  meta: Entry;
  messages: Entry[];
}

/** Replays a session file: JSONL (metadata line, message lines, $set/$rewindTo records) or legacy single JSON. */
function readGemini(text: string, legacy: boolean): GeminiRecord {
  if (legacy) {
    const obj = JSON.parse(text) as Entry;
    return { meta: obj, messages: Array.isArray(obj.messages) ? (obj.messages as Entry[]) : [] };
  }
  const lines = parseLines(text);
  let meta: Entry = {};
  const messages: Entry[] = [];
  for (const l of lines) {
    if ("$set" in l) meta = { ...meta, ...((l.$set ?? {}) as Entry) };
    else if ("$rewindTo" in l) {
      const i = messages.findIndex((m) => m.id === l.$rewindTo);
      if (i >= 0) messages.length = i;
    } else if ("$patch" in l) {
      const patch = (l.$patch ?? {}) as Entry;
      const m = messages.find((x) => x.id === patch.id);
      if (m) Object.assign(m, patch);
    } else if (typeof l.sessionId === "string" && !("type" in l)) meta = { ...meta, ...l };
    else if (typeof l.type === "string") messages.push(l);
  }
  return { meta, messages };
}

async function geminiFiles(): Promise<{ file: string; mtimeMs: number; size: number; legacy: boolean }[]> {
  const out: { file: string; mtimeMs: number; size: number; legacy: boolean }[] = [];
  const root = geminiTmp();
  let scanned = 0;
  for (const proj of await listDirs(root)) {
    const chats = path.join(root, proj, "chats");
    let names: string[] = [];
    try {
      names = (await readdir(chats, { withFileTypes: true })).filter((f) => f.isFile() && /^session-.*\.jsonl?$/.test(f.name)).map((f) => f.name);
    } catch {
      continue;
    }
    for (const name of names) {
      if (++scanned > MAX_FILES_SCANNED) return out;
      const file = path.join(chats, name);
      try {
        const st = await stat(file);
        if (st.size > 0) out.push({ file, mtimeMs: st.mtimeMs, size: st.size, legacy: name.endsWith(".json") });
      } catch {
        /* vanished */
      }
    }
  }
  return out;
}

async function summarizeGemini(f: { file: string; mtimeMs: number; size: number; legacy: boolean }, home: string): Promise<SessionSummary | null> {
  const key = `${f.size}:${f.mtimeMs}`;
  const hit = cache.get(f.file);
  if (hit?.key === key) return hit.summary;
  let summary: SessionSummary | null = null;
  const text = f.legacy || f.size <= HEAD_BYTES ? await readFile(f.file, "utf8") : await readHead(f.file, HEAD_BYTES);
  const rec = readGemini(text, f.legacy);
  const id = str(rec.meta.sessionId).toLowerCase();
  if (/^[0-9a-f-]{36}$/.test(id) && rec.meta.kind !== "subagent") {
    const first = rec.messages.find((m) => m.type === "user");
    const firstPrompt = first ? partsText(first.displayContent ?? first.content) : "";
    const dirs = Array.isArray(rec.meta.directories) ? (rec.meta.directories as unknown[]).filter((d): d is string => typeof d === "string") : [];
    const cwd = dirs[0] ?? null;
    if (firstPrompt || rec.meta.summary) {
      summary = {
        id,
        source: "gemini",
        title: oneLine(str(rec.meta.summary) || firstPrompt, 80),
        preview: oneLine(firstPrompt),
        cwd,
        cwdExists: dirExists(cwd),
        isChat: !!cwd && norm(cwd) === home,
        createdAt: Date.parse(str(rec.meta.startTime)) || f.mtimeMs,
        updatedAt: Date.parse(str(rec.meta.lastUpdated)) || f.mtimeMs,
      };
    }
  }
  cache.set(f.file, { key, summary });
  return summary;
}

export async function listGeminiSessions(): Promise<SessionSummary[]> {
  const files = await geminiFiles();
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const home = norm(chatHome());
  const out = await Promise.all(files.slice(0, LIST_LIMIT).map((f) => summarizeGemini(f, home).catch(() => null)));
  return out.filter((s): s is SessionSummary => !!s);
}

/**
 * The folder a Gemini chat was started in. Gemini keeps chats per folder, so `--resume` only finds
 * a chat when it runs in that same folder. Returns null when unknown or the folder is gone.
 */
export async function geminiSessionCwd(id: string): Promise<string | null> {
  const home = norm(chatHome());
  const want = id.toLowerCase();
  for (const f of await geminiFiles()) {
    const summary = await summarizeGemini(f, home).catch(() => null);
    if (summary?.id === want) return summary.cwdExists ? summary.cwd : null;
  }
  return null;
}

export async function loadGeminiSession(id: string): Promise<SessionDetail | null> {
  const home = norm(chatHome());
  for (const f of await geminiFiles()) {
    const summary = await summarizeGemini(f, home).catch(() => null);
    if (summary?.id !== id.toLowerCase()) continue;
    if (f.size > MAX_DETAIL_BYTES) throw new Error("This conversation is too large to open here.");
    const rec = readGemini(await readFile(f.file, "utf8"), f.legacy);
    const messages: HistoryMessage[] = [];
    rec.messages.forEach((m, i) => {
      const ts = Date.parse(str(m.timestamp)) || 0;
      if (m.type === "user") {
        const text = partsText(m.displayContent ?? m.content).trim();
        if (text) messages.push({ id: `g${i}`, role: "user", parts: [{ kind: "text", id: `g${i}t`, text }], createdAt: ts });
      } else if (m.type === "gemini") {
        const parts: HistoryPart[] = [];
        const calls = Array.isArray(m.toolCalls) ? (m.toolCalls as Entry[]) : [];
        calls.forEach((c, j) => {
          const args = (c.args ?? {}) as Entry;
          const target = str(args.file_path) || str(args.absolute_path) || str(args.path) || str(args.command) || str(args.pattern) || str(args.query);
          parts.push({ kind: "tool", id: `g${i}c${j}`, tool: toolView(str(c.displayName) || str(c.name), target), status: str(c.status) === "error" ? "error" : "done", output: truncate(partsText(c.resultDisplay ?? c.result)) });
        });
        const text = partsText(m.content).trim();
        if (text) parts.push({ kind: "text", id: `g${i}t`, text });
        if (parts.length) messages.push({ id: `g${i}`, role: "assistant", parts, createdAt: ts, model: str(m.model) || null });
      } else if (m.type === "error") {
        messages.push({ id: `g${i}`, role: "assistant", parts: [{ kind: "notice", id: `g${i}n`, level: "error", text: partsText(m.content) }], createdAt: ts });
      }
    });
    const truncated = messages.length > MAX_MESSAGES;
    return { summary, messages: truncated ? messages.slice(-MAX_MESSAGES) : messages, truncated };
  }
  return null;
}
