import * as THREE from "three";
import { again, asset } from "./asset";
import models from "./models.json";
import { underSky } from "./sky";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/**
 * A "pack" is one CAD assembly as a single mesh: every vertex carries the number of
 * its part, and a small table says what each part is made of, which joint it hangs on
 * and where it goes in the exploded view. One draw call for the whole robot.
 *
 * It comes in steps (`models.json` says what is in which file): a light copy first, then what
 * finer ones have on top. Every frame takes the lightest that looks the same at its size on the
 * screen, and asks for a finer one when it needs it.
 */
export type Pack = {
  geometry: THREE.BufferGeometry;
  table: THREE.DataTexture;
  groups: { n: string; p: [number, number, number] }[];
  offset: THREE.Vector3;
  scale: number;
  rows: number;
  /** what it fills at rest, in its own frame */
  box: THREE.Box3;
  /** from light to fine */
  levels: Level[];
  /** the finest that is here */
  have: number;
  /** what only shows once it is taken apart is here too */
  inside: boolean;
  /** the same with many more triangles for pictures at rest, once it is here */
  fine?: { geometry: THREE.BufferGeometry; level: Level };
  /** fetches the steps up to a level, once */
  want(level: number): Promise<unknown>;
  /** fetches the inside */
  open(): Promise<unknown>;
  /** fetches `fine`, where the machine is up to it */
  polish?: () => void;
};

type Run = [start: number, count: number];
/** triangles: seen from outside, only once taken apart, and a coarse copy for shadows; `err`: how far they may be off, metres */
export type Level = { err: number; out: Run; in?: Run; cast: Run };
export type Bytes = [start: number, length: number];
type Header = {
  off: [number, number, number];
  scale: number;
  box: number[];
  rows: number;
  runs: Level[];
  /** the steps: their vertices, where those are in the file, and pieces of the index (start, count, where in the file) */
  files: { n: string; v: Run; b: Bytes; i: [number, number, number, number][]; t?: Bytes }[];
  groups: { n: string; p: [number, number, number] }[];
};
export type Name = keyof typeof models;

const TABLE_WIDTH = 1024;
export const cut = (from: Uint8Array, [start, length]: Bytes) => from.subarray(start, start + length);

/** set while a picture at rest is painted: it takes the best there is */
export const rest = { on: false };
/** counts what has arrived, so that a picture at rest can be made again with it */
export const arrived = { count: 0 };

/** fetches the first step of a model; `top` is the finest level this machine will ever want */
export async function loadPack(name: Name, top = 9): Promise<Pack> {
  const head = models[name] as unknown as Header;
  const levels = head.runs.slice(0, top + 1);
  const steps = head.files.filter((f) => !(Number(f.n) > levels.length));
  const vertices = new Uint8Array(Math.max(...steps.map((f) => f.v[0] + f.v[1])) * 12);
  const indices = new Uint32Array(Math.max(...steps.flatMap((f) => f.i.map(([at, count]) => at + count))));

  // place, part, normal and shade in three whole numbers; the shader takes them apart
  const points = new THREE.BufferAttribute(new Uint32Array(vertices.buffer), 3);
  const index = new THREE.BufferAttribute(indices, 1);
  const unpackStep = (step: Header["files"][number], body: Uint8Array) => {
    const [first, count] = step.v;
    MeshoptDecoder.decodeVertexBuffer(vertices.subarray(first * 12, (first + count) * 12), count, 12, cut(body, step.b));
    points.addUpdateRange(first * 3, count * 3);
    points.needsUpdate = true;
    for (const [at, corners, from, length] of step.i) {
      MeshoptDecoder.decodeIndexBuffer(new Uint8Array(indices.buffer, at * 4, corners * 4), corners, 4, cut(body, [from, length]));
      index.addUpdateRange(at, corners);
    }
    index.needsUpdate = true;
  };
  const url = (step: string) => asset(`/3d/${name}-${step}.binz`);
  const [body] = await Promise.all([fetchBytes(url("1")), MeshoptDecoder.ready]);
  unpackStep(steps[0], body);
  const [t0, tableBytes] = steps[0].t!;
  const rows = new Int16Array(body.slice(t0, t0 + tableBytes).buffer);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("aPoint", points);
  // three only checks that these are there
  for (const n of ["position", "normal"]) geometry.setAttribute(n, new THREE.BufferAttribute(new Float32Array(3), 3));
  geometry.setIndex(index);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e3);

  const texels = head.rows * 4;
  const height = Math.ceil(texels / TABLE_WIDTH);
  const data = new Float32Array(TABLE_WIDTH * height * 4);
  for (let r = 0; r < head.rows; r++) {
    const s = r * 16;
    const d = r * 16;
    // 0: exploded offset (m), delay
    data[d] = rows[s] / 1e4;
    data[d + 1] = rows[s + 1] / 1e4;
    data[d + 2] = rows[s + 2] / 1e4;
    data[d + 3] = rows[s + 3] / 1e3;
    // 1: colour (linear), roughness
    data[d + 4] = (rows[s + 4] / 1e3) ** 2.2;
    data[d + 5] = (rows[s + 5] / 1e3) ** 2.2;
    data[d + 6] = (rows[s + 6] / 1e3) ** 2.2;
    data[d + 7] = rows[s + 7] / 1e3;
    // 2: metalness, kind, joint
    data[d + 8] = rows[s + 8] / 1e3;
    data[d + 9] = rows[s + 9];
    data[d + 10] = rows[s + 10];
    // 3: middle of the part, how much of it shows
    data[d + 12] = rows[s + 12] / 1e4;
    data[d + 13] = rows[s + 13] / 1e4;
    data[d + 14] = rows[s + 14] / 1e4;
    data[d + 15] = rows[s + 15] / 1e3;
  }
  const table = new THREE.DataTexture(data, TABLE_WIDTH, height, THREE.RGBAFormat, THREE.FloatType);
  table.needsUpdate = true;

  const off = new THREE.Vector3(...head.off);
  const inner = levels.findIndex((l) => l.in);
  const asked = new Map<string, Promise<void>>([["1", Promise.resolve()]]);
  const here = new Set(["1"]);
  /** one that did not come may be asked for again a little later */
  const fetchStep = (step: Header["files"][number]) => {
    let job = asked.get(step.n);
    if (!job) {
      job = fetchBytes(url(step.n)).then((bytes) => {
        unpackStep(step, bytes);
        here.add(step.n);
        while (here.has(String(pack.have + 2))) pack.have++;
        pack.inside = here.has("in") && pack.have >= inner;
        arrived.count++;
      });
      asked.set(step.n, job);
      job.catch(() => setTimeout(() => asked.delete(step.n), 10_000));
    }
    return job;
  };
  const pack: Pack = {
    geometry,
    table,
    groups: head.groups,
    offset: off,
    scale: head.scale,
    rows: head.rows,
    box: new THREE.Box3(new THREE.Vector3(...head.box.slice(0, 3)).add(off), new THREE.Vector3(...head.box.slice(3)).add(off)),
    levels,
    have: 0,
    inside: false,
    want: (level) => Promise.all(steps.filter((f) => Number(f.n) <= level + 1).map(fetchStep)),
    open: () => Promise.all(steps.filter((f) => f.n === "in" || Number(f.n) <= inner + 1).map(fetchStep)),
  };
  return pack;
}

/** a simplified outline may be off by so many pixels */
const OFF = 1.3;
/** pictures at rest take the finest model where a pixel is smaller than this, metres */
const CLOSE = 0.0009;
const ask = (job: Promise<unknown>) => void job.catch(() => {});

/**
 * Lets a mesh draw the right run of the triangles. Before each picture its scene calls `look`, which
 * settles on a level; the answer is a number that changes with what will be drawn.
 */
export function runs(mesh: THREE.Mesh, pack: Pack, apart: () => boolean = () => false) {
  let level = 0;
  const inner = pack.levels.findIndex((l) => l.in);
  const now = (geometry: THREE.BufferGeometry) => (geometry === pack.fine?.geometry ? pack.fine.level : pack.levels[level]);
  mesh.userData.pack = pack;
  mesh.userData.look = (camera: THREE.Camera, height: number) => {
    const top = pack.levels.length - 1;
    let need = top;
    if (!(mesh instanceof THREE.InstancedMesh) && camera instanceof THREE.PerspectiveCamera) {
      const size = pixel(mesh, pack.box, camera, height);
      const enough = pack.levels.findIndex((l) => l.err <= size * OFF);
      if (!rest.on && enough >= 0) need = enough;
      if (rest.on && size < CLOSE) pack.polish?.();
    }
    if (need > pack.have) ask(pack.want(need));
    level = Math.min(need, pack.have);
    if (apart()) {
      // the inside belongs to one level
      if (pack.inside) level = inner;
      else ask(pack.open());
    }
    return level * 2 + +pack.inside;
  };
  const picture = (geometry: THREE.BufferGeometry) => {
    const { out, in: more } = now(geometry);
    geometry.setDrawRange(out[0], out[1] + (more && pack.inside && apart() ? more[1] : 0));
  };
  mesh.onBeforeRender = (_r, _s, _c, geometry) => picture(geometry);
  mesh.onBeforeShadow = (_r, _s, _c, _light, geometry) => {
    if (apart()) picture(geometry);
    else geometry.setDrawRange(...now(geometry).cast);
  };
}

/** how large a pixel is at the nearest point of a model, metres */
function pixel(mesh: THREE.Mesh, box: THREE.Box3, camera: THREE.PerspectiveCamera, height: number) {
  EYE.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(BACK.copy(mesh.matrixWorld).invert());
  const distance = Math.max(camera.near, box.distanceToPoint(EYE));
  return (2 * Math.tan((camera.fov * Math.PI) / 360) * distance) / height;
}
const EYE = new THREE.Vector3();
const BACK = new THREE.Matrix4();

/** the packs are stored gzipped; the browser unpacks them while they arrive */
export const fetchBytes = (url: string) =>
  again(async () => {
    const response = await fetch(url);
    if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`);
    const plain = response.body.pipeThrough(new DecompressionStream("gzip") as unknown as TransformStream<Uint8Array, Uint8Array>);
    return new Uint8Array(await new Response(plain).arrayBuffer());
  });

export type PackUniforms = {
  uParts: { value: THREE.DataTexture };
  uG: { value: THREE.Matrix4[] };
  uOff: { value: THREE.Vector3 };
  uScale: { value: number };
  uX: { value: number };
  /** how far from the middle the parts have arrived, metres (used by the field) */
  uReach: { value: number };
  uGlow: { value: number };
  uTint: { value: THREE.Color };
  uTintAmount: { value: number };
};

const VERTEX_PARS = /* glsl */ `
attribute uvec3 aPoint;
uniform highp sampler2D uParts;
uniform mat4 uG[JOINTS];
uniform vec3 uOff;
uniform float uScale;
uniform float uX;
uniform float uReach;
varying vec3 vCol;
varying vec3 vMat;
varying vec3 vObj;
varying vec3 vObjN;
varying float vAO;
vec4 partRow(int part, int k){ int n = part * 4 + k; return texelFetch(uParts, ivec2(n & 1023, n >> 10), 0); }
float partOut(float delay){ float t = clamp(uX * 1.55 - delay * .55, 0., 1.); return t * t * (3. - 2. * t); }
`;

const PLACE = /* glsl */ `
int part = int(aPoint.y >> 16u);
vec4 row0 = partRow(part, 0);
vec4 row2 = partRow(part, 2);
mat4 joint = uG[int(row2.z + .5)];
vec3 atRest = uOff + uScale * vec3(aPoint.x & 0xffffu, aPoint.x >> 16u, aPoint.y & 0xffffu) / 65535.;
vec4 row3 = partRow(part, 3);
float arrived = clamp((uReach - length(row3.xy)) / .5, 0., 1.) * step(-.0152, row3.z);
`;
const MOVE = /* glsl */ `
vec3 transformed = (joint * vec4(atRest, 1.)).xyz + row0.xyz * partOut(row0.w);
transformed.z -= pow(1. - arrived, 3.) * .7;
transformed *= step(.0001, arrived);`;


/** Adds the part table, the joints and the exploded view to three's standard material. */
export function packMaterials(pack: Pack, options: { transparent?: boolean } = {}) {
  const uniforms: PackUniforms = {
    uParts: { value: pack.table },
    uG: { value: pack.groups.map(() => new THREE.Matrix4()) },
    uOff: { value: pack.offset },
    uScale: { value: pack.scale },
    uX: { value: 0 },
    uReach: { value: 99 },
    uGlow: { value: 1 },
    uTint: { value: new THREE.Color("#ffffff") },
    uTintAmount: { value: 0 },
  };
  const defines = { JOINTS: pack.groups.length };

  const material = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    transparent: !!options.transparent,
    opacity: options.transparent ? 0.22 : 1,
    side: options.transparent ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: !options.transparent,
  });
  material.defines = { ...material.defines, ...defines };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `${PLACE}
        vec3 facing = max(vec3(int(aPoint.z << 24u) >> 24, int(aPoint.z << 16u) >> 24, int(aPoint.z << 8u) >> 24) / 127., -1.);
        vec3 objectNormal = mat3(joint) * facing;
        vec4 row1 = partRow(part, 1);
        vCol = row1.rgb; vMat = vec3(row1.a, row2.xy);
        vObj = atRest; vObjN = facing;
        vAO = mix(float(aPoint.z >> 24u) / 255., 1., .8 * partOut(row0.w) * min(1., uX * 4.));`,
      )
      .replace(
        "#include <begin_vertex>",
        MOVE,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        uniform float uGlow; uniform vec3 uTint; uniform float uTintAmount;
        varying vec3 vCol; varying vec3 vMat; varying vec3 vObj; varying vec3 vObjN; varying float vAO;
        float gFade; float gWeave;
        // 2 x 2 twill, 3 mm a tow, faded out where a tow is smaller than a pixel
        float twill(vec2 p, out float fade){
          p /= .0032; vec2 w = fwidth(p); fade = 1. - smoothstep(.25, .9, max(w.x, w.y));
          vec2 c = floor(p); float over = step(1.5, mod(c.x + c.y, 4.));
          vec2 f = fract(p) - .5; float round_ = over > .5 ? f.x : f.y;
          return mix(.42, 1., over) * (1. - 1.6 * round_ * round_);
        }`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        diffuseColor.rgb = vCol;
        int kind = int(vMat.z + .5);
        gFade = 0.; gWeave = .7;
        if (kind == 1) {
          vec3 n = abs(vObjN); vec2 p = n.x > n.y && n.x > n.z ? vObj.yz : n.y > n.z ? vObj.xz : vObj.xy;
          gWeave = twill(p, gFade);
          diffuseColor.rgb *= mix(1.4, .4 + 2.1 * gWeave, gFade);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, uTint, uTintAmount);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `float roughnessFactor = vMat.x;
        if (kind == 1) roughnessFactor = mix(roughnessFactor, mix(.34, .52, gWeave), gFade);`,
      )
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vMat.y;")
      .replace(
        "#include <emissivemap_fragment>",
        "if (kind == 3) totalEmissiveRadiance += vCol * uGlow;",
      )
      .replace(
        "#include <aomap_fragment>",
        /* glsl */ `#include <aomap_fragment>
        float shade = clamp(vAO * 1.25, 0., 1.);
        if (kind == 1) shade = mix(1., shade, .2);
        baked = shade;
        reflectedLight.indirectDiffuse *= mix(shade, 1., uSky);
        reflectedLight.indirectSpecular *= mix(mix(shade * shade, 1., .12), 1., uSky);
        reflectedLight.directDiffuse *= mix(1., shade, .55);
        reflectedLight.directSpecular *= mix(1., shade, .7);`,
      );
  };

  underSky(material);

  const depth = new THREE.MeshDepthMaterial();
  depth.defines = { ...depth.defines, ...defines };
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace(
        "#include <begin_vertex>",
        `${PLACE}${MOVE}`,
      );
  };
  return { material, depth, uniforms };
}

export function packMesh(pack: Pack, options: { transparent?: boolean } = {}) {
  const { material, depth, uniforms } = packMaterials(pack, options);
  const mesh = new THREE.Mesh(pack.geometry, material);
  mesh.customDepthMaterial = depth;
  mesh.frustumCulled = false;
  mesh.castShadow = !options.transparent;
  mesh.receiveShadow = !options.transparent;
  runs(mesh, pack, () => uniforms.uX.value > 0);
  mesh.userData.stir = () => [...uniforms.uG.value.map((m) => m.elements), [uniforms.uX.value, uniforms.uReach.value]];
  return { mesh, uniforms, material };
}
