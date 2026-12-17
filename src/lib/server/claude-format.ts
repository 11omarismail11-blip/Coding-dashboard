import "server-only";
import { classifyTool, type ToolView } from "@/lib/agent-events";

/** Formatting shared by the live agent stream and the session-history loader. */
export const MAX_OUT = 6000;

export function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

export function truncate(s: string, n = MAX_OUT) {
  return s.length > n ? `${s.slice(0, n)}\n… (${s.length - n} more characters)` : s;
}

export function lines(s: string, cap = 400) {
  const all = s.replace(/\r\n/g, "\n").split("\n");
  return all.length > cap ? [...all.slice(0, cap), `… (${all.length - cap} more lines)`] : all;
}

/** Turn a Claude Code tool_use block into something the UI can show. */
export function claudeToolView(name: string, input: Record<string, unknown>): ToolView {
  const kind = classifyTool(name);
  const file = str(input.file_path) || str(input.notebook_path) || str(input.path);
  let target = file;
  if (kind === "bash") target = str(input.command);
  else if (kind === "search") target = [str(input.pattern), str(input.path) || str(input.glob)].filter(Boolean).join("  in  ");
  else if (kind === "web") target = str(input.url) || str(input.query);
  else if (kind === "task") target = str(input.description) || str(input.prompt).slice(0, 80);
  else if (!target) target = truncate(JSON.stringify(input), 140);

  const view: ToolView = { kind, label: name, target };
  if (name === "Edit") view.diff = { removed: lines(str(input.old_string)), added: lines(str(input.new_string)) };
  else if (name === "MultiEdit" && Array.isArray(input.edits)) {
    const edits = input.edits as { old_string?: string; new_string?: string }[];
    view.diff = { removed: edits.flatMap((e) => lines(e.old_string ?? "", 60)), added: edits.flatMap((e) => lines(e.new_string ?? "", 60)) };
  } else if (name === "Write") view.diff = { removed: [], added: lines(str(input.content), 200) };
  return view;
}

export function toolResultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((c) => (c && typeof c === "object" && "text" in c ? String((c as { text: unknown }).text) : "")).join("\n");
  return content == null ? "" : JSON.stringify(content);
}
