"use client";
import { ArrowRight, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

export interface TourStep {
  selector: string;
  title: string;
  description: string;
}

export default function SpotlightTour({
  storageKey,
  steps,
  replayEventName = "kargo:replay-tour",
}: {
  storageKey: string;
  steps: TourStep[];
  replayEventName?: string;
}) {
  const [activeSteps, setActiveSteps] = useState<TourStep[]>([]);
  const [idx, setIdx] = useState<number>(-1);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [vp, setVp] = useState({ w: 1200, h: 800 });

  const startTour = useCallback(() => {
    const available = steps.filter((s) => {
      const el = document.querySelector(s.selector);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (available.length === 0) return;
    setActiveSteps(available);
    setIdx(0);
  }, [steps]);

  useEffect(() => {
    if (!steps.length) return;
    const t = setTimeout(() => {
      try {
        if (!localStorage.getItem(storageKey)) startTour();
      } catch {}
    }, 450);
    return () => clearTimeout(t);
  }, [storageKey, steps, startTour]);

  useEffect(() => {
    const onReplay = () => startTour();
    window.addEventListener(replayEventName, onReplay);
    return () => window.removeEventListener(replayEventName, onReplay);
  }, [replayEventName, startTour]);

  const measure = useCallback(() => {
    if (idx < 0 || idx >= activeSteps.length) return;
    const el = document.querySelector(activeSteps[idx].selector) as HTMLElement | null;
    if (!el) return;
    setVp({ w: window.innerWidth, h: window.innerHeight });
    setRect(el.getBoundingClientRect());
  }, [idx, activeSteps]);

  useEffect(() => {
    if (idx < 0 || idx >= activeSteps.length) {
      setRect(null);
      return;
    }
    const el = document.querySelector(activeSteps[idx].selector) as HTMLElement | null;
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
      const t = setTimeout(measure, 220);
      window.addEventListener("resize", measure);
      window.addEventListener("scroll", measure, true);
      return () => {
        clearTimeout(t);
        window.removeEventListener("resize", measure);
        window.removeEventListener("scroll", measure, true);
      };
    }
  }, [idx, activeSteps, measure]);

  function finish() {
    try { localStorage.setItem(storageKey, "done"); } catch {}
    setIdx(-1);
    setRect(null);
  }

  if (idx < 0 || !rect || !activeSteps[idx]) return null;

  const step = activeSteps[idx];
  const pad = 8;
  const top = Math.max(4, rect.top - pad);
  const left = Math.max(4, rect.left - pad);
  const right = Math.min(vp.w - 4, rect.right + pad);
  const bottom = Math.min(vp.h - 4, rect.bottom + pad);
  const width = Math.max(20, right - left);
  const height = Math.max(20, bottom - top);

  const cardW = Math.min(340, vp.w - 24);
  const showAbove = bottom + 210 > vp.h && top > 210;
  const cardTop = showAbove ? Math.max(12, top - 196) : Math.min(vp.h - 196, bottom + 14);
  const targetCenterX = left + width / 2;
  const cardLeft = Math.max(12, Math.min(vp.w - cardW - 12, targetCenterX - cardW / 2));
  const arrowOffset = Math.max(20, Math.min(cardW - 28, targetCenterX - cardLeft - 8));

  return (
    <div className="fixed inset-0 z-50 pointer-events-auto" role="dialog" aria-modal="true" aria-label="Setup tour">
      {/* 4 blurred backdrop panels leaving the highlighted element crystal clear */}
      <div className="fixed left-0 right-0 top-0 bg-black/65 backdrop-blur-[3px]" style={{ height: top }} onClick={finish} />
      <div className="fixed left-0 right-0 bottom-0 bg-black/65 backdrop-blur-[3px]" style={{ top: bottom }} onClick={finish} />
      <div className="fixed left-0 bg-black/65 backdrop-blur-[3px]" style={{ top, height, width: left }} onClick={finish} />
      <div className="fixed right-0 bg-black/65 backdrop-blur-[3px]" style={{ top, height, left: right }} onClick={finish} />

      {/* Emerald spotlight ring */}
      <div
        className="fixed pointer-events-none rounded-lg ring-2 ring-emerald-400 shadow-[0_0_28px_rgba(16,185,129,0.55)] transition-all duration-200"
        style={{ top, left, width, height }}
      />

      {/* Tooltip card with directional arrow */}
      <div
        className="fixed rounded-xl border border-emerald-500/50 bg-[#111216] p-4 text-zinc-100 shadow-2xl transition-all duration-200"
        style={{ top: cardTop, left: cardLeft, width: cardW }}
      >
        <div
          className={`absolute h-3.5 w-3.5 rotate-45 border-emerald-500/50 bg-[#111216] ${
            showAbove ? "-bottom-[8px] border-r border-b" : "-top-[8px] border-l border-t"
          }`}
          style={{ left: arrowOffset }}
        />

        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-400">
            <Sparkles size={11} /> STEP {idx + 1} OF {activeSteps.length}
          </span>
          <button type="button" onClick={finish} className="rounded p-1 text-zinc-400 hover:text-white" aria-label="Skip tour">
            <X size={14} />
          </button>
        </div>

        <h3 className="text-sm font-bold text-white">{step.title}</h3>
        <p className="mt-1 text-xs leading-relaxed text-zinc-300">{step.description}</p>

        <div className="mt-4 flex items-center justify-between gap-2">
          <button type="button" onClick={finish} className="text-xs text-zinc-400 hover:text-white">
            Skip Tour
          </button>
          <div className="flex items-center gap-2">
            {idx > 0 && (
              <button
                type="button"
                onClick={() => setIdx((i) => Math.max(0, i - 1))}
                className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-500"
              >
                Back
              </button>
            )}
            <button
              type="button"
              onClick={() => (idx + 1 < activeSteps.length ? setIdx(idx + 1) : finish())}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              {idx + 1 < activeSteps.length ? "Next" : "Done"}
              <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
