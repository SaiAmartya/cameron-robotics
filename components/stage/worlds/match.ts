import * as THREE from "three";
import { aim, damp, keys, mix, onScreen, SHORT, smooth, Studio, studioLight, type Frame, type World } from "../look";
import { packMesh, runs, type Pack } from "../pack";
import { Field } from "../field";
import { Robot } from "../robot";
import { drive } from "../drive-store";
import { sound } from "../sound";
import * as F from "../sim/facts.ts";
import { Pilot } from "../sim/pilot.ts";
import { Sim, sticks, type Command, type Sticks } from "../sim/sim.ts";

const TILE = 0.5969;
export const BLUE_NECTAR = "#1233d6";
/** TELEOP, seconds */
const MATCH = 120;
const KEYS = /^(Key[WASDQERCV]|Arrow|Space|Shift)/;

/** The BIOBUZZ field with our robot on it. A pilot shows it off until somebody takes over. */
export class Match implements World {
  readonly studio: Studio;
  private robot?: Robot;
  private field?: Field;
  private pollen?: THREE.InstancedMesh;
  private nectar?: THREE.InstancedMesh;
  private blue?: THREE.InstancedMesh;
  private tiles: THREE.ShaderMaterial;
  private sim = new Sim();
  private pilot = new Pilot();
  private turns: THREE.Quaternion[] = [];
  private keys = new Set<string>();
  private pad: boolean[] = [];
  private clock = MATCH;
  private rest = 0;
  private frozen = false;
  private shown = false;
  private listeners?: AbortController;
  private eye = 0;
  private near = 0;
  private follow = new THREE.Vector3(0, -0.5, 0.2);
  private shake = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    const s = (this.studio = new Studio(
      { near: "#3fcf4b", far: "#0b7f34", shadow: "#02300f", shadowOpacity: 0.55, glow: [0.1, 0.1, 1.25] },
      { shadowArea: 2.7, shadowSize: 3072 },
    ));
    s.scene.environment = studioLight(renderer, { wall: "#7fdc86", floor: "#2c9a45", wallLevel: 0.6, key: 0.85 });
    s.scene.environmentIntensity = 0.85;
    s.sun.position.set(-2.2, -1.6, 4.2);
    s.sun.intensity = 2.6;
    this.tiles = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      uniforms: { uReach: { value: 0 }, uLine: { value: new THREE.Color("#04551f") }, uTile: { value: new THREE.Color("#2fbf45") } },
      vertexShader: "varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: /* glsl */ `
        varying vec2 p; uniform float uReach; uniform vec3 uLine, uTile;
        void main(){
          vec2 t = p / ${TILE}; vec2 w = fwidth(t);
          vec2 d = abs(fract(t - .5) - .5);
          vec2 l = 1. - smoothstep(vec2(.0045), .0045 + w * 1.2, d);
          float line = max(l.x, l.y) * .55;
          float here = 1. - smoothstep(uReach - .3, uReach, length(p));
          float inside = step(max(abs(p.x), abs(p.y)), 1.8);
          vec2 c = floor(t); float alt = mod(c.x + c.y, 2.);
          gl_FragColor = vec4(mix(uTile, uLine, line), here * inside * mix(.16 + .1 * alt, .8, line));
          #include <colorspace_fragment>
        }`,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 3.7), this.tiles);
    floor.renderOrder = -20;
    s.scene.add(floor);
  }

  attach(robot: Pack, field: Pack, glass: Pack, pollen: Pack, nectar: Pack) {
    const scene = this.studio.scene;
    this.robot = new Robot(robot);
    this.robot.contact.material.uniforms.uColor.value.set("#012b0d");
    this.field = new Field(field, glass);
    const swarm = (pack: Pack, n: number, tint?: string) => {
      const { mesh, uniforms } = packMesh(pack);
      if (tint) {
        uniforms.uTint.value.set(tint);
        uniforms.uTintAmount.value = 1;
      }
      const m = new THREE.InstancedMesh(mesh.geometry, mesh.material, n);
      m.customDepthMaterial = mesh.customDepthMaterial;
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      runs(m, pack);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(m);
      return m;
    };
    this.pollen = swarm(pollen, 40);
    this.nectar = swarm(nectar, 3);
    this.blue = swarm(nectar, 3, BLUE_NECTAR);
    [0.3497, 0.4416, 0.5336].forEach((x, i) => this.blue!.setMatrixAt(i, M.makeTranslation(x, 0.2415, 1.2685)));
    scene.add(this.robot.root, this.field.group);
    this.turns = this.sim.pieces.map(() => new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, 0)));
    drive.start = (free) => this.start(free);
    drive.stop = () => this.stop();
    const at = document.getElementById("match")!.getBoundingClientRect();
    if (drive.asked !== undefined && at.top <= 0 && at.bottom >= innerHeight) this.start(drive.asked);
    else drive.set({ say: "" });
    drive.asked = undefined;
  }

  get ready() {
    return !!this.field;
  }

  /** the field did not load */
  missing() {
    drive.start = () => drive.set({ say: "The field did not load. Reload the page to try again." });
    if (drive.asked !== undefined) drive.start(false);
    drive.asked = undefined;
  }

  private start(free: boolean) {
    this.sim.reset();
    this.clock = MATCH;
    this.rest = 0;
    this.keys.clear();
    this.listeners?.abort();
    this.listeners = new AbortController();
    const signal = this.listeners.signal;
    const held = (e: KeyboardEvent, on: boolean): void => {
      if (e.code === "Escape") return on ? drive.stop() : undefined;
      if (e.metaKey || e.ctrlKey || e.altKey || !KEYS.test(e.code)) return;
      if (e.code === "Space" && (e.target as HTMLElement).closest?.("button")) (e.target as HTMLElement).blur();
      e.preventDefault();
      if (!on) {
        this.keys.delete(e.code);
        return;
      }
      if (!e.repeat) {
        if (e.code === "KeyR") drive.set({ down: !drive.get().down });
        if (e.code === "ArrowDown") drive.set({ down: true });
        if (e.code === "ArrowUp") drive.set({ down: false });
        if (e.code === "KeyC") drive.set({ own: !drive.get().own });
        if (e.code === "KeyV") drive.set({ close: !drive.get().close });
      }
      this.keys.add(e.code);
    };
    addEventListener("keydown", (e) => held(e, true), { signal });
    addEventListener("keyup", (e) => held(e, false), { signal });
    addEventListener("blur", () => this.keys.clear(), { signal });
    sound.wake();
    drive.set({ mode: "drive", free, down: false, time: MATCH, held: F.FULL, score: this.sim.score(), say: "" });
  }

  private stop() {
    this.listeners?.abort();
    this.keys.clear();
    Object.assign(drive.stick, { x: 0, y: 0, turn: 0, fire: false });
    sound.motor(0);
    if (drive.get().mode !== "watch") this.show();
    drive.set({ mode: "watch", say: "" });
  }

  private show() {
    this.sim.reset();
    this.pilot.reset();
    this.rest = 0;
  }

  get busy() {
    return drive.get().mode === "drive";
  }

  get restless() {
    // after the end it runs on until the last ball lies still: it may still count
    const { mode } = drive.get();
    return mode === "drive" || (mode === "watch" && !this.frozen) || (mode === "done" && !this.sim.quiet);
  }

  door(): [number, number] {
    const [x, y] = onScreen(P.set(-F.HIVE_X, 0, 1.2), this.studio.camera);
    return [x, y];
  }

  /** what the driver asks for: keys, a gamepad laid out like the robot's own, or thumbs */
  private driver(): Command {
    const k = (...c: string[]) => +c.some((x) => this.keys.has(x));
    const { stick } = drive;
    const s: Sticks = {
      forward: k("KeyW") - k("KeyS") + stick.y,
      left: k("KeyA") - k("KeyD") - stick.x,
      turn: k("KeyQ", "ArrowLeft") - k("KeyE", "ArrowRight") - stick.turn,
      slow: !!k("ShiftLeft", "ShiftRight"),
    };
    let fire = !!k("Space") || stick.fire;
    let dock = false;
    const pad = navigator.getGamepads?.().find((p) => p?.connected);
    if (pad) {
      const now = pad.buttons.map((b) => b.pressed || b.value > 0.5);
      const hit = (i: number) => now[i] && !this.pad[i];
      s.left -= pad.axes[0] ?? 0;
      s.forward -= pad.axes[1] ?? 0;
      s.turn -= pad.axes[2] ?? 0;
      if (now[9] && hit(4)) drive.set({ own: !drive.get().own });
      s.slow ||= now[4] && !now[9];
      fire ||= now[5] || now[7];
      dock = now[2];
      if (hit(13)) drive.set({ down: true });
      if (hit(12)) drive.set({ down: false });
      this.pad = now;
    }
    // keys: a corner is not faster than a side
    const n = Math.max(1, Math.hypot(s.forward, s.left));
    s.forward /= n;
    s.left /= n;
    s.robotCentric = drive.get().own;
    return { ...sticks(s, this.sim.h), rampDown: drive.get().down || dock, fire };
  }

  private step(dt: number) {
    const { sim } = this;
    const { mode, free } = drive.get();
    const command = mode === "drive" ? this.driver() : mode === "watch" ? this.pilot.drive(sim, dt) : STILL;
    if (mode === "done") command.rampDown = sim.ramp < 45;
    sim.run(dt, command);
    for (const n of sim.noises) {
      if (n.kind === "tip" || (n.kind === "bump" && n.speed! > 0.7)) this.shake = Math.max(this.shake, n.kind === "tip" ? 1 : 0.45);
      if (mode !== "watch") sound.play(n);
    }
    sim.noises.length = 0;
    if (mode === "watch") {
      // it has emptied the field: set it up again
      this.rest = this.pilot.done ? this.rest + dt : 0;
      if (this.rest > 3) this.show();
      return;
    }
    const score = sim.score();
    const last = drive.get().score;
    if ((Object.keys(score) as (keyof typeof score)[]).some((k) => score[k] !== last[k])) drive.set({ score });
    if (mode === "done") drive.set({ best: Math.max(drive.get().best, score.total) });
    sound.motor(Math.hypot(sim.vx, sim.vy) + Math.abs(sim.w) * 0.25);
    if (mode === "done") return;
    if (!free) this.clock -= dt;
    drive.set({ time: Math.max(0, Math.ceil(this.clock)), held: sim.load.length, say: this.hint() });
    if (this.clock > 0) return;
    sound.end();
    sound.motor(0);
    drive.set({ mode: "done", say: "" });
    this.listeners?.abort();
    this.keys.clear();
  }

  private hint(): string {
    const { sim } = this;
    const { down, free } = drive.get();
    const flower = F.FLOWERS.reduce((d, f) => Math.min(d, Math.hypot(f.x - sim.x, f.y - sim.y)), 9);
    if (sim.jammed) return down ? "No room to lower the ramp" : "Back out, then raise the ramp";
    if (!free && this.clock < 15 && !sim.parked && !sim.load.length) return "Park in the LOADING ZONE";
    if (down && flower > 0.95 && sim.ramp < 5) return "Raise the ramp";
    if (!sim.load.length) return down ? (sim.dock() < 0 ? "Drive the ramp under the FLOWER" : "") : "Lower the ramp at a FLOWER";
    if (sim.load.length < F.FULL && !this.keys.has("Space") && !drive.stick.fire) return "";
    switch (sim.hold) {
      case "side":
        return "Go round to the raised side";
      case "near":
        return "Too close";
      case "far":
        return "Too far";
      case "turret":
        return "Turret at its limit: turn the robot";
      case "fast":
        return "Slow down to fire";
      case null:
        return sim.load.length === F.FULL ? "Fire" : "";
    }
    return "";
  }

  update(f: Frame) {
    const wide = f.aspect > 1;
    const { mode, close } = drive.get();
    const driving = mode !== "watch";
    this.eye = f.still ? +driving : damp(this.eye, +driving, 3.2, f.dt);
    this.near = damp(this.near, +close, 5, f.dt);
    const e = smooth(0, 1, this.eye);
    const lean = f.still ? 0 : 1;
    const { sim } = this;
    this.frozen = f.still;

    if (this.robot && this.field) {
      if (!driving && f.enter < 0.2 && this.shown) this.show();
      this.shown = f.enter >= 0.2;
      if (driving || (!f.still && f.enter > 0.5)) this.step(f.dt);
      const { robot } = this;
      robot.place(sim.x, sim.y, sim.h);
      const c = Math.cos(sim.h);
      const n = Math.sin(sim.h);
      robot.drive(c * sim.vy - n * sim.vx, c * sim.vx + n * sim.vy, sim.w, f.dt);
      robot.yaw = Math.PI + sim.turret;
      robot.hood = sim.hood;
      robot.ramp = sim.ramp;
      robot.spin(sim.load.length < F.FULL || sim.volley ? 22 : 0, sim.load.length ? 120 : 60, f.dt);
      robot.pose();
      const reach = f.enter < 1 ? mix(0.7, 3.2, smooth(0.25, 1, f.enter)) : 99;
      this.field.reach = f.still ? 99 : reach;
      this.tiles.uniforms.uReach.value = f.still ? 99 : reach;
      this.field.tiltRed = sim.tilt;
      this.field.pose();
      this.draw(f.dt);
      Object.assign(drive.live, { turret: sim.turret, ramp: sim.ramp, h: sim.h, reach: sim.hold !== "turret" });
    }

    // the driver's place is behind the red wall; the closer view keeps that direction, so the sticks stay right
    const k = this.near;
    P.set(mix(sim.x * 0.3 - 0.1, sim.x + 0.12, k), mix(sim.y * (wide && f.height >= SHORT ? 0.3 : 0.55), sim.y, k), 0.45);
    this.follow.lerp(P, 1 - Math.exp(-f.dt * mix(3, 6, k)));
    const [az, el, r] = keys(f.p, [
      [0, 28, 24, 1.62],
      [0.5, 52, 30, 1.72],
      [1, 78, 34, 1.75],
    ]);
    const sway = Math.sin(f.time * 0.17) * 8 * lean;
    aim(
      this.studio.camera,
      {
        target: [mix(0, this.follow.x, e), mix(0, this.follow.y, e), mix(0.42, mix(0.42, 0.3, k), e)],
        az: mix(az + sway + f.px * 4 * lean, 90, e),
        el: mix(el, mix(wide ? 33 : 48, 38, k), e),
        r: mix(r * (wide ? 1 : 0.9), mix(wide ? 1.5 : 1.2, wide ? 0.72 : 0.62, k), e),
        fov: 30,
        shift: [wide ? mix(0.32, 0, e) : 0, mix(wide ? 0.06 : 0.2, 0.02, e)],
      },
      f,
    );
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - f.dt * 1.6);
      const a = this.shake * this.shake * 0.012 * lean;
      this.studio.camera.position.z += Math.sin(f.time * 70) * a;
      this.studio.camera.updateMatrixWorld();
    }
  }

  private draw(dt: number) {
    let a = 0;
    let b = 0;
    this.sim.pieces.forEach((o, i) => {
      const q = this.turns[i];
      const n = Math.hypot(o.w.x, o.w.y, o.w.z);
      if (n > 1e-3) q.premultiply(Q.setFromAxisAngle(P.set(o.w.x / n, o.w.y / n, o.w.z / n), n * dt));
      M.compose(P.set(o.p.x, o.p.y, o.p.z), q, ONE);
      if (o.nectar) this.nectar!.setMatrixAt(b++, M);
      else this.pollen!.setMatrixAt(a++, M);
    });
    this.pollen!.instanceMatrix.needsUpdate = this.nectar!.instanceMatrix.needsUpdate = true;
  }
}

const STILL: Command = { vx: 0, vy: 0, turn: 0, rampDown: false, fire: false };
const P = new THREE.Vector3();
const Q = new THREE.Quaternion();
const M = new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1);
