"use client";

import type { AgentEvent, AgentRequest } from "./agent-events";
import type { SessionDetail, SessionSource, SessionSummary } from "./history-types";

const HEADERS = { "x-lgcc-client": "1" };

export const OFFLINE_MESSAGE =
  "Can't reach the Command Center: it isn't running right now. Start it again (Start-Command-Center or Start-in-Background), then reload this page.";

/** fetch() that explains a stopped server instead of the browser's bare "Failed to fetch". */
async function lgFetch(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init); // the browser's fetch, never lgFetch itself
  } catch (e) {
    if (e instanceof TypeError) throw new Error(OFFLINE_MESSAGE);
    throw e; // AbortError etc.
  }
}

export interface DirEntry {
  name: string;
  path: string;
  type: "file" | "dir";
  size: number | null;
  mtime: number | null;
  hidden: boolean;
}
export interface DirListing {
  path: string;
  name: string;
  parent: string | null;
  entries: DirEntry[];
  truncated: boolean;
}
export interface FileRead {
  path: string;
  size: number;
  truncated: boolean;
  binary: boolean;
  content: string;
}
export interface HomeInfo {
  home: string;
  links: { label: string; path: string }[];
  drives: string[];
  projects: string;
}
export interface CliInfo {
  id: "claude" | "codex" | "gemini";
  installed: boolean;
  path: string | null;
  version: string | null;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await lgFetch(url, { headers: HEADERS, cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

export interface SystemInfo {
  background: boolean;
  platform: string;
  autostart: { supported: boolean; enabled: boolean; stale: boolean };
}

export const api = {
  home: () => getJson<HomeInfo>("/api/files?home=1"),
  list: (p: string, hidden = false) => getJson<DirListing>(`/api/files?path=${encodeURIComponent(p)}${hidden ? "&hidden=1" : ""}`),
  read: (p: string) => getJson<FileRead>(`/api/files?read=1&path=${encodeURIComponent(p)}`),
  sessions: () => getJson<{ sessions: SessionSummary[] }>("/api/sessions"),
  session: (id: string, source: SessionSource = "code") => getJson<SessionDetail>(`/api/sessions?id=${encodeURIComponent(id)}&source=${encodeURIComponent(source)}`),
  importClaudeAi: async (file: File) => {
    const res = await lgFetch("/api/sessions/import", { method: "POST", headers: { ...HEADERS, "content-type": file.type || "application/octet-stream" }, body: file });
    const data = (await res.json().catch(() => ({}))) as { imported?: number; total?: number; error?: string };
    if (!res.ok || typeof data.imported !== "number") throw new Error(data.error ?? `Import failed (${res.status})`);
    return { imported: data.imported, total: data.total ?? data.imported };
  },
  clearClaudeAi: async () => {
    const res = await lgFetch("/api/sessions/import", { method: "DELETE", headers: HEADERS });
    if (!res.ok) throw new Error(`Couldn't remove imported chats (${res.status})`);
  },
  mkdir: async (name: string, parent?: string) => {
    const res = await lgFetch("/api/files", { method: "POST", headers: { ...HEADERS, "content-type": "application/json" }, body: JSON.stringify({ name, parent }) });
    const data = (await res.json().catch(() => ({}))) as { path?: string; error?: string };
    if (!res.ok || !data.path) throw new Error(data.error ?? `Couldn't create folder (${res.status})`);
    return data.path;
  },
  system: () => getJson<SystemInfo>("/api/system"),
  setAutostart: async (enabled: boolean) => {
    const res = await lgFetch("/api/system", { method: "POST", headers: { ...HEADERS, "content-type": "application/json" }, body: JSON.stringify({ action: "autostart", enabled }) });
    const data = (await res.json().catch(() => ({}))) as { autostart?: SystemInfo["autostart"]; error?: string };
    if (!res.ok || !data.autostart) throw new Error(data.error ?? `Couldn't change that setting (${res.status})`);
    return data.autostart;
  },
  stopServer: async () => {
    const res = await lgFetch("/api/system", { method: "POST", headers: { ...HEADERS, "content-type": "application/json" }, body: JSON.stringify({ action: "stop" }) });
    if (!res.ok) throw new Error(`Couldn't stop the app (${res.status})`);
  },
  /** Opens the AI in a real PowerShell (Windows) or Terminal (Mac) window, continuing the chat when there is one. */
  openCli: async (agent: "claude" | "codex" | "gemini", cwd: string | null, sessionId: string | null) => {
    const res = await lgFetch("/api/system", { method: "POST", headers: { ...HEADERS, "content-type": "application/json" }, body: JSON.stringify({ action: "open-cli", agent, cwd, sessionId }) });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) throw new Error(data.error ?? `Couldn't open a terminal window (${res.status})`);
  },
  clis: (refresh = false) => getJson<{ clis: Record<"claude" | "codex" | "gemini", CliInfo> }>(`/api/agent${refresh ? "?refresh=1" : ""}`),
};

/** POST to /api/agent and yield normalised events as they stream in. */
export async function* streamAgent(body: AgentRequest, signal: AbortSignal): AsyncGenerator<AgentEvent> {
  const res = await lgFetch("/api/agent", {
    method: "POST",
    headers: { ...HEADERS, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    yield { t: "error", message: (data as { error?: string }).error ?? `Agent request failed (${res.status})` };
    yield { t: "done", code: null };
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try {
        yield JSON.parse(line) as AgentEvent;
      } catch {
        /* partial or junk line */
      }
    }
  }
}

export type TerminalEvent = { t: "out" | "err"; data: string } | { t: "cwd"; path: string } | { t: "exit"; code: number | null };

/** Reads an NDJSON response body line by line. */
async function* ndjson<T>(res: Response): AsyncGenerator<T> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try {
        yield JSON.parse(line) as T;
      } catch {
        /* partial or junk line */
      }
    }
  }
}

export async function* runTerminal(command: string, cwd: string | null, signal: AbortSignal): AsyncGenerator<TerminalEvent> {
  const res = await lgFetch("/api/terminal", { method: "POST", headers: { ...HEADERS, "content-type": "application/json" }, body: JSON.stringify({ command, cwd }), signal });
  if (!res.ok || !res.body) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    yield { t: "err", data: `${data.error ?? `Request failed (${res.status})`}\n` };
    yield { t: "exit", code: null };
    return;
  }
  yield* ndjson<TerminalEvent>(res);
}

export const basename = (p: string) => p.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || p;
