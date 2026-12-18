import type { AgentEvent } from "./agent-events";
import type { Message, Part } from "./session";

let seq = 0;
export const uid = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;

export interface TurnHooks {
  onSession?: (id: string) => void;
  onToolCall?: () => void;
  onFileEdited?: (path: string) => void;
  onResult?: (e: Extract<AgentEvent, { t: "result" }>) => void;
}

/**
 * Applies streamed agent events to the assistant message being built.
 * Mutates `cur` (the caller snapshots it for React on its own schedule).
 */
export function createTurn(cur: Message, hooks: TurnHooks = {}) {
  const endThinking = () => {
    cur.parts = cur.parts.map((p) => (p.kind === "think" && p.active ? { ...p, active: false, ms: Date.now() - p.startedAt } : p));
  };

  const handle = (e: AgentEvent) => {
    switch (e.t) {
      case "init":
        if (e.sessionId) hooks.onSession?.(e.sessionId);
        cur.model = e.model;
        break;
      case "text": {
        endThinking();
        const last = cur.parts[cur.parts.length - 1];
        if (last && last.kind === "text") cur.parts[cur.parts.length - 1] = { ...last, text: last.text + e.delta };
        else cur.parts.push({ kind: "text", id: uid(), text: e.delta });
        break;
      }
      case "thinking":
        if (e.active) {
          if (!cur.parts.some((p) => p.kind === "think" && p.active)) cur.parts.push({ kind: "think", id: uid(), active: true, startedAt: Date.now(), ms: 0 });
        } else endThinking();
        break;
      case "tool_start":
        endThinking();
        cur.parts.push({ kind: "tool", id: e.id || uid(), tool: e.tool, status: "running", output: "" });
        hooks.onToolCall?.();
        break;
      case "tool_end": {
        const i = cur.parts.findIndex((p) => p.kind === "tool" && p.id === e.id);
        if (i >= 0) {
          const p = cur.parts[i] as Extract<Part, { kind: "tool" }>;
          cur.parts[i] = { ...p, status: e.denied ? "denied" : e.ok ? "done" : "error", output: e.output };
          if (e.ok && (p.tool.kind === "edit" || p.tool.kind === "write") && p.tool.target) hooks.onFileEdited?.(p.tool.target);
        }
        break;
      }
      case "denied": {
        cur.denied = e.tools;
        const ids = new Set(e.tools.map((d) => d.id));
        cur.parts = cur.parts.map((p) => (p.kind === "tool" && ids.has(p.id) ? { ...p, status: "denied" } : p));
        break;
      }
      case "result":
        if (e.sessionId) hooks.onSession?.(e.sessionId);
        cur.costUsd = e.costUsd;
        cur.durationMs = e.durationMs;
        hooks.onResult?.(e);
        break;
      case "error":
        endThinking();
        cur.parts.push({ kind: "notice", id: uid(), level: "error", text: e.message });
        break;
      case "status":
        cur.parts.push({ kind: "notice", id: uid(), level: "info", text: e.text });
        break;
      case "stderr":
      case "done":
        break;
    }
  };

  /** Close the turn: stop spinners, mark leftovers, record why it ended. */
  const finish = (aborted: boolean, error?: string) => {
    if (error && !aborted) cur.parts.push({ kind: "notice", id: uid(), level: "error", text: error });
    if (aborted) cur.parts.push({ kind: "notice", id: uid(), level: "info", text: "Stopped." });
    endThinking();
    cur.parts = cur.parts.map((p) => (p.kind === "tool" && p.status === "running" ? { ...p, status: aborted ? "error" : "done" } : p));
    cur.streaming = false;
  };

  return { handle, finish };
}
