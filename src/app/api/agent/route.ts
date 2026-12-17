import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { classifyTool, type AgentEvent, type AgentRequest, type ToolView } from "@/lib/agent-events";
import { chatHome, detectClis, killTree, spawnCli } from "@/lib/server/cli";
import { rejectIfNotLocal } from "@/lib/server/security";

const SESSION_RE = /^[A-Za-z0-9-]{8,80}$/;
const TOOL_NAME_RE = /^[A-Za-z0-9_]{1,40}$/;
const MAX_OUT = 6000;

const CHAT_SYSTEM =
  "You are in General Chat mode inside the Liquid Glass Command Center. There is no project folder: answer questions, write, brainstorm and explain directly in well-formatted Markdown. Do not try to read or modify files unless the user explicitly asks.";

export async function GET(req: Request) {
  const bad = rejectIfNotLocal(req);
  if (bad) return bad;
  const force = new URL(req.url).searchParams.has("refresh");
  return Response.json({ clis: await detectClis(force) });
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function truncate(s: string, n = MAX_OUT) {
  return s.length > n ? `${s.slice(0, n)}\n… (${s.length - n} more characters)` : s;
}

function lines(s: string, cap = 400) {
  const all = s.replace(/\r\n/g, "\n").split("\n");
  return all.length > cap ? [...all.slice(0, cap), `… (${all.length - cap} more lines)`] : all;
}

/** Turn a Claude Code tool_use block into something the UI can show. */
function claudeToolView(name: string, input: Record<string, unknown>): ToolView {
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

function toolResultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((c) => (c && typeof c === "object" && "text" in c ? String((c as { text: unknown }).text) : "")).join("\n");
  return content == null ? "" : JSON.stringify(content);
}

const AUTH_RE = /(not logged in|please run \/login|run \/login|invalid api key|authentication[_ ]error|unauthori[sz]ed|\b401\b|oauth token|login required|not authenticated|credentials? (?:not found|expired|missing)|codex login)/i;
const LIMIT_RE = /(usage limit|rate limit|\b429\b|quota exceeded|overloaded)/i;

/** Turn raw CLI failures into something a non-developer can act on. */
function friendlyError(agent: "claude" | "codex", message: string): string {
  if (AUTH_RE.test(message)) {
    return agent === "claude"
      ? "Claude Code isn't signed in on this computer yet.\nOpen Terminal (Mac) or PowerShell (Windows), type `claude`, press Enter and finish the one-time login. Then come back and send your message again."
      : "Codex isn't signed in on this computer yet.\nOpen Terminal (Mac) or PowerShell (Windows), run `codex login` and finish the one-time login. Then send your message again.";
  }
  if (LIMIT_RE.test(message)) return `The ${agent === "claude" ? "Claude" : "Codex"} service says you've hit a usage or rate limit. Wait a little and try again.\n\nDetails: ${message}`;
  if (/ENOENT|not recognized|command not found/i.test(message)) {
    return agent === "claude" ? "Couldn't start the Claude Code CLI. Install it with: npm install -g @anthropic-ai/claude-code" : "Couldn't start the Codex CLI. Install it with: npm install -g @openai/codex";
  }
  return message;
}

const DENIAL_RE =/(permission|haven't granted|has not been granted|not allowed|denied|requires approval)/i;

type Emit = (e: AgentEvent) => void;

function makeClaudeParser(emit: Emit) {
  let deltaChars = 0;
  let thinking = false;
  let resultSeen = false;
  const setThinking = (v: boolean) => {
    if (thinking !== v) {
      thinking = v;
      emit({ t: "thinking", active: v });
    }
  };
  return {
    get resultSeen() {
      return resultSeen;
    },
    line(obj: Record<string, unknown>) {
      const type = obj.type;
      const nested = obj.parent_tool_use_id != null; // sub-agent traffic: keep the main stream clean
      if (type === "system" && obj.subtype === "init") {
        emit({ t: "init", sessionId: str(obj.session_id) || null, model: str(obj.model) || null, cwd: str(obj.cwd), cli: "claude" });
      } else if (type === "stream_event" && !nested) {
        const ev = (obj.event ?? {}) as Record<string, unknown>;
        if (ev.type === "content_block_start") {
          const block = (ev.content_block ?? {}) as Record<string, unknown>;
          if (block.type === "thinking" || block.type === "redacted_thinking") setThinking(true);
          else setThinking(false);
        } else if (ev.type === "content_block_delta") {
          const d = (ev.delta ?? {}) as Record<string, unknown>;
          if (d.type === "text_delta" && typeof d.text === "string") {
            deltaChars += d.text.length;
            emit({ t: "text", delta: d.text });
          }
        }
      } else if (type === "assistant" && !nested) {
        const msg = (obj.message ?? {}) as { content?: Record<string, unknown>[] };
        for (const block of msg.content ?? []) {
          if (block.type === "text") {
            if (deltaChars === 0 && typeof block.text === "string") emit({ t: "text", delta: block.text });
            deltaChars = 0;
          } else if (block.type === "tool_use") {
            setThinking(false);
            emit({ t: "tool_start", id: str(block.id), tool: claudeToolView(str(block.name), (block.input ?? {}) as Record<string, unknown>) });
          }
        }
      } else if (type === "user" && !nested) {
        const msg = (obj.message ?? {}) as { content?: unknown };
        if (Array.isArray(msg.content)) {
          for (const block of msg.content as Record<string, unknown>[]) {
            if (block.type !== "tool_result") continue;
            const text = toolResultText(block.content);
            const isErr = block.is_error === true;
            emit({ t: "tool_end", id: str(block.tool_use_id), ok: !isErr, output: truncate(text), denied: isErr && DENIAL_RE.test(text) });
          }
        }
      } else if (type === "result") {
        resultSeen = true;
        setThinking(false);
        const denials = Array.isArray(obj.permission_denials) ? (obj.permission_denials as Record<string, unknown>[]) : [];
        if (denials.length) {
          emit({
            t: "denied",
            tools: denials.map((d) => {
              const input = (d.tool_input ?? {}) as Record<string, unknown>;
              return { id: str(d.tool_use_id), name: str(d.tool_name), target: claudeToolView(str(d.tool_name), input).target };
            }),
          });
        }
        const u = (obj.usage ?? {}) as Record<string, number>;
        const tokensIn = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
        emit({
          t: "result",
          sessionId: str(obj.session_id) || null,
          costUsd: typeof obj.total_cost_usd === "number" ? obj.total_cost_usd : null,
          tokensIn,
          tokensOut: u.output_tokens ?? 0,
          durationMs: typeof obj.duration_ms === "number" ? obj.duration_ms : null,
          isError: obj.is_error === true,
        });
        if (obj.is_error === true && typeof obj.result === "string" && obj.result) emit({ t: "error", message: obj.result });
      }
    },
  };
}

/** Parser for `codex exec --json` (thread/turn/item events). */
function makeCodexParser(emit: Emit, cwd: string) {
  let resultSeen = false;
  const started = new Set<string>();
  return {
    get resultSeen() {
      return resultSeen;
    },
    line(obj: Record<string, unknown>) {
      const type = str(obj.type);
      if (type === "thread.started") {
        emit({ t: "init", sessionId: str(obj.thread_id) || null, model: null, cwd, cli: "codex" });
        return;
      }
      if (type === "turn.completed") {
        resultSeen = true;
        const u = (obj.usage ?? {}) as Record<string, number>;
        emit({ t: "result", sessionId: null, costUsd: null, tokensIn: (u.input_tokens ?? 0) + (u.cached_input_tokens ?? 0), tokensOut: u.output_tokens ?? 0, durationMs: null, isError: false });
        return;
      }
      if (type === "turn.failed" || type === "error") {
        const err = (obj.error ?? {}) as Record<string, unknown>;
        emit({ t: "error", message: str(err.message) || str(obj.message) || "Codex reported an error" });
        return;
      }
      if (!type.startsWith("item.")) return;
      const item = (obj.item ?? {}) as Record<string, unknown>;
      const id = str(item.id) || Math.random().toString(36).slice(2);
      const itype = str(item.type);
      const done = type === "item.completed";
      if (itype === "agent_message" && done) emit({ t: "text", delta: `${str(item.text)}\n\n` });
      else if (itype === "reasoning") emit({ t: "thinking", active: !done });
      else if (itype === "command_execution") {
        if (!started.has(id)) {
          started.add(id);
          emit({ t: "tool_start", id, tool: { kind: "bash", label: "Shell", target: str(item.command) } });
        }
        if (done) emit({ t: "tool_end", id, ok: item.exit_code === 0 || item.status === "completed", output: truncate(str(item.aggregated_output)) });
      } else if (itype === "file_change" && done) {
        const changes = Array.isArray(item.changes) ? (item.changes as Record<string, unknown>[]) : [];
        changes.forEach((c, i) => {
          const cid = `${id}-${i}`;
          const kind = str(c.kind) === "add" ? "write" : "edit";
          emit({ t: "tool_start", id: cid, tool: { kind, label: kind === "write" ? "Create" : "Edit", target: str(c.path) } });
          emit({ t: "tool_end", id: cid, ok: item.status !== "failed", output: `${str(c.kind)} ${str(c.path)}` });
        });
      } else if ((itype === "web_search" || itype === "mcp_tool_call") && !started.has(id)) {
        started.add(id);
        emit({ t: "tool_start", id, tool: { kind: "web", label: itype === "web_search" ? "WebSearch" : str(item.tool) || "MCP", target: str(item.query) || str(item.server) } });
        if (done) emit({ t: "tool_end", id, ok: true, output: "" });
      } else if (itype === "error") {
        emit({ t: "error", message: str(item.message) });
      }
    },
  };
}

function buildPrompt(body: AgentRequest) {
  let prompt = body.prompt;
  if (body.attachments.length) {
    prompt += `\n\nAttached files (read them as needed):\n${body.attachments.map((a) => `- ${a}`).join("\n")}`;
  }
  return prompt;
}

export async function POST(req: Request) {
  const bad = rejectIfNotLocal(req);
  if (bad) return bad;

  let body: AgentRequest;
  try {
    body = (await req.json()) as AgentRequest;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (body.agent !== "claude" && body.agent !== "codex") return Response.json({ error: "Unknown agent" }, { status: 400 });
  if (typeof body.prompt !== "string" || !body.prompt.trim()) return Response.json({ error: "Empty prompt" }, { status: 400 });
  body.attachments = Array.isArray(body.attachments) ? body.attachments.filter((a) => typeof a === "string" && path.isAbsolute(a)).slice(0, 20) : [];
  const mode = body.mode === "plan" || body.mode === "auto" ? body.mode : "default";
  const sessionId = typeof body.sessionId === "string" && SESSION_RE.test(body.sessionId) ? body.sessionId : null;
  const allowTools = Array.isArray(body.allowTools) ? body.allowTools.filter((t) => typeof t === "string" && TOOL_NAME_RE.test(t)).slice(0, 10) : [];

  let cwd: string;
  if (body.workspace === "chat") cwd = chatHome();
  else {
    if (!body.cwd || !path.isAbsolute(body.cwd)) return Response.json({ error: "Pick a project folder first" }, { status: 400 });
    cwd = path.resolve(body.cwd);
    try {
      if (!existsSync(cwd) || !statSync(cwd).isDirectory()) return Response.json({ error: `Folder not found: ${cwd}` }, { status: 400 });
    } catch {
      return Response.json({ error: `Cannot access ${cwd}` }, { status: 400 });
    }
  }

  const clis = await detectClis();
  const info = clis[body.agent];
  if (!info.installed || !info.path) {
    const hint = body.agent === "codex" ? "npm install -g @openai/codex" : "npm install -g @anthropic-ai/claude-code";
    return Response.json({ error: `${body.agent} CLI is not installed or not on PATH. Install it with: ${hint}` }, { status: 424 });
  }

  let args: string[];
  if (body.agent === "claude") {
    const pm = body.workspace === "chat" ? "default" : mode === "plan" ? "plan" : mode === "auto" ? "acceptEdits" : "default";
    args = ["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--permission-mode", pm];
    if (body.workspace === "chat") args.push("--append-system-prompt", CHAT_SYSTEM);
    if (sessionId) args.push("--resume", sessionId);
    const allowed = new Set(allowTools);
    // General chat can look things up on the web, like the Claude web app.
    if (body.workspace === "chat") ["WebSearch", "WebFetch"].forEach((t) => allowed.add(t));
    // Auto-Accept is the "just build it" mode: edits (acceptEdits) plus shell commands and web access.
    if (body.workspace === "project" && mode === "auto") ["Bash", "PowerShell", "WebSearch", "WebFetch"].forEach((t) => allowed.add(t));
    if (allowed.size) args.push("--allowedTools", ...allowed);
  } else {
    args = ["exec", "--json", "--skip-git-repo-check", "-C", cwd];
    if (mode === "auto" && body.workspace === "project") args.push("--full-auto");
    else args.push("--sandbox", "read-only");
    if (sessionId) args.push("resume", sessionId);
    args.push("-");
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const emit: Emit = (raw) => {
        if (closed) return;
        const e: AgentEvent = raw.t === "error" ? { t: "error", message: friendlyError(body.agent, raw.message) } : raw;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`));
        } catch {
          closed = true;
        }
      };
      const finish = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };

      const child = spawnCli(info.path!, args, cwd);
      const parser = body.agent === "claude" ? makeClaudeParser(emit) : makeCodexParser(emit, cwd);
      const stderrTail: string[] = [];
      let buf = "";

      req.signal.addEventListener("abort", () => {
        killTree(child);
        finish();
      });

      child.stdout?.setEncoding("utf8");
      child.stdout?.on("data", (chunk: string) => {
        buf += chunk;
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          try {
            parser.line(JSON.parse(line) as Record<string, unknown>);
          } catch {
            emit({ t: "stderr", line: line.slice(0, 500) });
          }
        }
      });
      child.stderr?.setEncoding("utf8");
      child.stderr?.on("data", (chunk: string) => {
        for (const l of chunk.split(/\r?\n/)) {
          if (!l.trim()) continue;
          stderrTail.push(l);
          if (stderrTail.length > 30) stderrTail.shift();
          emit({ t: "stderr", line: l.slice(0, 500) });
        }
      });
      child.on("error", (err) => {
        emit({ t: "error", message: `Failed to start ${body.agent}: ${err.message}` });
        finish();
      });
      child.on("close", (code) => {
        if (!parser.resultSeen && code !== 0 && !req.signal.aborted) {
          emit({ t: "error", message: stderrTail.slice(-6).join("\n") || `${body.agent} exited with code ${code}` });
        }
        emit({ t: "done", code });
        finish();
      });

      child.stdin?.on("error", () => {});
      child.stdin?.end(buildPrompt(body), "utf8");
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}
