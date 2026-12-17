"use client";

import { AnimatePresence, motion } from "framer-motion";
import { FolderPlus, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Glass, spring } from "./glass";

export function NewProjectDialog() {
  const { newProjectOpen, setNewProjectOpen, setFolderPickerOpen, openProject, setMode, focusPrompt, setDraft, draft } = useSession();
  const [name, setName] = useState("my-new-app");
  const [parent, setParent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!newProjectOpen) return;
    setFolderPickerOpen(false); // never stack two modals
    let alive = true;
    api
      .home()
      .then((h) => alive && setParent((p) => p || h.projects))
      .catch(() => {});
    setTimeout(() => inputRef.current?.select(), 50);
    return () => {
      alive = false;
    };
  }, [newProjectOpen, setFolderPickerOpen]);

  const close = () => {
    setNewProjectOpen(false);
    setError(null);
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const path = await api.mkdir(name, parent || undefined);
      openProject(path);
      setMode("auto");
      if (!draft.trim()) setDraft("Build me ");
      close();
      focusPrompt();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {newProjectOpen && (
        <motion.div key="new-project" className="fixed inset-0 z-[66] grid place-items-center bg-black/20 p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <Glass initial={{ opacity: 0, scale: 0.94, y: 16 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={spring} className="modal-glass w-full max-w-md overflow-hidden">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy) create();
              }}
            >
              <div className="flex items-center gap-3 px-5 pb-2 pt-5">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-accent/25 text-accent">
                  <FolderPlus size={19} />
                </div>
                <div className="flex-1">
                  <div className="text-[16px] font-semibold text-ink">New project</div>
                  <div className="text-[12px] text-ink/60">Creates an empty folder and opens it in Auto-Accept mode</div>
                </div>
                <button type="button" onClick={close} className="grid h-8 w-8 place-items-center rounded-lg text-ink/55 hover:bg-ink/10 hover:text-ink">
                  <X size={16} />
                </button>
              </div>
              <div className="space-y-3 px-5 py-3">
                <label className="block">
                  <span className="mb-1 block text-[12px] text-ink/65">Folder name</span>
                  <input ref={inputRef} value={name} onChange={(e) => setName(e.target.value)} spellCheck={false} className="glass-chip w-full px-3 py-2.5 text-[14px] text-ink outline-none focus:shadow-[inset_0_0_0_1.5px_rgb(var(--accent-rgb))]" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[12px] text-ink/65">Location</span>
                  <input value={parent} onChange={(e) => setParent(e.target.value)} spellCheck={false} className="glass-chip w-full px-3 py-2 font-mono text-[12px] text-ink/85 outline-none focus:shadow-[inset_0_0_0_1.5px_rgb(var(--accent-rgb))]" />
                </label>
                {error && <div className="rounded-lg border border-rose-400/30 bg-rose-500/15 px-3 py-2 text-[12.5px] text-rose-50">{error}</div>}
              </div>
              <div className="flex justify-end gap-2 px-5 pb-5 pt-1">
                <button type="button" onClick={close} className="rounded-xl px-4 py-2 text-[13px] text-ink/70 hover:bg-ink/10 hover:text-ink">
                  Cancel
                </button>
                <motion.button whileTap={{ scale: 0.96 }} type="submit" disabled={busy || !name.trim()} className="flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-[13px] font-semibold text-white accent-glow disabled:opacity-50">
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <FolderPlus size={14} />} Create & open
                </motion.button>
              </div>
            </form>
          </Glass>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
