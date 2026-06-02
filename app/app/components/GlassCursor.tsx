"use client";

import { useEffect } from "react";

/**
 * Tracks the pointer over `.card` surfaces and exposes its position as the
 * `--mx` / `--my` custom properties, which `globals.css` uses to render a
 * specular highlight that follows the cursor (Apple "Liquid Glass" style).
 * No-ops on touch / coarse-pointer devices and respects reduced motion.
 */
export function GlassCursor() {
  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || reduced) return;

    function onMove(e: PointerEvent) {
      const card = (e.target as HTMLElement | null)?.closest<HTMLElement>(".card");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
      card.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
    }

    document.addEventListener("pointermove", onMove, { passive: true });
    return () => document.removeEventListener("pointermove", onMove);
  }, []);

  return null;
}
