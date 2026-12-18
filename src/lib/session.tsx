"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AgentEvent, ToolView, Workspace } from "./agent-events";
import { AGENTS, type AgentId, type Mode } from "./agents";
import { api, basename, streamAgent, type CliInfo } from "./api";
import type { HistoryMessage, SessionSummary } from "./history-types";

export type ToolStatus = "running" | "done" | "error" | "denied";

export type Part =
  | { kind: "think"; id: string; active: boolean; startedAt: number; ms: number }
  | { kind: "text"; id: string; text: string }
  | { kind: "tool"; id: string; tool: ToolView; status: ToolStatus; output: string }
  | { kind: "notice"; id: string; level: "error" | "info"; text: string };

export interface DeniedTool {
  id: string;
  name: string;
  target: string;
}

export interface Message {
  id: string;
  role: "user" | "assistant";
  agent: AgentId;
  parts: Part[];
  attachments?: string[];
  streaming?: boolean;
  createdAt: number;
  model?: string | null;
  costUsd?: number | null;
  durationMs?: number | null;
  denied?: DeniedTool[];
  approved?: boolean;
}

export interface Stats {
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  toolCalls: number;
  filesEdited: string[];
  turns: number;
  perTurn: number[];
}

const EMPTY_STATS: Stats = { tokensIn: 0, tokensOut: 0, costUsd: 0, toolCalls: 0, filesEdited: [], turns: 0, perTurn: [] };

interface Ctx {
  agent: AgentId;
  setAgent: (a: AgentId) => void;
  workspace: Workspace;
  setWorkspace: (w: Workspace) => void;
  projectPath: string | null;
  openProject: (p: string) => void;
  recents: string[];
  mode: Mode;
  setMode: (m: Mode) => void;
  clis: Record<AgentId, CliInfo> | null;
  refreshClis: () => void;
  messages: Message[];
  streaming: boolean;
  send: (prompt: string, opts?: { allowTools?: string[] }) => void;
  approve: (msgId: string) => void;
  stop: () => void;
  clear: () => void;
  draft: string;
  setDraft: (s: string) => void;
  attachments: string[];
  attach: (path: string) => void;
  detach: (path: string) => void;
  stats: Stats;
  fsVersion: number;
  bumpFs: () => void;
  // history
  historyVersion: number;
  activeSessionId: string | null;
  loadingSessionId: string | null;
  openSession: (s: SessionSummary) => void;
  // UI
  sidebarOpen: boolean;
  setSidebarOpen: (v: boolean | ((p: boolean) => boolean)) => void;
  bentoOpen: boolean;
  setBentoOpen: (v: boolean | ((p: boolean) => boolean)) => void;
  studioOpen: boolean;
  setStudioOpen: (v: boolean | ((p: boolean) => boolean)) => void;
  paletteOpen: boolean;
  setPaletteOpen: (v: boolean | ((p: boolean) => boolean)) => void;
  folderPickerOpen: boolean;
  setFolderPickerOpen: (v: boolean) => void;
  newProjectOpen: boolean;
  setNewProjectOpen: (v: boolean) => void;
  previewPath: string | null;
  setPreviewPath: (p: string | null) => void;
  toast: string | null;
  showToast: (t: string) => void;
  focusPromptTick: number;
  focusPrompt: () => void;
}

const SessionContext = createContext<Ctx | null>(null);

let idSeq = 0;
const uid = () => `${Date.now().toString(36)}-${(idSeq++).toString(36)}`;
const PREFS_KEY = "lgcc.session.v2";
const CARRY_MAX = 80_000;

/** Prefix for the first message after opening an imported Claude.ai chat, so Claude has the history. */
function buildCarry(title: string, messages: HistoryMessage[]): string {
  let body = messages
    .map((m) => `${m.role === "user" ? "Me" : "Claude"}: ${m.parts.map((p) => (p.kind === "text" ? p.text : "")).join("\n").trim()}`)
    .filter((l) => !/^(Me|Claude):\s*$/.test(l))
    .join("\n\n");
  if (body.length > CARRY_MAX) body = `[…earlier messages omitted…]\n\n${body.slice(-CARRY_MAX)}`;
  return `This continues a conversation I had with Claude on Claude.ai, titled "${title}". Treat it as our shared history and reply to my new message at the end.\n\n<previous_conversation>\n${body}\n</previous_conversation>\n\nMy new message:\n`;
}

interface Prefs {
  agent: AgentId;
  workspace: Workspace;
  projectPath: string | null;
  recents: string[];
  mode: Mode;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [agent, setAgentState] = useState<AgentId>("claude");
  const [workspace, setWorkspaceState] = useState<Workspace>("chat");
  const [projectPath, setProjectPath] = useState<string | null>(null);
  const [recents, setRecents] = useState<string[]>([]);
  const [mode, setMode] = useState<Mode>("default");
  const [clis, setClis] = useState<Record<AgentId, CliInfo> | null>(null);
  const [threads, setThreads] = useState<Record<string, Message[]>>({});
  const [statsByKey, setStatsByKey] = useState<Record<string, Stats>>({});
  const [streaming, setStreaming] = useState(false);
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<string[]>([]);
  const [fsVersion, setFsVersion] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [bentoOpen, setBentoOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [folderPickerOpen, setFolderPickerOpen] = useState(false);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [previewPath, setPreviewPath] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [focusPromptTick, setFocusTick] = useState(0);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [activeSessions, setActiveSessions] = useState<Record<string, string>>({});
  const [loadingSessionId, setLoadingSessionId] = useState<string | null>(null);

  // Ref for the streaming loop (always current), mirrored into state for rendering.
  const sessionIds = useRef<Record<string, string>>({});
  const rememberSession = useCallback((key: string, id: string | null) => {
    if (id) sessionIds.current[key] = id;
    else delete sessionIds.current[key];
    setActiveSessions({ ...sessionIds.current });
  }, []);
  // Imported Claude.ai history waiting to be sent with the first message of a thread.
  const carryContext = useRef<Record<string, string>>({});
  const abortRef = useRef<AbortController | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefsLoaded = useRef(false);

  const threadKey = workspace === "chat" ? "chat" : `project:${projectPath ?? ""}`;
  const messages = useMemo(() => threads[threadKey] ?? [], [threads, threadKey]);
  const stats = statsByKey[threadKey] ?? EMPTY_STATS;

  // ── prefs persistence ──
  useEffect(() => {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const p = JSON.parse(raw) as Partial<Prefs>;
        /* eslint-disable react-hooks/set-state-in-effect -- one-time hydration from localStorage */
        if (p.agent === "claude" || p.agent === "codex") setAgentState(p.agent);
        if (p.workspace === "chat" || p.workspace === "project") setWorkspaceState(p.workspace);
        if (typeof p.projectPath === "string") setProjectPath(p.projectPath);
        if (Array.isArray(p.recents)) setRecents(p.recents.filter((r) => typeof r === "string").slice(0, 8));
        if (p.mode === "default" || p.mode === "plan" || p.mode === "auto") setMode(p.mode);
        /* eslint-enable react-hooks/set-state-in-effect */
      }
    } catch {
      /* ignore */
    }
    prefsLoaded.current = true;
  }, []);

  useEffect(() => {
    if (!prefsLoaded.current) return;
    const p: Prefs = { agent, workspace, projectPath, recents, mode };
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  }, [agent, workspace, projectPath, recents, mode]);

  const refreshClis = useCallback(() => {
    api
      .clis(true)
      .then((r) => setClis(r.clis))
      .catch(() => setClis(null));
  }, []);

  useEffect(() => {
    api
      .clis()
      .then((r) => setClis(r.clis))
      .catch(() => setClis(null));
  }, []);

  const showToast = useCallback((t: string) => {
    setToast(t);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const focusPrompt = useCallback(() => setFocusTick((n) => n + 1), []);
  const bumpFs = useCallback(() => setFsVersion((n) => n + 1), []);

  const setAgent = useCallback(
    (a: AgentId) => {
      setAgentState(a);
      const info = clis?.[a];
      const def = AGENTS.find((x) => x.id === a)!;
      showToast(info && !info.installed ? `${def.name} isn't installed. Run: ${def.installHint}` : `Switched to ${def.name}`);
    },
    [clis, showToast],
  );

  const openProject = useCallback(
    (p: string) => {
      setProjectPath(p);
      setRecents((r) => [p, ...r.filter((x) => x.toLowerCase() !== p.toLowerCase())].slice(0, 8));
      setAttachments([]);
      setWorkspaceState("project");
      setFsVersion((n) => n + 1);
      showToast(`Opened ${basename(p)}`);
    },
    [showToast],
  );

  const setWorkspace = useCallback(
    (w: Workspace) => {
      setWorkspaceState(w);
      setAttachments([]);
      if (w === "project" && !projectPath) setFolderPickerOpen(true);
    },
    [projectPath],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const run = useCallback(
    (prompt: string, opts: { allowTools?: string[]; displayText?: string } = {}) => {
      const text = prompt.trim();
      if (!text || abortRef.current) return;
      if (workspace === "project" && !projectPath) {
        setFolderPickerOpen(true);
        showToast("Pick a project folder first");
        return;
      }
      const key = threadKey;
      const atts = workspace === "project" ? attachments : [];
      const sessKey = `${agent}|${key}`;
      const userMsg: Message = { id: uid(), role: "user", agent, parts: [{ kind: "text", id: uid(), text: opts.displayText ?? text }], attachments: atts, createdAt: Date.now() };
      const cur: Message = { id: uid(), role: "assistant", agent, parts: [], streaming: true, createdAt: Date.now() };

      setThreads((t) => ({ ...t, [key]: [...(t[key] ?? []), userMsg, { ...cur }] }));
      setDraft("");
      setAttachments([]);
      setStreaming(true);
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      let raf = 0;
      const flush = () => {
        raf = 0;
        const snapshot: Message = { ...cur, parts: [...cur.parts] };
        setThreads((t) => ({ ...t, [key]: (t[key] ?? []).map((m) => (m.id === cur.id ? snapshot : m)) }));
      };
      const schedule = () => {
        if (!raf) raf = requestAnimationFrame(flush);
      };
      const patchStats = (fn: (s: Stats) => Stats) => setStatsByKey((all) => ({ ...all, [key]: fn(all[key] ?? EMPTY_STATS) }));
      const endThinking = () => {
        cur.parts = cur.parts.map((p) => (p.kind === "think" && p.active ? { ...p, active: false, ms: Date.now() - p.startedAt } : p));
      };
      let outTokens = 0;

      patchStats((s) => ({ ...s, turns: s.turns + 1 }));

      const handle = (e: AgentEvent) => {
        switch (e.t) {
          case "init":
            if (e.sessionId) {
              rememberSession(sessKey, e.sessionId);
              delete carryContext.current[key];
            }
            cur.model = e.model;
            break;
          case "text": {
            endThinking();
            const last = cur.parts[cur.parts.length - 1];
            if (last && last.kind === "text") cur.parts[cur.parts.length - 1] = { ...last, text: last.text + e.delta };
            else cur.parts.push({ kind: "text", id: uid(), text: e.delta });
            break;
          }
          case "thinking":
            if (e.active) {
              if (!cur.parts.some((p) => p.kind === "think" && p.active)) cur.parts.push({ kind: "think", id: uid(), active: true, startedAt: Date.now(), ms: 0 });
            } else endThinking();
            break;
          case "tool_start":
            endThinking();
            cur.parts.push({ kind: "tool", id: e.id || uid(), tool: e.tool, status: "running", output: "" });
            patchStats((s) => ({ ...s, toolCalls: s.toolCalls + 1 }));
            break;
          case "tool_end": {
            const i = cur.parts.findIndex((p) => p.kind === "tool" && p.id === e.id);
            if (i >= 0) {
              const p = cur.parts[i] as Extract<Part, { kind: "tool" }>;
              cur.parts[i] = { ...p, status: e.denied ? "denied" : e.ok ? "done" : "error", output: e.output };
              if (e.ok && (p.tool.kind === "edit" || p.tool.kind === "write") && p.tool.target) {
                const target = p.tool.target;
                patchStats((s) => (s.filesEdited.includes(target) ? s : { ...s, filesEdited: [...s.filesEdited, target] }));
              }
            }
            break;
          }
          case "denied": {
            cur.denied = e.tools;
            const ids = new Set(e.tools.map((d) => d.id));
            cur.parts = cur.parts.map((p) => (p.kind === "tool" && ids.has(p.id) ? { ...p, status: "denied" } : p));
            break;
          }
          case "result":
            if (e.sessionId) rememberSession(sessKey, e.sessionId);
            cur.costUsd = e.costUsd;
            cur.durationMs = e.durationMs;
            outTokens += e.tokensOut;
            patchStats((s) => ({ ...s, tokensIn: s.tokensIn + e.tokensIn, tokensOut: s.tokensOut + e.tokensOut, costUsd: s.costUsd + (e.costUsd ?? 0) }));
            break;
          case "error":
            endThinking();
            cur.parts.push({ kind: "notice", id: uid(), level: "error", text: e.message });
            break;
          case "stderr":
          case "done":
            break;
        }
        schedule();
      };

      const carried = sessionIds.current[sessKey] ? undefined : carryContext.current[key];
      const sendText = carried ? `${carried}${text}` : text;

      (async () => {
        try {
          for await (const ev of streamAgent(
            {
              agent,
              prompt: sendText,
              workspace,
              cwd: workspace === "project" ? projectPath : null,
              mode,
              sessionId: sessionIds.current[sessKey] ?? null,
              attachments: atts,
              allowTools: opts.allowTools,
            },
            ctrl.signal,
          )) {
            handle(ev);
          }
        } catch (err) {
          if (!ctrl.signal.aborted) cur.parts.push({ kind: "notice", id: uid(), level: "error", text: err instanceof Error ? err.message : String(err) });
        } finally {
          if (ctrl.signal.aborted) cur.parts.push({ kind: "notice", id: uid(), level: "info", text: "Stopped." });
          endThinking();
          cur.parts = cur.parts.map((p) => (p.kind === "tool" && p.status === "running" ? { ...p, status: ctrl.signal.aborted ? "error" : "done" } : p));
          cur.streaming = false;
          if (raf) cancelAnimationFrame(raf);
          flush();
          patchStats((s) => ({ ...s, perTurn: [...s.perTurn, outTokens].slice(-16) }));
          if (abortRef.current === ctrl) abortRef.current = null;
          setStreaming(false);
          if (workspace === "project") setFsVersion((n) => n + 1);
          if (agent === "claude") setHistoryVersion((n) => n + 1);
        }
      })();
    },
    [agent, attachments, mode, projectPath, rememberSession, showToast, threadKey, workspace],
  );

  const send = useCallback((prompt: string, opts?: { allowTools?: string[] }) => run(prompt, opts ?? {}), [run]);

  const approve = useCallback(
    (msgId: string) => {
      const msg = messages.find((m) => m.id === msgId);
      if (!msg?.denied?.length) return;
      const names = Array.from(new Set(msg.denied.map((d) => d.name)));
      setThreads((t) => ({ ...t, [threadKey]: (t[threadKey] ?? []).map((m) => (m.id === msgId ? { ...m, approved: true } : m)) }));
      run("I approve. Go ahead and perform the actions that were blocked by permissions, then continue the task.", {
        allowTools: names,
        displayText: `✅ Approved: ${names.join(", ")}`,
      });
    },
    [messages, run, threadKey],
  );

  const clear = useCallback(() => {
    stop();
    setThreads((t) => ({ ...t, [threadKey]: [] }));
    setStatsByKey((s) => ({ ...s, [threadKey]: EMPTY_STATS }));
    for (const k of Object.keys(sessionIds.current)) if (k.endsWith(`|${threadKey}`)) delete sessionIds.current[k];
    setActiveSessions({ ...sessionIds.current });
    delete carryContext.current[threadKey];
    showToast("New conversation");
    setFocusTick((n) => n + 1);
  }, [showToast, stop, threadKey]);

  /** Load a past Claude Code conversation and make the next message continue it (--resume). */
  const openSession = useCallback(
    async (s: SessionSummary) => {
      if (abortRef.current) {
        showToast("Wait for the current reply to finish (or press Stop)");
        return;
      }
      setLoadingSessionId(s.id);
      try {
        const d = await api.session(s.id, s.source);
        const sum = d.summary;
        const imported = sum.source === "claude-ai";
        const missingFolder = !imported && !sum.isChat && !!sum.cwd && !sum.cwdExists;
        const ws: Workspace = sum.isChat || !sum.cwd || missingFolder ? "chat" : "project";
        const key = ws === "chat" ? "chat" : `project:${sum.cwd}`;
        const loaded: Message[] = d.messages.map((m) => ({ id: `${s.id}:${m.id}`, role: m.role, agent: "claude", parts: m.parts, createdAt: m.createdAt || sum.updatedAt, model: m.model ?? null }));
        const info = (text: string): Message => ({ id: uid(), role: "assistant", agent: "claude", parts: [{ kind: "notice", id: uid(), level: "info", text }], createdAt: sum.createdAt });
        if (d.truncated) loaded.unshift(info("This is a long conversation, so only the most recent messages are shown. Claude still remembers all of it."));
        if (imported) loaded.unshift(info("Imported from Claude.ai. Send a message to keep going: Claude Code gets this whole conversation as context."));
        if (missingFolder) loaded.push(info(`The folder this conversation used (${sum.cwd}) no longer exists, so a new message here starts a fresh General Chat.`));

        setAgentState("claude");
        setWorkspaceState(ws);
        if (ws === "project" && sum.cwd) {
          const cwd = sum.cwd;
          setProjectPath(cwd);
          setRecents((r) => [cwd, ...r.filter((x) => x.toLowerCase() !== cwd.toLowerCase())].slice(0, 8));
          setFsVersion((n) => n + 1);
        }
        setAttachments([]);
        setThreads((t) => ({ ...t, [key]: loaded }));
        setStatsByKey((all) => ({ ...all, [key]: EMPTY_STATS }));
        for (const k of Object.keys(sessionIds.current)) if (k.endsWith(`|${key}`)) delete sessionIds.current[k];
        rememberSession(`claude|${key}`, missingFolder || imported ? null : sum.id);
        if (imported) carryContext.current[key] = buildCarry(sum.title, d.messages);
        else delete carryContext.current[key];
        showToast(`Opened “${sum.title}”`);
        setFocusTick((n) => n + 1);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Couldn't open that conversation");
      } finally {
        setLoadingSessionId(null);
      }
    },
    [rememberSession, showToast],
  );

  const activeSessionId = activeSessions[`claude|${threadKey}`] ?? null;

  const attach = useCallback(
    (path: string) => {
      setAttachments((a) => (a.includes(path) ? a : [...a, path]));
      showToast(`Attached ${basename(path)}`);
    },
    [showToast],
  );
  const detach = useCallback((path: string) => setAttachments((a) => a.filter((x) => x !== path)), []);

  return (
    <SessionContext.Provider
      value={{
        agent, setAgent, workspace, setWorkspace, projectPath, openProject, recents, mode, setMode, clis, refreshClis,
        messages, streaming, send, approve, stop, clear, draft, setDraft, attachments, attach, detach, stats, fsVersion, bumpFs,
        historyVersion, activeSessionId, loadingSessionId, openSession,
        sidebarOpen, setSidebarOpen, bentoOpen, setBentoOpen, studioOpen, setStudioOpen, paletteOpen, setPaletteOpen,
        folderPickerOpen, setFolderPickerOpen, newProjectOpen, setNewProjectOpen, previewPath, setPreviewPath, toast, showToast, focusPromptTick, focusPrompt,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside <SessionProvider>");
  return ctx;
}
