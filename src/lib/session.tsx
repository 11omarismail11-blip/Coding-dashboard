"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AgentEvent, ToolView, Workspace } from "./agent-events";
import { AGENTS, isAgentId, type AgentId, type Mode } from "./agents";
import { api, basename, streamAgent, type CliInfo } from "./api";
import { createTurn, uid } from "./turn";
import { SOURCE_AGENT, type HistoryMessage, type SessionSummary } from "./history-types";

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

export type View = "chat" | "split";
export const isView = (v: unknown): v is View => v === "chat" || v === "split";

interface Ctx {
  view: View;
  setView: (v: View) => void;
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
  view: View;
  agent: AgentId;
  workspace: Workspace;
  projectPath: string | null;
  recents: string[];
  mode: Mode;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<View>("chat");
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
        if (isAgentId(p.agent)) setAgentState(p.agent);
        if (isView(p.view)) setView(p.view);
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
    const p: Prefs = { view, agent, workspace, projectPath, recents, mode };
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  }, [view, agent, workspace, projectPath, recents, mode]);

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
      let outTokens = 0;

      patchStats((s) => ({ ...s, turns: s.turns + 1 }));

      const turn = createTurn(cur, {
        onSession: (id) => {
          rememberSession(sessKey, id);
          delete carryContext.current[key];
        },
        onToolCall: () => patchStats((s) => ({ ...s, toolCalls: s.toolCalls + 1 })),
        onFileEdited: (target) => patchStats((s) => (s.filesEdited.includes(target) ? s : { ...s, filesEdited: [...s.filesEdited, target] })),
        onResult: (e) => {
          outTokens += e.tokensOut;
          patchStats((s) => ({ ...s, tokensIn: s.tokensIn + e.tokensIn, tokensOut: s.tokensOut + e.tokensOut, costUsd: s.costUsd + (e.costUsd ?? 0) }));
        },
      });
      const handle = (e: AgentEvent) => {
        turn.handle(e);
        schedule();
      };

      const carried = sessionIds.current[sessKey] ? undefined : carryContext.current[key];
      const sendText = carried ? `${carried}${text}` : text;

      let failure: string | undefined;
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
          failure = err instanceof Error ? err.message : String(err);
        } finally {
          turn.finish(ctrl.signal.aborted, failure);
          if (raf) cancelAnimationFrame(raf);
          flush();
          patchStats((s) => ({ ...s, perTurn: [...s.perTurn, outTokens].slice(-16) }));
          if (abortRef.current === ctrl) abortRef.current = null;
          setStreaming(false);
          if (workspace === "project") setFsVersion((n) => n + 1);
          setHistoryVersion((n) => n + 1);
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
        const owner: AgentId = SOURCE_AGENT[sum.source];
        const loaded: Message[] = d.messages.map((m) => ({ id: `${s.id}:${m.id}`, role: m.role, agent: owner, parts: m.parts, createdAt: m.createdAt || sum.updatedAt, model: m.model ?? null }));
        const info = (text: string): Message => ({ id: uid(), role: "assistant", agent: owner, parts: [{ kind: "notice", id: uid(), level: "info", text }], createdAt: sum.createdAt });
        if (d.truncated) loaded.unshift(info(`This is a long conversation, so only the most recent messages are shown. ${AGENTS.find((a) => a.id === owner)!.name} still remembers all of it.`));
        if (imported) loaded.unshift(info("Imported from Claude.ai. Send a message to keep going: Claude Code gets this whole conversation as context."));
        if (missingFolder) loaded.push(info(`The folder this conversation used (${sum.cwd}) no longer exists, so a new message here starts a fresh General Chat.`));

        setAgentState(owner);
        setView("chat");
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
        rememberSession(`${owner}|${key}`, missingFolder || imported ? null : sum.id);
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

  const activeSessionId = activeSessions[`${agent}|${threadKey}`] ?? null;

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
        view, setView,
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
