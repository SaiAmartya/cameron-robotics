import type * as THREE from "three";
import { films } from "@/content/site";
import { Aim } from "./aim";
import { Award } from "./award";
import { Club } from "./club";
import { Films } from "./films";
import { Match } from "./match";
import { Parts } from "./parts";
import { Sponsor } from "./sponsor";

/** Every scene but the first, in a file of its own, so that the first need not wait for them. */
export const make = {
  award: (r: THREE.WebGLRenderer) => new Award(r),
  club: () => new Club(),
  aim: (r: THREE.WebGLRenderer) => new Aim(r),
  match: (r: THREE.WebGLRenderer) => new Match(r),
  parts: (r: THREE.WebGLRenderer) => new Parts(r),
  films: (r: THREE.WebGLRenderer) => new Films(r, films.map((f) => f.id)),
  sponsor: (r: THREE.WebGLRenderer) => new Sponsor(r),
};
export { loadFine } from "../fine";
