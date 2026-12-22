import * as THREE from "three";
import letters from "./letters.json";
import { clamp, smooth } from "./look";
import { underSky } from "./sky";

const GLYPHS = letters as unknown as Record<string, string[]>;
const COLOURS = ["", "#b38817", "#dba90f", "#ffe92e", "#ffffff"];

type Loose = {
  i: number;
  age: number;
  life: number;
  p: THREE.Vector3;
  v: THREE.Vector3;
  q: THREE.Quaternion;
  w: THREE.Vector3;
  from: THREE.Vector3;
  fromQ: THREE.Quaternion;
};

/**
 * The club's lettering as real blocks: every pixel of the alphabet that belongs to the
 * gold C is one bar. Bars can be knocked out and find their way back.
 */
export class Voxels {
  readonly mesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  readonly width: number;
  readonly height: number;
  readonly pixel: number;
  readonly depth: number;
  private home: Float32Array;
  private grid = new Map<number, number>();
  private loose = new Map<number, Loose>();
  private depths: THREE.InstancedBufferAttribute;
  private uniforms = {
    uForm: { value: 0 },
    uShine: { value: -10 },
    uSpan: { value: new THREE.Vector2(1, 1) },
    uPixel: { value: 1 },
  };
  /** 0: not there yet, 1: standing */
  form = 0;
  shine = -10;

  constructor(lines: string[], options: { pixel: number; depth?: number; gap?: number; leading?: number; align?: "center" | "left" }) {
    const pixel = (this.pixel = options.pixel);
    const depth = (this.depth = options.depth ?? 6);
    const gap = options.gap ?? 4;
    const leading = options.leading ?? 7;
    const cells: [number, number, number][] = [];
    const widths = lines.map((l) => [...l].reduce((w, c) => w + (c === " " ? 12 : GLYPHS[c][0].length) + gap, -gap));
    const wide = Math.max(...widths);
    const high = lines.length * 36 + (lines.length - 1) * leading;
    lines.forEach((line, n) => {
      let x = options.align === "left" ? 0 : Math.round((wide - widths[n]) / 2);
      const top = high - n * (36 + leading);
      for (const c of line) {
        if (c === " ") {
          x += 12 + gap;
          continue;
        }
        const glyph = GLYPHS[c];
        glyph.forEach((row, r) => {
          for (let k = 0; k < row.length; k++) if (row[k] !== "0") cells.push([x + k, top - 1 - r, +row[k]]);
        });
        x += glyph[0].length + gap;
      }
    });
    this.width = wide * pixel;
    this.height = high * pixel;
    this.home = new Float32Array(cells.length * 3);

    const material = new THREE.MeshStandardMaterial({ roughness: 0.34, metalness: 0.0 });
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const seeds = new Float32Array(cells.length);
    const depths = new Float32Array(cells.length).fill(depth);
    this.mesh = new THREE.InstancedMesh(geometry, material, cells.length);
    const color = new THREE.Color();
    const m = new THREE.Matrix4();
    cells.forEach(([x, z, k], i) => {
      const hx = (x + 0.5 - wide / 2) * pixel;
      const hz = (z + 0.5) * pixel;
      this.home.set([hx, 0, hz], i * 3);
      this.grid.set(x * 4096 + z, i);
      seeds[i] = Math.abs(Math.sin(i * 91.17) * 43758.5453) % 1;
      this.mesh.setMatrixAt(i, m.makeTranslation(hx, 0, hz));
      this.mesh.setColorAt(i, color.set(COLOURS[k]));
    });
    geometry.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 1));
    this.depths = new THREE.InstancedBufferAttribute(depths, 1);
    this.depths.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("aDepth", this.depths);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.uniforms.uSpan.value.set(this.width, this.height);
    this.uniforms.uPixel.value = pixel;

    const place = /* glsl */ `
      vec3 size = vec3(uPixel, uPixel * aDepth, uPixel);
      vec3 homeAt = instanceMatrix[3].xyz;
      float when = clamp(homeAt.x / uSpan.x + .5, 0., 1.) * .42 + (homeAt.z / uSpan.y) * .16 + aSeed * .12;
      float grown = clamp((uForm - when) / .3, 0., 1.);
      float drop = pow(1. - grown, 2.) * (1.1 + aSeed);
      vec3 transformed = position * size * step(.001, grown);`;
    const parts = /* glsl */ `attribute float aSeed; attribute float aDepth; uniform float uForm; uniform vec2 uSpan; uniform float uPixel;`;
    const lift = "#include <project_vertex>";
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>\n${parts}\nvarying vec3 vP; varying vec3 vSize; varying vec3 vN0; varying vec3 vHome; varying mat3 vTurn;`,
        )
        .replace(
          "#include <begin_vertex>",
          `${place}\nvP = position * size; vSize = size; vN0 = normal; vHome = homeAt; vTurn = normalMatrix * mat3(instanceMatrix);`,
        )
        .replace(lift, LIFTED);
      shader.vertexShader = shader.vertexShader.replace("#include <worldpos_vertex>", LIFTED_WORLD);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>\nvarying vec3 vP; varying vec3 vSize; varying vec3 vN0; varying vec3 vHome; varying mat3 vTurn; uniform float uShine; uniform float uPixel;`,
        )
        .replace(
          "#include <normal_fragment_begin>",
          /* glsl */ `#include <normal_fragment_begin>
          {
            float bevel = .16 * uPixel; vec3 edge = vSize * .5 - abs(vP);
            vec3 turn = (1. - smoothstep(vec3(0.), vec3(bevel), edge)) * (1. - abs(vN0));
            normal = normalize(vTurn * normalize(vN0 + turn * sign(vP) * .85));
          }`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          /* glsl */ `float band = vHome.x + vHome.z * .8 - uShine;
          float face = step(.5, abs(vN0.y));
          totalEmissiveRadiance += diffuseColor.rgb * mix(.05, .34, face) + vec3(1., .95, .7) * exp(-band * band * 90.) * .8 * face;`,
        );
    };
    underSky(material);
    const depthMaterial = new THREE.MeshDepthMaterial();
    depthMaterial.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${parts}`)
        .replace("#include <begin_vertex>", place)
        .replace(lift, LIFTED);
    };
    this.mesh.customDepthMaterial = depthMaterial;
    this.mesh.userData.stir = () => [[this.uniforms.uForm.value]];
  }

  /** the bars around a place on the lettering's face; empty when nothing is there */
  at(x: number, z: number, radius: number): number[] {
    const cx = Math.round((x + this.width / 2) / this.pixel - 0.5);
    const cz = Math.round(z / this.pixel - 0.5);
    const n = Math.ceil(radius);
    const found: number[] = [];
    for (let i = -n; i <= n; i++)
      for (let k = -n; k <= n; k++) {
        if (i * i + k * k > radius * radius) continue;
        const id = this.grid.get((cx + i) * 4096 + cz + k);
        if (id !== undefined && !this.loose.has(id)) found.push(id);
      }
    return found;
  }

  hit(x: number, z: number, push: THREE.Vector3, radius = 5.5) {
    for (const i of this.at(x, z, radius)) {
      const p = new THREE.Vector3().fromArray(this.home, i * 3);
      const dx = p.x - x;
      const dz = p.z - z;
      const near = 1 - Math.hypot(dx, dz) / (radius * this.pixel * 1.15);
      if (Math.random() > near * 1.6 + 0.15) continue;
      const r = () => Math.random() - 0.5;
      this.loose.set(i, {
        i,
        age: 0,
        life: 1.7 + Math.random() * 1.1,
        p,
        v: new THREE.Vector3(dx * 14 + r() * 0.9, push.y * (0.25 + near * 0.45) - Math.random() * 1.5, dz * 12 + r() + 0.7),
        q: new THREE.Quaternion(),
        w: new THREE.Vector3(r() * 24, r() * 24, r() * 24),
        from: new THREE.Vector3(),
        fromQ: new THREE.Quaternion(),
      });
    }
  }

  get busy() {
    return this.loose.size;
  }

  update(dt: number) {
    this.uniforms.uForm.value = this.form * 1.02;
    this.uniforms.uShine.value = this.shine;
    if (!this.loose.size) return;
    const half = this.pixel / 2;
    const floor = half - this.mesh.position.z;
    const home = H;
    for (const c of this.loose.values()) {
      c.age += dt;
      const back = c.age - c.life;
      if (back < 0) {
        c.v.z -= 9.81 * dt;
        c.p.addScaledVector(c.v, dt);
        if (c.p.z < floor) {
          c.p.z = floor;
          c.v.z = Math.abs(c.v.z) > 0.5 ? -c.v.z * 0.38 : 0;
          c.v.x *= 0.72;
          c.v.y *= 0.72;
          c.w.multiplyScalar(0.6);
        }
        E.set(c.w.x * dt, c.w.y * dt, c.w.z * dt);
        c.q.premultiply(DQ.setFromEuler(E));
        c.from.copy(c.p);
        c.fromQ.copy(c.q);
      } else {
        const t = smooth(0, 1, back / 0.75);
        home.fromArray(this.home, c.i * 3);
        c.p.lerpVectors(c.from, home, t);
        c.p.z += Math.sin(Math.PI * t) * 0.12;
        c.q.slerpQuaternions(c.fromQ, IDENTITY, t);
        if (back >= 0.75) {
          c.p.copy(home);
          c.q.identity();
          this.loose.delete(c.i);
        }
      }
      const cube = back < 0 ? clamp(1 - c.age * 5) : smooth(0.45, 0.75, back);
      this.depths.setX(c.i, 1.6 + (this.depth - 1.6) * cube);
      this.mesh.setMatrixAt(c.i, M.compose(c.p, c.q, ONE));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.depths.needsUpdate = true;
  }
}

const LIFTED = /* glsl */ `
vec4 mvPosition = instanceMatrix * vec4(transformed, 1.);
mvPosition.z += drop;
vec4 lifted = mvPosition;
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`;
const LIFTED_WORLD = /* glsl */ `
#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
vec4 worldPosition = modelMatrix * lifted;
#endif`;
const H = new THREE.Vector3();
const E = new THREE.Euler();
const DQ = new THREE.Quaternion();
const IDENTITY = new THREE.Quaternion();
const ONE = new THREE.Vector3(1, 1, 1);
const M = new THREE.Matrix4();
