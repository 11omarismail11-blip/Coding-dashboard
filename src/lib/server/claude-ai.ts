import "server-only";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import type { HistoryMessage, SessionDetail, SessionSummary } from "@/lib/history-types";

/**
 * Claude.ai / Claude app chats live on Anthropic's servers, so they can't be read from disk.
 * The official route is Settings → Privacy → Export data, which emails a ZIP containing
 * conversations.json. We import that file and keep a compact copy locally.
 */

interface StoredMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: number;
}
interface StoredChat {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: StoredMessage[];
}

export const MAX_IMPORT_BYTES = 400 * 1024 * 1024;

export function dataDir(): string {
  return process.env.LGCC_DATA_DIR?.trim() || path.join(os.homedir(), ".liquid-glass-command-center");
}
const storeFile = () => path.join(dataDir(), "claude-ai-chats.json");

// ─────────────────────────── ZIP (stored / deflate, incl. ZIP64) ───────────────────────────

function findZipEntry(buf: Buffer, wanted: (name: string) => boolean): Buffer | null {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("That file isn't a valid ZIP archive.");
  let count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  if (offset === 0xffffffff || count === 0xffff) {
    const loc = eocd - 20;
    if (loc >= 0 && buf.readUInt32LE(loc) === 0x07064b50) {
      const z64 = Number(buf.readBigUInt64LE(loc + 8));
      if (buf.readUInt32LE(z64) === 0x06064b50) {
        count = Number(buf.readBigUInt64LE(z64 + 32));
        offset = Number(buf.readBigUInt64LE(z64 + 48));
      }
    }
  }
  let p = offset;
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    let csize = buf.readUInt32LE(p + 20);
    let usize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    let local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    if (csize === 0xffffffff || usize === 0xffffffff || local === 0xffffffff) {
      let e = p + 46 + nameLen;
      const end = e + extraLen;
      while (e + 4 <= end) {
        const id = buf.readUInt16LE(e);
        const len = buf.readUInt16LE(e + 2);
        if (id === 0x0001) {
          let q = e + 4;
          if (usize === 0xffffffff) {
            usize = Number(buf.readBigUInt64LE(q));
            q += 8;
          }
          if (csize === 0xffffffff) {
            csize = Number(buf.readBigUInt64LE(q));
            q += 8;
          }
          if (local === 0xffffffff) local = Number(buf.readBigUInt64LE(q));
          break;
        }
        e += 4 + len;
      }
    }
    if (wanted(name)) {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + csize);
      if (method === 0) return data;
      if (method === 8) return inflateRawSync(data);
      throw new Error("This ZIP uses an unsupported compression method. Unzip it and import conversations.json instead.");
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

// ─────────────────────────── conversations.json → compact chats ───────────────────────────

const ts = (v: unknown) => {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? t : 0;
};
const oneLine = (s: string, n: number) => {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > n ? `${flat.slice(0, n - 1)}…` : flat;
};

function messageText(m: Record<string, unknown>): string {
  let text = "";
  if (Array.isArray(m.content)) {
    text = (m.content as Record<string, unknown>[])
      .map((b) => (b?.type === "text" && typeof b.text === "string" ? b.text : ""))
      .filter(Boolean)
      .join("\n\n");
  }
  if (!text.trim() && typeof m.text === "string") text = m.text;
  const files = [...(Array.isArray(m.attachments) ? m.attachments : []), ...(Array.isArray(m.files) ? m.files : [])]
    .map((f) => (f && typeof f === "object" && typeof (f as { file_name?: unknown }).file_name === "string" ? (f as { file_name: string }).file_name : ""))
    .filter(Boolean);
  if (files.length) text += `${text ? "\n\n" : ""}${files.map((f) => `📎 ${f}`).join("\n")}`;
  return text.trim();
}

function normalize(raw: unknown): StoredChat[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as { conversations?: unknown }).conversations) ? (raw as { conversations: unknown[] }).conversations : null;
  if (!list) throw new Error("That doesn't look like a Claude.ai export (conversations.json should contain a list of chats).");
  const out: StoredChat[] = [];
  for (const c of list as Record<string, unknown>[]) {
    if (!c || typeof c !== "object" || typeof c.uuid !== "string" || !Array.isArray(c.chat_messages)) continue;
    const messages: StoredMessage[] = [];
    for (const m of c.chat_messages as Record<string, unknown>[]) {
      if (!m || typeof m !== "object") continue;
      const text = messageText(m);
      if (!text) continue;
      messages.push({ id: typeof m.uuid === "string" ? m.uuid : `${c.uuid}-${messages.length}`, role: m.sender === "human" ? "user" : "assistant", text, createdAt: ts(m.created_at) });
    }
    if (!messages.length) continue;
    const firstUser = messages.find((m) => m.role === "user")?.text ?? messages[0].text;
    const name = typeof c.name === "string" && c.name.trim() ? c.name.trim() : "";
    out.push({
      id: c.uuid,
      title: oneLine(name || firstUser, 80) || "Untitled chat",
      createdAt: ts(c.created_at) || messages[0].createdAt,
      updatedAt: ts(c.updated_at) || messages[messages.length - 1].createdAt,
      messages,
    });
  }
  return out;
}

// ─────────────────────────── storage ───────────────────────────

let cache: { mtimeMs: number; chats: StoredChat[] } | null = null;

async function loadStore(): Promise<StoredChat[]> {
  const file = storeFile();
  if (!existsSync(/*turbopackIgnore: true*/ file)) return [];
  const st = await stat(file);
  if (cache && cache.mtimeMs === st.mtimeMs) return cache.chats;
  try {
    const chats = JSON.parse(await readFile(file, "utf8")) as StoredChat[];
    cache = { mtimeMs: st.mtimeMs, chats: Array.isArray(chats) ? chats : [] };
  } catch {
    cache = { mtimeMs: st.mtimeMs, chats: [] };
  }
  return cache.chats;
}

/** Import a Claude.ai export (ZIP or conversations.json). Re-importing updates existing chats. */
export async function importClaudeAi(bytes: Buffer): Promise<{ imported: number; total: number }> {
  let json: Buffer = bytes;
  if (bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50) {
    const entry = findZipEntry(bytes, (n) => path.posix.basename(n.replace(/\\/g, "/")) === "conversations.json");
    if (!entry) throw new Error("No conversations.json was found in that ZIP. Make sure it's the export from Claude.ai.");
    json = entry;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json.toString("utf8").replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("That file isn't valid JSON. Pick the ZIP from Claude.ai, or conversations.json inside it.");
  }
  const incoming = normalize(parsed);
  if (!incoming.length) throw new Error("No chats were found in that export.");
  const merged = new Map((await loadStore()).map((c) => [c.id, c]));
  for (const c of incoming) merged.set(c.id, c);
  const all = [...merged.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  await mkdir(dataDir(), { recursive: true });
  const tmp = `${storeFile()}.tmp`;
  await writeFile(tmp, JSON.stringify(all));
  await rename(tmp, storeFile());
  cache = null;
  return { imported: incoming.length, total: all.length };
}

export async function clearClaudeAi(): Promise<void> {
  await rm(storeFile(), { force: true });
  cache = null;
}

function toSummary(c: StoredChat): SessionSummary {
  const firstUser = c.messages.find((m) => m.role === "user")?.text ?? "";
  return { id: c.id, source: "claude-ai", title: c.title, preview: oneLine(firstUser, 160), cwd: null, cwdExists: false, isChat: true, createdAt: c.createdAt, updatedAt: c.updatedAt };
}

export async function listClaudeAi(): Promise<SessionSummary[]> {
  return (await loadStore()).map(toSummary);
}

export async function loadClaudeAi(id: string): Promise<SessionDetail | null> {
  const c = (await loadStore()).find((x) => x.id === id);
  if (!c) return null;
  const messages: HistoryMessage[] = c.messages.map((m, i) => ({ id: m.id || `m${i}`, role: m.role, createdAt: m.createdAt, parts: [{ kind: "text", id: `p${i}`, text: m.text }] }));
  return { summary: toSummary(c), messages, truncated: false };
}
