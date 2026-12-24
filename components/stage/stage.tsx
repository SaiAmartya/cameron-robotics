"use client";

import { useEffect, useRef, useState } from "react";
import { Stage as Engine } from "./engine";

/** how often a graphics chip that dropped the picture gets another try */
const TRIES = 2;

export default function Stage() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<"loading" | "on" | "off">("loading");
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
        // the engine measures the page in the layout it is going to have
        document.documentElement.dataset.stage = "loading";
        engine = new Engine(el, document.querySelector("main")!, () => !over() && setPhase("on"));
        if (process.env.NODE_ENV === "development") Object.assign(window, { stage: engine });
        const small = matchMedia("(pointer: coarse)").matches || innerWidth < 820;
        await engine.start(small);
      } catch (error) {
        if (over()) return;
        console.error(error);
        place.current = reading();
        stop();
        setPhase("off");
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
        setPhase("off");
      },
      { signal },
    );
    el.addEventListener(
      "webglcontextrestored",
      () => {
        if (lost > TRIES) return;
        place.current = reading();
        setPhase("loading");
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
    document.documentElement.dataset.stage = phase;
    if (!place.current) return;
    place.current.scrollIntoView({ behavior: "instant" });
    if (phase !== "loading") place.current = null;
  }, [phase]);

  return (
    <>
      <canvas ref={canvas} className="stage" aria-hidden="true" />
      <div className="loader" aria-hidden="true" />
    </>
  );
}

/** the section in the middle of the window */
function reading() {
  const open = document.querySelector('.pin[data-state="open"]');
  if (open && document.documentElement.dataset.stage !== "off") return open.closest("section");
  return [...document.querySelectorAll("main section")].find((s) => s.getBoundingClientRect().bottom > innerHeight / 2) ?? null;
}
