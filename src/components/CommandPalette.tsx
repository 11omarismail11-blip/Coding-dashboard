"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Bot, Clock, CornerDownLeft, FileText, Folder, FolderOpen, FolderPlus, Image as ImageIcon, Layers, MessageCircle, PanelLeft, PanelRight, Paperclip, Play, Plus, Search, Shield, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AGENTS, MODES, WORKFLOWS } from "@/lib/agents";
import { api, basename, type DirEntry } from "@/lib/api";
import { PRESETS, WALLPAPERS, useSettings } from "@/lib/settings";
import { useSession } from "@/lib/session";
import { Glass, Kbd, cx, spring } from "./glass";

interface Cmd {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  run: () => void;
}

function score(q: string, text: string) {
  if (!q) return 1;
  const t = text.toLowerCase();
  const ql = q.toLowerCase();
  if (t.includes(ql)) return 100 - t.indexOf(ql);
  let ti = 0;
  for (const ch of ql) {
    ti = t.indexOf(ch, ti);
    if (ti === -1) return 0;
    ti++;
  }
  return 10;
}

export function CommandPalette() {
  const s = useSession();
  const { paletteOpen, setPaletteOpen, setPreviewPath, setFolderPickerOpen, workspace, projectPath } = s;
  const { applyPreset, setWallpaper } = useSettings();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [files, setFiles] = useState<DirEntry[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
        setPreviewPath(null);
        setFolderPickerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setPaletteOpen, setPreviewPath, setFolderPickerOpen]);

  // top-level files of the open project, for quick attach/open
  useEffect(() => {
    if (!paletteOpen || workspace !== "project" || !projectPath) return;
    let alive = true;
    api
      .list(projectPath)
      .then((l) => alive && setFiles(l.entries.filter((e) => e.type === "file").slice(0, 200)))
      .catch(() => alive && setFiles([]));
    return () => {
      alive = false;
    };
  }, [paletteOpen, workspace, projectPath]);

  const close = () => {
    setPaletteOpen(false);
    setQ("");
    setSel(0);
  };

  const commands: Cmd[] = useMemo(() => {
    const list: Cmd[] = [
      { id: "ws-chat", group: "Workspace", label: "General Chat mode", hint: "No folder needed", icon: <MessageCircle size={15} />, run: () => s.setWorkspace("chat") },
      { id: "ws-project", group: "Workspace", label: "Project Workspace mode", hint: projectPath ?? "Pick a folder", icon: <Folder size={15} />, run: () => s.setWorkspace("project") },
      { id: "open-folder", group: "Workspace", label: "Open folder…", hint: "Browse or paste a path", icon: <FolderOpen size={15} />, run: () => setFolderPickerOpen(true) },
      { id: "new-project", group: "Workspace", label: "New project folder…", hint: "Start building from scratch", icon: <FolderPlus size={15} />, run: () => s.setNewProjectOpen(true) },
      ...s.recents.map((r) => ({ id: `recent-${r}`, group: "Recent folders", label: basename(r), hint: r, icon: <Clock size={15} />, run: () => s.openProject(r) })),
      ...AGENTS.map((a) => ({ id: `agent-${a.id}`, group: "Agents", label: `Switch to ${a.name}`, hint: s.clis?.[a.id]?.installed === false ? "not installed" : a.cli, icon: <Bot size={15} />, run: () => s.setAgent(a.id) })),
      ...MODES.map((m) => ({ id: `mode-${m.id}`, group: "Permission mode", label: `${m.label} mode`, hint: m.hint, icon: <Shield size={15} />, run: () => s.setMode(m.id) })),
      ...WORKFLOWS.filter((w) => w.workspace === workspace).map((w) => ({ id: `wf-${w.id}`, group: "Workflows", label: w.title, hint: "Run now", icon: <Play size={15} />, run: () => s.send(w.prompt) })),
      ...files.map((f) => ({ id: `att-${f.path}`, group: "Files", label: `Attach ${f.name}`, hint: "Add to prompt", icon: <Paperclip size={15} />, run: () => s.attach(f.path) })),
      ...files.map((f) => ({ id: `open-${f.path}`, group: "Files", label: `Preview ${f.name}`, icon: <FileText size={15} />, run: () => setPreviewPath(f.path) })),
      ...PRESETS.map((p) => ({ id: `preset-${p.id}`, group: "Glass", label: `Glass: ${p.name}`, hint: p.blurb, icon: <Layers size={15} />, run: () => applyPreset(p.id) })),
      ...WALLPAPERS.map((w) => ({ id: `wall-${w.id}`, group: "Wallpaper", label: `Wallpaper: ${w.name}`, hint: w.tone, icon: <ImageIcon size={15} />, run: () => setWallpaper(w.id) })),
      { id: "studio", group: "View", label: "Open Glass Studio", icon: <SlidersHorizontal size={15} />, run: () => s.setStudioOpen(true) },
      { id: "sidebar", group: "View", label: "Toggle file explorer", icon: <PanelLeft size={15} />, run: () => s.setSidebarOpen((v) => !v) },
      { id: "bento", group: "View", label: "Toggle bento deck", icon: <PanelRight size={15} />, run: () => s.setBentoOpen((v) => !v) },
      { id: "clear", group: "Session", label: "New conversation", icon: <Plus size={15} />, run: () => s.clear() },
    ];
    return workspace === "chat" ? list.filter((c) => c.group !== "Permission mode" && c.group !== "Files") : list;
  }, [s, files, workspace, projectPath, applyPreset, setWallpaper, setFolderPickerOpen, setPreviewPath]);

  const results = useMemo(() => {
    const scored = commands.map((c) => ({ c, sc: score(q, `${c.group} ${c.label}`) })).filter((x) => x.sc > 0);
    if (q) scored.sort((a, b) => b.sc - a.sc);
    return scored.slice(0, 60).map((x) => x.c);
  }, [commands, q]);

  const safeSel = Math.min(sel, Math.max(0, results.length - 1));

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${safeSel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [safeSel]);

  const runAt = (i: number) => {
    const c = results[i];
    if (!c) return;
    close();
    c.run();
  };

  return (
    <AnimatePresence>
      {paletteOpen && (
        <motion.div key="palette" className="fixed inset-0 z-[70] flex items-start justify-center bg-black/20 px-4 pt-[14vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <Glass
            initial={{ opacity: 0, scale: 0.95, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -8 }}
            transition={spring}
            className="modal-glass w-full max-w-[620px] overflow-hidden"
          >
            <div className="flex items-center gap-3 border-b hairline px-4 py-3.5">
              <Search size={18} className="text-ink/45" />
              <input
                ref={inputRef}
                autoFocus
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setSel(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSel(Math.min(results.length - 1, safeSel + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSel(Math.max(0, safeSel - 1));
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    runAt(safeSel);
                  }
                }}
                placeholder="Type a command, folder, file, preset or workflow…"
                className="flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink/35"
              />
              <Kbd>Esc</Kbd>
            </div>
            <div ref={listRef} className="scroll-thin max-h-[52vh] overflow-y-auto p-2">
              {results.length === 0 && <div className="py-10 text-center text-[13px] text-ink/40">No matches for “{q}”</div>}
              {results.map((c, i) => {
                const header = i === 0 || results[i - 1].group !== c.group ? c.group : null;
                const active = i === safeSel;
                return (
                  <div key={c.id}>
                    {header && <div className="px-2.5 pb-1 pt-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-ink/40">{header}</div>}
                    <button type="button" data-idx={i} onMouseMove={() => sel !== i && setSel(i)} onClick={() => runAt(i)} className={cx("relative flex w-full items-center gap-3 r-chip px-2.5 py-2 text-left", active ? "text-ink" : "text-ink/75")}>
                      {active && <motion.span layoutId="palette-sel" transition={{ ...spring, stiffness: 600 }} className="absolute inset-0 r-chip bg-accent/20 shadow-[inset_0_0_0_1px_rgb(var(--accent-rgb)/.35)]" />}
                      <span className="relative text-ink/60">{c.icon}</span>
                      <span className="relative flex-1 truncate text-[13.5px]">{c.label}</span>
                      {c.hint && <span className="relative max-w-[220px] truncate text-[11.5px] text-ink/40">{c.hint}</span>}
                      {active && <CornerDownLeft size={13} className="relative text-ink/50" />}
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center gap-3 border-t hairline px-4 py-2 text-[11px] text-ink/40">
              <span className="flex items-center gap-1">
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd> navigate
              </span>
              <span className="flex items-center gap-1">
                <Kbd>Enter</Kbd> run
              </span>
              <span className="ml-auto">{results.length} results</span>
            </div>
          </Glass>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
