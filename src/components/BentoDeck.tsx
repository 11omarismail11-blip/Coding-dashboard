"use client";

import { motion } from "framer-motion";
import { Activity, BookOpen, Bug, Coins, FilePen, FlaskConical, Gauge, Lightbulb, PenLine, Play, RefreshCw, ShieldCheck, Sparkles, StickyNote, Wrench } from "lucide-react";
import { useEffect, useState } from "react";
import { AGENTS, WORKFLOWS, type WorkflowCard } from "@/lib/agents";
import { useSession } from "@/lib/session";
import { AgentGlyph } from "./Dock";
import { Glass, StatusDot, cx, spring } from "./glass";

const CARD_ICON: Record<WorkflowCard["icon"], typeof Bug> = { bug: Bug, test: FlaskConical, sparkles: Sparkles, shield: ShieldCheck, book: BookOpen, gauge: Gauge, pen: PenLine, lightbulb: Lightbulb };
const NOTES_KEY = "lgcc.notes.v1";
const tileStyle = { borderRadius: "calc(var(--glass-radius) * .75)" } as const;

function Sparkline({ data }: { data: number[] }) {
  const pts = data.length >= 2 ? data : [0, ...data, ...(data.length ? [] : [0])];
  const max = Math.max(1, ...pts);
  const w = 100;
  const h = 32;
  const step = w / Math.max(1, pts.length - 1);
  const line = pts.map((v, i) => `${(i * step).toFixed(1)},${(h - (v / max) * (h - 4) - 2).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-10 w-full" aria-hidden>
      <defs>
        <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="rgb(var(--accent-rgb))" stopOpacity="0.45" />
          <stop offset="1" stopColor="rgb(var(--accent-rgb))" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,${h} ${line} ${w},${h}`} fill="url(#spark-fill)" />
      <polyline points={line} fill="none" stroke="rgb(var(--accent-rgb))" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Bug; label: string; value: string }) {
  return (
    <div className="glass-chip px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-[11px] text-ink/55">
        <Icon size={12} /> {label}
      </div>
      <motion.div key={value} initial={{ opacity: 0.4, y: 3 }} animate={{ opacity: 1, y: 0 }} className="mt-0.5 font-mono text-[17px] font-semibold tabular-nums tracking-tight text-ink">
        {value}
      </motion.div>
    </div>
  );
}

function StatsTile() {
  const { stats } = useSession();
  const fmt = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
  return (
    <section className="glass-chip p-3.5" style={tileStyle}>
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-ink/60">
          <Activity size={13} /> Live session
        </h3>
        <span className="font-mono text-[11px] text-ink/50">{stats.turns} turns</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stat icon={Activity} label="Tokens in" value={fmt(stats.tokensIn)} />
        <Stat icon={Sparkles} label="Tokens out" value={fmt(stats.tokensOut)} />
        <Stat icon={Wrench} label="Tool calls" value={String(stats.toolCalls)} />
        <Stat icon={Coins} label="Cost" value={`$${stats.costUsd.toFixed(stats.costUsd < 1 ? 4 : 2)}`} />
      </div>
      <div className="mt-2.5">
        <div className="mb-1 flex items-center justify-between text-[11px] text-ink/50">
          <span>Output tokens per turn</span>
          <span className="flex items-center gap-1">
            <FilePen size={11} /> {stats.filesEdited.length} files changed
          </span>
        </div>
        <Sparkline data={stats.perTurn} />
      </div>
    </section>
  );
}

function AgentsTile() {
  const { agent, setAgent, streaming, clis, refreshClis } = useSession();
  return (
    <section className="glass-chip p-3.5" style={tileStyle}>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[12px] font-semibold uppercase tracking-wider text-ink/60">Local CLIs</h3>
        <button type="button" onClick={refreshClis} title="Re-detect installed CLIs" className="grid h-6 w-6 place-items-center rounded-md text-ink/45 hover:bg-ink/10 hover:text-ink">
          <RefreshCw size={12} />
        </button>
      </div>
      <div className="space-y-1">
        {AGENTS.map((a) => {
          const active = a.id === agent;
          const info = clis?.[a.id];
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => !active && setAgent(a.id)}
              className={cx("flex w-full items-center gap-2.5 r-chip px-2 py-1.5 text-left transition", active ? "bg-ink/10" : "hover:bg-ink/[.06]")}
              title={info?.path ?? a.installHint}
            >
              <AgentGlyph id={a.id} size={15} />
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-medium text-ink">{a.name}</div>
                <div className="truncate font-mono text-[10.5px] text-ink/45">{!info ? "checking…" : info.installed ? info.version ?? "installed" : "not installed"}</div>
              </div>
              <StatusDot status={!info ? "idle" : !info.installed ? "offline" : active && streaming ? "busy" : "online"} pulse={active && streaming} />
            </button>
          );
        })}
      </div>
    </section>
  );
}

function WorkflowsTile() {
  const { send, setDraft, streaming, focusPrompt, workspace, projectPath } = useSession();
  const cards = WORKFLOWS.filter((w) => w.workspace === workspace);
  const canRun = !streaming && (workspace === "chat" || !!projectPath);
  return (
    <section>
      <h3 className="mb-2 px-1 text-[12px] font-semibold uppercase tracking-wider text-ink/60">{workspace === "chat" ? "Quick prompts" : "Workflows"}</h3>
      <div className="grid grid-cols-2 gap-2">
        {cards.map((w, i) => {
          const Icon = CARD_ICON[w.icon];
          return (
            <motion.div
              key={w.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring, delay: 0.1 + i * 0.04 }}
              whileHover={{ y: -2, scale: 1.015 }}
              whileTap={{ scale: 0.97 }}
              className="group glass-chip relative cursor-pointer overflow-hidden p-2.5"
              style={{ borderRadius: "calc(var(--glass-radius) * .6)" }}
              onClick={() => {
                setDraft(w.prompt);
                focusPrompt();
              }}
              title={w.prompt}
            >
              <div className="pointer-events-none absolute -right-6 -top-6 h-16 w-16 rounded-full opacity-50 blur-2xl transition group-hover:opacity-90" style={{ background: `hsl(${w.hue} 90% 60%)` }} />
              <div className="relative">
                <div className="mb-1.5 grid h-7 w-7 place-items-center rounded-lg" style={{ background: `hsl(${w.hue} 80% 60% / .25)`, color: `hsl(${w.hue} 90% 80%)` }}>
                  <Icon size={14} />
                </div>
                <div className="text-[12.5px] font-semibold leading-tight text-ink">{w.title}</div>
              </div>
              {canRun && (
                <button
                  type="button"
                  title="Run now"
                  onClick={(e) => {
                    e.stopPropagation();
                    send(w.prompt);
                  }}
                  className="absolute bottom-2 right-2 grid h-6 w-6 place-items-center rounded-full bg-accent text-white opacity-0 transition group-hover:opacity-100"
                >
                  <Play size={11} fill="currentColor" />
                </button>
              )}
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}

function NotesTile() {
  const [notes, setNotes] = useState("");
  const [saved, setSaved] = useState(true);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration from localStorage
    setNotes(localStorage.getItem(NOTES_KEY) ?? "- Try the Iridescent Prism preset\n- Drop in a 4K video wallpaper\n- Open a real project folder");
  }, []);
  useEffect(() => {
    if (saved) return;
    const t = setTimeout(() => {
      localStorage.setItem(NOTES_KEY, notes);
      setSaved(true);
    }, 500);
    return () => clearTimeout(t);
  }, [notes, saved]);
  return (
    <section className="relative overflow-hidden p-3.5" style={{ ...tileStyle, background: "linear-gradient(160deg, rgba(255,214,102,.22), rgba(255,170,60,.1))", boxShadow: "inset 0 1px 0 rgba(255,255,255,.35), inset 0 0 0 1px rgba(255,214,102,.25)" }}>
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-ink/70">
          <StickyNote size={13} className="text-amber-300" /> Scratchpad
        </h3>
        <span className="text-[10.5px] text-ink/45">{saved ? "Saved" : "Saving…"}</span>
      </div>
      <textarea
        value={notes}
        onChange={(e) => {
          setNotes(e.target.value);
          setSaved(false);
        }}
        spellCheck={false}
        className="scroll-thin h-28 w-full resize-none bg-transparent font-mono text-[12px] leading-relaxed text-ink/85 outline-none placeholder:text-ink/35"
        placeholder="Jot ideas, TODOs, snippets…"
      />
    </section>
  );
}

export function BentoDeck() {
  return (
    <Glass data-plate="bento" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 30 }} transition={spring} className="flex h-full w-[318px] shrink-0 flex-col overflow-hidden">
      <div className="scroll-thin flex-1 space-y-3 overflow-y-auto p-3">
        <StatsTile />
        <WorkflowsTile />
        <NotesTile />
        <AgentsTile />
      </div>
    </Glass>
  );
}
