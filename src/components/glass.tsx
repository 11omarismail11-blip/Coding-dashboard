"use client";

import { motion, type HTMLMotionProps } from "framer-motion";
import { forwardRef, useEffect, type ReactNode } from "react";

export const spring = { type: "spring", stiffness: 420, damping: 34, mass: 0.8 } as const;
export const softSpring = { type: "spring", stiffness: 260, damping: 30 } as const;

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

/** A Liquid Glass surface: blur, specular rim and cursor sheen come from the .glass class. */
export const Glass = forwardRef<HTMLDivElement, HTMLMotionProps<"div">>(function Glass({ className, ...rest }, ref) {
  return <motion.div ref={ref} className={cx("glass", className)} {...rest} />;
});

/**
 * One document-level pointer listener drives the sheen on every .glass element:
 * it writes --mx/--my relative to each panel and fades the sheen in as the cursor nears it.
 */
export function useGlassSheen() {
  useEffect(() => {
    let raf = 0;
    let x = -9999;
    let y = -9999;
    const tick = () => {
      raf = 0;
      const els = document.querySelectorAll<HTMLElement>(".glass");
      els.forEach((el) => {
        const r = el.getBoundingClientRect();
        const dx = Math.max(r.left - x, 0, x - r.right);
        const dy = Math.max(r.top - y, 0, y - r.bottom);
        const dist = Math.hypot(dx, dy);
        const o = dist === 0 ? 1 : Math.max(0, 1 - dist / 140);
        el.style.setProperty("--mx", `${x - r.left}px`);
        el.style.setProperty("--my", `${y - r.top}px`);
        el.style.setProperty("--sheen-o", o.toFixed(3));
      });
    };
    const onMove = (e: PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const onLeave = () => {
      x = -9999;
      y = -9999;
      if (!raf) raf = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
}

export function IconButton({
  children,
  onClick,
  title,
  active,
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  title?: string;
  active?: boolean;
  className?: string;
}) {
  return (
    <motion.button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      whileHover={{ scale: 1.06 }}
      whileTap={{ scale: 0.92 }}
      transition={spring}
      className={cx(
        "grid h-9 w-9 place-items-center r-chip transition-colors",
        active ? "bg-accent/25 text-ink accent-glow" : "glass-chip text-ink/75 hover:text-ink",
        className,
      )}
    >
      {children}
    </motion.button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-md border hairline bg-ink/5 px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink/60">{children}</kbd>
  );
}

export function StatusDot({ status, pulse }: { status: "online" | "idle" | "offline" | "busy"; pulse?: boolean }) {
  const color = status === "online" ? "#34d399" : status === "busy" ? "rgb(var(--accent-rgb))" : status === "idle" ? "#fbbf24" : "#9ca3af";
  return (
    <span className="relative inline-flex h-2 w-2">
      {pulse && <span className="absolute inset-0 animate-ping rounded-full opacity-70" style={{ background: color }} />}
      <span className="relative h-2 w-2 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
    </span>
  );
}
