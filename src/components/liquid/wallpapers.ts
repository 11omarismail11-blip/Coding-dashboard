// Procedural, resolution-independent wallpapers drawn on a canvas at native device pixels.
// High contrast + hard edges = the liquid glass refraction and chromatic fringing really read.

export type Painter = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void;

const TAU = Math.PI * 2;

// deterministic PRNG so layouts are stable between frames
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const neonStripes: Painter = (ctx, w, h, t) => {
  const colors = ["#ff2e88", "#22d3ee", "#ffd23f", "#7c3aed", "#06d6a0", "#ff6b35"];
  ctx.fillStyle = "#05060f";
  ctx.fillRect(0, 0, w, h);
  const diag = Math.hypot(w, h);
  const band = Math.max(w, h) / 18;
  const gap = band * 0.55;
  const period = band + gap;
  const offset = (t * band * 0.35) % (period * colors.length);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-0.52);
  for (let x = -diag - period * colors.length; x < diag; x += period) {
    const i = Math.floor((x + diag * 4) / period);
    const color = colors[((i % colors.length) + colors.length) % colors.length];
    const g = ctx.createLinearGradient(0, -diag / 2, 0, diag / 2);
    g.addColorStop(0, color);
    g.addColorStop(0.5, "#ffffff");
    g.addColorStop(0.52, color);
    g.addColorStop(1, color);
    ctx.fillStyle = g;
    ctx.fillRect(x + offset, -diag / 2, band, diag);
  }
  ctx.restore();
};

const auroraGrid: Painter = (ctx, w, h, t) => {
  ctx.fillStyle = "#04050d";
  ctx.fillRect(0, 0, w, h);
  const blobs = [
    { c: "124,58,237", x: 0.25, y: 0.35, r: 0.55, sx: 0.11, sy: 0.07, p: 0 },
    { c: "6,214,160", x: 0.75, y: 0.65, r: 0.5, sx: 0.09, sy: 0.12, p: 2 },
    { c: "255,61,129", x: 0.7, y: 0.2, r: 0.42, sx: 0.13, sy: 0.08, p: 4 },
    { c: "58,134,255", x: 0.2, y: 0.85, r: 0.45, sx: 0.07, sy: 0.1, p: 1 },
  ];
  ctx.globalCompositeOperation = "lighter";
  const m = Math.max(w, h);
  for (const b of blobs) {
    const cx = (b.x + Math.sin(t * b.sx + b.p) * 0.12) * w;
    const cy = (b.y + Math.cos(t * b.sy + b.p) * 0.12) * h;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, b.r * m);
    g.addColorStop(0, `rgba(${b.c},0.95)`);
    g.addColorStop(0.45, `rgba(${b.c},0.35)`);
    g.addColorStop(1, `rgba(${b.c},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.globalCompositeOperation = "source-over";
  // crisp grid: makes refraction bending obvious
  const cell = Math.round(m / 32);
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = Math.max(1, m / 1800);
  ctx.beginPath();
  for (let x = 0; x <= w; x += cell) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
  }
  for (let y = 0; y <= h; y += cell) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
  }
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  const dot = Math.max(1.5, m / 900);
  for (let x = 0; x <= w; x += cell * 4) for (let y = 0; y <= h; y += cell * 4) ctx.fillRect(x - dot / 2, y - dot / 2, dot, dot);
};

const sunsetDrive: Painter = (ctx, w, h, t) => {
  const horizon = h * 0.6;
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#0d0221");
  sky.addColorStop(0.55, "#541388");
  sky.addColorStop(0.85, "#ff2e88");
  sky.addColorStop(1, "#ff8c42");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon);
  // stars
  const r = rng(7);
  ctx.fillStyle = "#fff";
  for (let i = 0; i < 160; i++) {
    const s = r() * Math.max(1, w / 1400) * 1.8;
    ctx.globalAlpha = 0.3 + r() * 0.7;
    ctx.fillRect(r() * w, r() * horizon * 0.7, s, s);
  }
  ctx.globalAlpha = 1;
  // sun with cut bars
  const sr = Math.min(w, h) * 0.24;
  const sx = w / 2;
  const sy = horizon - sr * 0.35;
  const sun = ctx.createLinearGradient(0, sy - sr, 0, sy + sr);
  sun.addColorStop(0, "#fff275");
  sun.addColorStop(0.5, "#ff8c42");
  sun.addColorStop(1, "#ff2e88");
  ctx.save();
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, TAU);
  ctx.clip();
  ctx.fillStyle = sun;
  ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
  ctx.fillStyle = "#541388";
  for (let i = 0; i < 7; i++) {
    const y = sy + sr * 0.05 + i * sr * 0.14;
    ctx.fillRect(sx - sr, y, sr * 2, sr * 0.025 + i * sr * 0.012);
  }
  ctx.restore();
  // mountains
  ctx.fillStyle = "#1b0333";
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  const r2 = rng(42);
  for (let x = 0; x <= w; x += w / 24) ctx.lineTo(x, horizon - (0.04 + r2() * 0.12) * h);
  ctx.lineTo(w, horizon);
  ctx.closePath();
  ctx.fill();
  // floor + perspective grid
  const floor = ctx.createLinearGradient(0, horizon, 0, h);
  floor.addColorStop(0, "#2b0a3d");
  floor.addColorStop(1, "#05010d");
  ctx.fillStyle = floor;
  ctx.fillRect(0, horizon, w, h - horizon);
  ctx.strokeStyle = "#22d3ee";
  ctx.shadowColor = "#22d3ee";
  ctx.shadowBlur = Math.max(4, w / 300);
  ctx.lineWidth = Math.max(1.5, w / 1200);
  ctx.beginPath();
  for (let i = -20; i <= 20; i++) {
    ctx.moveTo(w / 2 + i * w * 0.02, horizon);
    ctx.lineTo(w / 2 + i * w * 0.22, h);
  }
  const phase = (t * 0.25) % 1;
  for (let i = 0; i < 14; i++) {
    const p = (i + phase) / 14;
    const y = horizon + (h - horizon) * p * p;
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();
  ctx.shadowBlur = 0;
};

const chromaRings: Painter = (ctx, w, h, t) => {
  ctx.fillStyle = "#05060f";
  ctx.fillRect(0, 0, w, h);
  const cx = w * 0.42 + Math.sin(t * 0.2) * w * 0.04;
  const cy = h * 0.5 + Math.cos(t * 0.17) * h * 0.04;
  const maxR = Math.hypot(w, h);
  const ring = Math.max(w, h) / 40;
  const shift = (t * ring * 0.6) % (ring * 2);
  for (let r = maxR + ring * 2; r > 0; r -= ring * 2) {
    const rr = r - shift;
    if (rr <= 0) continue;
    const hue = (rr / maxR) * 360 + t * 20;
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, TAU);
    ctx.fillStyle = `hsl(${hue % 360} 95% 58%)`;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(0, rr - ring), 0, TAU);
    ctx.fillStyle = "#05060f";
    ctx.fill();
  }
};

const nightBokeh: Painter = (ctx, w, h, t) => {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#050716");
  bg.addColorStop(1, "#120526");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  const r = rng(1234);
  const palette = ["255,159,28", "255,46,136", "58,134,255", "6,214,160", "255,210,63", "199,125,255"];
  const m = Math.max(w, h);
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 70; i++) {
    const baseX = r() * w;
    const baseY = r() * h;
    const rad = (0.015 + r() * r() * 0.09) * m;
    const sp = 0.05 + r() * 0.15;
    const ph = r() * TAU;
    const c = palette[Math.floor(r() * palette.length)];
    const x = baseX + Math.sin(t * sp + ph) * m * 0.03;
    const y = baseY + Math.cos(t * sp * 0.8 + ph) * m * 0.02;
    const g = ctx.createRadialGradient(x, y, rad * 0.1, x, y, rad);
    const a = 0.35 + r() * 0.5;
    g.addColorStop(0, `rgba(${c},${a})`);
    g.addColorStop(0.75, `rgba(${c},${a * 0.8})`);
    g.addColorStop(0.92, `rgba(${c},${a})`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, TAU);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
};

const prismChecker: Painter = (ctx, w, h, t) => {
  const g = ctx.createLinearGradient(0, 0, w, h);
  const hue = t * 12;
  g.addColorStop(0, `hsl(${hue % 360} 95% 58%)`);
  g.addColorStop(0.33, `hsl(${(hue + 90) % 360} 95% 58%)`);
  g.addColorStop(0.66, `hsl(${(hue + 180) % 360} 95% 55%)`);
  g.addColorStop(1, `hsl(${(hue + 270) % 360} 95% 58%)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const cell = Math.max(w, h) / 22;
  const diag = Math.hypot(w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(0.35 + Math.sin(t * 0.05) * 0.1);
  ctx.fillStyle = "#05060f";
  const n = Math.ceil(diag / cell / 2) + 1;
  for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) if ((i + j) % 2 === 0) ctx.fillRect(i * cell, j * cell, cell, cell);
  ctx.restore();
};

const moltenWaves: Painter = (ctx, w, h, t) => {
  ctx.fillStyle = "#0d0007";
  ctx.fillRect(0, 0, w, h);
  const layers = [
    { c1: "#ff4d00", c2: "#ffb703", y: 0.22, amp: 0.06, f: 1.6, s: 0.35 },
    { c1: "#ff007a", c2: "#ff4d00", y: 0.42, amp: 0.07, f: 1.2, s: -0.28 },
    { c1: "#7b2cbf", c2: "#ff007a", y: 0.62, amp: 0.08, f: 1.9, s: 0.22 },
    { c1: "#3a0ca3", c2: "#7b2cbf", y: 0.82, amp: 0.06, f: 1.4, s: -0.3 },
  ];
  for (const L of layers) {
    const g = ctx.createLinearGradient(0, (L.y - 0.1) * h, 0, (L.y + 0.12) * h);
    g.addColorStop(0, L.c2);
    g.addColorStop(1, L.c1);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += w / 120) {
      const k = (x / w) * TAU * L.f;
      ctx.lineTo(x, (L.y + Math.sin(k + t * L.s) * L.amp + Math.sin(k * 2.3 - t * L.s * 1.7) * L.amp * 0.35) * h);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    // dark gap above each band for contrast
    ctx.strokeStyle = "#0d0007";
    ctx.lineWidth = h * 0.018;
    ctx.stroke();
  }
};

export const PAINTERS: Record<string, Painter> = {
  "neon-stripes": neonStripes,
  "aurora-grid": auroraGrid,
  "sunset-drive": sunsetDrive,
  "chroma-rings": chromaRings,
  "night-bokeh": nightBokeh,
  "prism-checker": prismChecker,
  "molten-waves": moltenWaves,
};

/** Draw an image/video frame with object-fit: cover semantics. */
export function drawCover(ctx: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, w: number, h: number) {
  if (!sw || !sh) return;
  const scale = Math.max(w / sw, h / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
}
