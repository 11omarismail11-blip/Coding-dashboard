import "server-only";
import { spawn, execFile, execFileSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export type CliId = "claude" | "codex" | "gemini";

export interface CliInfo {
  id: CliId;
  installed: boolean;
  path: string | null;
  version: string | null;
}

const IS_WIN = process.platform === "win32";

/** Resolve an executable the same way a shell would: PATH × PATHEXT, plus common install dirs. */
export function findExecutable(name: string): string | null {
  const exts = IS_WIN ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean) : [""];
  const dirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  const home = os.homedir();
  // Locations the installers use that may not be on the server's PATH.
  dirs.push(path.join(home, ".local", "bin"), path.join(home, ".claude", "local"));
  if (IS_WIN && process.env.APPDATA) dirs.push(path.join(process.env.APPDATA, "npm"));
  if (!IS_WIN) dirs.push("/opt/homebrew/bin", "/usr/local/bin", path.join(home, ".npm-global", "bin"), path.join(home, ".bun", "bin"), path.join(home, ".volta", "bin"));
  for (const dir of dirs) {
    for (const ext of exts) {
      for (const variant of IS_WIN ? [ext.toLowerCase(), ext.toUpperCase()] : [""]) {
        const candidate = path.join(dir, name + variant);
        try {
          if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
        } catch {
          /* unreadable dir */
        }
      }
    }
  }
  return null;
}

const needsShell = (exe: string) => IS_WIN && /\.(cmd|bat)$/i.test(exe);

/** Environment for child agents: strip variables that make a CLI think it is nested inside another session. */
export function childEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (k === "CLAUDECODE" || k.startsWith("CLAUDE_CODE_") || k === "CODEX_SANDBOX" || k === "CODEX_THREAD_ID") delete env[k];
  }
  env.FORCE_COLOR = "0";
  env.NO_COLOR = "1";
  return env;
}

let cache: { at: number; data: Record<CliId, CliInfo> } | null = null;

function versionOf(exe: string): Promise<string | null> {
  return new Promise((resolve) => {
    const cmd = needsShell(exe) ? "cmd.exe" : exe;
    const args = needsShell(exe) ? ["/d", "/s", "/c", `"${exe}" --version`] : ["--version"];
    execFile(cmd, args, { timeout: 8000, env: childEnv(), windowsHide: true, windowsVerbatimArguments: needsShell(exe) }, (err, stdout) => {
      if (err) return resolve(null);
      resolve(stdout.toString().trim().split(/\r?\n/)[0] || null);
    });
  });
}

export async function detectClis(force = false): Promise<Record<CliId, CliInfo>> {
  if (!force && cache && Date.now() - cache.at < 60_000) return cache.data;
  const ids: CliId[] = ["claude", "codex", "gemini"];
  const entries = await Promise.all(
    ids.map(async (id) => {
      const p = findExecutable(id);
      const version = p ? await versionOf(p) : null;
      return [id, { id, installed: !!p, path: p, version }] as const;
    }),
  );
  const data = Object.fromEntries(entries) as Record<CliId, CliInfo>;
  cache = { at: Date.now(), data };
  return data;
}

/** A scratch home for General Chat mode so the agent has no project files in reach. */
export function chatHome(): string {
  const dir = path.join(os.homedir(), ".liquid-glass-command-center", "chat-home");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Spawn a CLI with fixed, non-user-controlled argv; the prompt itself always goes through stdin. */
/** Every agent process we started, so stopping the app never leaves orphans behind. */
const liveChildren = new Set<ChildProcess>();

function track(child: ChildProcess): ChildProcess {
  liveChildren.add(child);
  child.once("exit", () => liveChildren.delete(child));
  return child;
}

/** Synchronously kill every running agent (used right before the server exits). */
export function killAllChildren() {
  for (const child of liveChildren) {
    if (child.exitCode !== null || !child.pid) continue;
    try {
      if (IS_WIN) execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
      else process.kill(-child.pid, "SIGTERM");
    } catch {
      /* already gone */
    }
  }
  liveChildren.clear();
}

/** A tracked shell process for the in-app terminal (stopped with the app, like agents). */
export function spawnShell(cwd: string): ChildProcess {
  if (IS_WIN) {
    // "-Command -" reads the script from stdin, so user text is never parsed as process arguments.
    return track(spawn("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", "-"], { cwd, env: childEnv(), windowsHide: true, stdio: ["pipe", "pipe", "pipe"] }));
  }
  const shell = process.env.SHELL && path.isAbsolute(process.env.SHELL) ? process.env.SHELL : "/bin/bash";
  return track(spawn(shell, ["-s"], { cwd, env: childEnv(), detached: true, stdio: ["pipe", "pipe", "pipe"] }));
}

export function spawnCli(exe: string, args: string[], cwd: string): ChildProcess {
  return track(spawnRaw(exe, args, cwd));
}

function spawnRaw(exe: string, args: string[], cwd: string): ChildProcess {
  if (needsShell(exe)) {
    // .cmd shims need cmd.exe. Args are flags/ids we construct (validated), never prompt text.
    const line = [`"${exe}"`, ...args.map((a) => (/^[\w.:=@/\\-]+$/.test(a) ? a : `"${a.replace(/"/g, '""')}"`))].join(" ");
    return spawn("cmd.exe", ["/d", "/s", "/c", line], { cwd, env: childEnv(), windowsHide: true, windowsVerbatimArguments: true, stdio: ["pipe", "pipe", "pipe"] });
  }
  // On macOS/Linux run in its own process group so Stop can kill the agent's whole tree.
  return spawn(exe, args, { cwd, env: childEnv(), windowsHide: true, detached: !IS_WIN, stdio: ["pipe", "pipe", "pipe"] });
}

/** Kill a child and everything it started (agents spawn shells, test runners, …). */
export function killTree(child: ChildProcess) {
  if (child.exitCode !== null || child.killed || !child.pid) return;
  if (IS_WIN) {
    execFile("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }, () => {});
  } else {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      child.kill("SIGTERM");
    }
  }
}
