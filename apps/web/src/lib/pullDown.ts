// Pulling an open pop-up down closes it, as in the phone's own apps. The ✕ does the same for
// everyone who doesn't think of pulling, or can't.
import { useEffect, useRef, type RefObject } from "react";

/** Pulled this far, letting go closes it. */
const FAR = 110;
/** Or this fast (pixels a millisecond) over a short way. */
const FLICK = 0.6;

export function usePullDown(sheet: RefObject<HTMLElement>, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    const el = sheet.current!;
    let from: { x: number; y: number; at: number } | null = null;
    let pulling = false;
    let y = 0;
    const move = (to: string, glide: boolean) => {
      el.style.transition = glide ? "transform 0.16s ease-out" : "none";
      el.style.transform = to;
    };
    /** Something under the finger still has to scroll up first, or is being typed in. */
    const busy = (e: TouchEvent) => {
      const at = e.target as HTMLElement;
      if (at.closest(".sheet-top")) return false;
      if (at.closest("input, textarea, select") || el.querySelector("input:focus, textarea:focus")) return true;
      for (let p: HTMLElement | null = at; p; p = p === el ? null : p.parentElement) if (p.scrollTop > 0) return true;
      return false;
    };
    const start = (e: TouchEvent) => {
      const t = e.touches[0]!;
      from = e.touches.length === 1 && !busy(e) ? { x: t.clientX, y: t.clientY, at: e.timeStamp } : null;
      pulling = false;
      y = 0;
    };
    const drag = (e: TouchEvent) => {
      if (!from) return;
      const t = e.touches[0]!;
      const [dx, dy] = [t.clientX - from.x, t.clientY - from.y];
      if (!pulling) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
        // Sideways is a row of days or photos, up is reading on.
        if (dy <= Math.abs(dx) || !e.cancelable) return void (from = null);
        pulling = true;
      }
      e.preventDefault();
      y = Math.max(0, dy);
      move(`translateY(${y}px)`, false);
    };
    const end = (e: TouchEvent) => {
      if (!from || !pulling) return;
      const fast = y > 40 && y / Math.max(1, e.timeStamp - from.at) > FLICK;
      from = null;
      if (e.type === "touchcancel" || !(y > FAR || fast)) return move("", true);
      move("translateY(100%)", true);
      setTimeout(() => {
        latest.current();
        // One that stays open (it couldn't save) comes back up.
        setTimeout(() => el.isConnected && move("", true), 400);
      }, 150);
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", drag, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", drag);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [sheet]);
}
