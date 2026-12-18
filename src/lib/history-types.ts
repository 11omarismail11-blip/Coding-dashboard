import type { ToolView } from "./agent-events";

/** One past Claude Code conversation, as listed in the sidebar. */
export type SessionSource = "code" | "claude-ai" | "codex" | "gemini";

/** Which CLI continues a conversation from each source (imported Claude.ai chats continue in Claude Code). */
export const SOURCE_AGENT = { code: "claude", "claude-ai": "claude", codex: "codex", gemini: "gemini" } as const;

export interface SessionSummary {
  id: string;
  /** "code": a Claude Code CLI session (resumable). "claude-ai": imported from a Claude.ai data export. */
  source: SessionSource;
  title: string;
  /** First real prompt of the conversation (used when there is no title). */
  preview: string;
  /** Working directory the session ran in. */
  cwd: string | null;
  cwdExists: boolean;
  /** Ran in this dashboard's General Chat home rather than a project folder. */
  isChat: boolean;
  createdAt: number;
  updatedAt: number;
}

export type HistoryPart =
  | { kind: "text"; id: string; text: string }
  | { kind: "tool"; id: string; tool: ToolView; status: "done" | "error" | "denied"; output: string }
  | { kind: "notice"; id: string; level: "error" | "info"; text: string };

export interface HistoryMessage {
  id: string;
  role: "user" | "assistant";
  parts: HistoryPart[];
  createdAt: number;
  model?: string | null;
}

export interface SessionDetail {
  summary: SessionSummary;
  messages: HistoryMessage[];
  /** Older messages were left out because the conversation is very long. */
  truncated: boolean;
}
