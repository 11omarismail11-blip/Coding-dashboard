"use client";

import { Eraser, Square, TerminalSquare } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { runTerminal } from "@/lib/api";
import { cx } from "./glass";

type Line = { id: number; kind: "cmd" | "out" | "err" | "info"; text: string };

const MAX_CHARS = 250_000;
let lineSeq = 0;

/**
 * A simple command terminal: each command runs in a fresh PowerShell (Windows) or shell (Mac/Linux)
 * in the current folder; `cd` carries over. Not a full TTY, so interactive programs (vim, ssh prompts) won't work.
 */
export function Terminal({ startCwd, className }: { startCwd: string | null; className?: string }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [cwd, setCwd] = useState<string | null>(startCwd);
  const [input, setInput] = useState("");
  const [running, setRunning] = useState(false);
  const history = useRef<string[]>([]);
  const histPos = useRef(-1);
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastStart = useRef(startCwd);

  // Follow the project folder when it changes (but keep a `cd` the user did inside the same project).
  useEffect(() => {
    if (lastStart.current !== startCwd) {
      lastStart.current = startCwd;
      setCwd(startCwd);
    }
  }, [startCwd]);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  useEffect(() => () => abort.current?.abort(), []);

  const push = (kind: Line["kind"], text: string) =>
    setLines((ls) => {
      const last = ls[ls.length - 1];
      let next = last && last.kind === kind && kind !== "cmd" ? [...ls.slice(0, -1), { ...last, text: last.text + text }] : [...ls, { id: lineSeq++, kind, text }];
      let total = next.reduce((n, l) => n + l.text.length, 0);
      while (total > MAX_CHARS && next.length > 1) {
        total -= next[0].text.length;
        next = next.slice(1);
      }
      return next;
    });

  const isWin = (cwd ?? "").includes("\\") || (typeof navigator !== "undefined" && /Win/i.test(navigator.platform));
  const promptLabel = `${isWin ? "PS " : ""}${cwd ?? "~"}${isWin ? ">" : " $"}`;

  const run = async (raw: string) => {
    const command = raw.trim();
    if (!command || running) return;
    history.current = [command, ...history.current.filter((h) => h !== command)].slice(0, 100);
    histPos.current = -1;
    setInput("");
    if (/^(cls|clear)$/i.test(command)) {
      setLines([]);
      return;
    }
    push("cmd", `${promptLabel} ${command}`);
    setRunning(true);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      for await (const ev of runTerminal(command, cwd, ctrl.signal)) {
        if (ev.t === "out") push("out", ev.data);
        else if (ev.t === "err") push("err", ev.data);
        else if (ev.t === "cwd" && ev.path) setCwd(ev.path);
        else if (ev.t === "exit" && ev.code) push("info", `\n[exit code ${ev.code}]`);
      }
    } catch (e) {
      if (!ctrl.signal.aborted) push("err", `${e instanceof Error ? e.message : String(e)}\n`);
    } finally {
      if (ctrl.signal.aborted) push("info", "\n^C");
      abort.current = null;
      setRunning(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  return (
    <div className={cx("flex min-h-0 flex-1 flex-col bg-black/45 font-mono text-[12.5px] leading-[1.55]", className)} onClick={() => window.getSelection()?.isCollapsed && inputRef.current?.focus()}>
      <div className="flex items-center gap-2 border-b border-white/10 px-4 py-1.5 text-[11.5px] text-white/50">
        <TerminalSquare size={13} />
        <span className="truncate" title={cwd ?? "home folder"}>
          {isWin ? "PowerShell" : "Shell"} · {cwd ?? "home folder"}
        </span>
        <span className="flex-1" />
        {running && (
          <button type="button" onClick={() => abort.current?.abort()} className="flex items-center gap-1 rounded px-1.5 py-0.5 text-rose-200 hover:bg-white/10" title="Stop (Ctrl+C)">
            <Square size={11} /> Stop
          </button>
        )}
        <button type="button" onClick={() => setLines([])} className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-white/10 hover:text-white" title="Clear (cls)">
          <Eraser size={11} /> Clear
        </button>
      </div>
      <div ref={scroller} className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 py-3 text-white/85">
        {lines.length === 0 && <div className="text-white/40">Type a command and press Enter. `cd` works; interactive programs (editors, password prompts) don&apos;t.</div>}
        {lines.map((l) => (
          <pre key={l.id} className={cx("whitespace-pre-wrap break-words", l.kind === "cmd" && "mt-2 text-sky-200", l.kind === "err" && "text-rose-300", l.kind === "info" && "text-white/40")}>
            {l.text}
          </pre>
        ))}
      </div>
      <form
        className="flex items-center gap-2 border-t border-white/10 px-4 py-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(input);
        }}
      >
        <span className="max-w-[45%] shrink-0 truncate text-sky-200/80" title={promptLabel}>
          {promptLabel}
        </span>
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "c" && e.ctrlKey && running && !window.getSelection()?.toString()) {
              e.preventDefault();
              abort.current?.abort();
            } else if (e.key === "ArrowUp" && history.current.length) {
              e.preventDefault();
              histPos.current = Math.min(histPos.current + 1, history.current.length - 1);
              setInput(history.current[histPos.current]);
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              histPos.current = Math.max(histPos.current - 1, -1);
              setInput(histPos.current < 0 ? "" : history.current[histPos.current]);
            }
          }}
          disabled={running}
          spellCheck={false}
          autoComplete="off"
          aria-label="Terminal command"
          placeholder={running ? "Running… (Ctrl+C to stop)" : ""}
          className="min-w-0 flex-1 bg-transparent text-white outline-none placeholder:text-white/30"
        />
      </form>
    </div>
  );
}
