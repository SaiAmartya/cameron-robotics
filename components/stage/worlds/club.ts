import * as THREE from "three";
import { clamp, picture, SHORT, smooth, Studio, type Frame, type World } from "../look";
import { Reel } from "../reel";

/** pictures a second where the film goes round by itself */
const RATE = 30;
/** a still for each step, for before the film is here and for where it cannot play */
const STILLS = { wide: [66, 122, 226, 300], tall: [58, 122, 226, 300] } as const;
/** the part of the picture that has to be seen: from the left, from the top, to the right, to the bottom */
const SAFE = { wide: [0.015, 0.075, 0.99, 0.95], tall: [0.035, 0.18, 0.965, 0.79] } as const;
/** what the caption takes at the bottom; on wide windows it stands beside the robot */
const CAPTION = { wide: 0, tall: 104 } as const;
/** paper, dark, light, dark: until the first picture is here */
const PLAIN = ["#f0eadc", "#030203", "#e9e2d3", "#030203"].map((c) => new THREE.Color().setStyle(c, THREE.LinearSRGBColorSpace));
/** the share of the film's height that is picture; below it stands how near everything is */
const PART = 0.8;
const SIZE = { wide: [2560, 1440], tall: [864, 1872] } as const;
type Format = keyof typeof SIZE;
const NONE = new THREE.Texture();

/**
 * Design, wire, build, code: a film rendered in advance that the scroll bar winds. It knows
 * how near everything in it is, so that it still has depth under the pointer.
 */
export class Club implements World {
  readonly studio = new Studio({ near: "#f1ebdd", far: "#f1ebdd", shadow: "#000000" });
  /** nothing here gets better by drawing it again */
  readonly flat = true;
  private paint: THREE.ShaderMaterial;
  private format?: Format;
  private reel: Reel | null = null;
  /** one for each step, fetched when the film is not there in time */
  private stills: THREE.Texture[] = [];
  private near = false;
  private looping = false;
  private clock = 0;
  private fade = 1;
  /** what it fades from */
  private from: { picture: THREE.Texture | null; part: number } = { picture: null, part: PART };
  /** the film was what showed last, not a still */
  private film = false;
  /** told when there is something new to draw */
  news = () => {};

  constructor() {
    this.paint = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        now: { value: null },
        before: { value: null },
        fade: { value: 1 },
        /** a plain colour instead of a picture */
        plain: { value: null },
        empty: { value: true },
        /** PART, or 1 for a still */
        part: { value: 1 },
        partBefore: { value: PART },
        texel: { value: new THREE.Vector2() },
        zoom: { value: new THREE.Vector2(1, 1) },
        shift: { value: new THREE.Vector2() },
        lean: { value: new THREE.Vector2() },
        push: { value: 0 },
        /** 1 where the background has one colour, so that the picture can end in it */
        calm: { value: 0 },
        grain: { value: 0 },
        dense: { value: 1 },
      },
      vertexShader: "varying vec2 q; void main(){ q = position.xy; gl_Position = vec4(position.xy, 0., 1.); }",
      fragmentShader: /* glsl */ `
        varying vec2 q; uniform sampler2D now, before; uniform vec3 plain; uniform bool empty; uniform vec2 texel, zoom, shift, lean; uniform float fade, part, partBefore, push, calm, grain, dense;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float soft(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        // u from the top left of the picture
        vec2 at(vec2 u, float part){ u = clamp(u, texel, 1. - texel * 2.); return vec2(u.x, 1. - u.y * part); }
        float near(vec2 u){ u = clamp(u, texel * 4., 1. - texel * 8.) * .25; return texture2D(now, vec2(u.x, (1. - part) - u.y * part)).r; }
        // beyond the edge the picture turns back, ever softer, until only the background is left
        vec3 pic(sampler2D t, vec2 u, float part){
          vec2 past = max(abs(u - .5) - .5, 0.); float far = length(past / texel);
          if (far <= 0.) return texture2D(t, at(u, part)).rgb;
          u -= sign(u - .5) * past * 1.4; vec3 c = vec3(0.);
          for (int i = 0; i < 24; i++) { float a = float(i) * 2.4; c += texture2D(t, at(u + texel * vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / 24.) * far * .5, part)).rgb; }
          return mix(c / 24., plain, calm * smoothstep(0., 70., far));
        }
        void main(){
          vec2 u = vec2(q.x, -q.y) * zoom * .5 + shift;
          if (part < 1.) {
            vec2 way = lean + (u - .5) * push, v = u;
            for (int i = 0; i < 3; i++) v = u - way * (near(v) - .45);
            u = v;
          }
          vec3 c = empty ? plain : pic(now, u, part);
          if (fade < 1.) c = mix(pic(before, u, partBefore), c, fade);
          vec2 g = gl_FragCoord.xy / dense;
          c *= 1. + grain * ((soft(g * .9) - .5) * .05 + (soft(g * vec2(.09, .35)) - .5) * .03);
          gl_FragColor = vec4(c + (hash(gl_FragCoord.xy) - .5) / 255., 1.);
        }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.paint);
    quad.frustumCulled = false;
    this.studio.scene.clear();
    this.studio.scene.add(quad);
  }

  get restless() {
    return this.looping;
  }

  /** somebody comes near, or has gone: the film is only fetched for who is about to see it */
  keep(near: boolean, still: boolean) {
    this.near = near;
    if (near) this.prepare(this.format ?? (innerWidth > innerHeight ? "wide" : "tall"), still);
    this.reel?.keep(near);
  }

  private prepare(format: Format, still: boolean) {
    if (this.format !== format) {
      this.dispose();
      this.format = format;
      this.looping = this.film = false;
      this.fade = 1;
      this.still(0);
    }
    // it would only be fetched for nothing where nothing may move, and is too much where data is short
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (!this.near || this.reel || still || connection?.saveData) return;
    // the large one only where the canvas has the pixels for it
    const dense = Math.min(devicePixelRatio, matchMedia("(pointer: coarse)").matches ? 1.75 : 2);
    const width = format === "wide" && innerWidth * dense < 2100 ? 1920 : SIZE[format][0];
    this.reel = new Reel((["hevc", "av1"] as const).map((kind) => `/club/${format}-${width}-${kind}` as const), () => this.news());
    void this.reel.load();
  }

  private still(step: number) {
    const format = this.format!;
    // nobody looks at one that is only passed on the way to another part of the page
    if (!this.stills[step] && !this.near) return NONE;
    return (this.stills[step] ??= picture(`/club/${format}-${STILLS[format][step]}.webp`, () => this.news()));
  }

  dispose() {
    this.reel?.dispose();
    this.reel = null;
    this.stills.forEach((t) => t.dispose());
    this.stills = [];
  }

  update(f: Frame) {
    const format = f.aspect > 1 ? "wide" : "tall";
    this.prepare(format, f.still);
    const u = this.paint.uniforms;
    const p = clamp(f.p);

    const { reel } = this;
    const head = reel?.failed || f.still ? null : reel?.head;
    const step = Math.min(3, Math.floor(p * 4));
    let source: THREE.Texture | null = null;
    let film = false;
    if (reel && head) {
      // the last fifth of the way belongs to the robot that runs by itself
      const { loop, sizes } = head;
      const place = (p / 0.8) * loop;
      const looping = place >= loop;
      if (looping !== this.looping) this.clock = 0;
      this.clock += f.dt;
      const cut = !looping && this.looping && reel.shown >= 0 && reel.here;
      this.looping = looping;
      reel.want(looping ? loop + (Math.floor(this.clock * RATE) % (sizes.length - loop)) : Math.floor(place), cut);
      const here = reel.shown >= 0 && reel.here;
      const last = u.now.value as THREE.Texture | null;
      if (cut) {
        this.fade = 0;
        this.from = { picture: reel.before, part: PART };
      } else if (here && !this.film && last?.image && this.stills.includes(last)) {
        this.fade = 0.01;
        this.from = { picture: last, part: 1 };
      } else if (here) this.fade = Math.min(1, this.fade + f.dt * 4);
      // the still, as long as this part of the film is on its way here; until that one is here, the last picture
      film = here || !this.fade || (reel.shown >= 0 && !this.still(step).image);
      if (film) source = this.fade ? reel.texture : reel.before;
    } else this.looping = false;
    this.film = film;
    if (!source) {
      source = this.still(step);
      if (step < 3) this.still(step + 1);
    }

    u.now.value = source;
    u.before.value = this.from.picture;
    u.partBefore.value = this.from.part;
    u.fade.value = film && this.fade ? this.fade : 1;
    u.plain.value = PLAIN[step];
    u.empty.value = !source.image;
    u.part.value = film ? PART : 1;
    const [w, h] = SIZE[format];
    u.texel.value.set(1 / w, 1 / h);

    // it fills the window, or is as large as it can be with everything that matters between the menu and the caption
    const [left, top, right, bottom] = SAFE[format];
    const bar = f.height < SHORT ? 54 : 72;
    const free = f.low - CAPTION[format] - bar;
    const scale = Math.min(Math.max(f.width / w, f.height / h), f.width / (w * (right - left)), free / (h * (bottom - top)));
    const high = h * scale;
    const slack = f.height - high;
    const y = clamp(bar + free / 2 - ((top + bottom) / 2) * high, Math.min(0, slack), Math.max(0, slack));
    const above = Math.max(y, bar - top * high);
    u.zoom.value.set(f.width / (w * scale), f.height / high);
    u.shift.value.set(0.5, (f.height / 2 - above) / high);
    const lean = f.still ? 0 : 1;
    u.lean.value.set(f.px * 0.02 * lean, -f.py * 0.012 * lean);
    u.push.value = ((1 - smooth(0, 1, f.enter)) * 0.16 - smooth(0, 1, f.leave) * 0.1) * lean;
    u.grain.value = 1 - smooth(0.2, 0.28, p);
    u.calm.value = 1 - smooth(0.2, 0.215, p) + smooth(0.285, 0.31, p) * (1 - smooth(0.455, 0.47, p)) + smooth(0.79, 0.81, p);
    u.dense.value = Math.min(devicePixelRatio, 2);
  }
}
