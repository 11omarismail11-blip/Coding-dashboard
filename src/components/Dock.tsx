"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { ChevronDown, Columns2, Folder, FolderOpen, MessageCircle, MessagesSquare, PanelLeft, PanelRight, Plus, SlidersHorizontal, Sparkles } from "lucide-react";
import { AGENTS, WORKSPACES, type AgentId } from "@/lib/agents";
import { basename } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useSettings } from "@/lib/settings";
import { Glass, IconButton, StatusDot, cx, spring } from "./glass";
import { PowerMenu } from "./PowerMenu";

export function AgentGlyph({ id, size = 16 }: { id: AgentId; size?: number }) {
  const color = AGENTS.find((a) => a.id === id)!.color;
  if (id === "claude") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
        {Array.from({ length: 8 }, (_, i) => (
          <rect key={i} x="11" y="2" width="2" height="9" rx="1" fill={color} transform={`rotate(${i * 45} 12 12)`} />
        ))}
      </svg>
    );
  }
  if (id === "gemini") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
        <path d="M12 2c.6 5.3 4.7 9.4 10 10-5.3.6-9.4 4.7-10 10-.6-5.3-4.7-9.4-10-10 5.3-.6 9.4-4.7 10-10z" fill={color} />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke={color} strokeWidth="2" />
      <path d="M8 9l3 3-3 3M13 15h3" stroke={color} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const VIEWS = [
  { id: "chat" as const, title: "Chat: one agent, your recent chats, files and a terminal" },
  { id: "split" as const, title: "Side-by-Side: two agents answer the same prompt at once" },
];

function Segmented<T extends string>({
  items,
  value,
  onChange,
  layoutId,
  render,
  label,
}: {
  items: { id: T; title: string }[];
  value: T;
  onChange: (v: T) => void;
  layoutId: string;
  render: (id: T, active: boolean) => ReactNode;
  label: string;
}) {
  return (
    <div className="glass-chip flex items-center gap-0.5 p-1" role="tablist" aria-label={label}>
      {items.map((it) => {
        const active = it.id === value;
        return (
          <button
            key={it.id}
            type="button"
            role="tab"
            aria-selected={active}
            title={it.title}
            onClick={() => !active && onChange(it.id)}
            className={cx("relative flex items-center gap-1.5 px-2.5 py-1.5 text-[12.5px] font-medium r-chip transition-colors", active ? "text-ink" : "text-ink/55 hover:text-ink")}
          >
            {active && <motion.span layoutId={layoutId} transition={spring} className="absolute inset-0 r-chip bg-accent/25 shadow-[inset_0_1px_0_rgba(255,255,255,.3),inset_0_0_0_1px_rgb(var(--accent-rgb)/.45)]" />}
            <span className="relative flex items-center gap-1.5">{render(it.id, active)}</span>
          </button>
        );
      })}
    </div>
  );
}

function AgentSwitcher() {
  const { agent, setAgent, streaming, clis } = useSession();
  return (
    <div className="glass-chip flex items-center gap-0.5 p-1" role="tablist" aria-label="Agent">
      {AGENTS.map((a) => {
        const active = a.id === agent;
        const info = clis?.[a.id];
        const status = !info ? "idle" : !info.installed ? "offline" : active && streaming ? "busy" : "online";
        return (
          <button
            key={a.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => !active && setAgent(a.id)}
            className={cx("relative flex items-center gap-2 px-3 py-1.5 text-[13px] font-medium transition-colors r-chip", active ? "text-ink" : "text-ink/60 hover:text-ink")}
            title={info ? (info.installed ? `${a.cli} · ${info.version ?? "installed"}\n${info.path}` : `${a.name} is not installed. Run: ${a.installHint}`) : "Checking…"}
          >
            {active && (
              <motion.span
                layoutId="agent-pill"
                transition={spring}
                className="absolute inset-0 r-chip"
                style={{ background: `linear-gradient(180deg, ${a.color}48, ${a.color}22)`, boxShadow: `inset 0 1px 0 rgba(255,255,255,.35), inset 0 0 0 1px ${a.color}66, 0 4px 18px -6px ${a.color}` }}
              />
            )}
            <span className="relative flex items-center gap-2">
              <AgentGlyph id={a.id} size={15} />
              <span className="hidden 2xl:inline">{a.name}</span>
              <StatusDot status={status} pulse={status === "busy"} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ProjectButton() {
  const { projectPath, setFolderPickerOpen, setNewProjectOpen } = useSession();
  return (
    <div className="glass-chip flex min-w-0 items-center p-1">
      <motion.button
        type="button"
        whileTap={{ scale: 0.97 }}
        onClick={() => setFolderPickerOpen(true)}
        className="flex min-w-0 items-center gap-2 r-chip px-2.5 py-1.5 text-[13px] text-ink/90 hover:bg-ink/10 hover:text-ink"
        title={projectPath ?? "Choose a folder"}
      >
        {projectPath ? <FolderOpen size={15} className="shrink-0 text-accent" /> : <Folder size={15} className="shrink-0 text-ink/60" />}
        <span className="max-w-[180px] truncate font-medium">{projectPath ? basename(projectPath) : "Open folder…"}</span>
        <ChevronDown size={14} className="shrink-0 text-ink/50" />
      </motion.button>
      <span className="mx-0.5 h-5 w-px bg-ink/15" />
      <motion.button
        type="button"
        whileTap={{ scale: 0.95 }}
        onClick={() => setNewProjectOpen(true)}
        className="flex shrink-0 items-center gap-1 r-chip px-2.5 py-1.5 text-[12.5px] font-medium text-ink/85 hover:bg-ink/10 hover:text-ink"
        title="Create a new, empty project folder and start building"
      >
        <Plus size={14} /> New
      </motion.button>
    </div>
  );
}

export function Dock() {
  const s = useSession();
  const { glassStatus } = useSettings();
  const isProject = s.workspace === "project";
  return (
    <Glass
      data-plate="dock"
      initial={{ opacity: 0, y: -24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: 0.05 }}
      className="relative z-40 flex items-center gap-2.5 px-3 py-2.5"
    >
      <div
        className="relative ml-0.5 grid h-9 w-9 shrink-0 place-items-center r-chip bg-gradient-to-br from-accent to-accent/40 shadow-[inset_0_1px_0_rgba(255,255,255,.5),0_4px_16px_-4px_rgb(var(--accent-rgb))]"
        title={glassStatus === "ready" ? "WebGL liquid glass active" : glassStatus === "loading" ? "Starting WebGL glass…" : glassStatus === "css" ? "CSS glass" : `CSS fallback: ${glassStatus}`}
      >
        <Sparkles size={17} className="text-white" />
      </div>

      <Segmented
        label="View"
        layoutId="view-pill"
        value={s.view}
        onChange={s.setView}
        items={VIEWS}
        render={(id) => (
          <>
            {id === "chat" ? <MessagesSquare size={14} /> : <Columns2 size={14} />}
            <span className="hidden sm:inline">{id === "chat" ? "Chat" : "Side-by-Side"}</span>
          </>
        )}
      />

      <Segmented
        label="Workspace"
        layoutId="ws-pill"
        value={s.workspace}
        onChange={s.setWorkspace}
        items={WORKSPACES.map((w) => ({ id: w.id, title: w.hint }))}
        render={(id) => (
          <>
            {id === "chat" ? <MessageCircle size={14} /> : <Folder size={14} />}
            <span className="hidden md:inline">{id === "chat" ? "General" : "Project"}</span>
          </>
        )}
      />

      {s.view === "chat" && <AgentSwitcher />}

      {s.view === "chat" && (
        <IconButton title={s.sidebarOpen ? "Hide sidebar" : "Show chats & files"} active={s.sidebarOpen} onClick={() => s.setSidebarOpen((v) => !v)}>
          <PanelLeft size={16} />
        </IconButton>
      )}
      {isProject && <ProjectButton />}

      <div className="flex-1" />

      {s.view === "chat" && <IconButton title={s.bentoOpen ? "Hide session panel" : "Show session panel (stats, notes, workflows)"} active={s.bentoOpen && !s.studioOpen} onClick={() => { s.setStudioOpen(false); s.setBentoOpen((v) => !v); }}>
        <PanelRight size={16} />
      </IconButton>}
      <PowerMenu />
      <motion.button
        type="button"
        whileTap={{ scale: 0.96 }}
        onClick={() => s.setStudioOpen((v) => !v)}
        className={cx("flex items-center gap-1.5 r-chip px-3 py-2 text-[13px] font-medium transition-colors", s.studioOpen ? "bg-accent/30 text-ink accent-glow" : "glass-chip text-ink/85 hover:text-ink")}
        title="Glass Studio: shader, presets, wallpapers"
      >
        <SlidersHorizontal size={15} /> <span className="hidden sm:inline">Studio</span>
      </motion.button>
    </Glass>
  );
}