"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Loader2, Power } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, type SystemInfo } from "@/lib/api";
import { useSession } from "@/lib/session";
import { IconButton, cx, spring } from "./glass";

/** Power button: how the app is running, start-at-login toggle, and Stop. */
export function PowerMenu() {
  const { showToast } = useSession();
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, right: 0 });

  useEffect(() => {
    if (!open) return;
    let alive = true;
    api
      .system()
      .then((i) => alive && setInfo(i))
      .catch((e) => alive && showToast(e instanceof Error ? e.message : String(e)));
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !popRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      alive = false;
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, showToast]);

  const toggleAutostart = async () => {
    if (!info) return;
    setBusy(true);
    try {
      const autostart = await api.setAutostart(!info.autostart.enabled || info.autostart.stale);
      setInfo({ ...info, autostart });
      showToast(autostart.enabled ? "Command Center will start when you log in" : "Won't start at login any more");
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    if (!window.confirm("Stop the Command Center? Any reply in progress will be cancelled.")) return;
    setBusy(true);
    try {
      await api.stopServer();
      setOpen(false);
      setStopped(true);
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const mac = info?.platform === "darwin";
  const bgLauncher = mac ? "Start-in-Background.command" : "Start-in-Background.bat";

  return (
    <div ref={ref} className="relative">
      <IconButton title="Power: background & start at login" active={open} onClick={() => {
          const r = ref.current?.getBoundingClientRect();
          if (r) setPos({ top: r.bottom + 14, right: Math.max(12, window.innerWidth - r.right - 8) });
          setOpen((o) => !o);
        }}>
        <Power size={16} />
      </IconButton>
      {typeof document !== "undefined" &&
        createPortal(
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={spring}
            ref={popRef}
            style={{ top: pos.top, right: pos.right }}
            className="glass modal-glass fixed z-[70] w-[300px] space-y-3 p-4 text-[12.5px] text-ink/80"
          >
            <div>
              <div className="text-[13.5px] font-semibold text-ink">Command Center</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-ink/60">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                {info ? (info.background ? "Running in the background" : "Running in the launcher window") : "Checking…"}
              </div>
              {info && !info.background && <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink/50">Tip: start it with {bgLauncher} next time and it runs with no window to keep open.</p>}
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={!!info?.autostart.enabled && !info.autostart.stale}
              disabled={!info?.autostart.supported || busy}
              onClick={toggleAutostart}
              className="flex w-full items-center justify-between gap-3 rounded-lg px-1 py-1 text-left disabled:opacity-50"
            >
              <span>
                <span className="block text-[13px] text-ink">Start when I log in</span>
                <span className="block text-[11.5px] text-ink/50">
                  {!info ? "…" : !info.autostart.supported ? "Not available on this system" : info.autostart.stale ? "Points at an old folder. Click to fix." : "Runs in the background, no window"}
                </span>
              </span>
              <span className={cx("relative h-5 w-9 shrink-0 rounded-full transition-colors", info?.autostart.enabled && !info.autostart.stale ? "bg-accent" : "bg-ink/20")}>
                <motion.span layout transition={spring} className={cx("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow", info?.autostart.enabled && !info.autostart.stale ? "right-0.5" : "left-0.5")} />
              </span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={stop}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-300/30 bg-rose-500/20 px-3 py-2 text-[12.5px] font-medium text-rose-50 transition hover:bg-rose-500/30 disabled:opacity-50"
            >
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Power size={13} />} Stop Command Center
            </button>
            <p className="text-[11px] leading-relaxed text-ink/45">Stopping frees its memory. Start it again any time with {bgLauncher}.</p>
          </motion.div>
        )}
      </AnimatePresence>,
          document.body,
        )}

      {stopped &&
        typeof document !== "undefined" &&
        createPortal(
      <AnimatePresence>
        {stopped && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-[90] grid place-items-center bg-black/40 p-6">
            <div className="glass modal-glass max-w-md space-y-2 p-6 text-center">
              <Power size={28} className="mx-auto text-ink/70" />
              <div className="text-[17px] font-semibold text-ink">Command Center is stopped</div>
              <p className="text-[13px] leading-relaxed text-ink/70">
                You can close this tab. To use it again, double-click <b>{bgLauncher}</b> (or Start-Command-Center) in the app folder.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
