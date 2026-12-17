"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, Check, ChevronRight, Clock, CornerDownLeft, Eye, EyeOff, Folder, FolderPlus, HardDrive, Home, Loader2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, basename, type DirListing, type HomeInfo } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Glass, cx, spring } from "./glass";

function crumbs(p: string) {
  const parts = p.split(/[\\/]/).filter(Boolean);
  const isWin = /^[A-Za-z]:/.test(p);
  const out: { label: string; path: string }[] = [];
  parts.forEach((part, i) => {
    const joined = isWin ? parts.slice(0, i + 1).join("\\") + (i === 0 ? "\\" : "") : "/" + parts.slice(0, i + 1).join("/");
    out.push({ label: part, path: joined });
  });
  return out;
}

export function FolderPicker() {
  const { folderPickerOpen, setFolderPickerOpen, openProject, projectPath, recents } = useSession();
  const [home, setHome] = useState<HomeInfo | null>(null);
  const [listing, setListing] = useState<DirListing | null>(null);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [hidden, setHidden] = useState(false);

  const browse = useCallback(
    async (p: string) => {
      setLoading(true);
      setError(null);
      try {
        const l = await api.list(p, hidden);
        setListing(l);
        setInput(l.path);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    },
    [hidden],
  );

  useEffect(() => {
    if (!folderPickerOpen) return;
    let alive = true;
    api
      .home()
      .then((h) => {
        if (!alive) return;
        setHome(h);
        browse(projectPath ?? h.home);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
    // only when opening, or toggling hidden files
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderPickerOpen, hidden]);

  const close = () => setFolderPickerOpen(false);
  const choose = (p: string) => {
    openProject(p);
    close();
  };
  const dirs = listing?.entries.filter((e) => e.type === "dir") ?? [];
  const fileCount = listing ? listing.entries.length - dirs.length : 0;

  return (
    <AnimatePresence>
      {folderPickerOpen && (
        <motion.div
          key="folder-picker"
          className="fixed inset-0 z-[65] grid place-items-center bg-black/20 p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && close()}
        >
          <Glass
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={spring}
            className="modal-glass flex h-[78vh] w-full max-w-4xl flex-col overflow-hidden"
          >
            <div className="flex items-center gap-3 border-b hairline px-5 py-3.5">
              <FolderOpenIcon />
              <div className="flex-1">
                <div className="text-[15px] font-semibold text-ink">Open a project folder</div>
                <div className="text-[11.5px] text-ink/50">Browse your PC, or type or paste any path</div>
              </div>
              <button type="button" onClick={close} className="grid h-8 w-8 place-items-center rounded-lg text-ink/55 transition hover:bg-ink/10 hover:text-ink">
                <X size={16} />
              </button>
            </div>

            <form
              className="flex items-center gap-2 border-b hairline px-5 py-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (input.trim()) browse(input.trim().replace(/^"|"$/g, ""));
              }}
            >
              <div className="glass-chip flex flex-1 items-center gap-2 px-3 py-2">
                <Folder size={14} className="text-ink/45" />
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Paste a folder path, e.g. C:\Users\you\code or /Users/you/code"
                  spellCheck={false}
                  className="w-full bg-transparent font-mono text-[13px] text-ink outline-none placeholder:text-ink/30"
                />
                {loading && <Loader2 size={14} className="animate-spin text-accent" />}
              </div>
              <button type="submit" className="glass-chip flex items-center gap-1.5 px-3 py-2 text-[12.5px] text-ink/80 hover:text-ink">
                <CornerDownLeft size={13} /> Go
              </button>
            </form>

            <div className="flex min-h-0 flex-1">
              <aside className="scroll-thin w-56 shrink-0 space-y-4 overflow-y-auto border-r hairline p-3">
                {home && (
                  <div>
                    <div className="px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-ink/40">Places</div>
                    {home.links.map((l) => (
                      <button key={l.path} type="button" onClick={() => browse(l.path)} className="flex w-full items-center gap-2 r-chip px-2 py-1.5 text-left text-[13px] text-ink/80 hover:bg-ink/10 hover:text-ink">
                        {l.label === "Home" ? <Home size={14} /> : <Folder size={14} />} {l.label}
                      </button>
                    ))}
                    {home.drives.map((d) => (
                      <button key={d} type="button" onClick={() => browse(d)} className="flex w-full items-center gap-2 r-chip px-2 py-1.5 text-left text-[13px] text-ink/80 hover:bg-ink/10 hover:text-ink">
                        <HardDrive size={14} /> {d}
                      </button>
                    ))}
                  </div>
                )}
                {recents.length > 0 && (
                  <div>
                    <div className="px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-ink/40">Recent</div>
                    {recents.map((r) => (
                      <button key={r} type="button" onClick={() => choose(r)} title={r} className="flex w-full items-center gap-2 r-chip px-2 py-1.5 text-left text-[13px] text-ink/80 hover:bg-ink/10 hover:text-ink">
                        <Clock size={14} className="shrink-0" /> <span className="truncate">{basename(r)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </aside>

              <section className="flex min-w-0 flex-1 flex-col">
                {listing && (
                  <div className="flex items-center gap-1 overflow-x-auto px-4 py-2.5 text-[12.5px]">
                    <button type="button" disabled={!listing.parent} onClick={() => listing.parent && browse(listing.parent)} className="mr-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink/60 hover:bg-ink/10 hover:text-ink disabled:opacity-30" title="Up one level">
                      <ArrowUp size={14} />
                    </button>
                    {crumbs(listing.path).map((c, i, arr) => (
                      <span key={c.path} className="flex shrink-0 items-center gap-1">
                        <button type="button" onClick={() => browse(c.path)} className={cx("rounded-md px-1.5 py-0.5 hover:bg-ink/10", i === arr.length - 1 ? "font-semibold text-ink" : "text-ink/60")}>
                          {c.label}
                        </button>
                        {i < arr.length - 1 && <ChevronRight size={12} className="text-ink/30" />}
                      </span>
                    ))}
                    <div className="flex-1" />
                    <button type="button" onClick={() => setHidden((h) => !h)} className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-ink/50 hover:bg-ink/10 hover:text-ink" title="Show hidden and build folders">
                      {hidden ? <Eye size={12} /> : <EyeOff size={12} />} hidden
                    </button>
                  </div>
                )}
                {error && <div className="mx-4 mb-2 rounded-lg border border-rose-400/30 bg-rose-500/15 px-3 py-2 text-[12.5px] text-rose-100">{error}</div>}
                <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 pb-3">
                  {dirs.map((d) => (
                    <div key={d.path} className="group flex items-center gap-2 r-chip px-2 py-1.5 hover:bg-ink/[.08]">
                      <button type="button" onDoubleClick={() => choose(d.path)} onClick={() => browse(d.path)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                        <Folder size={16} className="shrink-0 text-accent/80" />
                        <span className={cx("truncate text-[13px]", d.hidden ? "text-ink/45" : "text-ink/85")}>{d.name}</span>
                      </button>
                      <button type="button" onClick={() => choose(d.path)} className="rounded-md px-2 py-0.5 text-[11.5px] font-medium text-accent opacity-0 transition hover:bg-accent/15 group-hover:opacity-100">
                        Open
                      </button>
                    </div>
                  ))}
                  {listing && dirs.length === 0 && !loading && <div className="py-10 text-center text-[12.5px] text-ink/40">No subfolders here</div>}
                </div>
                {listing && (
                  <div className="flex items-center gap-3 border-t hairline px-5 py-3">
                    <div className="min-w-0 flex-1 text-[12px] text-ink/50">
                      {dirs.length} folders · {fileCount} files{listing.truncated ? " (truncated)" : ""}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const name = window.prompt(`New folder inside ${listing.name}:`, "my-new-app");
                        if (!name) return;
                        try {
                          choose(await api.mkdir(name, listing.path));
                        } catch (e) {
                          setError(e instanceof Error ? e.message : String(e));
                        }
                      }}
                      className="glass-chip flex items-center gap-1.5 px-3 py-2 text-[12.5px] text-ink/85 hover:text-ink"
                    >
                      <FolderPlus size={14} /> New folder here
                    </button>
                    <motion.button whileTap={{ scale: 0.96 }} type="button" onClick={() => choose(listing.path)} className="flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-[13px] font-semibold text-white accent-glow">
                      <Check size={14} /> Open “{listing.name}”
                    </motion.button>
                  </div>
                )}
              </section>
            </div>
          </Glass>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function FolderOpenIcon() {
  return (
    <div className="grid h-9 w-9 place-items-center rounded-xl bg-accent/20 text-accent">
      <Folder size={18} />
    </div>
  );
}
