import { existsSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { killTree, spawnShell } from "@/lib/server/cli";
import { rejectIfNotLocal } from "@/lib/server/security";

/**
 * POST /api/terminal { command, cwd } → NDJSON stream:
 *   { t: "out" | "err", data }  …  { t: "cwd", path }  { t: "exit", code }
 * Runs one command in PowerShell (Windows) or the login shell (macOS/Linux). The command is written to the
 * shell's stdin, never placed on a command line. Same local-only guard as every other route.
 */
const MARK = "__LGCC_CWD__=";
const MAX_MS = 15 * 60_000;

export async function POST(req: Request) {
  const bad = rejectIfNotLocal(req);
  if (bad) return bad;
  let body: { command?: unknown; cwd?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const command = typeof body.command === "string" ? body.command : "";
  if (!command.trim() || command.length > 20_000) return Response.json({ error: "Empty or too long command" }, { status: 400 });
  let cwd = typeof body.cwd === "string" && path.isAbsolute(body.cwd) ? path.resolve(body.cwd) : os.homedir();
  try {
    if (!existsSync(cwd) || !statSync(cwd).isDirectory()) cwd = os.homedir();
  } catch {
    cwd = os.homedir();
  }

  const isWin = process.platform === "win32";
  // After the command, print the final working directory so `cd` carries over to the next command.
  const script = isWin
    ? `$ProgressPreference = 'SilentlyContinue'\n[Console]::OutputEncoding = [Text.Encoding]::UTF8\n${command}\n"\`n${MARK}$((Get-Location).ProviderPath)"\n`
    : `${command}\nprintf '\\n${MARK}%s\\n' "$PWD"\n`;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (o: object) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(o)}\n`));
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
          /* closed */
        }
      };
      const child = spawnShell(cwd);
      const timer = setTimeout(() => {
        send({ t: "err", data: "\n[stopped: the command ran longer than 15 minutes]\n" });
        killTree(child);
      }, MAX_MS);
      req.signal.addEventListener("abort", () => {
        killTree(child);
        finish();
      });
      let pending = "";
      child.stdout?.setEncoding("utf8");
      child.stdout?.on("data", (chunk: string) => {
        pending += chunk;
        const i = pending.lastIndexOf("\n");
        if (i < 0) return;
        const ready = pending.slice(0, i + 1);
        pending = pending.slice(i + 1);
        const lines = ready.split("\n");
        const keep = lines.filter((l) => {
          const at = l.indexOf(MARK);
          if (at < 0) return true;
          send({ t: "cwd", path: l.slice(at + MARK.length).trim() });
          return false;
        });
        const text = keep.join("\n");
        if (text) send({ t: "out", data: text });
      });
      child.stderr?.setEncoding("utf8");
      child.stderr?.on("data", (chunk: string) => send({ t: "err", data: chunk }));
      child.on("error", (err) => {
        send({ t: "err", data: `Couldn't start the shell: ${err.message}\n` });
        finish();
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (pending && !pending.includes(MARK)) send({ t: "out", data: pending });
        else if (pending) send({ t: "cwd", path: pending.slice(pending.indexOf(MARK) + MARK.length).trim() });
        send({ t: "exit", code });
        finish();
      });
      child.stdin?.on("error", () => {});
      child.stdin?.end(script, "utf8");
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
