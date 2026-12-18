import "server-only";
import { spawn } from "node:child_process";
import type { CliId } from "./cli";
import { childEnv } from "./cli";

/**
 * Opens a real, visible terminal window running an AI CLI interactively:
 *   Windows → a new PowerShell window, Mac → Terminal.app, Linux → the default terminal emulator.
 * The window belongs to the user: it is not tracked, so it stays open when the dashboard stops.
 */

const TITLE: Record<CliId, string> = { claude: "Claude Code", codex: "Codex", gemini: "Gemini CLI" };

/** Arguments that continue a saved chat in each CLI's interactive mode. */
export function resumeArgs(agent: CliId, sessionId: string | null): string[] {
  if (!sessionId) return [];
  return agent === "codex" ? ["resume", sessionId] : ["--resume", sessionId];
}

const psQuote = (s: string) => `'${s.replace(/'/g, "''")}'`;
const shQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const appleScriptString = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

/** Resolves once the window's process has started; rejects if it couldn't be launched. */
function launch(cmd: string, args: string[], opts: { cwd: string; waitForExit?: boolean }): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, env: childEnv(), detached: true, windowsHide: false, stdio: "ignore" });
    child.once("error", reject);
    if (opts.waitForExit) {
      child.once("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited with code ${code}`))));
    } else {
      child.once("spawn", () => {
        child.unref();
        resolve();
      });
    }
  });
}

export async function openCliWindow(agent: CliId, exe: string, args: string[], cwd: string): Promise<void> {
  if (process.platform === "win32") {
    const script = [
      `$Host.UI.RawUI.WindowTitle = ${psQuote(TITLE[agent])}`,
      `Set-Location -LiteralPath ${psQuote(cwd)}`,
      `& ${psQuote(exe)} ${args.map(psQuote).join(" ")}`.trimEnd(),
    ].join("; ");
    // -EncodedCommand avoids every quoting problem with paths and ids (base64 is safe on a cmd line).
    // `start` is what reliably gives it a new, visible window, even when the dashboard runs hidden.
    const encoded = Buffer.from(script, "utf16le").toString("base64");
    const line = `/d /c start "${TITLE[agent]}" powershell.exe -NoExit -NoLogo -ExecutionPolicy Bypass -EncodedCommand ${encoded}`;
    return new Promise((resolve, reject) => {
      const child = spawn("cmd.exe", [line], { cwd, env: childEnv(), windowsHide: true, windowsVerbatimArguments: true, stdio: "ignore" });
      child.once("error", reject);
      child.once("exit", (code) => (code === 0 ? resolve() : reject(new Error(`start exited with code ${code}`))));
    });
  }

  const line = `cd ${shQuote(cwd)} && ${[exe, ...args].map(shQuote).join(" ")}`;
  if (process.platform === "darwin") {
    return launch("osascript", ["-e", 'tell application "Terminal"', "-e", "activate", "-e", `do script ${appleScriptString(line)}`, "-e", "end tell"], { cwd, waitForExit: true });
  }
  // Linux: the Debian/Ubuntu alternatives link, then common terminals.
  const errors: string[] = [];
  for (const term of ["x-terminal-emulator", "gnome-terminal", "konsole", "xterm"]) {
    try {
      await launch(term, term === "gnome-terminal" ? ["--", "bash", "-lc", `${line}; exec bash`] : ["-e", "bash", "-lc", `${line}; exec bash`], { cwd });
      return;
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  throw new Error("Couldn't find a terminal app to open.");
}
