import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { classifyTool, type AgentEvent, type AgentRequest } from "@/lib/agent-events";
import { geminiSessionCwd } from "@/lib/server/agent-history";
import { claudeToolView, str, toolResultText, truncate } from "@/lib/server/claude-format";
import { chatHome, detectClis, killTree, spawnCli } from "@/lib/server/cli";
import { rejectIfNotLocal } from "@/lib/server/security";

const SESSION_RE = /^[A-Za-z0-9-]{8,80}$/;
const TOOL_NAME_RE = /^[A-Za-z0-9_]{1,40}$/;

const CHAT_SYSTEM =
  "You are in General Chat mode inside the Liquid Glass Command Center. There is no project folder: answer questions, write, brainstorm and explain directly in well-formatted Markdown. Do not try to read or modify files unless the user explicitly asks.";

export async function GET(req: Request) {
  const bad = rejectIfNotLocal(req);
  if (bad) return bad;
  const force = new URL(req.url).searchParams.has("refresh");
  return Response.json({ clis: await detectClis(force) });
}


const AUTH_RE = /(not logged in|please run \/login|run \/login|invalid api key|authentication[_ ]error|unauthori[sz]ed|\b401\b|oauth token|login required|not authenticated|credentials? (?:not found|expired|missing)|codex login)/i;
const LIMIT_RE = /(usage limit|rate limit|\b429\b|quota exceeded|overloaded)/i;
/** Google's "this model is busy" replies; we switch Gemini to a backup model instead of waiting. */
const BUSY_RE = /(status 503|\b503\b.*(unavailable|demand)|high demand|RESOURCE_EXHAUSTED|status 429)/i;
const GEMINI_BACKUP_MODEL = "gemini-3-flash-preview";

type AgentName = AgentRequest["agent"];
const LABEL: Record<AgentName, string> = { claude: "Claude Code", codex: "Codex", gemini: "Gemini CLI" };
const LOGIN: Record<AgentName, string> = { claude: "type `claude`, press Enter and finish the one-time login", codex: "run `codex login` and finish the one-time login", gemini: "type `gemini`, press Enter and sign in (or set GEMINI_API_KEY)" };
const INSTALL: Record<AgentName, string> = { claude: "npm install -g @anthropic-ai/claude-code", codex: "npm install -g @openai/codex", gemini: "npm install -g @google/gemini-cli" };

/** Turn raw CLI failures into something a non-developer can act on. */
function friendlyError(agent: AgentName, message: string): string {
  if (AUTH_RE.test(message) || (agent === "gemini" && /GEMINI_API_KEY|auth method|sign in with google/i.test(message))) {
    return `${LABEL[agent]} isn't signed in on this computer yet.\nOpen Terminal (Mac) or PowerShell (Windows), ${LOGIN[agent]}. Then come back and send your message again.`;
  }
  if (BUSY_RE.test(message)) return `${LABEL[agent]}'s servers are very busy right now. Wait a minute and send your message again.`;
  if (LIMIT_RE.test(message)) return `${LABEL[agent]} says you've hit a usage or rate limit. Wait a little and try again.\n\nDetails: ${message}`;
  if (/ENOENT|not recognized|command not found/i.test(message)) return `Couldn't start ${LABEL[agent]}. Install it with: ${INSTALL[agent]}`;
  return message;
}

/** Gemini's reply when `--resume` names a chat it can't find in the current folder. */
const NO_SESSION_RE = /no previous session|session[^\n]{0,40}(?:not found|does not exist|could not be found)|invalid session|could not find (?:a |the )?session/i;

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

/** Parser for `gemini --output-format stream-json` (init / message / tool_use / tool_result / error / result). */
function makeGeminiParser(emit: Emit, cwd: string) {
  let resultSeen = false;
  let sessionId: string | null = null;
  const t0 = Date.now();
  return {
    get resultSeen() {
      return resultSeen;
    },
    line(obj: Record<string, unknown>) {
      switch (str(obj.type)) {
        case "init":
          sessionId = str(obj.session_id) || null;
          emit({ t: "init", sessionId, model: str(obj.model) || null, cwd, cli: "gemini" });
          break;
        case "message":
          if (obj.role === "assistant" && typeof obj.content === "string" && obj.content) emit({ t: "text", delta: obj.content });
          break;
        case "tool_use": {
          const name = str(obj.tool_name) || "tool";
          const params = (obj.parameters ?? {}) as Record<string, unknown>;
          const target = str(params.file_path) || str(params.absolute_path) || str(params.path) || str(params.command) || str(params.pattern) || str(params.query) || str(params.url) || str(params.dir_path);
          emit({ t: "tool_start", id: str(obj.tool_id), tool: { kind: classifyTool(name.replace(/_file$|_many_files$/, "").replace(/^run_shell_command$/, "shell").replace(/^replace$/, "edit").replace(/^read$/, "read").replace(/^google_web_search$|^web_fetch$/, "web")), label: name, target } });
          break;
        }
        case "tool_result": {
          const err = (obj.error ?? null) as { message?: string } | null;
          const ok = obj.status === "success";
          const out = str(obj.output) || err?.message || "";
          emit({ t: "tool_end", id: str(obj.tool_id), ok, output: truncate(out), denied: !ok && DENIAL_RE.test(out) });
          break;
        }
        case "error":
          if (obj.severity === "error") emit({ t: "error", message: str(obj.message) || "Gemini reported an error" });
          else emit({ t: "stderr", line: str(obj.message) });
          break;
        case "result": {
          resultSeen = true;
          const st = (obj.stats ?? {}) as Record<string, number>;
          const isError = obj.status === "error";
          emit({ t: "result", sessionId, costUsd: null, tokensIn: st.input_tokens ?? 0, tokensOut: st.output_tokens ?? 0, durationMs: typeof st.duration_ms === "number" ? st.duration_ms : Date.now() - t0, isError });
          const err = (obj.error ?? null) as { message?: string } | null;
          if (isError && err?.message) emit({ t: "error", message: err.message });
          break;
        }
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
  if (body.agent !== "claude" && body.agent !== "codex" && body.agent !== "gemini") return Response.json({ error: "Unknown agent" }, { status: 400 });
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
    return Response.json({ error: `${LABEL[body.agent]} is not installed or not on PATH. Install it with: ${INSTALL[body.agent]}` }, { status: 424 });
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
  } else if (body.agent === "gemini") {
    // Headless because stdin is not a TTY; the prompt arrives on stdin (never on the command line).
    const approval = body.workspace === "chat" ? "default" : mode === "plan" ? "plan" : mode === "auto" ? "yolo" : "default";
    args = ["--output-format", "stream-json", "--approval-mode", approval, "--skip-trust"];
    if (sessionId) {
      args.push("--resume", sessionId);
      // Gemini keeps chats per folder: continue in the folder this chat was started in.
      const home = await geminiSessionCwd(sessionId).catch(() => null);
      if (home) cwd = home;
    }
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

      let child: ReturnType<typeof spawnCli> | null = null;
      req.signal.addEventListener("abort", () => {
        if (child) killTree(child);
        finish();
      });

      /**
       * Runs the CLI once. When resuming a Gemini chat, events are held back until Gemini shows it found
       * the chat; if it says "No previous session found" instead, we quietly start a fresh chat.
       */
      const launch = (argv: string[], canRetry: boolean) => {
        let holding = canRetry;
        let noSession = false;
        let visible = false; // has the user seen any answer text or tool use from this run?
        let switching = false; // Gemini's model is busy: we stopped this run to retry on the backup model
        const held: AgentEvent[] = [];
        const out: Emit = (e) => {
          if (switching) return;
          const text = e.t === "error" ? e.message : e.t === "stderr" ? e.line : "";
          if (body.agent === "gemini" && text && BUSY_RE.test(text) && !visible && !argv.includes("-m")) {
            switching = true;
            killTree(proc);
            return;
          }
          if (e.t === "text" || e.t === "tool_start") visible = true;
          if (!holding) return emit(e);
          if (text && NO_SESSION_RE.test(text)) noSession = true;
          held.push(e);
          // Any real output means the chat was found: stop holding and pass everything through.
          if (e.t === "text" || e.t === "tool_start" || e.t === "thinking") {
            holding = false;
            held.splice(0).forEach(emit);
          }
        };
        const flush = () => {
          holding = false;
          held.splice(0).forEach(emit);
        };

        const proc = spawnCli(info.path!, argv, cwd);
        child = proc;
        const parser = body.agent === "claude" ? makeClaudeParser(out) : body.agent === "gemini" ? makeGeminiParser(out, cwd) : makeCodexParser(out, cwd);
        const stderrTail: string[] = [];
        let buf = "";

        proc.stdout?.setEncoding("utf8");
        proc.stdout?.on("data", (chunk: string) => {
          buf += chunk;
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            try {
              parser.line(JSON.parse(line) as Record<string, unknown>);
            } catch {
              out({ t: "stderr", line: line.slice(0, 500) });
            }
          }
        });
        proc.stderr?.setEncoding("utf8");
        proc.stderr?.on("data", (chunk: string) => {
          for (const l of chunk.split(/\r?\n/)) {
            if (!l.trim()) continue;
            stderrTail.push(l);
            if (stderrTail.length > 30) stderrTail.shift();
            out({ t: "stderr", line: l.slice(0, 500) });
          }
        });
        proc.on("error", (err) => {
          flush();
          emit({ t: "error", message: `Failed to start ${body.agent}: ${err.message}` });
          finish();
        });
        proc.on("close", (code) => {
          if (req.signal.aborted) return finish();
          if (switching) {
            emit({ t: "status", text: "Gemini's main model is busy right now, so this answer uses a backup model." });
            launch(["-m", GEMINI_BACKUP_MODEL, ...argv], canRetry);
            return;
          }
          if (holding && noSession) {
            // The chat isn't saved where Gemini looks: start a new one with the same message.
            emit({ t: "status", text: "Couldn't find the earlier Gemini chat on this computer, so this is a new chat." });
            const i = argv.indexOf("--resume");
            launch(i >= 0 ? [...argv.slice(0, i), ...argv.slice(i + 2)] : argv, false);
            return;
          }
          flush();
          if (!parser.resultSeen && code !== 0) {
            const tail = stderrTail.filter((l) => !/^\s+at\s/.test(l) && !/true color|ripgrep/i.test(l)).slice(-4).join("\n");
            emit({ t: "error", message: tail || `${body.agent} exited with code ${code}` });
          }
          emit({ t: "done", code });
          finish();
        });

        proc.stdin?.on("error", () => {});
        proc.stdin?.end(buildPrompt(body), "utf8");
      };

      launch(args, body.agent === "gemini" && !!sessionId);
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}
