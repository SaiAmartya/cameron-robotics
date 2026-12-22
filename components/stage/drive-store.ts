import type { Score } from "./sim/sim.ts";

/** What the picture and the buttons of the driving simulator tell each other. */
export type Drive = {
  mode: "watch" | "drive" | "done";
  /** no clock */
  free: boolean;
  time: number;
  score: Score;
  best: number;
  held: number;
  /** the ramp is asked to be down */
  down: boolean;
  /** the stick follows the robot instead of the field */
  own: boolean;
  close: boolean;
  /** a short hint for the driver, or nothing */
  say: string;
  sound: boolean;
};

export const START: Drive = {
  mode: "watch",
  free: false,
  time: 120,
  score: { tips: 0, cell: 0, garden: 0, park: 0, total: 0 },
  best: 0,
  held: 4,
  down: false,
  own: false,
  close: false,
  say: "",
  sound: true,
};

let state = START;
const listeners = new Set<() => void>();

export const drive = {
  get: () => state,
  set(next: Partial<Drive>) {
    if (Object.entries(next).every(([k, v]) => state[k as keyof Drive] === v)) return;
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  /** thumbs: x to the right, y away from the driver, turn clockwise */
  stick: { x: 0, y: 0, turn: 0, fire: false },
  /** how the robot stands right now, for the dial: read every frame, not announced */
  live: { turret: 0, ramp: 0, h: 0, reach: true },
  /** pressed before the field was loaded: the match world starts it when it is there */
  asked: undefined as boolean | undefined,
  start: ask,
  stop: () => {},
  /** the match world has gone */
  reset() {
    drive.stop();
    drive.asked = undefined;
    drive.start = ask;
    drive.stop = () => {};
  },
};

function ask(free: boolean) {
  drive.asked = free;
  drive.set({ say: "Loading the field…" });
}
