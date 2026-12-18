// Normalised NDJSON events streamed from /api/agent to the UI (shared by server and client).

export type ToolKind = "read" | "edit" | "write" | "bash" | "search" | "web" | "task" | "other";

export interface ToolView {
  kind: ToolKind;
  label: string; // tool name as the CLI reports it
  target: string; // file path, command or pattern
  diff?: { removed: string[]; added: string[] };
}

export type AgentEvent =
  | { t: "init"; sessionId: string | null; model: string | null; cwd: string; cli: string }
  | { t: "text"; delta: string }
  | { t: "thinking"; active: boolean }
  | { t: "tool_start"; id: string; tool: ToolView }
  | { t: "tool_end"; id: string; ok: boolean; output: string; denied?: boolean }
  | { t: "denied"; tools: { id: string; name: string; target: string }[] }
  | { t: "result"; sessionId: string | null; costUsd: number | null; tokensIn: number; tokensOut: number; durationMs: number | null; isError: boolean }
  | { t: "stderr"; line: string }
  | { t: "status"; text: string } // a short note for the user (e.g. "switched to a backup model")
  | { t: "error"; message: string }
  | { t: "done"; code: number | null };

export type PermissionMode = "default" | "plan" | "auto";
export type Workspace = "chat" | "project";

export interface AgentRequest {
  agent: "claude" | "codex" | "gemini";
  prompt: string;
  workspace: Workspace;
  cwd: string | null; // project folder (ignored in chat mode)
  mode: PermissionMode;
  sessionId: string | null; // resume a previous CLI session
  attachments: string[]; // absolute file paths to mention
  allowTools?: string[]; // tool names the user approved after a denial
}

export function classifyTool(name: string): ToolKind {
  const n = name.toLowerCase();
  if (n === "read" || n === "notebookread" || n === "ls") return "read";
  if (n === "edit" || n === "multiedit" || n === "notebookedit") return "edit";
  if (n === "write") return "write";
  if (n === "bash" || n === "powershell" || n === "shell" || n.includes("command")) return "bash";
  if (n === "grep" || n === "glob" || n.includes("search") && !n.startsWith("web")) return "search";
  if (n.startsWith("web")) return "web";
  if (n === "task" || n === "agent") return "task";
  return "other";
}
