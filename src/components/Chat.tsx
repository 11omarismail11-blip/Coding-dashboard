"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle, ArrowUp, Ban, Bot, Brain, Check, ChevronRight, ClipboardList, FilePen, FilePlus2, FileSearch, Globe, Info, Loader2, MessageCircle, Paperclip, Plus, Search, ShieldAlert, ShieldCheck, Square, Terminal, Wrench, X, Zap,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ToolKind } from "@/lib/agent-events";
import { AGENTS, MODES, WORKFLOWS } from "@/lib/agents";
import { basename } from "@/lib/api";
import { useSession, type Message, type Part } from "@/lib/session";
import { AgentGlyph } from "./Dock";
import { Markdown } from "./Markdown";
import { OpenInTerminal } from "./OpenInTerminal";
import { Terminal as TerminalPanel } from "./Terminal";
import { FileIcon } from "./Sidebar";
import { Glass, Kbd, cx, spring } from "./glass";

const TOOL_ICON: Record<ToolKind, typeof Terminal> = { read: FileSearch, edit: FilePen, write: FilePlus2, bash: Terminal, search: Search, web: Globe, task: Bot, other: Wrench };

function ThinkPill({ part }: { part: Extract<Part, { kind: "think" }> }) {
  return (
    <div className="my-1.5 flex items-center gap-2 text-[13px]">
      <Brain size={14} className={part.active ? "text-accent" : "text-ink/40"} />
      {part.active ? <span className="shimmer-text font-medium">Thinking…</span> : <span className="text-ink/45">Thought for {Math.max(0.1, part.ms / 1000).toFixed(1)}s</span>}
    </div>
  );
}

function DiffView({ diff }: { diff: { removed: string[]; added: string[] } }) {
  return (
    <div className="scroll-thin max-h-80 overflow-auto font-mono text-[12px] leading-[1.6]" style={{ background: "rgba(8,9,16,.8)" }}>
      {diff.removed.map((l, i) => (
        <div key={`r${i}`} className="flex bg-rose-500/[.14] text-rose-100/90">
          <span className="w-6 shrink-0 select-none text-center text-rose-300/70">-</span>
          <span className="whitespace-pre pr-4">{l}</span>
        </div>
      ))}
      {diff.added.map((l, i) => (
        <div key={`a${i}`} className="flex bg-emerald-500/[.14] text-emerald-50/90">
          <span className="w-6 shrink-0 select-none text-center text-emerald-300/70">+</span>
          <span className="whitespace-pre pr-4">{l}</span>
        </div>
      ))}
    </div>
  );
}

function ToolPill({ part }: { part: Extract<Part, { kind: "tool" }> }) {
  const { tool, status, output } = part;
  const [open, setOpen] = useState(false);
  const Icon = TOOL_ICON[tool.kind] ?? Wrench;
  const added = tool.diff?.added.length ?? 0;
  const removed = tool.diff?.removed.length ?? 0;
  const hasBody = !!tool.diff || !!output;
  const tone = tool.kind === "edit" || tool.kind === "write" ? "bg-amber-400/20 text-amber-200" : tool.kind === "bash" ? "bg-emerald-400/15 text-emerald-200" : tool.kind === "web" ? "bg-violet-400/15 text-violet-200" : "bg-sky-400/15 text-sky-200";

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={spring}
      className={cx("glass-chip my-2 overflow-hidden", status === "denied" && "shadow-[inset_0_0_0_1px_rgba(251,191,36,.45)]")}
    >
      <button type="button" onClick={() => hasBody && setOpen((o) => !o)} className="flex w-full items-center gap-2.5 px-3 py-2 text-left">
        <span className={cx("grid h-6 w-6 shrink-0 place-items-center rounded-md", tone)}>
          <Icon size={13} />
        </span>
        <span className="text-[13px] font-semibold text-ink">{tool.label}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink/60" title={tool.target}>
          {tool.kind === "read" || tool.kind === "edit" || tool.kind === "write" ? basename(tool.target) : tool.target}
        </span>
        {tool.diff && (
          <span className="font-mono text-[11px]">
            <span className="text-emerald-300">+{added}</span> <span className="text-rose-300">-{removed}</span>
          </span>
        )}
        <span className="flex w-[78px] shrink-0 items-center justify-end gap-1 text-[11px]">
          {status === "running" && (
            <>
              <Loader2 size={13} className="animate-spin text-accent" />
              <span className="text-ink/50">running</span>
            </>
          )}
          {status === "done" && (
            <>
              <Check size={13} className="text-emerald-400" />
              <span className="text-ink/45">done</span>
            </>
          )}
          {status === "error" && (
            <>
              <X size={13} className="text-rose-300" />
              <span className="text-rose-300/80">failed</span>
            </>
          )}
          {status === "denied" && (
            <>
              <Ban size={12} className="text-amber-300" />
              <span className="text-amber-300/90">blocked</span>
            </>
          )}
        </span>
        <motion.span animate={{ rotate: open ? 90 : 0 }} transition={spring} className={cx("text-ink/40", !hasBody && "opacity-0")}>
          <ChevronRight size={14} />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && hasBody && (
          <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} transition={spring} className="overflow-hidden">
            <div className="border-t hairline">
              {tool.diff && <DiffView diff={tool.diff} />}
              {output && (
                <pre className="scroll-thin max-h-64 overflow-auto whitespace-pre-wrap break-words px-4 py-3 font-mono text-[12px] leading-[1.6] text-white/75" style={{ background: "rgba(8,9,16,.72)" }}>
                  {tool.kind === "bash" && <span className="text-emerald-300/80">$ {tool.target}{"\n"}</span>}
                  {output}
                </pre>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function Notice({ part }: { part: Extract<Part, { kind: "notice" }> }) {
  const err = part.level === "error";
  return (
    <div className={cx("my-2 flex items-start gap-2 rounded-xl border px-3 py-2 text-[13px]", err ? "border-rose-400/30 bg-rose-500/15 text-rose-50" : "border-ink/10 bg-ink/5 text-ink/70")}>
      {err ? <AlertTriangle size={14} className="mt-0.5 shrink-0" /> : <Info size={14} className="mt-0.5 shrink-0" />}
      <span className="whitespace-pre-wrap break-words">{part.text}</span>
    </div>
  );
}

function ApprovalBar({ msg, approve, streaming }: { msg: Message; approve: (id: string) => void; streaming: boolean }) {
  if (!msg.denied?.length || msg.streaming) return null;
  const names = Array.from(new Set(msg.denied.map((d) => d.name)));
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-2 overflow-hidden rounded-xl border border-amber-300/35 bg-amber-400/[.12]">
      <div className="flex items-start gap-2.5 px-3.5 py-2.5">
        <ShieldAlert size={16} className="mt-0.5 shrink-0 text-amber-300" />
        <div className="min-w-0 flex-1 text-[13px]">
          <div className="font-semibold text-ink">Needs your permission</div>
          <ul className="mt-1 space-y-0.5 text-[12px] text-ink/70">
            {msg.denied.slice(0, 5).map((d) => (
              <li key={d.id} className="truncate font-mono" title={d.target}>
                {d.name}: {d.target}
              </li>
            ))}
          </ul>
        </div>
        {msg.approved ? (
          <span className="flex items-center gap-1 text-[12px] text-emerald-300">
            <Check size={13} /> Approved
          </span>
        ) : (
          <motion.button
            whileTap={{ scale: 0.95 }}
            type="button"
            disabled={streaming}
            onClick={() => approve(msg.id)}
            className="flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[12px] font-semibold text-white accent-glow disabled:opacity-40"
            title={`Re-run allowing: ${names.join(", ")}`}
          >
            <Check size={13} /> Approve & continue
          </motion.button>
        )}
      </div>
    </motion.div>
  );
}

export function UserBubble({ msg }: { msg: Message }) {
  const text = msg.parts[0]?.kind === "text" ? msg.parts[0].text : "";
  return (
    <motion.div initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={spring} className="flex justify-end">
      <div className="max-w-[80%]">
        {msg.attachments && msg.attachments.length > 0 && (
          <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
            {msg.attachments.map((a) => (
              <span key={a} className="glass-chip flex items-center gap-1.5 px-2 py-1 font-mono text-[11px] text-ink/70" title={a}>
                <FileIcon name={a} size={12} />
                {basename(a)}
              </span>
            ))}
          </div>
        )}
        <div
          className="r-inner px-4 py-2.5 text-[14.5px] leading-relaxed text-white"
          style={{
            background: "linear-gradient(180deg, rgb(var(--accent-rgb) / .88), rgb(var(--accent-rgb) / .64))",
            boxShadow: "inset 0 1px 0 rgba(255,255,255,.4), inset 0 0 0 1px rgba(255,255,255,.12), 0 10px 30px -12px rgb(var(--accent-rgb))",
          }}
        >
          <span className="whitespace-pre-wrap break-words">{text}</span>
        </div>
      </div>
    </motion.div>
  );
}

/** Approval comes from the main session by default; Side-by-Side panes pass their own. */
function MainApproval({ msg }: { msg: Message }) {
  const { approve, streaming } = useSession();
  return <ApprovalBar msg={msg} approve={approve} streaming={streaming} />;
}

export function AssistantMessage({ msg, approval }: { msg: Message; approval?: { approve: (id: string) => void; streaming: boolean } }) {
  const def = AGENTS.find((a) => a.id === msg.agent)!;
  const lastPart = msg.parts[msg.parts.length - 1];
  const waiting = msg.streaming && (!lastPart || (lastPart.kind === "tool" && lastPart.status !== "running") || lastPart.kind === "notice");
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="flex gap-3">
      <div className="glass-chip mt-0.5 grid h-8 w-8 shrink-0 place-items-center" style={{ boxShadow: `inset 0 1px 0 rgba(255,255,255,.35), 0 0 18px -6px ${def.color}` }}>
        <AgentGlyph id={msg.agent} size={16} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="mb-0.5 flex items-center gap-2 text-[12px]">
          <span className="font-semibold text-ink">{def.name}</span>
          {msg.model && <span className="font-mono text-ink/40">{msg.model}</span>}
          {!msg.streaming && msg.durationMs != null && <span className="text-ink/35">· {(msg.durationMs / 1000).toFixed(1)}s</span>}
          {!msg.streaming && msg.costUsd != null && <span className="text-ink/35">· ${msg.costUsd.toFixed(4)}</span>}
        </div>
        {msg.parts.map((p) => {
          if (p.kind === "think") return <ThinkPill key={p.id} part={p} />;
          if (p.kind === "tool") return <ToolPill key={p.id} part={p} />;
          if (p.kind === "notice") return <Notice key={p.id} part={p} />;
          return <Markdown key={p.id} text={p.text} streaming={!!msg.streaming && lastPart?.id === p.id} />;
        })}
        {waiting && (
          <div className="mt-1 flex items-center gap-2 text-[12.5px] text-ink/50">
            <Loader2 size={13} className="animate-spin" /> <span className="shimmer-text">{msg.parts.length ? "Working…" : `Starting ${def.cli}…`}</span>
          </div>
        )}
        {approval ? <ApprovalBar msg={msg} approve={approval.approve} streaming={approval.streaming} /> : <MainApproval msg={msg} />}
      </div>
    </motion.div>
  );
}

function EmptyState() {
  const { agent, workspace, projectPath, setDraft, focusPrompt, clis, setFolderPickerOpen } = useSession();
  const def = AGENTS.find((a) => a.id === agent)!;
  const info = clis?.[agent];
  const cards = WORKFLOWS.filter((w) => w.workspace === workspace).slice(0, 4);
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="mx-auto flex max-w-xl flex-col items-center pt-[8vh] text-center">
      <motion.div
        key={agent + workspace}
        initial={{ scale: 0.6, rotate: -30, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 18 }}
        className="glass-chip grid h-20 w-20 place-items-center"
        style={{ borderRadius: 28, boxShadow: `inset 0 1px 0 rgba(255,255,255,.5), 0 20px 60px -20px ${def.color}` }}
      >
        <AgentGlyph id={agent} size={38} />
      </motion.div>
      <h1 className="mt-6 text-[28px] font-semibold tracking-tight text-ink">{workspace === "chat" ? "What's on your mind?" : "What should we build?"}</h1>
      <p className="mt-2 text-[14px] text-ink/60">
        {workspace === "chat" ? (
          <>
            General chat with <span className="font-medium text-ink/85">{def.name}</span>. No project folder needed.
          </>
        ) : projectPath ? (
          <>
            <span className="font-medium text-ink/85">{def.name}</span> works inside <span className="font-mono text-ink/85">{projectPath}</span>
          </>
        ) : (
          <button type="button" onClick={() => setFolderPickerOpen(true)} className="text-accent underline underline-offset-2">
            Choose a project folder to begin
          </button>
        )}
      </p>
      {info && !info.installed && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-300/35 bg-amber-400/[.12] px-3 py-2 text-[12.5px] text-ink/85">
          <AlertTriangle size={14} className="text-amber-300" />
          {def.name} isn&apos;t installed. Run <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[11.5px]">{def.installHint}</code>
        </div>
      )}
      <div className="mt-8 grid w-full grid-cols-2 gap-2.5">
        {cards.map((w, i) => (
          <motion.button
            key={w.id}
            type="button"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring, delay: 0.08 + i * 0.05 }}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              setDraft(w.prompt);
              focusPrompt();
            }}
            className="glass-chip px-4 py-3 text-left transition hover:bg-ink/10"
          >
            <div className="text-[13px] font-semibold text-ink">{w.title}</div>
            <div className="mt-0.5 line-clamp-2 text-[12px] text-ink/55">{w.prompt}</div>
          </motion.button>
        ))}
      </div>
    </motion.div>
  );
}

const MODE_ICON = { default: ShieldCheck, plan: ClipboardList, auto: Zap } as const;

function PromptBar() {
  const { draft, setDraft, send, stop, streaming, attachments, detach, agent, mode, setMode, workspace, focusPromptTick, setPaletteOpen } = useSession();
  const ref = useRef<HTMLTextAreaElement>(null);
  const def = AGENTS.find((a) => a.id === agent)!;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(220, el.scrollHeight)}px`;
  }, [draft]);

  useEffect(() => {
    if (focusPromptTick > 0) ref.current?.focus();
  }, [focusPromptTick]);

  return (
    <div className="shrink-0 px-5 pb-5 pt-1">
      <Glass data-plate="prompt" className="mx-auto max-w-3xl p-2">
        <AnimatePresence initial={false}>
          {attachments.length > 0 && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="overflow-hidden">
              <div className="flex flex-wrap gap-1.5 px-1.5 pb-2 pt-1">
                {attachments.map((a) => (
                  <span key={a} className="glass-chip flex items-center gap-1.5 py-1 pl-2 pr-1 font-mono text-[11.5px] text-ink/80" title={a}>
                    <FileIcon name={a} size={12} />
                    {basename(a)}
                    <button type="button" onClick={() => detach(a)} className="grid h-4 w-4 place-items-center rounded text-ink/45 hover:bg-ink/15 hover:text-ink">
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <textarea
          ref={ref}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(draft);
            }
          }}
          rows={1}
          placeholder={workspace === "chat" ? `Message ${def.name}…` : `Ask ${def.name} to change, explain or build something…`}
          className="block w-full resize-none bg-transparent px-3 pb-1 pt-2 text-[14.5px] leading-relaxed text-ink outline-none placeholder:text-ink/40"
        />
        <div className="flex items-center gap-1.5 px-1 pt-1">
          {workspace === "project" && (
            <button type="button" title="Attach a file (Ctrl K)" onClick={() => setPaletteOpen(true)} className="grid h-8 w-8 place-items-center rounded-lg text-ink/55 transition hover:bg-ink/10 hover:text-ink">
              <Paperclip size={15} />
            </button>
          )}
          <span className="glass-chip flex items-center gap-1.5 px-2 py-1 text-[11.5px] text-ink/65">
            <AgentGlyph id={agent} size={12} />
            {def.cli}
          </span>
          {workspace === "project" ? (
            <div className="glass-chip flex items-center gap-0.5 p-0.5" role="tablist" aria-label="Permission mode">
              {MODES.map((m) => {
                const Icon = MODE_ICON[m.id];
                const active = m.id === mode;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    title={`${m.label}: ${m.hint}`}
                    onClick={() => setMode(m.id)}
                    className={cx("relative flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] transition-colors", active ? "text-ink" : "text-ink/50 hover:text-ink")}
                  >
                    {active && <motion.span layoutId="prompt-mode" transition={spring} className="absolute inset-0 rounded-md bg-accent/30" />}
                    <Icon size={12} className="relative" />
                    {active && <span className="relative">{m.label}</span>}
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="glass-chip flex items-center gap-1.5 px-2 py-1 text-[11.5px] text-ink/65">
              <MessageCircle size={12} className="text-accent" /> General chat
            </span>
          )}
          <div className="flex-1" />
          <span className="hidden items-center gap-1 text-[11px] text-ink/40 md:flex">
            <Kbd>Enter</Kbd> send · <Kbd>Shift Enter</Kbd> newline
          </span>
          <AnimatePresence mode="popLayout" initial={false}>
            {streaming ? (
              <motion.button key="stop" type="button" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={spring} whileTap={{ scale: 0.9 }} onClick={stop} title="Stop the agent" className="grid h-9 w-9 place-items-center rounded-xl bg-white/90" style={{ color: "rgb(10 10 14)" }}>
                <Square size={13} fill="currentColor" />
              </motion.button>
            ) : (
              <motion.button key="send" type="button" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={spring} whileTap={{ scale: 0.9 }} onClick={() => send(draft)} disabled={!draft.trim()} title="Send" className="grid h-9 w-9 place-items-center rounded-xl bg-accent text-white transition enabled:accent-glow disabled:opacity-35">
                <ArrowUp size={17} strokeWidth={2.5} />
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </Glass>
    </div>
  );
}

export function PaneToggle({ value, onChange }: { value: "chat" | "terminal"; onChange: (v: "chat" | "terminal") => void }) {
  return (
    <div className="flex items-center rounded-lg bg-ink/[.08] p-0.5 text-[11.5px]" role="tablist" aria-label="Chat or terminal">
      {(["chat", "terminal"] as const).map((v) => (
        <button key={v} type="button" role="tab" aria-selected={value === v} onClick={() => onChange(v)} className={cx("flex items-center gap-1 rounded-md px-2 py-0.5 transition", value === v ? "bg-ink/15 text-ink" : "text-ink/55 hover:text-ink")}>
          {v === "chat" ? <MessageCircle size={12} /> : <Terminal size={12} />} {v === "chat" ? "Chat" : "Terminal"}
        </button>
      ))}
    </div>
  );
}

export function Chat() {
  const { messages, clear, streaming, workspace, projectPath } = useSession();
  const [pane, setPane] = useState<"chat" | "terminal">("chat");
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  return (
    <Glass data-plate="chat" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b hairline px-5 py-3">
        <div className="flex min-w-0 items-center gap-2 text-[13px]">
          <span className="font-semibold text-ink">{workspace === "chat" ? "General Chat" : projectPath ? basename(projectPath) : "Project"}</span>
          <span className="text-ink/40">·</span>
          <span className="text-ink/55">{messages.filter((m) => m.role === "user").length} turns</span>
          {streaming && (
            <span className="ml-1 flex items-center gap-1.5 rounded-full bg-accent/25 px-2 py-0.5 text-[11px] font-medium text-ink">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" /> streaming
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <OpenInTerminal />
          <PaneToggle value={pane} onChange={setPane} />
          {pane === "chat" && messages.length > 0 && (
          <button type="button" onClick={clear} className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] text-ink/55 transition hover:bg-ink/10 hover:text-ink" title="Start a new conversation">
            <Plus size={13} /> New chat
          </button>
          )}
        </div>
      </div>
      {pane === "terminal" ? <TerminalPanel startCwd={workspace === "project" ? projectPath : null} /> : <>
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="scroll-thin min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-5"
      >
        <div className="mx-auto flex max-w-3xl flex-col gap-6">
          {messages.length === 0 ? <EmptyState /> : messages.map((m) => (m.role === "user" ? <UserBubble key={m.id} msg={m} /> : <AssistantMessage key={m.id} msg={m} />))}
        </div>
      </div>
      <PromptBar />
      </>}
    </Glass>
  );
}
