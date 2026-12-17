import { existsSync } from "node:fs";
import { mkdir, open, readdir, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { rejectIfNotLocal } from "@/lib/server/security";

const MAX_ENTRIES = 3000;
const MAX_READ = 1024 * 1024; // 1 MiB preview cap

export interface DirEntry {
  name: string;
  path: string;
  type: "file" | "dir";
  size: number | null;
  mtime: number | null;
  hidden: boolean;
}

const NOISY_DIRS = new Set(["node_modules", ".git", ".next", "dist", "build", ".turbo", ".cache", "__pycache__", ".venv", "venv", "target"]);

function badPath(p: string | null): string | null {
  if (!p) return "Missing path";
  if (!path.isAbsolute(p)) return "Path must be absolute, e.g. C:\\Users\\you\\project";
  return null;
}

async function listDir(dir: string, showHidden: boolean) {
  const dirents = await readdir(dir, { withFileTypes: true });
  const entries: DirEntry[] = [];
  for (const d of dirents) {
    if (entries.length >= MAX_ENTRIES) break;
    const hidden = d.name.startsWith(".") || NOISY_DIRS.has(d.name) || /^(ntuser|NTUSER)\./.test(d.name) || d.name === "desktop.ini";
    if (hidden && !showHidden) continue;
    const full = path.join(dir, d.name);
    let isDir = d.isDirectory();
    let size: number | null = null;
    let mtime: number | null = null;
    try {
      if (d.isSymbolicLink() || !isDir) {
        const s = await stat(full);
        isDir = s.isDirectory();
        size = isDir ? null : s.size;
        mtime = s.mtimeMs;
      }
    } catch {
      continue; // broken link / access denied
    }
    entries.push({ name: d.name, path: full, type: isDir ? "dir" : "file", size, mtime, hidden });
  }
  entries.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }) : a.type === "dir" ? -1 : 1));
  return { entries, truncated: dirents.length > entries.length && entries.length >= MAX_ENTRIES };
}

async function readText(file: string) {
  const s = await stat(file);
  if (s.isDirectory()) throw new Error("That path is a folder");
  const fh = await open(file, "r");
  try {
    const len = Math.min(s.size, MAX_READ);
    const buf = Buffer.alloc(len);
    await fh.read(buf, 0, len, 0);
    const probe = buf.subarray(0, Math.min(len, 8000));
    const binary = probe.includes(0);
    return { size: s.size, truncated: s.size > MAX_READ, binary, content: binary ? "" : buf.toString("utf8") };
  } finally {
    await fh.close();
  }
}

/** Default parent for brand-new projects: ~/Projects (created on demand). */
function projectsHome() {
  return path.join(os.homedir(), "Projects");
}

const BAD_NAME = /[<>:"/\\|?*\x00-\x1f]/;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/** POST { parent?: string, name: string } → creates the folder and returns its path. */
export async function POST(req: Request) {
  const bad = rejectIfNotLocal(req);
  if (bad) return bad;
  let body: { parent?: unknown; name?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) return Response.json({ error: "Give the folder a name" }, { status: 400 });
  if (name.length > 100 || BAD_NAME.test(name) || RESERVED.test(name) || /[. ]$/.test(name) || name === "." || name === "..") {
    return Response.json({ error: "That name can't be used for a folder. Avoid \\ / : * ? \" < > | and trailing dots." }, { status: 400 });
  }
  const parentRaw = typeof body.parent === "string" && body.parent.trim() ? body.parent.trim() : projectsHome();
  if (!path.isAbsolute(parentRaw)) return Response.json({ error: "Location must be an absolute path" }, { status: 400 });
  const parent = path.resolve(parentRaw);
  const target = path.join(parent, name);
  if (path.dirname(target) !== parent) return Response.json({ error: "Invalid folder name" }, { status: 400 });
  try {
    await mkdir(parent, { recursive: true });
    if (existsSync(/*turbopackIgnore: true*/ target)) return Response.json({ error: `A folder named “${name}” already exists there` }, { status: 409 });
    await mkdir(target);
    return Response.json({ path: target });
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return Response.json({ error: code === "EPERM" || code === "EACCES" ? "No permission to create a folder there" : (e as Error).message }, { status: 403 });
  }
}

function quickLinks() {
  const home = os.homedir();
  const links = [
    { label: "Home", path: home },
    { label: "Desktop", path: path.join(home, "Desktop") },
    { label: "Documents", path: path.join(home, "Documents") },
    { label: "Downloads", path: path.join(home, "Downloads") },
    { label: "Projects", path: projectsHome() },
  ].filter((l) => existsSync(/*turbopackIgnore: true*/ l.path));
  const drives =
    process.platform === "win32"
      ? "CDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((l) => `${l}:\\`).filter((d) => existsSync(/*turbopackIgnore: true*/ d))
      : ["/"];
  return { home, links, drives, projects: projectsHome() };
}

export async function GET(req: Request) {
  const bad = rejectIfNotLocal(req);
  if (bad) return bad;
  const url = new URL(req.url);

  if (url.searchParams.has("home")) return Response.json(quickLinks());

  const raw = url.searchParams.get("path");
  const err = badPath(raw);
  if (err) return Response.json({ error: err }, { status: 400 });
  const target = path.resolve(raw!);

  try {
    if (url.searchParams.has("read")) {
      const r = await readText(target);
      return Response.json({ path: target, ...r });
    }
    const s = await stat(target);
    if (!s.isDirectory()) return Response.json({ error: "Not a folder", isFile: true }, { status: 400 });
    const { entries, truncated } = await listDir(target, url.searchParams.get("hidden") === "1");
    const parent = path.dirname(target);
    return Response.json({ path: target, name: path.basename(target) || target, parent: parent === target ? null : parent, entries, truncated });
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    const msg = code === "ENOENT" ? "Path not found" : code === "EPERM" || code === "EACCES" ? "Access denied" : (e as Error).message;
    return Response.json({ error: msg }, { status: code === "ENOENT" ? 404 : 403 });
  }
}
