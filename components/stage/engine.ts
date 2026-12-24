import * as THREE from "three";
import { Develop } from "./develop";
import { clamp, SHORT, type Frame, type World } from "./look";
import { arrived, loadPack, type Name, type Pack } from "./pack";
import { Title } from "./worlds/title";
import { drive } from "./drive-store";
import { tryOn } from "./sponsor-store";
import { plates } from "@/content/site";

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

type Later = typeof import("./worlds/later");
type Worlds = { [K in keyof Later["make"]]?: ReturnType<Later["make"][K]> } & { title: Title; join?: Title };
/** as they come up on the page */
const ORDER = ["title", "award", "club", "aim", "match", "parts", "films", "sponsor", "join"] as const;
type Scene = (typeof ORDER)[number];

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
  /** how many scenes are being fetched, and one more until the first stands */
  private busy = 1;
  /** the page's scenes from the second on, once their code is here */
  private later: Later | null = null;
  private lite = false;
  private packs = new Map<Name, Promise<Pack>>();
  private stocked = new Set<Scene>(["title"]);
  /** the scene that shows, and whether somebody has begun to look around */
  private place = -1;
  private moved = false;
  private nearing = 0;
  /** what had arrived when the picture was made */
  private seen = 0;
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
    /** the first scene stands */
    private report: () => void,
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

  /** the lettering first, the robot as soon as it is here, then what comes next on the page */
  async start(lite: boolean) {
    const r = this.renderer;
    const { signal } = this.listeners;
    this.lite = lite;
    const models = Promise.all([this.pack("robot"), this.pack("pollen")]);
    models.catch(() => {});
    this.build();
    this.measure();
    this.raf = requestAnimationFrame(this.frame);
    const { title } = this.worlds;
    await title.studio.compile(r);
    if (signal.aborted) return;
    title.ready = true;
    if (this.place <= 0) this.report();
    this.later = await import("./worlds/later");
    if (signal.aborted) return;
    // who is further down sees that scene at once, and its models as they come
    this.near();
    this.report();
    const [robot, pollen] = await models;
    if (signal.aborted) return;
    title.attach(robot, pollen);
    await title.studio.compile(r);
    if (signal.aborted) return;
    title.landed = true;
    this.touch();
    if (!lite && roomy()) robot.polish = once(() => this.later!.loadFine(robot).catch(() => {}));
    // nothing else until it has landed
    if (this.place <= 0) await new Promise((done) => setTimeout(done, 900));
    if (signal.aborted) return;
    this.busy--;
    this.near();
    for (const name of ORDER) {
      await idle();
      if (signal.aborted) return;
      this.add(name);
      if (name === "club") this.near();
    }
  }

  /** a model, fetched once; one that did not come may be asked for again */
  private pack(name: Name) {
    let job = this.packs.get(name);
    if (!job) {
      this.packs.set(name, (job = loadPack(name, name === "robot" && this.lite ? 1 : undefined)));
      job.catch(() => this.packs.delete(name));
    }
    return job;
  }

  /** another scene shows: what it needs comes first, and what is only fetched for who is about to see it */
  private near() {
    const close = (scene: Scene) => Math.abs(ORDER.indexOf(scene) - this.place) <= 1;
    this.worlds.club?.keep(close("club"), this.still);
    if (close("parts"))
      void this.pack("robot")
        .then((robot) => robot.open())
        .catch(() => {});
    if (this.later && this.place > 0) void this.supply(ORDER[this.place]);
    this.stock();
  }

  /** fetches the scene that shows and the next; and, once somebody looks around, the light parts of all others */
  private stock() {
    if (!this.later || this.busy || this.listeners.signal.aborted) return;
    const { place } = this;
    const after = ORDER.slice(place, this.moved ? undefined : place + 2);
    const before = this.moved ? ORDER.slice(0, place).reverse() : [];
    const next = [...after, ...before].find((scene) => !this.stocked.has(scene));
    if (next) void this.supply(next);
  }

  /** builds a scene and gives it its models; without them it stays as it is, and the page with it */
  private async supply(name: Scene) {
    if (this.stocked.has(name)) return;
    this.stocked.add(name);
    this.add(name);
    this.busy++;
    const { signal } = this.listeners;
    const w = this.worlds;
    const pack = (n: Name) => this.pack(n);
    try {
      if (name === "award") w.award!.attach(await pack("swerve"));
      if (name === "aim" || name === "match") {
        const models = await Promise.all((["robot", "field", "field-glass", "pollen", "nectar"] as const).map(pack));
        if (!signal.aborted) w[name]!.attach(...(models as [Pack, Pack, Pack, Pack, Pack]));
      }
      if (name === "parts") w.parts!.attach(await pack("robot"), await pack("pollen"), plates.map((c) => c.at));
      if (name === "films") w.films!.attach(await pack("robot"));
      if (name === "sponsor") w.sponsor!.attach(await pack("robot"));
      if (name === "join") {
        w.join!.attach(await pack("robot"), await pack("pollen"));
        w.join!.landed = true;
      }
      const { studio } = w[name]!;
      if (!signal.aborted) await studio.compile(this.renderer);
    } catch (error) {
      if (signal.aborted) return;
      console.warn(error);
      if (name === "match") w.match!.missing();
      // another try when somebody comes by again
      setTimeout(() => this.stocked.delete(name), 10_000);
    } finally {
      this.busy--;
      this.touch();
      this.stock();
    }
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

  private add(name: Scene) {
    const { worlds } = this;
    if (worlds[name]) return;
    if (name === "title") worlds.title = new Title(this.renderer, { wide: ["CAMERON", "ROBOTICS"], tall: ["CAM", "ERON", "ROBO", "TICS"] });
    else if (name === "join") {
      worlds.join = new Title(this.renderer, { wide: ["BUILD", "WITH US"], tall: ["BUILD", "WITH US"], closing: true });
      worlds.join.ready = true;
    } else Object.assign(worlds, { [name]: this.later!.make[name](this.renderer) });
    for (const s of this.slots) if (s.section.dataset.world === name) s.world = worlds[name]!;
    const { club, films } = worlds;
    // the pictures of what plays by itself do not keep it awake
    if (club) club.news = () => !club.restless && this.touch();
    if (films) films.open = (i) => dispatchEvent(new CustomEvent("film", { detail: i }));
  }

  /** what is written under each film */
  private marquee() {
    this.worlds.films!.frames.forEach((at, k) => {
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
    const all = this.worlds.parts!.labels.map((l, k) => ({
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
      if (target > 0 && !this.moved) {
        this.moved = true;
        this.stock();
      }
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
    if (this.busy || document.hidden || !document.hasFocus()) {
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
    if (i !== this.place) {
      // on the way to somewhere else it is not fetched for
      clearTimeout(this.nearing);
      this.nearing = window.setTimeout(() => this.near(), this.place < 0 ? 0 : 150);
      this.place = i;
    }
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
      if (this.seen !== arrived.count) develop.again();
      this.seen = arrived.count;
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
    this.seen = arrived.count;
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
    clearTimeout(this.nearing);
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

/** a moment when the page has nothing better to do */
const idle = () => new Promise<void>((done) => ("requestIdleCallback" in window ? requestIdleCallback(() => done(), { timeout: 1500 }) : setTimeout(done, 60)));

const once = (job: () => unknown) => {
  let done = false;
  return () => {
    if (done) return;
    done = true;
    job();
  };
};
