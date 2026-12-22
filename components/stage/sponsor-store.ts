export type Level = "bronze" | "silver" | "gold";
export type Try = { level: Level; name: string; image: HTMLImageElement | null };

/** What a visitor is trying on the robot. It never leaves the page. */
let state: Try = { level: "gold", name: "", image: null };
export const NOTHING = state;
const listeners = new Set<() => void>();

export const tryOn = {
  get: () => state,
  set(next: Partial<Try>) {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};
