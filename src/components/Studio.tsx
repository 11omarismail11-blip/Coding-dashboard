"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Copy, Cpu, Download, ImagePlus, Loader2, Pause, Play, RotateCcw, Upload, Video, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { PRESETS, WALLPAPERS, useSettings, type ShaderParams } from "@/lib/settings";
import { useSession } from "@/lib/session";
import { Glass, cx, spring } from "./glass";

const ACCENTS = ["#7cc4ff", "#8b7cff", "#22d3ee", "#34d399", "#f5a524", "#ff6b6b", "#ff7ad9", "#ffffff"];

function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink/60">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between py-1 text-[11px] font-semibold uppercase tracking-wider text-ink/60 hover:text-ink">
        {title}
        <ChevronDown size={14} className={cx("transition-transform", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="overflow-hidden">
            <div className="space-y-4 pb-1 pt-3">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Slider({ label, value, min, max, step = 1, format, onChange, hint }: { label: string; value: number; min: number; max: number; step?: number; format: (v: number) => string; onChange: (v: number) => void; hint?: string }) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <label className="block" title={hint}>
      <div className="mb-1.5 flex items-center justify-between text-[12.5px]">
        <span className="text-ink/90">{label}</span>
        <span className="font-mono text-[11.5px] tabular-nums text-ink/60">{format(value)}</span>
      </div>
      <input type="range" className="glass-range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ ["--fill" as string]: `${fill}%` }} />
    </label>
  );
}

const f2 = (v: number) => v.toFixed(2);
const pct = (v: number) => `${Math.round(v * 100)}%`;
const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(2)}`;
type NumKey = keyof Omit<ShaderParams, "bevelMode">;
type SliderDef = { key: NumKey; label: string; min: number; max: number; step: number; fmt: (v: number) => string; hint: string };

const OPTICS: SliderDef[] = [
  { key: "blurAmount", label: "Blur", min: 0, max: 1, step: 0.01, fmt: f2, hint: "blurAmount: Gaussian blur of what's behind the glass" },
  { key: "refraction", label: "Refraction", min: 0, max: 1.5, step: 0.01, fmt: f2, hint: "refraction: how strongly the curved glass bends the background" },
  { key: "chromAberration", label: "Chromatic aberration", min: 0, max: 0.6, step: 0.005, fmt: f2, hint: "chromAberration: RGB colour fringing at the edges" },
  { key: "zRadius", label: "Bevel depth", min: 2, max: 120, step: 1, fmt: (v) => `${v}px`, hint: "zRadius: curvature of the glass cross-section" },
  { key: "edgeHighlight", label: "Edge highlight", min: 0, max: 1.5, step: 0.01, fmt: f2, hint: "edgeHighlight: rim light and inner stroke" },
  { key: "specular", label: "Specular", min: 0, max: 1.5, step: 0.01, fmt: f2, hint: "specular: multi-light Blinn-Phong highlights" },
  { key: "fresnel", label: "Fresnel", min: 0, max: 3, step: 0.01, fmt: f2, hint: "fresnel: reflection at grazing angles" },
];

const FINE: SliderDef[] = [
  { key: "brightness", label: "Brightness", min: -0.5, max: 0.5, step: 0.01, fmt: signed, hint: "Darken for readability, brighten for milky glass" },
  { key: "saturation", label: "Saturation", min: -1, max: 1, step: 0.01, fmt: signed, hint: "-1 greyscale, 0 natural, +1 vivid" },
  { key: "tintStrength", label: "Cool tint", min: 0, max: 1, step: 0.01, fmt: pct, hint: "Blue-ish glass tint" },
  { key: "shadowOpacity", label: "Drop shadow", min: 0, max: 1, step: 0.01, fmt: pct, hint: "Shadow under each panel" },
];

export function Studio() {
  const { setStudioOpen, showToast } = useSession();
  const { settings: s, update, updateShader, applyPreset, setWallpaper, reset, exportJson, importJson, setCustomVideo, storageNote, glassStatus, rebuildGlass } = useSettings();
  const imgInput = useRef<HTMLInputElement>(null);
  const vidInput = useRef<HTMLInputElement>(null);
  const jsonInput = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const webgl = s.renderer === "webgl";

  const onImage = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      update({ customImage: String(reader.result), wallpaper: "custom-image" });
      showToast("Custom wallpaper applied");
    };
    reader.readAsDataURL(file);
  };

  const download = () => {
    const blob = new Blob([exportJson()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `liquid-glass-theme-${s.preset}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const statusLabel = !webgl ? "CSS blur renderer" : glassStatus === "ready" ? "WebGL shader live" : glassStatus === "loading" ? "Compiling shader…" : `Fallback: ${glassStatus}`;

  return (
    <Glass data-plate="studio" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 30 }} transition={spring} className="flex h-full w-[340px] shrink-0 flex-col overflow-hidden">
      <div className="flex items-center justify-between px-5 pb-3 pt-4">
        <div>
          <div className="text-[16px] font-semibold tracking-tight text-ink">Glass Studio</div>
          <div className="flex items-center gap-1.5 text-[11.5px] text-ink/60">
            {webgl && glassStatus === "loading" ? <Loader2 size={11} className="animate-spin" /> : <span className={cx("h-1.5 w-1.5 rounded-full", webgl && glassStatus === "ready" ? "bg-emerald-400" : webgl ? "bg-amber-400" : "bg-ink/40")} />}
            {statusLabel}
          </div>
        </div>
        <button type="button" onClick={() => setStudioOpen(false)} title="Close" className="grid h-8 w-8 place-items-center rounded-lg text-ink/60 transition hover:bg-ink/10 hover:text-ink">
          <X size={16} />
        </button>
      </div>

      <div className="scroll-thin flex-1 space-y-6 overflow-y-auto px-5 pb-5 pt-1">
        <Section title="Presets">
          <div className="grid grid-cols-2 gap-2">
            {PRESETS.map((p, i) => {
              const active = s.preset === p.id;
              return (
                <motion.button
                  key={p.id}
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => applyPreset(p.id)}
                  title={p.blurb}
                  className={cx("glass-chip relative flex items-center gap-2.5 p-2 text-left", i === PRESETS.length - 1 && "col-span-2")}
                >
                  {active && <motion.span layoutId="preset-ring" transition={spring} className="absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_1.5px_rgb(var(--accent-rgb)),0_0_18px_-6px_rgb(var(--accent-rgb))]" />}
                  <span className="h-8 w-8 shrink-0 rounded-[10px] border border-white/30 shadow-[inset_0_1px_0_rgba(255,255,255,.6)]" style={{ background: p.swatch }} />
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-semibold text-ink">{p.name}</span>
                    <span className="block truncate text-[10.5px] text-ink/55">{p.blurb}</span>
                  </span>
                </motion.button>
              );
            })}
          </div>
        </Section>

        <Section
          title="Optics"
          right={
            <div className="glass-chip flex p-0.5 text-[11px]" title="bevelMode: biconvex pill or plano-convex dome">
              {([0, 1] as const).map((b) => (
                <button key={b} type="button" onClick={() => updateShader({ bevelMode: b })} className={cx("rounded-md px-2.5 py-0.5 transition", s.shader.bevelMode === b ? "bg-accent/35 text-ink" : "text-ink/55 hover:text-ink")}>
                  {b === 0 ? "Pill" : "Dome"}
                </button>
              ))}
            </div>
          }
        >
          {!webgl && <p className="text-[11.5px] text-amber-200">The WebGL renderer is off. Turn it back on under Advanced.</p>}
          <div className={cx("space-y-4", !webgl && "pointer-events-none opacity-45")}>
            {OPTICS.map((sl) => (
              <Slider key={sl.key} label={sl.label} hint={sl.hint} value={s.shader[sl.key]} min={sl.min} max={sl.max} step={sl.step} format={sl.fmt} onChange={(v) => updateShader({ [sl.key]: v } as Partial<ShaderParams>)} />
            ))}
            <Slider label="Corner radius" hint="cornerRadius of every glass panel" value={s.radius} min={8} max={40} format={(v) => `${v}px`} onChange={(v) => update({ radius: v })} />
          </div>
        </Section>

        <Section
          title="Wallpaper"
          right={
            <button type="button" onClick={() => update({ wallAnimate: !s.wallAnimate })} className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-ink/65 hover:bg-ink/10 hover:text-ink">
              {s.wallAnimate ? <Pause size={11} /> : <Play size={11} />} {s.wallAnimate ? "Animated" : "Still"}
            </button>
          }
        >
          <div className="grid grid-cols-4 gap-2">
            {WALLPAPERS.map((w) => {
              const active = s.wallpaper === w.id;
              return (
                <motion.button key={w.id} type="button" whileHover={{ y: -2 }} whileTap={{ scale: 0.95 }} onClick={() => setWallpaper(w.id)} title={w.name}>
                  <span className="block h-12 w-full rounded-lg border border-white/15" style={{ background: w.preview, boxShadow: active ? "0 0 0 2px rgb(var(--accent-rgb)), 0 6px 20px -6px rgb(var(--accent-rgb))" : "inset 0 1px 0 rgba(255,255,255,.25)" }} />
                  <span className={cx("mt-1 block truncate text-[10.5px]", active ? "text-ink" : "text-ink/60")}>{w.name}</span>
                </motion.button>
              );
            })}
            <motion.button type="button" whileHover={{ y: -2 }} whileTap={{ scale: 0.95 }} onClick={() => imgInput.current?.click()} title="Use your own image">
              <span className={cx("grid h-12 w-full place-items-center rounded-lg border border-dashed border-white/30 text-ink/70", s.wallpaper === "custom-image" && "shadow-[0_0_0_2px_rgb(var(--accent-rgb))]")}>
                <ImagePlus size={16} />
              </span>
              <span className="mt-1 block truncate text-[10.5px] text-ink/60">Image</span>
            </motion.button>
          </div>
          <button type="button" onClick={() => vidInput.current?.click()} className={cx("glass-chip flex w-full items-center justify-center gap-1.5 px-3 py-2 text-[12.5px] transition hover:bg-ink/10", s.wallpaper === "custom-video" ? "text-accent" : "text-ink/85")}>
            <Video size={14} /> Use a looping MP4 video
          </button>
          <input
            ref={imgInput}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImage(f);
              e.target.value = "";
            }}
          />
          <input
            ref={vidInput}
            type="file"
            accept="video/mp4,video/webm"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setCustomVideo(URL.createObjectURL(f));
                showToast("Video wallpaper applied (this session)");
              }
              e.target.value = "";
            }}
          />
          {storageNote && <p className="text-[11px] text-amber-200">{storageNote}</p>}
          <Slider label="Wallpaper blur" value={s.wallBlur} min={0} max={40} format={(v) => `${v}px`} onChange={(v) => update({ wallBlur: v })} />
          <Slider label="Dimmer" value={Math.round(s.wallDim * 100)} min={0} max={85} format={(v) => `${v}%`} onChange={(v) => update({ wallDim: v / 100 })} />
        </Section>

        <div className="space-y-2 border-t hairline pt-4">
          <Disclosure title="Fine-tune">
            {FINE.map((sl) => (
              <Slider key={sl.key} label={sl.label} hint={sl.hint} value={s.shader[sl.key]} min={sl.min} max={sl.max} step={sl.step} format={sl.fmt} onChange={(v) => updateShader({ [sl.key]: v } as Partial<ShaderParams>)} />
            ))}
            <Slider label="Readability tint" hint="Optional dark layer under panel text. 0% shows pure glass." value={Math.round(s.scrim * 100)} min={0} max={70} format={(v) => `${v}%`} onChange={(v) => update({ scrim: v / 100 })} />
            <div>
              <div className="mb-2 text-[12.5px] text-ink/90">Accent colour</div>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENTS.map((c) => (
                  <motion.button key={c} type="button" whileHover={{ scale: 1.15 }} whileTap={{ scale: 0.9 }} onClick={() => update({ accent: c })} className="h-6 w-6 rounded-full border border-white/30" style={{ background: c, boxShadow: s.accent.toLowerCase() === c ? `0 0 0 2px rgba(255,255,255,.9), 0 0 14px ${c}` : "inset 0 1px 0 rgba(255,255,255,.5)" }} title={c} />
                ))}
                <label className="relative h-6 w-6 cursor-pointer overflow-hidden rounded-full border border-white/30" title="Custom colour" style={{ background: "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }}>
                  <input type="color" value={s.accent} onChange={(e) => update({ accent: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
                </label>
              </div>
            </div>
          </Disclosure>

          <Disclosure title="Advanced">
            <div className="glass-chip grid grid-cols-2 p-1">
              {(["webgl", "css"] as const).map((r) => (
                <button key={r} type="button" onClick={() => update({ renderer: r })} className={cx("relative flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12px] font-medium", s.renderer === r ? "bg-accent/30 text-ink" : "text-ink/60 hover:text-ink")}>
                  <Cpu size={13} /> {r === "webgl" ? "WebGL Liquid" : "CSS Blur"}
                </button>
              ))}
            </div>
            {webgl && (
              <button type="button" onClick={rebuildGlass} className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12px] text-ink/65 hover:bg-ink/10 hover:text-ink">
                <RotateCcw size={12} /> Rebuild WebGL renderer
              </button>
            )}
            <div className="grid grid-cols-3 gap-2">
              <button type="button" onClick={download} className="glass-chip flex flex-col items-center gap-1 px-2 py-2.5 text-[11.5px] text-ink/85 hover:bg-ink/10 hover:text-ink">
                <Download size={15} /> Export
              </button>
              <button type="button" onClick={() => jsonInput.current?.click()} className="glass-chip flex flex-col items-center gap-1 px-2 py-2.5 text-[11.5px] text-ink/85 hover:bg-ink/10 hover:text-ink">
                <Upload size={15} /> Import
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(exportJson());
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1400);
                  } catch {
                    showToast("Clipboard unavailable");
                  }
                }}
                className="glass-chip flex flex-col items-center gap-1 px-2 py-2.5 text-[11.5px] text-ink/85 hover:bg-ink/10 hover:text-ink"
              >
                {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <input
              ref={jsonInput}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) showToast(importJson(await f.text()) ? "Theme imported" : "That file isn't valid theme JSON");
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => {
                reset();
                setCustomVideo(null);
                showToast("Reset to defaults");
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-[12px] text-ink/60 hover:bg-ink/[.07] hover:text-ink"
            >
              <RotateCcw size={13} /> Reset everything
            </button>
          </Disclosure>
        </div>
      </div>
    </Glass>
  );
}
