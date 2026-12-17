"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, ChevronRight, File, FileCode2, FileJson, FileText, FlaskConical, FolderClosed, FolderOpen, Image as ImageIcon, Loader2, Paperclip, RefreshCw, Search, Settings2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api, basename, type DirEntry, type FileRead } from "@/lib/api";
import { useSession } from "@/lib/session";
import { CodeBlock, langFromPath } from "./CodeBlock";
import { Glass, cx, spring } from "./glass";
import { RecentChats } from "./RecentChats";

export function FileIcon({ name, size = 15 }: { name: string; size?: number }) {
  const n = basename(name);
  const ext = n.split(".").pop()?.toLowerCase();
  if (n.startsWith(".env")) return <Settings2 size={size} className="shrink-0 text-amber-300/80" />;
  if (/\.(test|spec)\./.test(n)) return <FlaskConical size={size} className="shrink-0 text-emerald-300/90" />;
  if (ext === "tsx" || ext === "jsx") return <FileCode2 size={size} className="shrink-0 text-sky-300/90" />;
  if (ext === "ts" || ext === "js" || ext === "mjs" || ext === "cjs" || ext === "py" || ext === "rs" || ext === "go" || ext === "cs" || ext === "java") return <FileCode2 size={size} className="shrink-0 text-blue-300/90" />;
  if (ext === "json" || ext === "yml" || ext === "yaml" || ext === "toml") return <FileJson size={size} className="shrink-0 text-yellow-300/90" />;
  if (ext === "md" || ext === "txt") return <FileText size={size} className="shrink-0 text-ink/60" />;
  if (ext && ["png", "jpg", "jpeg", "gif", "webp", "svg", "ico"].includes(ext)) return <ImageIcon size={size} className="shrink-0 text-pink-300/80" />;
  return <File size={size} className="shrink-0 text-ink/50" />;
}

const norm = (p: string) => p.replace(/\//g, "\\").toLowerCase();

function DirChildren({ dir, depth, filter }: { dir: string; depth: number; filter: string }) {
  const { fsVersion } = useSession();
  const [entries, setEntries] = useState<DirEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .list(dir)
      .then((l) => {
        if (!alive) return;
        setEntries(l.entries);
        setError(null);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [dir, fsVersion]);

  if (error) return <div className="py-1 text-[11.5px] text-rose-300/80" style={{ paddingLeft: 14 + depth * 14 }}>{error}</div>;
  if (!entries)
    return (
      <div className="flex items-center gap-1.5 py-1 text-[11.5px] text-ink/40" style={{ paddingLeft: 14 + depth * 14 }}>
        <Loader2 size={11} className="animate-spin" /> loading
      </div>
    );
  const f = filter.toLowerCase();
  const shown = f ? entries.filter((e) => e.type === "dir" || e.name.toLowerCase().includes(f)) : entries;
  if (shown.length === 0) return <div className="py-1 text-[11.5px] text-ink/35" style={{ paddingLeft: 14 + depth * 14 }}>empty</div>;
  return (
    <>
      {shown.map((e) => (e.type === "dir" ? <DirRow key={e.path} entry={e} depth={depth} filter={filter} /> : <FileRow key={e.path} entry={e} depth={depth} />))}
    </>
  );
}

function DirRow({ entry, depth, filter }: { entry: DirEntry; depth: number; filter: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-1.5 r-chip py-[5px] pr-2 text-left text-[13px] text-ink/80 transition hover:bg-ink/[.07] hover:text-ink"
        style={{ paddingLeft: 8 + depth * 14 }}
      >
        <motion.span animate={{ rotate: open ? 90 : 0 }} transition={spring} className="text-ink/40">
          <ChevronRight size={13} />
        </motion.span>
        {open ? <FolderOpen size={15} className="shrink-0 text-accent/90" /> : <FolderClosed size={15} className="shrink-0 text-accent/70" />}
        <span className="truncate">{entry.name}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ ...spring, opacity: { duration: 0.15 } }} className="overflow-hidden">
            <DirChildren dir={entry.path} depth={depth + 1} filter={filter} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function FileRow({ entry, depth }: { entry: DirEntry; depth: number }) {
  const { setPreviewPath, attach, attachments, stats } = useSession();
  const attached = attachments.includes(entry.path);
  const edited = stats.filesEdited.some((f) => norm(f) === norm(entry.path) || norm(entry.path).endsWith(`\\${norm(f)}`));
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => setPreviewPath(entry.path)}
      onKeyDown={(e) => e.key === "Enter" && setPreviewPath(entry.path)}
      className={cx("group flex w-full cursor-pointer items-center gap-2 r-chip py-[5px] pr-1.5 text-[13px] transition hover:bg-ink/[.07]", attached ? "bg-accent/15 text-ink" : "text-ink/75 hover:text-ink")}
      style={{ paddingLeft: 8 + depth * 14 + 17 }}
      title={entry.path}
    >
      <FileIcon name={entry.name} />
      <span className="flex-1 truncate">{entry.name}</span>
      {edited && <span className="rounded px-1 font-mono text-[10px] font-semibold text-amber-300" title="Changed by the agent this session">M</span>}
      <button
        type="button"
        title="Attach to prompt"
        onClick={(e) => {
          e.stopPropagation();
          attach(entry.path);
        }}
        className={cx("grid h-6 w-6 shrink-0 place-items-center rounded-md transition", attached ? "text-accent" : "text-ink/40 opacity-0 hover:bg-ink/10 hover:text-ink group-hover:opacity-100")}
      >
        <Paperclip size={13} />
      </button>
    </div>
  );
}

export function Sidebar() {
  const { projectPath, bumpFs, setFolderPickerOpen, workspace } = useSession();
  const [q, setQ] = useState("");
  const [tabPref, setTabPref] = useState<"chats" | "files" | null>(null);
  // General Chat has no folder, so it always shows chats; projects default to files.
  const tab = workspace === "chat" ? "chats" : (tabPref ?? "files");

  return (
    <Glass
      data-plate="sidebar"
      initial={{ opacity: 0, x: -30 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -30 }}
      transition={spring}
      className="flex h-full w-[280px] shrink-0 flex-col overflow-hidden"
    >
      <div className="px-3 pb-2 pt-3">
        <div className="glass-chip grid grid-cols-2 p-0.5 text-[12.5px]" role="tablist" aria-label="Sidebar">
          {(["chats", "files"] as const).map((t) => {
            const disabled = t === "files" && workspace === "chat";
            return (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                disabled={disabled}
                onClick={() => setTabPref(t)}
                title={disabled ? "Switch to Project mode to browse files" : undefined}
                className={cx("relative flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition", tab === t ? "text-ink" : "text-ink/55 hover:text-ink", disabled && "cursor-not-allowed opacity-40 hover:text-ink/55")}
              >
                {tab === t && <motion.span layoutId="sidebar-tab" transition={spring} className="absolute inset-0 rounded-lg bg-ink/15" />}
                <span className="relative">{t === "chats" ? "Chats" : "Files"}</span>
              </button>
            );
          })}
        </div>
      </div>

      {tab === "chats" ? (
        <RecentChats onOpen={() => setTabPref("chats")} />
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 px-4 pb-2">
            <button type="button" onClick={() => setFolderPickerOpen(true)} className="min-w-0 text-left" title={projectPath ?? ""}>
              <div className="text-[11px] font-medium uppercase tracking-wider text-ink/45">Explorer</div>
              <div className="truncate text-[14px] font-semibold tracking-tight text-ink">{projectPath ? basename(projectPath) : "No folder"}</div>
            </button>
            <button type="button" title="Refresh" onClick={bumpFs} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink/50 transition hover:bg-ink/10 hover:text-ink">
              <RefreshCw size={14} />
            </button>
          </div>
          <div className="px-3 pb-2">
            <div className="glass-chip flex items-center gap-2 px-2.5 py-1.5">
              <Search size={13} className="text-ink/40" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter loaded files" className="w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-ink/35" />
              {q && (
                <button type="button" onClick={() => setQ("")} className="text-ink/40 hover:text-ink">
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            {projectPath ? (
              <DirChildren dir={projectPath} depth={0} filter={q} />
            ) : (
              <button type="button" onClick={() => setFolderPickerOpen(true)} className="mx-2 mt-4 w-[calc(100%-16px)] rounded-xl border border-dashed hairline px-3 py-6 text-center text-[12.5px] text-ink/55 hover:bg-ink/5">
                Choose a folder to explore
              </button>
            )}
          </div>
          <div className="border-t hairline px-4 py-2.5 font-mono text-[10.5px] text-ink/40">
            <div className="truncate" title={projectPath ?? ""}>{projectPath ?? "-"}</div>
          </div>
        </>
      )}
    </Glass>
  );
}

export function FilePreview() {
  const { previewPath, setPreviewPath, attach, attachments, workspace } = useSession();
  const [file, setFile] = useState<FileRead | null>(null);
  const [error, setError] = useState<string | null>(null);
  const attached = previewPath ? attachments.includes(previewPath) : false;

  useEffect(() => {
    if (!previewPath) return;
    let alive = true;
    /* eslint-disable react-hooks/set-state-in-effect -- reset before an async fetch */
    setFile(null);
    setError(null);
    /* eslint-enable react-hooks/set-state-in-effect */
    api
      .read(previewPath)
      .then((f) => alive && setFile(f))
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [previewPath]);

  return (
    <AnimatePresence>
      {previewPath && (
        <motion.div
          key="preview"
          className="fixed inset-0 z-[60] grid place-items-center bg-black/20 p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && setPreviewPath(null)}
        >
          <Glass
            initial={{ opacity: 0, scale: 0.94, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={spring}
            className="modal-glass flex max-h-[84vh] w-full max-w-4xl flex-col overflow-hidden"
          >
            <div className="flex items-center gap-3 border-b hairline px-5 py-3.5">
              <FileIcon name={previewPath} size={18} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-semibold text-ink">{basename(previewPath)}</div>
                <div className="truncate font-mono text-[11px] text-ink/45">{previewPath}</div>
              </div>
              {file && !file.binary && <span className="glass-chip px-2 py-1 font-mono text-[11px] text-ink/60">{file.content.split("\n").length} lines</span>}
              {workspace === "project" && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => {
                    attach(previewPath);
                    setPreviewPath(null);
                  }}
                  className={cx("flex items-center gap-1.5 r-chip px-3 py-1.5 text-[13px] font-medium text-white", attached ? "bg-emerald-500/70" : "bg-accent accent-glow")}
                >
                  <Paperclip size={14} />
                  {attached ? "Attached" : "Attach to Prompt"}
                </motion.button>
              )}
              <button type="button" onClick={() => setPreviewPath(null)} className="grid h-8 w-8 place-items-center rounded-lg text-ink/55 transition hover:bg-ink/10 hover:text-ink">
                <X size={16} />
              </button>
            </div>
            <div className="scroll-thin overflow-auto p-4">
              {error && (
                <div className="flex items-center gap-2 rounded-lg border border-rose-400/30 bg-rose-500/15 px-3 py-2 text-[13px] text-rose-100">
                  <AlertTriangle size={14} /> {error}
                </div>
              )}
              {!file && !error && (
                <div className="flex items-center gap-2 py-10 text-[13px] text-ink/50">
                  <Loader2 size={14} className="animate-spin" /> Reading file…
                </div>
              )}
              {file?.binary && <div className="py-10 text-center text-[13px] text-ink/50">Binary file ({(file.size / 1024).toFixed(1)} KB), no text preview.</div>}
              {file && !file.binary && (
                <>
                  {file.truncated && <div className="mb-2 text-[12px] text-amber-300/90">Showing the first 1 MB of {(file.size / 1024 / 1024).toFixed(1)} MB.</div>}
                  <CodeBlock code={file.content} lang={file.content.length > 150_000 ? undefined : langFromPath(previewPath)} filename={basename(previewPath)} lineNumbers className="my-0" />
                </>
              )}
            </div>
          </Glass>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
