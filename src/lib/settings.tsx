"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

export type PresetId = "crystal" | "frosted" | "prism" | "smoked" | "dome";
export type WallpaperId =
  | "neon-stripes" | "aurora-grid" | "sunset-drive" | "chroma-rings" | "night-bokeh" | "prism-checker" | "molten-waves"
  | "custom-image" | "custom-video";
export type Ink = "light" | "dark";
export type Renderer = "webgl" | "css";

/** The real @ybouane/liquidglass shader parameters we expose. */
export interface ShaderParams {
  blurAmount: number; // 0–1
  refraction: number; // 0–1.5
  chromAberration: number; // 0–0.6
  edgeHighlight: number; // 0–1.5
  specular: number; // 0–1.5
  fresnel: number; // 0–3
  zRadius: number; // 2–120 px
  brightness: number; // -0.5–0.5
  saturation: number; // -1–1
  tintStrength: number; // 0–1
  bevelMode: 0 | 1;
  shadowOpacity: number; // 0–1
}

export interface GlassSettings {
  renderer: Renderer;
  preset: PresetId;
  shader: ShaderParams;
  // CSS material (fallback renderer and small chips/popovers)
  blur: number;
  opacity: number;
  glow: number;
  saturation: number;
  radius: number;
  accent: string;
  tint: string;
  ink: Ink;
  scrim: number; // 0–0.7 readability layer under panel content in WebGL mode
  // wallpaper
  wallpaper: WallpaperId;
  wallBlur: number;
  wallDim: number;
  wallAnimate: boolean;
  customImage: string | null;
}

export interface PresetDef {
  id: PresetId;
  name: string;
  blurb: string;
  shader: ShaderParams;
  css: Pick<GlassSettings, "blur" | "opacity" | "glow" | "saturation" | "radius" | "accent" | "tint" | "scrim">;
  swatch: string;
}

export const PRESETS: PresetDef[] = [
  {
    id: "crystal",
    name: "Clear Crystal",
    blurb: "Pure refraction, razor specular edge",
    shader: { blurAmount: 0.03, refraction: 0.95, chromAberration: 0.08, edgeHighlight: 0.4, specular: 0.5, fresnel: 1.2, zRadius: 44, brightness: 0.02, saturation: 0.1, tintStrength: 0, bevelMode: 0, shadowOpacity: 0.3 },
    css: { blur: 10, opacity: 0.05, glow: 0.95, saturation: 190, radius: 26, accent: "#7cc4ff", tint: "255 255 255", scrim: 0 },
    swatch: "linear-gradient(135deg, rgba(255,255,255,.4), rgba(255,255,255,.05))",
  },
  {
    id: "frosted",
    name: "Apple Frosted",
    blurb: "Soft blur, milky diffusion",
    shader: { blurAmount: 0.45, refraction: 0.6, chromAberration: 0.03, edgeHighlight: 0.3, specular: 0.3, fresnel: 0.9, zRadius: 36, brightness: -0.06, saturation: 0.2, tintStrength: 0.08, bevelMode: 0, shadowOpacity: 0.3 },
    css: { blur: 40, opacity: 0.16, glow: 0.6, saturation: 165, radius: 28, accent: "#8b7cff", tint: "240 243 250", scrim: 0 },
    swatch: "linear-gradient(135deg, rgba(245,247,252,.8), rgba(220,225,240,.35))",
  },
  {
    id: "prism",
    name: "Prism Edge",
    blurb: "Maximum chromatic fringing",
    shader: { blurAmount: 0.06, refraction: 1.15, chromAberration: 0.4, edgeHighlight: 0.5, specular: 0.6, fresnel: 1.5, zRadius: 60, brightness: 0.03, saturation: 0.45, tintStrength: 0, bevelMode: 0, shadowOpacity: 0.3 },
    css: { blur: 18, opacity: 0.08, glow: 0.85, saturation: 210, radius: 28, accent: "#ff7ad9", tint: "255 255 255", scrim: 0 },
    swatch: "conic-gradient(from 0deg, #ff78c8, #78c8ff, #8cffbe, #fff08c, #be8cff, #ff78c8)",
  },
  {
    id: "smoked",
    name: "Smoked Glass",
    blurb: "Tinted, low glare, calm",
    shader: { blurAmount: 0.28, refraction: 0.7, chromAberration: 0.03, edgeHighlight: 0.18, specular: 0.2, fresnel: 0.7, zRadius: 32, brightness: -0.3, saturation: -0.3, tintStrength: 0, bevelMode: 0, shadowOpacity: 0.45 },
    css: { blur: 26, opacity: 0.45, glow: 0.35, saturation: 120, radius: 22, accent: "#f5a524", tint: "10 10 14", scrim: 0 },
    swatch: "linear-gradient(135deg, #3a3a42, #050507)",
  },
  {
    id: "dome",
    name: "Dome Lens",
    blurb: "Plano-convex magnifier bevel",
    shader: { blurAmount: 0.02, refraction: 1.3, chromAberration: 0.12, edgeHighlight: 0.35, specular: 0.7, fresnel: 1.6, zRadius: 30, brightness: 0.04, saturation: 0.25, tintStrength: 0, bevelMode: 1, shadowOpacity: 0.35 },
    css: { blur: 12, opacity: 0.06, glow: 0.9, saturation: 200, radius: 30, accent: "#34d399", tint: "255 255 255", scrim: 0 },
    swatch: "radial-gradient(circle at 35% 30%, rgba(255,255,255,.9), rgba(120,220,190,.35) 45%, rgba(10,40,30,.6))",
  },
];
export interface WallpaperDef {
  id: Exclude<WallpaperId, "custom-image" | "custom-video">;
  name: string;
  tone: "dark" | "light";
  preview: string;
}

export const WALLPAPERS: WallpaperDef[] = [
  { id: "neon-stripes", name: "Neon Stripes", tone: "dark", preview: "repeating-linear-gradient(-30deg, #ff2e88 0 14px, #05060f 14px 22px, #22d3ee 22px 36px, #05060f 36px 44px, #ffd23f 44px 58px, #05060f 58px 66px)" },
  { id: "aurora-grid", name: "Aurora Grid", tone: "dark", preview: "linear-gradient(rgba(255,255,255,.12) 1px, transparent 1px) 0 0/12px 12px, linear-gradient(90deg, rgba(255,255,255,.12) 1px, transparent 1px) 0 0/12px 12px, radial-gradient(circle at 25% 35%, #7c3aed, transparent 55%), radial-gradient(circle at 75% 65%, #06d6a0, transparent 55%), radial-gradient(circle at 70% 20%, #ff3d81, transparent 45%), #04050d" },
  { id: "sunset-drive", name: "Sunset Drive", tone: "dark", preview: "radial-gradient(circle at 50% 58%, #ffd23f 0 18%, transparent 19%), linear-gradient(#1a0033, #ff2e88 60%, #2b0a3d 61%, #05010d)" },
  { id: "chroma-rings", name: "Chroma Rings", tone: "dark", preview: "repeating-radial-gradient(circle at 40% 50%, #ff2e88 0 6px, #05060f 6px 10px, #3a86ff 10px 16px, #05060f 16px 20px, #06d6a0 20px 26px, #05060f 26px 30px)" },
  { id: "night-bokeh", name: "Night Bokeh", tone: "dark", preview: "radial-gradient(circle at 20% 30%, #ff9f1c 0 8%, transparent 9%), radial-gradient(circle at 70% 60%, #ff2e88 0 11%, transparent 12%), radial-gradient(circle at 45% 75%, #3a86ff 0 7%, transparent 8%), radial-gradient(circle at 85% 20%, #06d6a0 0 6%, transparent 7%), #050716" },
  { id: "prism-checker", name: "Prism Checker", tone: "dark", preview: "conic-gradient(#05060f 25%, transparent 0 50%, #05060f 0 75%, transparent 0) 0 0/20px 20px, linear-gradient(135deg, #ff2e88, #ffd23f, #06d6a0, #3a86ff)" },
  { id: "molten-waves", name: "Molten Waves", tone: "dark", preview: "linear-gradient(170deg, #12000a 20%, #ff4d00 35%, #12000a 45%, #ff007a 60%, #12000a 70%, #7b2cbf 85%)" },
];

export const DEFAULT_SETTINGS: GlassSettings = {
  renderer: "webgl",
  preset: "frosted",
  shader: { ...PRESETS[1].shader },
  ...PRESETS[1].css,
  ink: "light",
  wallpaper: "aurora-grid",
  wallBlur: 0,
  wallDim: 0,
  wallAnimate: true,
  customImage: null,
};

const STORAGE_KEY = "lgcc.glass.v3";

function hexToRgb(hex: string): string {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0").slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return "139 124 255";
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

function applyToDom(s: GlassSettings) {
  const root = document.documentElement;
  const set = (k: string, v: string) => root.style.setProperty(k, v);
  set("--glass-blur", `${s.blur}px`);
  set("--glass-opacity", String(s.opacity));
  set("--glass-sat", `${s.saturation}%`);
  set("--glass-radius", `${s.radius}px`);
  set("--glass-glow", String(s.glow));
  set("--glass-tint", s.tint);
  set("--accent", s.accent);
  set("--accent-rgb", hexToRgb(s.accent));
  set("--ink-rgb", s.ink === "light" ? "255 255 255" : "22 24 34");
  set("--scrim-rgb", s.ink === "light" ? "6 8 16" : "255 255 255");
  set("--scrim", String(s.scrim));
  set("--shadow-strength", s.ink === "light" ? "0.45" : "0.16");
  root.dataset.preset = s.preset;
  root.classList.toggle("ink-dark", s.ink === "dark");
  root.classList.toggle("ink-light", s.ink === "light");
}

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

function sanitizeShader(raw: unknown, d: ShaderParams): ShaderParams {
  const r = (typeof raw === "object" && raw ? raw : {}) as Partial<ShaderParams>;
  return {
    blurAmount: num(r.blurAmount, 0, 1, d.blurAmount),
    refraction: num(r.refraction, 0, 1.5, d.refraction),
    chromAberration: num(r.chromAberration, 0, 0.6, d.chromAberration),
    edgeHighlight: num(r.edgeHighlight, 0, 1.5, d.edgeHighlight),
    specular: num(r.specular, 0, 1.5, d.specular),
    fresnel: num(r.fresnel, 0, 3, d.fresnel),
    zRadius: num(r.zRadius, 2, 120, d.zRadius),
    brightness: num(r.brightness, -0.5, 0.5, d.brightness),
    saturation: num(r.saturation, -1, 1, d.saturation),
    tintStrength: num(r.tintStrength, 0, 1, d.tintStrength),
    bevelMode: r.bevelMode === 1 ? 1 : 0,
    shadowOpacity: num(r.shadowOpacity, 0, 1, d.shadowOpacity),
  };
}

function sanitize(raw: unknown): GlassSettings {
  const r = (typeof raw === "object" && raw ? raw : {}) as Partial<GlassSettings>;
  const D = DEFAULT_SETTINGS;
  const s: GlassSettings = { ...D, ...r, shader: sanitizeShader(r.shader, D.shader) } as GlassSettings;
  s.renderer = s.renderer === "css" ? "css" : "webgl";
  s.blur = num(s.blur, 0, 50, D.blur);
  s.opacity = num(s.opacity, 0.04, 0.9, D.opacity);
  s.glow = num(s.glow, 0, 1, D.glow);
  s.saturation = num(s.saturation, 100, 220, D.saturation);
  s.radius = num(s.radius, 8, 40, D.radius);
  s.scrim = num(s.scrim, 0, 0.7, D.scrim);
  s.wallBlur = num(s.wallBlur, 0, 40, 0);
  s.wallDim = num(s.wallDim, 0, 0.85, 0);
  s.wallAnimate = s.wallAnimate !== false;
  if (typeof s.accent !== "string" || !/^#[0-9a-f]{3,8}$/i.test(s.accent)) s.accent = D.accent;
  if (typeof s.tint !== "string" || !/^\d{1,3} \d{1,3} \d{1,3}$/.test(s.tint)) s.tint = D.tint;
  if (!PRESETS.some((p) => p.id === s.preset)) s.preset = D.preset;
  if (s.ink !== "light" && s.ink !== "dark") s.ink = "light";
  const known = WALLPAPERS.some((w) => w.id === s.wallpaper);
  if (s.wallpaper === "custom-video" || (s.wallpaper === "custom-image" && !s.customImage) || (!known && s.wallpaper !== "custom-image")) s.wallpaper = D.wallpaper;
  if (s.customImage !== null && typeof s.customImage !== "string") s.customImage = null;
  return s;
}

interface Ctx {
  settings: GlassSettings;
  update: (patch: Partial<GlassSettings>) => void;
  updateShader: (patch: Partial<ShaderParams>) => void;
  applyPreset: (id: PresetId) => void;
  setWallpaper: (id: WallpaperId) => void;
  reset: () => void;
  exportJson: () => string;
  importJson: (json: string) => boolean;
  customVideo: string | null;
  setCustomVideo: (url: string | null) => void;
  storageNote: string | null;
  /** Set by the WebGL layer: "ready" | "loading" | an error message. */
  glassStatus: string;
  setGlassStatus: (s: string) => void;
  /** Bumped to tear down and re-initialise the WebGL instance. */
  rebuildKey: number;
  rebuildGlass: () => void;
}

const SettingsContext = createContext<Ctx | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<GlassSettings>(DEFAULT_SETTINGS);
  const [customVideo, setCustomVideoState] = useState<string | null>(null);
  const [storageNote, setStorageNote] = useState<string | null>(null);
  const [glassStatus, setGlassStatus] = useState("loading");
  const [rebuildKey, setRebuildKey] = useState(0);
  const rebuildGlass = useCallback(() => setRebuildKey((k) => k + 1), []);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration from localStorage
      if (raw) setSettings(sanitize(JSON.parse(raw)));
    } catch {
      /* ignore corrupt storage */
    }
    loaded.current = true;
  }, []);

  useEffect(() => {
    applyToDom(settings);
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reflects the result of an external write (quota)
      setStorageNote(null);
    } catch {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...settings, customImage: null, wallpaper: settings.wallpaper === "custom-image" ? DEFAULT_SETTINGS.wallpaper : settings.wallpaper }));
      } catch {
        /* ignore */
      }
      setStorageNote("Image is too large to persist; it will reset on reload.");
    }
  }, [settings]);

  const update = useCallback((patch: Partial<GlassSettings>) => setSettings((s) => ({ ...s, ...patch })), []);
  const updateShader = useCallback((patch: Partial<ShaderParams>) => setSettings((s) => ({ ...s, shader: { ...s.shader, ...patch } })), []);

  const applyPreset = useCallback((id: PresetId) => {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    setSettings((s) => ({ ...s, preset: id, shader: { ...p.shader }, ...p.css }));
  }, []);

  const setWallpaper = useCallback((id: WallpaperId) => {
    setSettings((s) => {
      const def = WALLPAPERS.find((w) => w.id === id);
      return { ...s, wallpaper: id, ink: def ? (def.tone === "light" ? "dark" : "light") : s.ink };
    });
  }, []);

  const reset = useCallback(() => setSettings(DEFAULT_SETTINGS), []);

  const exportJson = useCallback(() => {
    const { customImage: _omit, ...rest } = settings;
    void _omit;
    return JSON.stringify({ $schema: "liquid-glass-command-center/theme@2", ...rest }, null, 2);
  }, [settings]);

  const importJson = useCallback((json: string) => {
    try {
      const parsed = JSON.parse(json);
      if (typeof parsed !== "object" || !parsed) return false;
      setSettings((s) => sanitize({ ...parsed, customImage: s.customImage }));
      return true;
    } catch {
      return false;
    }
  }, []);

  const setCustomVideo = useCallback((url: string | null) => {
    setCustomVideoState((prev) => {
      if (prev && prev !== url) URL.revokeObjectURL(prev);
      return url;
    });
    if (url) setSettings((s) => ({ ...s, wallpaper: "custom-video" }));
  }, []);

  return (
    <SettingsContext.Provider
      value={{ settings, update, updateShader, applyPreset, setWallpaper, reset, exportJson, importJson, customVideo, setCustomVideo, storageNote, glassStatus, setGlassStatus, rebuildKey, rebuildGlass }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used inside <SettingsProvider>");
  return ctx;
}
