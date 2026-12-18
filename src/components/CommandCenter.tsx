"use client";

import { AnimatePresence, motion } from "framer-motion";
import { SettingsProvider } from "@/lib/settings";
import { SessionProvider, useSession } from "@/lib/session";
import { BentoDeck } from "./BentoDeck";
import { Chat } from "./Chat";
import { CommandPalette } from "./CommandPalette";
import { Dock } from "./Dock";
import { FolderPicker } from "./FolderPicker";
import { LiquidLayer } from "./liquid/LiquidLayer";
import { NewProjectDialog } from "./NewProjectDialog";
import { FilePreview, Sidebar } from "./Sidebar";
import { SplitView } from "./SplitView";
import { Studio } from "./Studio";
import { spring, useGlassSheen } from "./glass";

function Toast() {
  const { toast } = useSession();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[80] flex justify-center">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast}
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={spring}
            className="glass modal-glass max-w-[90vw] px-4 py-2 text-[13px] font-medium text-ink"
            style={{ borderRadius: 999 }}
          >
            <span>{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Shell() {
  const { sidebarOpen, bentoOpen, studioOpen, view } = useSession();
  useGlassSheen();
  return (
    <>
      <LiquidLayer />
      <div className="relative z-10 flex h-dvh flex-col gap-4 p-4 lg:gap-5 lg:p-6">
        <Dock />
        <main className="flex min-h-0 flex-1 gap-4 lg:gap-5">
          {view === "chat" && (
            <>
              <AnimatePresence initial={false}>{sidebarOpen && <Sidebar key="sidebar" />}</AnimatePresence>
              <Chat />
            </>
          )}
          {view === "split" && <SplitView />}
          {/* One right-hand slot: Studio replaces the session deck, never overlaps it. */}
          <AnimatePresence initial={false} mode="wait">
            {studioOpen ? <Studio key="studio" /> : bentoOpen && view === "chat" ? <BentoDeck key="bento" /> : null}
          </AnimatePresence>
        </main>
      </div>
      <NewProjectDialog />
      <FolderPicker />
      <FilePreview />
      <CommandPalette />
      <Toast />
    </>
  );
}

export function CommandCenter() {
  return (
    <SettingsProvider>
      <SessionProvider>
        <Shell />
      </SessionProvider>
    </SettingsProvider>
  );
}
