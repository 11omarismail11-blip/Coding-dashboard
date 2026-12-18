"use client";

import { Check, ChevronDown, Loader2, SquareTerminal } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AGENTS, type AgentId } from "@/lib/agents";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { AgentGlyph } from "./Dock";
import { cx } from "./glass";

const noSubscribe = () => () => {};

/**
 * "Open in PowerShell" (Terminal on Mac): pick an AI and it opens in its own real terminal window,
 * in the current folder, continuing the current chat when that AI has one.
 */
export function OpenInTerminal({ agent: agentProp, sessionId: sessionProp, cwd: cwdProp }: { agent?: AgentId; sessionId?: string | null; cwd?: string | null }) {
  const session = useSession();
  const current = agentProp ?? session.agent;
  const sessionId = sessionProp !== undefined ? sessionProp : session.activeSessionId;
  const cwd = cwdProp !== undefined ? cwdProp : session.workspace === "project" ? session.projectPath : null;

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<AgentId | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const mac = useSyncExternalStore(noSubscribe, () => /Mac|iPhone|iPad/i.test(navigator.userAgent), () => false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  useEffect(() => {
    if (!status) return;
    const t = setTimeout(() => setStatus(null), status.ok ? 2500 : 6000);
    return () => clearTimeout(t);
  }, [status]);

  const appName = mac ? "Terminal" : "PowerShell";
  const order = [current, ...AGENTS.map((a) => a.id).filter((id) => id !== current)];

  const launch = async (id: AgentId) => {
    setBusy(id);
    setOpen(false);
    try {
      await api.openCli(id, cwd, id === current ? sessionId : null);
      setStatus({ ok: true, text: `Opened in ${appName}` });
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`Open an AI in its own ${appName} window`}
        className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] text-ink/60 transition hover:bg-ink/10 hover:text-ink"
      >
        {busy ? <Loader2 size={13} className="animate-spin" /> : status?.ok ? <Check size={13} /> : <SquareTerminal size={13} />}
        {status ? <span className={cx("max-w-[220px] truncate", !status.ok && "text-red-300")} title={status.text}>{status.text}</span> : appName}
        <ChevronDown size={12} className="opacity-60" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-1.5 w-64 rounded-xl border hairline bg-[rgba(20,22,30,.92)] p-1.5 shadow-2xl backdrop-blur-xl">
          <div className="px-2.5 pb-1.5 pt-1 text-[11px] text-ink/50">Open in a {appName} window</div>
          {order.map((id) => {
            const def = AGENTS.find((a) => a.id === id)!;
            const installed = session.clis ? session.clis[id]?.installed !== false : true;
            const resumes = id === current && !!sessionId;
            return (
              <button
                key={id}
                type="button"
                role="menuitem"
                disabled={!installed}
                onClick={() => launch(id)}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition hover:bg-ink/10 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <AgentGlyph id={id} size={16} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] text-ink">{def.name}</span>
                  <span className="block truncate text-[11px] text-ink/50">{!installed ? `Not installed: ${def.installHint}` : resumes ? "Continues this chat" : "Starts a new session"}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
