"use client";

import { useEffect, useRef, useState } from "react";
import type { Stage as Engine } from "./engine";

/** how often a graphics chip that dropped the picture gets another try */
const TRIES = 2;

export default function Stage() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [progress, setProgress] = useState(0);
  /** where the reader was when the page changed between its two layouts */
  const place = useRef<Element | null>(null);

  useEffect(() => {
    const el = canvas.current!;
    const listeners = new AbortController();
    const { signal } = listeners;
    let engine: Engine | undefined;
    let lost = 0;

    const start = async () => {
      const mine = lost;
      const over = () => signal.aborted || mine !== lost;
      try {
        const { Stage } = await import("./engine");
        if (over()) return;
        // the engine measures the page in the layout it is going to have
        document.documentElement.dataset.stage = "loading";
        engine = new Stage(el, document.querySelector("main")!, (p) => !over() && setProgress(p));
        if (process.env.NODE_ENV === "development") Object.assign(window, { stage: engine });
        const small = matchMedia("(pointer: coarse)").matches || innerWidth < 820;
        await engine.start(small);
      } catch (error) {
        if (over()) return;
        console.error(error);
        setProgress(-1);
      }
    };
    const stop = () => {
      engine?.stop();
      engine = undefined;
    };

    el.addEventListener(
      "webglcontextlost",
      (e) => {
        e.preventDefault();
        lost++;
        place.current = reading();
        stop();
        setProgress(-1);
      },
      { signal },
    );
    el.addEventListener(
      "webglcontextrestored",
      () => {
        if (lost > TRIES) return;
        place.current = reading();
        setProgress(0);
        void start();
      },
      { signal },
    );
    void start();
    return () => {
      listeners.abort();
      stop();
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.stage = progress < 0 ? "off" : progress < 1 ? "loading" : "on";
    if (!place.current) return;
    place.current.scrollIntoView({ behavior: "instant" });
    if (progress < 0 || progress === 1) place.current = null;
  }, [progress]);

  return (
    <>
      <canvas ref={canvas} className="stage" aria-hidden="true" />
      {/* the logo is 36 blocks high and fills up row by row */}
      <div className="loader" aria-hidden="true" style={{ "--rows": Math.round(progress * 36) } as React.CSSProperties} />
    </>
  );
}

/** the section in the middle of the window */
function reading() {
  const open = document.querySelector('.pin[data-state="open"]');
  if (open && document.documentElement.dataset.stage !== "off") return open.closest("section");
  return [...document.querySelectorAll("main section")].find((s) => s.getBoundingClientRect().bottom > innerHeight / 2) ?? null;
}
