"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { drive, START } from "./stage/drive-store";

/** stand still in the middle of the match world while driving */
const stand = () => {
  const top = document.getElementById("match")!.getBoundingClientRect().top + scrollY;
  scrollTo({ top: top + innerHeight * 1.4, behavior: "instant" });
};

/** the match world fills the window */
const here = () => {
  const { top, bottom } = document.getElementById("match")!.getBoundingClientRect();
  return top <= 0 && bottom >= innerHeight;
};

export default function Drive() {
  const s = useSyncExternalStore(drive.subscribe, drive.get, () => START);
  const result = useRef<HTMLDivElement>(null);
  const on = s.mode !== "watch";

  useEffect(() => {
    document.documentElement.toggleAttribute("data-driving", on);
    if (!on) return;
    const listeners = new AbortController();
    const { signal } = listeners;
    addEventListener("keydown", (e) => e.code === "Escape" && drive.stop(), { signal });
    // a phone that is turned stays in the match, the browser's back button leaves it
    addEventListener("resize", stand, { signal });
    addEventListener("scroll", () => here() || drive.stop(), { signal });
    return () => listeners.abort();
  }, [on]);

  useEffect(() => {
    // not its first button: whoever still holds the fire key would press it
    if (s.mode === "done") result.current?.focus({ preventScroll: true });
  }, [s.mode]);

  const start = (free: boolean) => {
    stand();
    drive.start(free);
    (document.activeElement as HTMLElement | null)?.blur();
  };
  const { score } = s;

  return (
    <>
      {!on && (
        <div className="copy show" data-on data-from="-1">
          <h2>BIOBUZZ driving simulator</h2>
          <p role="status">{s.say || "Our robot, the full field, two minutes. Keys, thumbs or a gamepad."}</p>
          <p className="go">
            <button className="button" type="button" onClick={() => start(false)}>
              Drive a match
            </button>
            <button className="button quiet" type="button" onClick={() => start(true)}>
              Practice
            </button>
          </p>
        </div>
      )}

      {on && (
        <div className="hud" data-solid>
          <dl>
            <div>
              <dt>{s.free ? "Practice" : "Time"}</dt>
              <dd data-late={(!s.free && s.time <= 20) || undefined}>
                {s.free ? "Free" : `${Math.floor(s.time / 60)}:${String(s.time % 60).padStart(2, "0")}`}
              </dd>
            </div>
            <div>
              <dt>Points</dt>
              <dd>{score.total}</dd>
            </div>
            <div>
              <dt>HIVE tips</dt>
              <dd>{score.tips}</dd>
            </div>
          </dl>
          <div className="load" role="img" aria-label={`${s.held} of 4 POLLEN on board`}>
            {[0, 1, 2, 3].map((i) => (
              <i key={i} data-full={i < s.held || undefined} />
            ))}
          </div>
          <p className="buttons">
            <button type="button" className="view" onClick={() => drive.set({ own: !s.own })}>
              {s.own ? "Go field-centric" : "Go robot-centric"}
              <kbd>C</kbd>
            </button>
            <button type="button" className="view" onClick={() => drive.set({ close: !s.close })}>
              {s.close ? "Whole field" : "Closer"}
              <kbd>V</kbd>
            </button>
            <button type="button" onClick={() => drive.set({ sound: !s.sound })}>
              {s.sound ? "Sound off" : "Sound on"}
            </button>
            <button type="button" onClick={() => drive.stop()}>
              Leave
            </button>
          </p>
        </div>
      )}

      {s.mode === "drive" && (
        <>
          <p className="say" role="status" data-on={s.say ? "" : undefined}>
            {s.say}
          </p>
          <Dial down={s.down} />
          <ul className="keys">
            <li>
              <kbd>W</kbd>
              <kbd>A</kbd>
              <kbd>S</kbd>
              <kbd>D</kbd> drive
            </li>
            <li>
              <kbd>←</kbd>
              <kbd>→</kbd> turn
            </li>
            <li>
              <kbd>R</kbd> ramp
            </li>
            <li>
              <kbd>Space</kbd> fire
            </li>
            <li>
              <kbd>Shift</kbd> slow
            </li>
          </ul>
          <Thumbs down={s.down} />
        </>
      )}

      {s.mode === "done" && (
        <div className="result" data-solid tabIndex={-1} ref={result}>
          <h2>{score.total} points</h2>
          <dl>
            {[
              ["HIVE tips", `${score.tips} × 20`, score.tips * 20],
              ["Left in the raised CELL", `${score.cell / 2} × 2`, score.cell],
              ["In our GARDEN", `${score.garden} × 1`, score.garden],
              ["Parked", "", score.park],
            ].map(([what, sum, points]) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>{sum}</dd>
                <dd>{points}</dd>
              </div>
            ))}
          </dl>
          {s.best > score.total && <p>Your best is {s.best}.</p>}
          <p className="go">
            <button className="button" type="button" onClick={() => start(false)}>
              Drive again
            </button>
            <a className="button quiet" href="#sponsor" onClick={() => drive.stop()}>
              Sponsor this robot
            </a>
            <button className="button quiet" type="button" onClick={() => drive.stop()}>
              Leave
            </button>
          </p>
        </div>
      )}
    </>
  );
}

/** The robot from above, intake up: where the turret points, how far it can go, and the ramp. */
function Dial({ down }: { down: boolean }) {
  const needle = useRef<SVGGElement>(null);
  const angle = useRef<HTMLElement>(null);
  const ramp = useRef<SVGRectElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const { turret, ramp: up, reach } = drive.live;
      const d = (turret * 180) / Math.PI;
      needle.current?.setAttribute("transform", `rotate(${(-d).toFixed(1)})`);
      if (angle.current) angle.current.textContent = `${Math.round(d)}°`;
      // seen from above a raised ramp is short
      const long = 6 + 22 * Math.cos((Math.min(90, up) * Math.PI) / 180);
      ramp.current?.setAttribute("height", long.toFixed(1));
      ramp.current?.setAttribute("y", (-30 - long).toFixed(1));
      box.current?.toggleAttribute("data-end", !reach);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="dial" ref={box}>
      <svg viewBox="-64 -64 128 128" aria-hidden="true">
        <path className="travel" d={arc(54)} />
        <rect className="chassis" x="-22" y="-30" width="44" height="58" />
        <rect className="ramp" ref={ramp} x="-19" y="-58" width="38" height="28" />
        <g ref={needle}>
          <circle r="13" />
          <path d="M-5 0H5L3 50H-3z" />
        </g>
      </svg>
      <dl>
        <div>
          <dt>Turret</dt>
          <dd>
            <span ref={angle as React.RefObject<HTMLSpanElement>}>0°</span>
          </dd>
        </div>
        <div>
          <dt>Ramp</dt>
          <dd>{down ? "Down" : "Up"}</dd>
        </div>
      </dl>
    </div>
  );
}

/** the turret's travel: 162 degrees either way from the rear, which is at the bottom */
function arc(r: number) {
  const a = (162 * Math.PI) / 180;
  const at = (t: number) => `${(Math.sin(t) * r).toFixed(1)} ${(Math.cos(t) * r).toFixed(1)}`;
  return `M${at(-a)}A${r} ${r} 0 1 0 ${at(a)}`;
}

function Thumbs({ down }: { down: boolean }) {
  return (
    <div className="thumbs" data-solid>
      <Stick
        label="Drive"
        move={(x, y) => {
          drive.stick.x = x;
          drive.stick.y = y;
        }}
      />
      <div className="right">
        <button type="button" className="ramp-key" aria-pressed={down} onClick={() => drive.set({ down: !down })}>
          {down ? "Raise ramp" : "Lower ramp"}
        </button>
        <button
          type="button"
          className="fire"
          onPointerDown={() => (drive.stick.fire = true)}
          onPointerUp={() => (drive.stick.fire = false)}
          onPointerCancel={() => (drive.stick.fire = false)}
          onPointerLeave={() => (drive.stick.fire = false)}
        >
          Fire
        </button>
        <Stick label="Turn" flat move={(x) => (drive.stick.turn = x)} />
      </div>
    </div>
  );
}

function Stick({ label, flat, move }: { label: string; flat?: boolean; move: (x: number, y: number) => void }) {
  const pad = useRef<HTMLDivElement>(null);
  const show = (x: number, y: number) => {
    const r = pad.current!.clientWidth / 2;
    pad.current!.style.setProperty("--x", `${x * r * 0.55}px`);
    pad.current!.style.setProperty("--y", `${-y * r * 0.55}px`);
    move(x, y);
  };
  const at = (e: React.PointerEvent) => {
    const b = pad.current!.getBoundingClientRect();
    const r = b.width / 2;
    const x = (e.clientX - b.left - r) / (r * 0.8);
    const y = flat ? 0 : -(e.clientY - b.top - b.height / 2) / (r * 0.8);
    const n = Math.max(1, Math.hypot(x, y));
    show(x / n, y / n);
  };
  const rest = () => show(0, 0);
  return (
    <div
      className={flat ? "stick flat" : "stick"}
      ref={pad}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        at(e);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && at(e)}
      onPointerUp={rest}
      onPointerCancel={rest}
    >
      <span>{label}</span>
    </div>
  );
}
