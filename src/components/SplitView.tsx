"use client";

import { motion } from "framer-motion";
import { ArrowUp, Plus, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AGENTS, type AgentId } from "@/lib/agents";
import { basename, streamAgent } from "@/lib/api";
import { useSession, type Message } from "@/lib/session";
import { createTurn, uid } from "@/lib/turn";
import { AssistantMessage, PaneToggle, UserBubble } from "./Chat";
import { OpenInTerminal } from "./OpenInTerminal";
import { AgentGlyph } from "./Dock";
import { Terminal } from "./Terminal";
import { Glass, StatusDot, cx, spring } from "./glass";

const SPLIT_KEY = "lgcc.split.v1";

/** One independent conversation: its own agent, messages, CLI session id and stop button. */
function usePane(initial: AgentId) {
  const { workspace, projectPath, mode, bumpFs } = useSession();
  const [agent, setAgentState] = useState<AgentId>(initial);
  const [messages, setMessages] = useState<Message[]>([]);
  const [streaming, setStreaming] = useState(false);
  const sessionId = useRef<string | null>(null);
  const [liveSessionId, setLiveSessionId] = useState<string | null>(null); // mirror of the ref, for rendering
  const abort = useRef<AbortController | null>(null);

  const stop = useCallback(() => abort.current?.abort(), []);
  const reset = useCallback(() => {
    abort.current?.abort();
    sessionId.current = null;
    setLiveSessionId(null);
    setMessages([]);
  }, []);
  const setAgent = useCallback(
    (a: AgentId) => {
      if (a === agent) return;
      reset(); // a CLI can't resume another CLI's session
      setAgentState(a);
    },
    [agent, reset],
  );

  const run = useCallback(
    (text: string, opts: { allowTools?: string[]; displayText?: string } = {}) => {
      if (!text.trim() || abort.current) return;
      const userMsg: Message = { id: uid(), role: "user", agent, parts: [{ kind: "text", id: uid(), text: opts.displayText ?? text }], createdAt: Date.now() };
      const cur: Message = { id: uid(), role: "assistant", agent, parts: [], streaming: true, createdAt: Date.now() };
      setMessages((m) => [...m, userMsg, { ...cur }]);
      setStreaming(true);
      const ctrl = new AbortController();
      abort.current = ctrl;
      let raf = 0;
      const flush = () => {
        raf = 0;
        const snap: Message = { ...cur, parts: [...cur.parts] };
        setMessages((m) => m.map((x) => (x.id === cur.id ? snap : x)));
      };
      const turn = createTurn(cur, { onSession: (id) => {
          sessionId.current = id;
          setLiveSessionId(id);
        } });
      let failure: string | undefined;
      (async () => {
        try {
          for await (const ev of streamAgent(
            { agent, prompt: text, workspace, cwd: workspace === "project" ? projectPath : null, mode, sessionId: sessionId.current, attachments: [], allowTools: opts.allowTools },
            ctrl.signal,
          )) {
            turn.handle(ev);
            if (!raf) raf = requestAnimationFrame(flush);
          }
        } catch (err) {
          failure = err instanceof Error ? err.message : String(err);
        } finally {
          turn.finish(ctrl.signal.aborted, failure);
          if (raf) cancelAnimationFrame(raf);
          flush();
          if (abort.current === ctrl) abort.current = null;
          setStreaming(false);
          if (workspace === "project") bumpFs();
        }
      })();
    },
    [agent, bumpFs, mode, projectPath, workspace],
  );

  const approve = useCallback(
    (msgId: string) => {
      const msg = messages.find((m) => m.id === msgId);
      if (!msg?.denied?.length) return;
      const names = Array.from(new Set(msg.denied.map((d) => d.name)));
      setMessages((ms) => ms.map((m) => (m.id === msgId ? { ...m, approved: true } : m)));
      run("I approve. Go ahead and perform the actions that were blocked by permissions, then continue the task.", { allowTools: names, displayText: `✅ Approved: ${names.join(", ")}` });
    },
    [messages, run],
  );

  useEffect(() => () => abort.current?.abort(), []);

  return { agent, setAgent, messages, streaming, run, stop, reset, approve, sessionId: liveSessionId };
}

type Pane = ReturnType<typeof usePane>;

function PaneView({ pane, plate, side }: { pane: Pane; plate: "chat" | "pane2"; side: "Left" | "Right" }) {
  const { clis, workspace, projectPath } = useSession();
  const [view, setView] = useState<"chat" | "terminal">("chat");
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const def = AGENTS.find((a) => a.id === pane.agent)!;

  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [pane.messages]);

  return (
    <Glass data-plate={plate} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="relative flex h-full min-w-0 flex-1 basis-0 flex-col overflow-hidden">
      <div className="flex items-center gap-2 border-b hairline px-3 py-2">
        <div className="flex items-center gap-0.5 rounded-lg bg-ink/[.08] p-0.5" role="tablist" aria-label={`${side} pane agent`}>
          {AGENTS.map((a) => {
            const info = clis?.[a.id];
            const active = a.id === pane.agent;
            const status = !info ? "idle" : !info.installed ? "offline" : active && pane.streaming ? "busy" : "online";
            return (
              <button
                key={a.id}
                type="button"
                role="tab"
                aria-selected={active}
                disabled={pane.streaming}
                onClick={() => pane.setAgent(a.id)}
                title={info && !info.installed ? `${a.name} isn't installed. Run: ${a.installHint}` : a.name}
                className={cx("flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] transition disabled:cursor-not-allowed", active ? "text-ink" : "text-ink/55 hover:text-ink")}
                style={active ? { background: `${a.color}33`, boxShadow: `inset 0 0 0 1px ${a.color}66` } : undefined}
              >
                <AgentGlyph id={a.id} size={13} />
                <span className="hidden lg:inline">{a.name.replace(/ (Code|CLI)$/, "")}</span>
                <StatusDot status={status} pulse={status === "busy"} />
              </button>
            );
          })}
        </div>
        <span className="flex-1" />
        <OpenInTerminal agent={pane.agent} sessionId={pane.sessionId} cwd={workspace === "project" ? projectPath : null} />
        <PaneToggle value={view} onChange={setView} />
        {view === "chat" && pane.messages.length > 0 && (
          <button type="button" onClick={pane.reset} disabled={pane.streaming} className="grid h-6 w-6 place-items-center rounded-md text-ink/55 hover:bg-ink/10 hover:text-ink disabled:opacity-40" title="New conversation in this pane">
            <Plus size={13} />
          </button>
        )}
      </div>
      {view === "terminal" ? (
        <Terminal startCwd={workspace === "project" ? projectPath : null} />
      ) : (
        <div
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4"
        >
          {pane.messages.length === 0 ? (
            <div className="grid h-full place-items-center text-center">
              <div>
                <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl" style={{ background: `${def.color}22`, boxShadow: `0 0 30px -8px ${def.color}` }}>
                  <AgentGlyph id={pane.agent} size={22} />
                </div>
                <div className="text-[14px] font-semibold text-ink">{def.name}</div>
                <div className="mt-1 text-[12px] text-ink/50">{clis?.[pane.agent] && !clis[pane.agent].installed ? `Not installed. Run: ${def.installHint}` : `${side} pane · ${workspace === "project" && projectPath ? basename(projectPath) : "General Chat"}`}</div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {pane.messages.map((m) => (m.role === "user" ? <UserBubble key={m.id} msg={m} /> : <AssistantMessage key={m.id} msg={m} approval={{ approve: pane.approve, streaming: pane.streaming }} />))}
            </div>
          )}
        </div>
      )}
    </Glass>
  );
}

export function SplitView() {
  const { workspace, projectPath, setFolderPickerOpen, showToast } = useSession();
  const [initial] = useState<[AgentId, AgentId]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SPLIT_KEY) ?? "null") as [AgentId, AgentId] | null;
      if (Array.isArray(saved) && saved.every((a) => AGENTS.some((d) => d.id === a))) return saved;
    } catch {
      /* default */
    }
    return ["claude", "codex"];
  });
  const left = usePane(initial[0]);
  const right = usePane(initial[1]);
  const [text, setText] = useState("");
  const ta = useRef<HTMLTextAreaElement>(null);
  const busy = left.streaming || right.streaming;

  useEffect(() => {
    localStorage.setItem(SPLIT_KEY, JSON.stringify([left.agent, right.agent]));
  }, [left.agent, right.agent]);

  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [text]);

  const sendBoth = () => {
    const t = text.trim();
    if (!t || busy) return;
    if (workspace === "project" && !projectPath) {
      setFolderPickerOpen(true);
      showToast("Pick a project folder first");
      return;
    }
    left.run(t);
    right.run(t);
    setText("");
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      <div className="flex min-h-0 flex-1 gap-4 lg:gap-5">
        <PaneView pane={left} plate="chat" side="Left" />
        <PaneView pane={right} plate="pane2" side="Right" />
      </div>
      <Glass data-plate="prompt" className="mx-auto w-full max-w-4xl p-2">
        <div className="flex items-end gap-2">
          <div className="flex shrink-0 items-center gap-1 self-center pl-2" title="Sends to both panes at once">
            <AgentGlyph id={left.agent} size={14} />
            <span className="text-[11px] text-ink/40">+</span>
            <AgentGlyph id={right.agent} size={14} />
          </div>
          <textarea
            ref={ta}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                sendBoth();
              }
            }}
            rows={1}
            placeholder={`Ask ${AGENTS.find((a) => a.id === left.agent)!.name} and ${AGENTS.find((a) => a.id === right.agent)!.name} at the same time…`}
            aria-label="Prompt for both panes"
            className="max-h-[180px] min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2.5 text-[14.5px] text-ink outline-none placeholder:text-ink/40"
          />
          {busy ? (
            <motion.button whileTap={{ scale: 0.92 }} type="button" onClick={() => { left.stop(); right.stop(); }} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-500/80 text-white" title="Stop both">
              <Square size={15} />
            </motion.button>
          ) : (
            <motion.button whileTap={{ scale: 0.92 }} type="button" disabled={!text.trim()} onClick={sendBoth} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent text-white accent-glow disabled:opacity-40" title="Send to both (Enter)">
              <ArrowUp size={17} />
            </motion.button>
          )}
        </div>
      </Glass>
    </div>
  );
}
