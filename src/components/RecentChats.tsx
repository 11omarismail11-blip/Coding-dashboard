"use client";

import { motion } from "framer-motion";
import { AlertTriangle, Folder, Globe, Loader2, MessageCircle, Plus, RefreshCw, Search, Trash2, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, basename } from "@/lib/api";
import type { SessionSource, SessionSummary } from "@/lib/history-types";
import { AgentGlyph } from "./Dock";

const SOURCE_LABEL: Record<SessionSource, string> = { code: "Claude", codex: "Codex", gemini: "Gemini", "claude-ai": "Claude.ai" };
const SOURCE_GLYPH = { code: "claude", codex: "codex", gemini: "gemini" } as const;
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
  const { historyVersion, activeSessionId, loadingSessionId, openSession, clear, workspace, projectPath, streaming, showToast } = useSession();
  const [source, setSource] = useState<"all" | SessionSource>("all");
  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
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
      if (source !== "all" && s.source !== source) return false;
      if (scope === "here" && workspace === "project" && (!here || s.cwd?.toLowerCase() !== here)) return false;
      if (!needle) return true;
      return `${s.title} ${s.preview} ${s.cwd ?? ""}`.toLowerCase().includes(needle);
    });
  }, [sessions, q, source, scope, workspace, projectPath]);
  const webCount = useMemo(() => sessions?.filter((s) => s.source === "claude-ai").length ?? 0, [sessions]);
  // Only offer filters for sources that have chats (Claude.ai stays: it is how you find the importer's results).
  const sourceChips = useMemo(() => (["code", "codex", "gemini", "claude-ai"] as const).filter((s) => s === "code" || s === "claude-ai" || sessions?.some((x) => x.source === s)), [sessions]);

  const onImport = async (file: File) => {
    setImporting(true);
    try {
      const r = await api.importClaudeAi(file);
      showToast(`Imported ${r.imported} Claude.ai chat${r.imported === 1 ? "" : "s"}`);
      setImportOpen(false);
      setSource("claude-ai");
      setReloadTick((n) => n + 1);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Import failed");
    } finally {
      setImporting(false);
    }
  };

  const onRemoveImported = async () => {
    if (!window.confirm("Remove all imported Claude.ai chats from this app? (Your chats on Claude.ai are not affected.)")) return;
    try {
      await api.clearClaudeAi();
      showToast("Imported Claude.ai chats removed");
      setSource("all");
      setReloadTick((n) => n + 1);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Couldn't remove them");
    }
  };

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
        <div className="flex flex-wrap items-center gap-1 text-[11.5px]">
          {(["all", ...sourceChips] as const).map((s) => (
            <button key={s} type="button" onClick={() => setSource(s)} className={cx("rounded-md px-2 py-0.5 transition", source === s ? "bg-ink/15 text-ink" : "text-ink/50 hover:text-ink")}>
              {s === "all" ? "All" : SOURCE_LABEL[s]}
            </button>
          ))}
          <button type="button" onClick={() => setImportOpen((o) => !o)} title="Import your Claude.ai / Claude app chats" className={cx("ml-auto grid h-6 w-6 place-items-center rounded-md transition", importOpen ? "bg-accent/30 text-ink" : "text-ink/55 hover:bg-ink/10 hover:text-ink")}>
            <Upload size={13} />
          </button>
        </div>
        {importOpen && (
          <div className="glass-chip space-y-2 p-3 text-[12px] leading-relaxed text-ink/80">
            <div className="text-[12.5px] font-semibold text-ink">Import your Claude.ai chats</div>
            <ol className="list-decimal space-y-0.5 pl-4">
              <li>
                On <b>claude.ai</b>, open <b>Settings → Privacy → Export data</b>.
              </li>
              <li>Claude emails you a download link. Download the ZIP.</li>
              <li>Pick that ZIP here (or the conversations.json inside it).</li>
            </ol>
            <button type="button" disabled={importing} onClick={() => fileRef.current?.click()} className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[12.5px] font-semibold text-white disabled:opacity-60">
              {importing ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} {importing ? "Importing…" : "Choose export file…"}
            </button>
            <p className="text-[11px] text-ink/50">Stays on this computer. Re-import any time to add newer chats.</p>
            {webCount > 0 && (
              <button type="button" onClick={onRemoveImported} className="flex items-center gap-1 text-[11px] text-ink/50 hover:text-rose-200">
                <Trash2 size={11} /> Remove {webCount} imported chat{webCount === 1 ? "" : "s"}
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept=".zip,.json,application/zip,application/json"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImport(file);
                e.target.value = "";
              }}
            />
          </div>
        )}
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
            {q ? "No chats match your search." : source === "claude-ai" ? "No Claude.ai chats imported yet. Use the ⇪ button above to import them." : "No chats yet. Your Claude Code, Codex and Gemini conversations, from here or the terminal, show up in this list automatically."}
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
                    {s.source === "claude-ai" ? <Globe size={10} className="shrink-0" /> : <span className="shrink-0" title={SOURCE_LABEL[s.source]}><AgentGlyph id={SOURCE_GLYPH[s.source]} size={10} /></span>}
                    {s.source !== "claude-ai" && (s.isChat ? <MessageCircle size={10} className="shrink-0" /> : <Folder size={10} className="shrink-0" />)}
                    <span className="truncate">{s.source === "claude-ai" ? "Claude.ai" : s.isChat ? "General chat" : s.cwd ? basename(s.cwd) : "Unknown folder"}</span>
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
