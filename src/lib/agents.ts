import type { PermissionMode, Workspace } from "./agent-events";

export type AgentId = "claude" | "codex" | "gemini";
export const AGENT_IDS: AgentId[] = ["claude", "codex", "gemini"];
export const isAgentId = (v: unknown): v is AgentId => v === "claude" || v === "codex" || v === "gemini";
export type Mode = PermissionMode;

export interface AgentDef {
  id: AgentId;
  name: string;
  cli: string;
  color: string;
  installHint: string;
}

export const AGENTS: AgentDef[] = [
  { id: "claude", name: "Claude Code", cli: "claude", color: "#d97757", installHint: "npm install -g @anthropic-ai/claude-code" },
  { id: "codex", name: "Codex CLI", cli: "codex", color: "#10b981", installHint: "npm install -g @openai/codex" },
  { id: "gemini", name: "Gemini CLI", cli: "gemini", color: "#4f8df7", installHint: "npm install -g @google/gemini-cli" },
];

export const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "default", label: "Default", hint: "Edits and commands need your approval" },
  { id: "plan", label: "Plan", hint: "Research and propose a plan, no edits" },
  { id: "auto", label: "Auto-Accept", hint: "Build freely: file edits and shell commands run without asking" },
];

export const WORKSPACES: { id: Workspace; label: string; hint: string }[] = [
  { id: "chat", label: "Chat", hint: "General chat: no folder, everyday questions and writing" },
  { id: "project", label: "Project", hint: "Work inside a real folder on this PC" },
];

export interface WorkflowCard {
  id: string;
  title: string;
  prompt: string;
  icon: "bug" | "test" | "sparkles" | "shield" | "book" | "gauge" | "pen" | "lightbulb";
  hue: number;
  workspace: Workspace;
}

export const WORKFLOWS: WorkflowCard[] = [
  { id: "explain", title: "Explain project", prompt: "Give me a concise tour of this project: what it does, the stack, and how the main pieces fit together.", icon: "book", hue: 200, workspace: "project" },
  { id: "review", title: "Review changes", prompt: "Review my uncommitted changes (git diff) and flag any bugs or risky edits.", icon: "shield", hue: 260, workspace: "project" },
  { id: "tests", title: "Write tests", prompt: "Find the most important untested module in this project and write tests for it.", icon: "test", hue: 160, workspace: "project" },
  { id: "fix", title: "Fix the build", prompt: "Run the build, find what fails and fix it.", icon: "bug", hue: 12, workspace: "project" },
  { id: "refactor", title: "Refactor hotspot", prompt: "Find the messiest file in this project and propose a focused refactor.", icon: "sparkles", hue: 300, workspace: "project" },
  { id: "perf", title: "Perf audit", prompt: "Audit this project for performance problems and list quick wins.", icon: "gauge", hue: 40, workspace: "project" },
  { id: "brainstorm", title: "Brainstorm", prompt: "Brainstorm 10 creative side-project ideas for a developer who loves design and AI.", icon: "lightbulb", hue: 48, workspace: "chat" },
  { id: "write", title: "Write an email", prompt: "Help me write a short, friendly email asking my team to review a design proposal by Friday.", icon: "pen", hue: 330, workspace: "chat" },
  { id: "concept", title: "Explain a concept", prompt: "Explain how WebGL fragment shaders work, with a tiny GLSL example.", icon: "book", hue: 200, workspace: "chat" },
  { id: "plan", title: "Plan my week", prompt: "Help me plan a productive week balancing deep work, meetings and exercise. Ask me what you need.", icon: "gauge", hue: 150, workspace: "chat" },
];
