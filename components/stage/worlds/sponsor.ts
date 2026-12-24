import * as THREE from "three";
import { aim, damp, onScreen, Studio, studioLight, type Frame, type World } from "../look";
import type { Pack } from "../pack";
import { Robot } from "../robot";
import { tryOn, type Level, type Try } from "../sponsor-store";
import places from "../stickers.json";

type Paint = THREE.MeshStandardMaterial;
type Sticker = { level: Level; mesh: THREE.Mesh<THREE.PlaneGeometry, Paint>; rest: THREE.Matrix4; joint?: string; blank: Paint; own?: Paint };

const LOOK: Record<Level, { foil: string; ink: string; /** azimuth, elevation, how much fits, what to look at */ view: [number, number, number, [number, number, number]] }> = {
  gold: { foil: "#ffb31f", ink: "#241a08", view: [211, 13, 0.32, [0, 0.03, 0.19]] },
  silver: { foil: "#d3d7dc", ink: "#15181d", view: [226, 11, 0.315, [0, 0.03, 0.165]] },
  bronze: { foil: "#c9763f", ink: "#241006", view: [246, 11, 0.31, [0.02, -0.03, 0.14]] },
};
const PIXELS = 9000; // a metre

/** Our robot with its sponsors' stickers: the visitor's own, where their level would put it. */
export class Sponsor implements World {
  readonly studio: Studio;
  private robot?: Robot;
  private stickers: Sticker[] = [];
  private drawn: Try | null = null;
  private view = [211, 13, 0.32, 0, 0.03, 0.19];
  private press = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    const s = (this.studio = new Studio(
      { near: "#ffb52e", far: "#ff7a0a", shadow: "#6b2400", shadowOpacity: 0.5, glow: [0.35, 0.1, 1.2] },
      { shadowArea: 0.9 },
    ));
    s.scene.environment = studioLight(renderer, { wall: "#fff0dc", floor: "#ffb469", wallLevel: 0.7, key: 1.05 });
    s.scene.environmentIntensity = 0.95;
    s.sun.position.set(1.4, 2.2, 3.2);
    s.sun.intensity = 2.1;
  }

  attach(robot: Pack) {
    this.robot = new Robot(robot);
    this.robot.contact.material.uniforms.uColor.value.set("#4d1a00");
    const blanks = new Map<string, Paint>();
    const taken = new Set<string>();
    for (const place of places) {
      const level = place.level as Level;
      const kind = `${level} ${place.size}`;
      const blank = blanks.get(kind) ?? print(place.size);
      if (!blanks.has(kind)) blanks.set(kind, blank);
      // Gold is on every side, the other levels have one place each
      const key = level === "gold" ? level + place.face : level;
      const first = !taken.has(key);
      taken.add(key);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...place.size), blank);
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      const [right, up] = [place.right, place.up].map((v) => new THREE.Vector3().fromArray(v));
      const rest = new THREE.Matrix4().makeBasis(right, up, right.clone().cross(up)).setPosition(...(place.at as [number, number, number]));
      this.robot.body.add(mesh);
      this.stickers.push({ level, mesh, rest, joint: place.joint, blank, own: first ? print(place.size) : undefined });
    }
    this.studio.scene.add(this.robot.root);
  }

  door(): [number, number] {
    const [x, y] = onScreen(P.set(0, 0, 0.2), this.studio.camera);
    return [x, y];
  }

  update(f: Frame) {
    const wide = f.aspect > 1;
    const lean = f.still ? 0 : 1;
    const now = tryOn.get();
    const { robot } = this;
    if (robot && now !== this.drawn) {
      if (this.drawn) this.press = 1;
      else for (const s of this.stickers) label(s.blank, s.level, `${s.level} sponsor`);
      this.drawn = now;
      for (const s of this.stickers) {
        const own = s.level === now.level && s.own;
        s.mesh.material = own || s.blank;
        if (own) label(own, null, now.name.trim() || "Your logo", now.image);
      }
    }
    const [az, el, r, at] = LOOK[now.level].view;
    [az, el, r, ...at].forEach((v, i) => (this.view[i] = f.still ? v : damp(this.view[i], v, 4.5, f.dt)));
    const v = this.view;
    aim(
      this.studio.camera,
      {
        target: [v[3], v[4], v[5]],
        az: v[0] + (f.px * 7 + Math.sin(f.time * 0.4) * 2.5) * lean,
        el: v[1] + f.py * 3 * lean,
        r: v[2] * (wide ? Math.max(1, 1.65 / f.aspect) : 0.93 * Math.max(1, 860 / f.height)),
        fov: 26,
        // room for the field below it
        shift: [wide ? 0.42 : 0, wide ? 0.17 : f.height < 700 ? 0.5 : 0.45],
      },
      f,
    );
    if (!robot) return;
    robot.yaw = Math.PI + 0.5;
    robot.spin(0, 6 * lean, f.dt);
    robot.pose();
    this.press = f.still ? 0 : damp(this.press, 0, 8, f.dt);
    for (const { mesh, rest, joint, own } of this.stickers) {
      const m = mesh.matrix.copy(rest);
      if (mesh.material === own) m.scale(P.setScalar(1 + this.press * 0.16));
      if (joint) m.premultiply(robot.joint(joint));
      mesh.matrixWorldNeedsUpdate = true;
    }
  }
}

/** an empty sticker of that size in metres */
function print([w, h]: number[]) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * PIXELS);
  canvas.height = Math.round(h * PIXELS);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;
  // partly lit by itself, so that a logo keeps its colours
  return new THREE.MeshStandardMaterial({
    map,
    color: "#777777",
    emissive: "#ffffff",
    emissiveMap: map,
    emissiveIntensity: 0.6,
    roughness: 0.5,
    transparent: true,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
}

/** prints a level's placeholder, or without a level somebody's name or logo on white */
function label(sticker: Paint, level: Level | null, words: string, logo?: HTMLImageElement | null) {
  const canvas = sticker.map!.image as HTMLCanvasElement;
  const { width: w, height: h } = canvas;
  const g = canvas.getContext("2d")!;
  const { foil, ink } = level ? LOOK[level] : { foil: "#ffffff", ink: "#0b0d12" };
  const plate = (inset: number, line?: number) => {
    g.beginPath();
    g.roundRect(inset, inset, w - 2 * inset, h - 2 * inset, h * 0.17 - inset * 0.6);
    if (!line) return g.fill();
    g.lineWidth = line;
    g.stroke();
  };
  g.clearRect(0, 0, w, h);
  g.fillStyle = foil;
  plate(0);
  g.fillStyle = g.strokeStyle = ink;
  if (level) plate(h * 0.125, h * 0.04);
  if (logo) {
    const { naturalWidth: iw, naturalHeight: ih } = logo;
    const k = Math.min((w * 0.92) / (iw || w), (h * 0.84) / (ih || h));
    g.imageSmoothingQuality = "high";
    g.drawImage(logo, (w - (iw || w) * k) / 2, (h - (ih || h) * k) / 2, (iw || w) * k, (ih || h) * k);
  } else {
    const face = getComputedStyle(document.body).getPropertyValue("--font-condensed") || "sans-serif";
    const text = words.toUpperCase();
    const font = (size: number) => (g.font = `700 ${size}px ${face}`);
    const size = h * (level ? 0.72 : 0.8);
    font(size);
    font(Math.min(size, (size * w * (level ? 0.8 : 0.9)) / g.measureText(text).width));
    g.textAlign = "center";
    const m = g.measureText(text);
    g.fillText(text, w / 2, h / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  }
  sticker.map!.needsUpdate = true;
}

const P = new THREE.Vector3();
