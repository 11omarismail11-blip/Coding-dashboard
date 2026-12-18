import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/**
 * "Start at login": a Startup-folder script on Windows, a LaunchAgent on macOS.
 * Both run this app's own launcher with --background --quiet (no window, no browser).
 */

const LABEL = "com.liquidglass.commandcenter";

export interface AutostartStatus {
  supported: boolean;
  enabled: boolean;
  /** Entry exists but points at a different folder (the app was moved). */
  stale: boolean;
}

/** The app folder: the launchers cd here before starting the server. */
function appDir(): string | null {
  const dir = process.cwd();
  return existsSync(/*turbopackIgnore: true*/ path.join(dir, "Start-Command-Center.bat")) ? dir : null;
}

function entryFile(): string | null {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA;
    return appData ? path.join(appData, "Microsoft", "Windows", "Start Menu", "Programs", "Startup", "Liquid Glass Command Center.cmd") : null;
  }
  if (process.platform === "darwin") return path.join(os.homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
  return null;
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function entryContent(dir: string): string {
  if (process.platform === "win32") {
    const bat = path.join(dir, "Start-Command-Center.bat");
    return [
      "@echo off",
      "rem Added by Liquid Glass Command Center. Turn it off in the app: power button > Start when I log in.",
      `start "" /min cmd /c ""${bat}" --background --quiet"`,
      "",
    ].join("\r\n");
  }
  const script = path.join(dir, "Start-Command-Center.command");
  const log = path.join(dir, ".lgcc", "login.log");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${xml(script)}</string>
    <string>--background</string>
    <string>--quiet</string>
  </array>
  <key>RunAtLoad</key><true/>
  <!-- The launcher exits after starting the server; keep the server alive. -->
  <key>AbandonProcessGroup</key><true/>
  <key>StandardOutPath</key><string>${xml(log)}</string>
  <key>StandardErrorPath</key><string>${xml(log)}</string>
</dict>
</plist>
`;
}

export function autostartStatus(): AutostartStatus {
  const file = entryFile();
  const dir = appDir();
  if (!file || !dir) return { supported: false, enabled: false, stale: false };
  if (!existsSync(/*turbopackIgnore: true*/ file)) return { supported: true, enabled: false, stale: false };
  let content = "";
  try {
    content = readFileSync(/*turbopackIgnore: true*/ file, "utf8");
  } catch {
    /* unreadable */
  }
  return { supported: true, enabled: true, stale: !content.includes(process.platform === "darwin" ? xml(dir) : dir) };
}

export async function setAutostart(enabled: boolean): Promise<AutostartStatus> {
  const file = entryFile();
  const dir = appDir();
  if (!file || !dir) throw new Error("Starting at login isn't supported on this system.");
  if (enabled) {
    await mkdir(path.dirname(file), { recursive: true });
    await mkdir(path.join(dir, ".lgcc"), { recursive: true });
    await writeFile(file, entryContent(dir));
  } else {
    await rm(file, { force: true });
  }
  return autostartStatus();
}
