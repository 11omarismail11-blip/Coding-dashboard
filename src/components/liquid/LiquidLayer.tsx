"use client";

import { useEffect, useRef } from "react";
import { useSettings, type GlassSettings } from "@/lib/settings";
import { PAINTERS, drawCover } from "./wallpapers";

/**
 * Architecture
 * ────────────
 * @ybouane/liquidglass needs every glass element to be a direct child of one root, rasterises
 * non-glass siblings as the "scene", and re-captures a glass element whenever its DOM changes.
 * Streaming chat would therefore re-rasterise constantly. Instead this layer renders:
 *
 *   <div root>                ← LiquidGlass root (fixed, behind the UI, pointer-events: none)
 *     <canvas wallpaper/>     ← drawn directly by the library (fast path, also the visible bg)
 *     <div plate="dock"/>     ← EMPTY glass plates, one per surface, in z-order
 *     <div plate="sidebar"/>  …
 *
 * Every frame each plate is snapped to the bounding box of the UI panel marked
 * `data-plate="<id>"`, so the real, interactive panel floats on top of true WebGL glass.
 * Plates never contain DOM, so typing and streaming cost the shader nothing.
 */

export const PLATE_IDS = ["dock", "sidebar", "chat", "pane2", "prompt", "bento", "studio"] as const;
export type PlateId = (typeof PLATE_IDS)[number];

type LG = { destroy(): void; markChanged(el?: HTMLElement): void };

const WALL_FPS = 30;

function plateConfig(s: GlassSettings, radius: number, opacity: number) {
  const sh = s.shader;
  return JSON.stringify({
    blurAmount: sh.blurAmount,
    refraction: sh.refraction,
    chromAberration: sh.chromAberration,
    edgeHighlight: sh.edgeHighlight,
    specular: sh.specular,
    fresnel: sh.fresnel,
    zRadius: sh.zRadius,
    brightness: sh.brightness,
    saturation: sh.saturation,
    tintStrength: sh.tintStrength,
    bevelMode: sh.bevelMode,
    shadowOpacity: sh.shadowOpacity,
    shadowSpread: 16,
    shadowOffsetY: 6,
    cornerRadius: radius,
    opacity,
  });
}

export function LiquidLayer() {
  const { settings, customVideo, setGlassStatus, rebuildKey } = useSettings();
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const plateRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const instance = useRef<LG | null>(null);
  const settingsRef = useRef(settings);
  const dirtyWall = useRef(true);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // keep the render loop reading the latest settings without restarting it
  useEffect(() => {
    settingsRef.current = settings;
    dirtyWall.current = true;
  }, [settings]);

  // custom image source
  useEffect(() => {
    if (!settings.customImage) {
      imageRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      imageRef.current = img;
      dirtyWall.current = true;
    };
    img.src = settings.customImage;
  }, [settings.customImage]);

  // custom video source (kept off-DOM; frames are blitted into the wallpaper canvas)
  useEffect(() => {
    if (!customVideo) {
      videoRef.current = null;
      return;
    }
    const v = document.createElement("video");
    v.src = customVideo;
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.play().catch(() => {});
    videoRef.current = v;
    return () => {
      v.pause();
      v.removeAttribute("src");
      v.load();
    };
  }, [customVideo]);

  // ── WebGL instance lifecycle ──
  useEffect(() => {
    const root = rootRef.current;
    const html = document.documentElement;
    if (settings.renderer !== "webgl" || !root) {
      html.dataset.renderer = "css";
      setGlassStatus("css");
      return;
    }
    let cancelled = false;
    let inst: LG | null = null;
    setGlassStatus("loading");
    (async () => {
      try {
        const probe = document.createElement("canvas").getContext("webgl");
        if (!probe) throw new Error("WebGL is not available in this browser");
        const { LiquidGlass } = await import("@ybouane/liquidglass");
        if (cancelled) return;
        const plates = PLATE_IDS.map((id) => plateRefs.current[id]).filter((p): p is HTMLDivElement => !!p);
        inst = (await LiquidGlass.init({ root, glassElements: plates })) as unknown as LG;
        if (cancelled) {
          inst.destroy();
          return;
        }
        instance.current = inst;
        html.dataset.renderer = "webgl";
        setGlassStatus("ready");
      } catch (err) {
        console.error("LiquidGlass init failed", err);
        html.dataset.renderer = "css";
        setGlassStatus(err instanceof Error ? err.message : "WebGL glass failed to start");
      }
    })();
    return () => {
      cancelled = true;
      instance.current = null;
      inst?.destroy();
      html.dataset.renderer = "css";
    };
  }, [settings.renderer, rebuildKey, setGlassStatus]);

  // ── single render loop: plate sync + wallpaper painting ──
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const scratch = document.createElement("canvas");
    const sctx = scratch.getContext("2d")!;
    const last: Record<string, { k: string; cfg: string }> = {};
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let lastWall = 0;
    const t0 = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(window.innerWidth * dpr);
      const h = Math.round(window.innerHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        scratch.width = w;
        scratch.height = h;
        dirtyWall.current = true;
      }
    };
    resize();
    window.addEventListener("resize", resize);

    const paintWall = (now: number) => {
      const s = settingsRef.current;
      const w = canvas.width;
      const h = canvas.height;
      const t = (now - t0) / 1000;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const target = s.wallBlur > 0 ? sctx : ctx;
      target.save();
      if (s.wallpaper === "custom-image" && imageRef.current) {
        target.fillStyle = "#000";
        target.fillRect(0, 0, w, h);
        drawCover(target, imageRef.current, imageRef.current.naturalWidth, imageRef.current.naturalHeight, w, h);
      } else if (s.wallpaper === "custom-video" && videoRef.current && videoRef.current.readyState >= 2) {
        target.fillStyle = "#000";
        target.fillRect(0, 0, w, h);
        drawCover(target, videoRef.current, videoRef.current.videoWidth, videoRef.current.videoHeight, w, h);
      } else {
        (PAINTERS[s.wallpaper] ?? PAINTERS["aurora-grid"])(target, w, h, t);
      }
      target.restore();
      if (s.wallBlur > 0) {
        ctx.save();
        ctx.filter = `blur(${s.wallBlur * dpr}px)`;
        // overdraw edges so the blur doesn't fade to transparent at the borders
        const pad = s.wallBlur * dpr * 2;
        ctx.drawImage(scratch, -pad, -pad, w + pad * 2, h + pad * 2);
        ctx.restore();
      }
      if (s.wallDim > 0) {
        ctx.fillStyle = `rgba(0,0,0,${s.wallDim})`;
        ctx.fillRect(0, 0, w, h);
      }
      instance.current?.markChanged(canvas);
    };

    const syncPlates = () => {
      const s = settingsRef.current;
      for (const id of PLATE_IDS) {
        const plate = plateRefs.current[id];
        if (!plate) continue;
        const el = document.querySelector<HTMLElement>(`[data-plate="${id}"]`);
        const r = el?.getBoundingClientRect();
        const visible = !!el && !!r && r.width > 4 && r.height > 4;
        let key: string;
        let cfg: string;
        if (visible && r && el) {
          const op = Math.round(Math.min(1, Math.max(0, parseFloat(el.style.opacity || "1"))) * 20) / 20;
          const radius = Math.min(s.radius, r.height / 2, r.width / 2);
          key = `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`;
          cfg = plateConfig(s, Math.round(radius), op);
        } else {
          key = "hidden";
          cfg = plateConfig(s, s.radius, 0);
        }
        const prev = last[id];
        if (!prev || prev.k !== key) {
          if (key === "hidden") {
            plate.style.left = "-20000px";
          } else {
            const [x, y, w, h] = key.split(",");
            plate.style.left = `${x}px`;
            plate.style.top = `${y}px`;
            plate.style.width = `${w}px`;
            plate.style.height = `${h}px`;
          }
        }
        if (!prev || prev.cfg !== cfg) plate.dataset.config = cfg;
        last[id] = { k: key, cfg };
      }
    };

    const loop = (now: number) => {
      syncPlates();
      const s = settingsRef.current;
      const animating =
        (s.wallpaper === "custom-video" && !!videoRef.current) || (s.wallAnimate && !reduceMotion && s.wallpaper !== "custom-image");
      if (dirtyWall.current || (animating && now - lastWall >= 1000 / WALL_FPS)) {
        dirtyWall.current = false;
        lastWall = now;
        paintWall(now);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <div ref={rootRef} className="liquid-root" aria-hidden>
      <canvas ref={canvasRef} className="liquid-wall" />
      {PLATE_IDS.map((id) => (
        <div
          key={id}
          ref={(el) => {
            plateRefs.current[id] = el;
          }}
          className="liquid-plate"
          data-plate-id={id}
        />
      ))}
    </div>
  );
}
