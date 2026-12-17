"use client";

import { motion } from "framer-motion";
import { AlertTriangle, Folder, Loader2, MessageCircle, Plus, RefreshCw, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, basename } from "@/lib/api";
import type { SessionSummary } from "@/lib/history-types";
import { useSession } from "@/lib/session";
import { cx } from "./glass";

const DAY = 86_400_000;

function groupLabel(ts: number, now: number): string {
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  if (ts >= startOfToday) return "Today";
  if (ts >= startOfToday - DAY) return "Yesterday";
  if (ts >= startOfToday - 6 * DAY) return "Previous 7 days";
  if (ts >= startOfToday - 29 * DAY) return "Previous 30 days";
  return "Older";
}

function timeLabel(ts: number, now: number): string {
  const diff = now - ts;
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < DAY) return `${Math.floor(diff / 3_600_000)}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function RecentChats({ onOpen }: { onOpen?: () => void }) {
  const { historyVersion, activeSessionId, loadingSessionId, openSession, clear, workspace, projectPath, streaming } = useSession();
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [scope, setScope] = useState<"all" | "here">("all");
  const [reloadTick, setReloadTick] = useState(0);
  const [now, setNow] = useState(0); // set when the list loads (Date.now() is not allowed during prerender)

  useEffect(() => {
    let alive = true;
    api
      .sessions()
      .then((r) => {
        if (!alive) return;
        setSessions(r.sessions);
        setError(null);
        setNow(Date.now());
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [historyVersion, reloadTick]);

  const filtered = useMemo(() => {
    if (!sessions) return [];
    const needle = q.trim().toLowerCase();
    const here = projectPath?.toLowerCase();
    return sessions.filter((s) => {
      if (scope === "here" && workspace === "project" && (!here || s.cwd?.toLowerCase() !== here)) return false;
      if (!needle) return true;
      return `${s.title} ${s.preview} ${s.cwd ?? ""}`.toLowerCase().includes(needle);
    });
  }, [sessions, q, scope, workspace, projectPath]);

  const groups = useMemo(() => {
    const out: { label: string; items: SessionSummary[] }[] = [];
    for (const s of filtered) {
      const label = groupLabel(s.updatedAt, now);
      const g = out[out.length - 1];
      if (g?.label === label) g.items.push(s);
      else out.push({ label, items: [s] });
    }
    return out;
  }, [filtered, now]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-2 px-3 pb-2">
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={clear}
          disabled={streaming}
          className="glass-chip flex w-full items-center justify-center gap-2 px-3 py-2 text-[13px] font-medium text-ink transition hover:bg-ink/10 disabled:opacity-50"
          title="Start a fresh conversation"
        >
          <Plus size={15} /> New chat
        </motion.button>
        <div className="glass-chip flex items-center gap-2 px-2.5 py-1.5">
          <Search size={13} className="text-ink/40" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search chats" className="w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-ink/35" />
          {q ? (
            <button type="button" onClick={() => setQ("")} className="text-ink/40 hover:text-ink" title="Clear search">
              <X size={13} />
            </button>
          ) : (
            <button type="button" onClick={() => setReloadTick((n) => n + 1)} className="text-ink/40 hover:text-ink" title="Refresh list">
              <RefreshCw size={12} />
            </button>
          )}
        </div>
        {workspace === "project" && projectPath && (
          <div className="flex gap-1 text-[11.5px]">
            {(["all", "here"] as const).map((s) => (
              <button key={s} type="button" onClick={() => setScope(s)} className={cx("rounded-md px-2 py-0.5 transition", scope === s ? "bg-ink/15 text-ink" : "text-ink/50 hover:text-ink")}>
                {s === "all" ? "All chats" : `Only ${basename(projectPath)}`}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {error && (
          <div className="mx-1 mt-2 flex gap-2 rounded-lg bg-rose-500/15 px-2.5 py-2 text-[12px] text-rose-50">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {error}
          </div>
        )}
        {!sessions && !error && (
          <div className="flex items-center justify-center gap-2 py-8 text-[12.5px] text-ink/50">
            <Loader2 size={14} className="animate-spin" /> Loading chats…
          </div>
        )}
        {sessions && filtered.length === 0 && (
          <div className="px-3 py-8 text-center text-[12.5px] leading-relaxed text-ink/50">
            {q ? "No chats match your search." : "No chats yet. Your Claude Code conversations, from here or the terminal, will show up in this list."}
          </div>
        )}
        {groups.map((g) => (
          <div key={g.label} className="mb-2">
            <div className="px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink/40">{g.label}</div>
            {g.items.map((s) => {
              const active = s.id === activeSessionId;
              const loading = s.id === loadingSessionId;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onOpen?.();
                    openSession(s);
                  }}
                  disabled={!!loadingSessionId}
                  title={`${s.title}\n\n${s.preview}${s.cwd ? `\n\n${s.cwd}` : ""}`}
                  className={cx("group relative flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-1.5 text-left transition", active ? "bg-accent/35 shadow-[inset_3px_0_0_rgb(var(--accent-rgb))]" : "hover:bg-ink/[.08]")}
                >
                  <span className="flex items-center gap-1.5">
                    {loading && <Loader2 size={12} className="shrink-0 animate-spin text-accent" />}
                    <span className={cx("truncate text-[13px]", active ? "font-medium text-ink" : "text-ink/85")}>{s.title}</span>
                  </span>
                  <span className="flex items-center gap-1 text-[11px] text-ink/45">
                    {s.isChat ? <MessageCircle size={10} className="shrink-0" /> : <Folder size={10} className="shrink-0" />}
                    <span className="truncate">{s.isChat ? "General chat" : s.cwd ? basename(s.cwd) : "Unknown folder"}</span>
                    <span className="shrink-0">· {timeLabel(s.updatedAt, now)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
