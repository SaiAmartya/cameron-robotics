import * as THREE from "three";
import { Develop } from "./develop";
import { loadFine } from "./fine";
import { clamp, SHORT, type Frame, type World } from "./look";
import { loadPack } from "./pack";
import { Aim } from "./worlds/aim";
import { Award } from "./worlds/award";
import { Club } from "./worlds/club";
import { Films } from "./worlds/films";
import { Match } from "./worlds/match";
import { Parts } from "./worlds/parts";
import { Sponsor } from "./worlds/sponsor";
import { Title } from "./worlds/title";
import { drive } from "./drive-store";
import { tryOn } from "./sponsor-store";
import { films, plates } from "@/content/site";

type Slot = {
  world: World | null;
  section: HTMLElement;
  pin: HTMLElement;
  top: number;
  open: number;
  close: number;
  shown: string;
};

const OPEN = 0.9;
/** the most pixels a moving picture and one at rest get */
const LIVE = 5.2e6;
const FINE = 6.5e6;
/** seconds without a touch until a scene may come to rest, and until even the ones that play by themselves do */
const CALM = 1.3;
const ASLEEP = 90;

type Worlds = { title: Title; parts: Parts; aim: Aim; match: Match; award: Award; films: Films; club: Club; sponsor: Sponsor; join: Title };

const MAKE: { [K in keyof Worlds]: (r: THREE.WebGLRenderer) => Worlds[K] } = {
  title: (r) => new Title(r, { wide: ["CAMERON", "ROBOTICS"], tall: ["CAM", "ERON", "ROBO", "TICS"] }),
  parts: (r) => new Parts(r),
  aim: (r) => new Aim(r),
  match: (r) => new Match(r),
  award: (r) => new Award(r),
  films: (r) => new Films(r, films.map((f) => f.id)),
  club: () => new Club(),
  sponsor: (r) => new Sponsor(r),
  join: (r) => new Title(r, { wide: ["BUILD", "WITH US"], tall: ["BUILD", "WITH US"], closing: true }),
};
/** as they come up on the page */
const ORDER = ["award", "club", "aim", "match", "parts", "films", "sponsor", "join"] as const;

/**
 * One canvas behind the whole page. Every <section data-world> owns a stretch of the
 * scroll bar; between two of them a hexagon opens, in the picture and in the text alike.
 */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  private slots: Slot[] = [];
  private worlds = {} as Worlds;
  private timed: { el: HTMLElement; from: number; to: number; on: boolean }[][] = [];
  private notes: { el: HTMLElement; line: SVGLineElement; dot: SVGCircleElement }[] = [];
  private tickets: HTMLElement[] = [];
  private raf = 0;
  private last = 0;
  private scroll = -1;
  private width = 1;
  private height = 1;
  private low = 1;
  private pointer = { x: 0, y: 0, tx: 0, ty: 0, seen: false };
  private still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private hole = new THREE.Scene();
  private flat = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  private holeShape = new THREE.BufferGeometry();
  private rimShape = new THREE.BufferGeometry();
  private rim: THREE.Mesh;
  private mask: THREE.Mesh;
  private cover: HTMLElement | null;
  /** pixels per CSS pixel while things move; it follows what the machine can do */
  private ratio = 1;
  private cap = 1;
  private dense = devicePixelRatio;
  private coarse = matchMedia("(pointer: coarse)").matches;
  /** the last frames' times, and the calm half seconds in a row */
  private times: number[] = [];
  private steady = 0;
  /** the pixels and the time per frame before a row of cuts, and how long to leave it after cuts that did not help */
  private tried: { ratio: number; ms: number } | null = null;
  private hold = 0;
  private settled = false;
  /** the worlds' own time, which runs out when nobody touches anything */
  private clock = 0;
  private pace = 1;
  private touched = 0;
  private scrolled = false;
  /** where the page was a frame ago */
  private target = -1;
  /** a picture between two worlds that has come to rest */
  private parked = false;
  private player: HTMLDialogElement | null;
  private develop: Develop;
  private listeners = new AbortController();

  constructor(
    private canvas: HTMLCanvasElement,
    private page: HTMLElement,
    private report: (progress: number) => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: "high-performance" });
    const r = this.renderer;
    r.autoClear = false;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.cap = this.ratio = this.most();
    this.develop = new Develop(r);
    this.cover = page.querySelector("[data-cover]");
    this.player = page.querySelector("dialog");

    const vertex = "void main(){ gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }";
    this.holeShape.setAttribute("position", new THREE.BufferAttribute(new Float32Array(18), 3));
    this.holeShape.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
    this.mask = new THREE.Mesh(
      this.holeShape,
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: "void main(){ gl_FragColor = vec4(0.); }",
        colorWrite: false,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        stencilWrite: true,
        stencilRef: 1,
        stencilZPass: THREE.ReplaceStencilOp,
      }),
    );
    this.rimShape.setAttribute("position", new THREE.BufferAttribute(new Float32Array(36), 3));
    const strip: number[] = [];
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      strip.push(i, j, i + 6, j, j + 6, i + 6);
    }
    this.rimShape.setIndex(strip);
    this.rim = new THREE.Mesh(
      this.rimShape,
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: "uniform vec3 c; void main(){ gl_FragColor = vec4(c, 1.);\n#include <colorspace_fragment>\n}",
        uniforms: { c: { value: new THREE.Color("#ffc21a") } },
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    this.mask.frustumCulled = this.rim.frustumCulled = false;
    this.hole.add(this.mask, this.rim);

    const signal = this.listeners.signal;
    addEventListener("resize", () => this.measure(), { signal });
    addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerType === "touch") return;
        this.pointer.tx = (e.clientX / this.width) * 2 - 1;
        this.pointer.ty = 1 - (e.clientY / this.height) * 2;
        this.pointer.seen = true;
      },
      { signal, passive: true },
    );
    for (const type of ["pointermove", "pointerdown", "touchmove", "keydown", "input", "change", "click", "wheel"])
      addEventListener(type, () => this.touch(), { signal, passive: true, capture: true });
    signal.addEventListener("abort", tryOn.subscribe(() => this.touch()));
    THREE.DefaultLoadingManager.onLoad = () => this.touch();
    page.addEventListener("click", (e) => this.click(e), { signal });
    page.addEventListener("focusin", (e) => this.reveal(e.target as HTMLElement), { signal });
  }

  /** the most pixels per CSS pixel worth drawing while things move */
  private most() {
    return Math.min(devicePixelRatio, this.coarse ? 1.75 : 2);
  }

  /** build the worlds, show the first as soon as its models are here, then fetch the rest */
  async start(lite: boolean) {
    const r = this.renderer;
    this.build();
    this.measure();
    this.raf = requestAnimationFrame(this.frame);
    const { title } = this.worlds;
    const [robot, pollen] = await Promise.all([
      loadPack(lite ? "/3d/robot-lite" : "/3d/robot", (f) => this.report(f * 0.95)),
      loadPack("/3d/pollen"),
    ]);
    const { signal } = this.listeners;
    if (signal.aborted) return;
    title.attach(robot, pollen);
    await r.compileAsync(title.studio.scene, title.studio.camera);
    if (signal.aborted) return;
    this.report(1);
    title.ready = true;

    // the rest, one at a time so that the first scene keeps moving
    for (const name of ORDER) {
      await new Promise((done) => setTimeout(done, 30));
      if (signal.aborted) return;
      this.add(name);
    }
    const { parts, aim, match, award, films: garage, club, sponsor, join } = this.worlds;
    parts.attach(robot, pollen, plates.map((c) => c.at));
    garage.attach(robot);
    sponsor.attach(robot);
    join.attach(robot, pollen);
    this.touch();
    // a model that does not come leaves its own scene without it, not the page without scenes
    const go = async (job: () => Promise<void>) => {
      if (signal.aborted) return;
      await job().catch((error) => signal.aborted || console.warn(error));
      this.touch();
    };
    const compile = async (...worlds: World[]) => {
      this.touch();
      for (const w of worlds) if (!signal.aborted) await r.compileAsync(w.studio.scene, w.studio.camera);
    };
    await go(async () => {
      const swerve = await loadPack("/3d/swerve");
      if (!signal.aborted) award.attach(swerve);
    });
    await go(() => compile(award, club));
    await go(async () => {
      const [field, glass, nectar] = await Promise.all([loadPack("/3d/field"), loadPack("/3d/field-glass"), loadPack("/3d/nectar")]);
      if (signal.aborted) return;
      aim.attach(robot, field, glass, pollen, nectar);
      match.attach(robot, field, glass, pollen, nectar);
      await compile(aim, match);
    });
    if (!match.ready && !signal.aborted) match.missing();
    await go(() => robot.fill());
    if (signal.aborted) return;
    club.load(this.still);
    await go(() => compile(parts, garage, sponsor, join));
    if (signal.aborted) return;
    this.settled = true;
    if (!lite && roomy()) await loadFine(robot, "/3d/robot-fine").catch(() => {});
  }

  private touch() {
    this.touched = performance.now();
  }

  private build() {
    this.slots = [...this.page.querySelectorAll<HTMLElement>("[data-world]")].map((section) => ({
      world: null,
      section,
      pin: section.querySelector<HTMLElement>(".pin")!,
      top: 0,
      open: 0,
      close: 0,
      shown: "",
    }));
    this.add("title");
    this.timed = this.slots.map((s) =>
      [...s.pin.querySelectorAll<HTMLElement>("[data-from]")].map((el) => ({
        el,
        from: Number(el.dataset.from),
        to: Number(el.dataset.to ?? 2),
        on: false,
      })),
    );
    this.tickets = [...this.page.querySelectorAll<HTMLElement>("[data-film]")];
    this.notes = [...this.page.querySelectorAll<HTMLElement>("[data-note]")].map((el, i) => ({
      el,
      line: this.page.querySelectorAll<SVGLineElement>(".leaders line")[i],
      dot: this.page.querySelectorAll<SVGCircleElement>(".leaders circle")[i],
    }));
  }

  private add<K extends keyof Worlds>(name: K) {
    const world = (this.worlds[name] = MAKE[name](this.renderer));
    for (const s of this.slots) if (s.section.dataset.world === name) s.world = world;
    // the pictures of what plays by itself do not keep it awake
    if (world instanceof Club) world.news = () => !world.restless && this.touch();
    if (world instanceof Films) world.open = (i) => dispatchEvent(new CustomEvent("film", { detail: i }));
  }

  /** what is written under each film */
  private marquee() {
    this.worlds.films.frames.forEach((at, k) => {
      const el = this.tickets[k];
      const film = ((at.right - at.left) / 2) * this.width;
      // on a phone the words may be wider than the film
      const width = this.width < 820 || this.height < SHORT ? Math.max(film, Math.min(this.height < SHORT ? 216 : 300, this.width - 40)) : film;
      const left = ((at.left + 1) / 2) * this.width - (width - film) / 2;
      el.style.width = `${width.toFixed(1)}px`;
      el.style.translate = `${left.toFixed(1)}px ${(((1 - at.foot) / 2) * this.height).toFixed(1)}px`;
      el.style.opacity = at.near.toFixed(3);
      el.style.visibility = at.near < 0.05 ? "hidden" : "";
    });
  }

  /** the canvas in as many pixels as asked for, within what the picture may have; true when that changed it, which empties it */
  private size(ratio: number, most: number) {
    const r = Math.min(ratio, Math.sqrt(most / (this.width * this.height)));
    if (this.renderer.getPixelRatio() === r && this.canvas.width === Math.floor(this.width * r) && this.canvas.height === Math.floor(this.height * r)) return false;
    this.renderer.setPixelRatio(r);
    this.renderer.setSize(this.width, this.height, false);
    return true;
  }

  measure() {
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    if (devicePixelRatio !== this.dense) {
      // another screen, or zoomed
      this.dense = devicePixelRatio;
      this.cap = this.ratio = this.most();
    }
    this.develop.wake(true);
    this.touch();
    this.size(this.ratio, LIVE);
    this.flat.right = this.width;
    this.flat.top = this.height;
    this.flat.updateProjectionMatrix();
    const pin = (this.low = this.slots[0]?.pin.offsetHeight ?? innerHeight);
    this.slots.forEach((s, i) => {
      s.top = s.section.getBoundingClientRect().top + scrollY;
      const end = s.top + s.section.offsetHeight - pin;
      const next = this.slots[i + 1];
      s.open = i && !s.section.dataset.under ? s.top + pin * OPEN : s.top + (s.section.dataset.under ? pin : 0);
      s.close = next && !next.section.dataset.under ? end - pin * OPEN : end;
    });
  }

  /** captions that come and go with the scroll, and the name plates that hang beside their parts */
  private captions(i: number, f: Frame) {
    for (const t of this.timed[i]) {
      const on = f.p >= t.from && f.p < t.to;
      if (on !== t.on) {
        t.on = on;
        t.el.toggleAttribute("data-on", on);
      }
    }
    if (this.slots[i].world === this.worlds.films) this.marquee();
    if (this.slots[i].world !== this.worlds.parts) return;
    const narrow = this.width < 820;
    const reach = narrow ? 26 : 90;
    const gap = narrow ? 40 : 58;
    const rise = narrow && this.height > SHORT ? 60 : 24;
    const all = this.worlds.parts.labels.map((l, k) => ({
      ...this.notes[k],
      on: l.on > 0,
      side: l.x < 0 ? -1 : 1,
      x: ((l.x + 1) / 2) * this.width,
      y: ((1 - l.y) / 2) * this.height,
      at: 0,
    }));
    for (const side of [-1, 1]) {
      // one below the other, so that no plate covers the next and no lines cross
      let floor = -Infinity;
      for (const n of all.filter((n) => n.side === side).sort((a, b) => a.y - b.y)) floor = n.at = Math.max(n.y - rise, floor + gap);
    }
    for (const n of all) {
      n.el.toggleAttribute("data-on", n.on);
      const w = n.el.offsetWidth;
      const edge = narrow ? 10 : 24;
      const near = clamp(n.x + n.side * reach, edge + (n.side < 0 ? w : 0), this.width - edge - (n.side > 0 ? w : 0));
      const mid = n.at + n.el.offsetHeight / 2;
      n.el.style.translate = `${(n.side < 0 ? near - w : near).toFixed(1)}px ${n.at.toFixed(1)}px`;
      n.line.setAttribute("x1", near.toFixed(1));
      n.line.setAttribute("y1", mid.toFixed(1));
      n.line.setAttribute("x2", n.x.toFixed(1));
      n.line.setAttribute("y2", n.y.toFixed(1));
      n.dot.setAttribute("cx", n.x.toFixed(1));
      n.dot.setAttribute("cy", n.y.toFixed(1));
      n.line.style.opacity = n.dot.style.opacity = n.on ? "1" : "0";
    }
  }

  private click(e: MouseEvent) {
    if ((e.target as HTMLElement).closest("a, button, input, video, [data-solid]")) return;
    const slot = this.current();
    slot?.world?.click?.((e.clientX / this.width) * 2 - 1, 1 - (e.clientY / this.height) * 2);
  }

  /** tabbing to a link in a world that is shut takes the page there */
  private reveal(target: HTMLElement) {
    const slot = this.slots.find((s) => s.section.contains(target));
    if (!slot || !target.matches(":focus-visible")) return;
    if (scrollY >= slot.open - 4 && scrollY <= slot.close + 4) return;
    const go = () => scrollTo({ top: slot.open + 2, behavior: "instant" });
    go();
    // for a text field the browser scrolls once more by itself
    requestAnimationFrame(go);
  }

  private current() {
    return this.slots.find((s) => s.shown === "open");
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = clamp((now - this.last) / 1000, 0.001, 0.05);
    const passed = (now - this.last) / 1000;
    if (this.pace === 1) this.adapt(now - this.last);
    this.last = now;
    const target = scrollY;
    if (target !== this.target) {
      // also when nobody touched anything: the browser's back button, a flick that runs out
      this.target = target;
      this.scrolled = true;
      this.touch();
    }
    const far = Math.abs(target - this.scroll) > this.height * 2.5;
    this.scroll = this.scroll < 0 || this.still || far ? target : this.scroll + (target - this.scroll) * (1 - Math.exp(-passed * 13));
    if (Math.abs(target - this.scroll) < 0.4) this.scroll = target;
    else {
      this.scrolled = true;
      this.touch();
    }
    const ease = 1 - Math.exp(-dt * 7);
    this.pointer.x += (this.pointer.tx - this.pointer.x) * ease;
    this.pointer.y += (this.pointer.ty - this.pointer.y) * ease;
    this.draw(dt);
  };

  /** follow the machine: fewer pixels when the picture stutters, more again when it has run smoothly for a while */
  private adapt(ms: number) {
    if (!this.settled || document.hidden || !document.hasFocus()) {
      this.times.length = 0;
      return;
    }
    // the middle one of about half a second of frames, so that a single hitch does not count
    this.times.push(ms);
    if (this.times.length < 8 || this.times.reduce((a, b) => a + b) < 600) return;
    const typical = this.times.sort((a, b) => a - b)[this.times.length >> 1];
    this.times.length = 0;
    const least = Math.min(1, devicePixelRatio);
    if (typical > 21) {
      this.steady = 0;
      if (this.hold-- > 0) return;
      this.hold = 0;
      if (this.tried && typical > this.tried.ms * 0.93 && this.ratio <= Math.max(least, this.tried.ratio * 0.72)) {
        // fewer pixels change nothing, as on a phone that saves power: give them back
        this.cap = this.ratio = this.tried.ratio;
        this.tried = null;
        this.hold = 60;
      } else if (this.ratio > least) {
        this.tried ??= { ratio: this.ratio, ms: typical };
        this.cap = Math.max(least, this.ratio - 0.1);
        this.ratio = Math.max(least, this.ratio * clamp(Math.sqrt(15 / typical), 0.7, 0.92));
      } else return;
    } else {
      this.tried = null;
      this.steady++;
      // now and then it may try a little more than what was too much before
      if (this.steady % 35 === 0) this.cap = Math.min(this.most(), this.cap + 0.1);
      if (this.steady % 10 || this.ratio >= this.cap) return;
      this.ratio = Math.min(this.cap, this.ratio + 0.15);
    }
    this.size(this.ratio, LIVE);
  }

  /** nobody has touched anything for a while and the scene does not play by itself */
  private calm(world: World | null) {
    const quiet = (performance.now() - this.touched) / 1000;
    return !!world && !world.busy && quiet > (world.restless ? ASLEEP : CALM);
  }

  private draw(real: number) {
    const s = this.scroll;
    const pin = this.slots[0].pin.offsetHeight;
    if (this.cover) {
      const c = this.cover.getBoundingClientRect();
      if (c.top <= 0 && c.bottom >= this.height) return this.worlds.films?.hush();
    }
    // a film fills the window
    if (this.player?.open) return this.worlds.films?.hush();
    let i = 0;
    for (let k = 1; k < this.slots.length; k++) {
      const slot = this.slots[k];
      if (slot.section.dataset.under ? this.under(slot) : s > slot.top) i = k;
    }
    const slot = this.slots[i];
    const k = i && !slot.section.dataset.under ? clamp((s - slot.top) / (pin * OPEN)) : 1;
    const open = this.still ? (k < 0.5 ? 0 : 1) : k;
    const below = i ? this.slots[i - 1] : null;

    const r = this.renderer;
    const { develop } = this;
    this.pace = this.calm(slot.world) && (open === 1 || this.calm(below!.world)) ? Math.max(0, this.pace - real * 1.8) : Math.min(1, this.pace + real * 4);
    const halfway = !this.pace && open < 1;
    if (halfway && this.parked) return;
    this.parked = halfway;
    if (!this.pace && !halfway && slot.world) {
      slot.world.hold?.();
      if (develop.done) return;
      const { studio } = slot.world;
      const once = () => {
        r.clear(true, true, true);
        r.render(studio.scene, studio.camera);
      };
      if (slot.world.flat) {
        if (this.size(devicePixelRatio, FINE)) once();
        return;
      }
      develop.step(studio, once, () => this.size(devicePixelRatio, FINE));
      return;
    }
    develop.wake(this.scrolled || open < 1);
    this.scrolled = false;
    this.size(this.ratio, LIVE);
    const dt = real * this.pace;
    const time = (this.clock += dt);

    const frame = (x: Slot, enter: number, leave: number): Frame => ({
      time,
      dt,
      width: this.width,
      height: this.height,
      low: this.low,
      aspect: this.width / this.height,
      px: this.pointer.x,
      py: this.pointer.y,
      seen: this.pointer.seen,
      p: clamp((s - x.open) / Math.max(1, x.close - x.open)),
      enter,
      leave,
      still: this.still,
    });

    const stencil = r.state.buffers.stencil;
    stencil.setLocked(false);
    r.setRenderTarget(null);
    r.clear(true, true, true);
    const paint = (x: Slot, f: Frame) => {
      if (!x.world) return;
      x.world.studio.resize(f.aspect);
      x.world.update(f);
      this.captions(this.slots.indexOf(x), f);
      r.render(x.world.studio.scene, x.world.studio.camera);
    };

    if (open < 1 && below) paint(below, frame(below, 1, open));
    let points: number[][] | null = null;
    if (open > 0) {
      const f = frame(slot, open, 0);
      if (open < 1 && below) {
        points = this.hexagon(open, below.world?.door?.() ?? [0, 0]);
        r.render(this.hole, this.flat);
        const gl = r.getContext();
        stencil.setTest(true);
        stencil.setMask(0);
        stencil.setFunc(gl.EQUAL, 1, 0xff);
        stencil.setOp(gl.KEEP, gl.KEEP, gl.KEEP);
        stencil.setLocked(true);
        r.clear(false, true, false);
      }
      paint(slot, f);
      stencil.setLocked(false);
      stencil.setTest(false);
      stencil.setMask(0xff);
    }
    if (slot.world !== this.worlds.films && (below?.world !== this.worlds.films || open === 1)) this.worlds.films?.hush();
    if (open === 1) develop.fade(real);
    this.cut(i, open, points);
  }

  private under(slot: Slot) {
    return this.scroll > slot.top - 2;
  }

  /** the opening, in pixels; it turns upright as it grows */
  private hexagon(open: number, door: [number, number]) {
    const { width: w, height: h } = this;
    const e = open * open * (3 - 2 * open);
    const cx = ((door[0] * (1 - e) + 1) / 2) * w;
    const cy = ((1 - door[1] * (1 - e)) / 2) * h;
    const far = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));
    const radius = (far / Math.cos(Math.PI / 6)) * (0.02 + 1.0 * e ** 1.35);
    const turn = (1 - e) * 0.9;
    const thick = Math.min(26, 5 + radius * 0.03);
    const hole = this.holeShape.attributes.position as THREE.BufferAttribute;
    const rim = this.rimShape.attributes.position as THREE.BufferAttribute;
    const points: number[][] = [];
    for (let k = 0; k < 6; k++) {
      const a = turn + ((k + 0.5) * Math.PI) / 3;
      const x = cx + Math.cos(a) * radius;
      const y = cy + Math.sin(a) * radius;
      points.push([x, y]);
      hole.setXYZ(k, x, h - y, 0);
      rim.setXYZ(k, x, h - y, 0);
      rim.setXYZ(k + 6, cx + Math.cos(a) * (radius + thick), h - (cy + Math.sin(a) * (radius + thick)), 0);
    }
    hole.needsUpdate = rim.needsUpdate = true;
    return points;
  }

  /** cut the text with the same hexagon as the picture */
  private cut(i: number, open: number, points: number[][] | null) {
    this.slots.forEach((slot, k) => {
      let state = "shut";
      let clip = "";
      if (k === i && open > 0) {
        state = open < 1 ? "opening" : "open";
        if (points) clip = `polygon(${points.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(",")})`;
      } else if (k === i - 1 && open < 1) {
        state = open > 0 ? "closing" : "open";
        if (points)
          clip = `path(evenodd,"M0 0H${this.width}V${this.height}H0Z M${points.map((q) => q.map((n) => n.toFixed(1)).join(" ")).join("L")}Z")`;
      }
      if (slot.shown !== state) {
        slot.shown = state;
        slot.pin.dataset.state = state;
      }
      if (slot.pin.style.clipPath !== clip) slot.pin.style.clipPath = clip;
    });
  }

  /** run ahead by hand: for checking pictures in development */
  skip(seconds: number) {
    this.scroll = scrollY;
    this.touch();
    for (let t = 0; t < seconds; t += 1 / 60) this.draw(1 / 60);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.listeners.abort();
    drive.reset();
    this.worlds.films?.hush();
    this.worlds.club?.dispose();
    this.develop.dispose();
    this.renderer.dispose();
  }
}

/** a machine and a line that will not mind a few megabytes more */
function roomy() {
  const { deviceMemory = 8, connection } = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; downlink?: number } };
  return deviceMemory >= 8 && !connection?.saveData && (connection?.downlink ?? 10) >= 5;
}
