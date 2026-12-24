import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { asset } from "./asset";
import models from "./models.json";
import { arrived, cut, fetchBytes, type Bytes, type Pack } from "./pack";

type Header = {
  /** vertices and indices of all shapes, and how many copies are placed; the first `near` can be seen from outside */
  nv: number;
  ni: number;
  near: number;
  places: number;
  /** once everything is in its place: vertices near, all; indices near, all */
  total: [number, number, number, number];
  v: Bytes;
  i: Bytes;
  s: Bytes;
  m: Bytes;
  k: Bytes;
};

const breathe = () => new Promise<void>((done) => setTimeout(done));

/**
 * The same assembly with six times the triangles, for pictures at rest. The file holds every
 * shape once and where its copies go; they are put in place here, a few milliseconds at a time.
 */
export async function loadFine(pack: Pack) {
  const head = models.robot.fine as unknown as Header;
  const [body] = await Promise.all([fetchBytes(asset("/3d/robot-fine.binz")), pack.want(pack.levels.length - 1), MeshoptDecoder.ready]);
  const part = (at: Bytes) => body.slice(at[0], at[0] + at[1]).buffer;
  const from = new Uint8Array(head.nv * 12);
  MeshoptDecoder.decodeVertexBuffer(from, head.nv, 12, cut(body, head.v));
  await breathe();
  const links = new Uint32Array(head.ni);
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(links.buffer), head.ni, 4, cut(body, head.i));
  const spots = new Uint16Array(from.buffer);
  const facing = new Int8Array(from.buffer);
  const shapes = new Uint32Array(part(head.s));
  const turns = new Float32Array(part(head.m));
  const keys = new Uint16Array(part(head.k));

  // the coarse copy for shadows comes along, since a mesh has one set of vertices
  const old = pack.geometry;
  const oldPoints = old.attributes.aPoint.array as Uint32Array;
  const [farAt, farCount] = pack.levels[pack.have].cast;
  const far = (old.index!.array as Uint32Array).slice(farAt, farAt + farCount);
  const moved = new Int32Array(oldPoints.length / 3).fill(-1);
  const kept: number[] = [];
  far.forEach((v, i) => {
    if (moved[v] < 0) moved[v] = kept.push(v) - 1;
    far[i] = moved[v];
  });

  const [, vertices, near, all] = head.total;
  const points = new Uint32Array((vertices + kept.length) * 3);
  const index = new Uint32Array(all + farCount);
  let v = 0;
  let n = 0;
  let since = performance.now();
  for (let k = 0; k < head.places; k++) {
    const [row, shape, shade, mirrored] = keys.subarray(k * 4, k * 4 + 4);
    const [v0, count, i0, corners] = shapes.subarray(shape * 4, shape * 4 + 4);
    const [a, b, c, d, e, f, g, h, i, x0, y0, z0] = turns.subarray(k * 12, k * 12 + 12);
    const size = 1 / Math.hypot(a, d, g);
    for (let j = 0; j < count; j++) {
      const s = (v0 + j) * 6;
      const [x, y, z] = [spots[s], spots[s + 1], spots[s + 2]];
      const t = (v0 + j) * 12 + 8;
      const [p, q, r] = [facing[t] * size, facing[t + 1] * size, facing[t + 2] * size];
      const o = (v + j) * 3;
      points[o] = whole(a * x + b * y + c * z + x0) | (whole(d * x + e * y + f * z + y0) << 16);
      points[o + 1] = whole(g * x + h * y + i * z + z0) | (row << 16);
      points[o + 2] =
        (Math.round(a * p + b * q + c * r) & 255) |
        ((Math.round(d * p + e * q + f * r) & 255) << 8) |
        ((Math.round(g * p + h * q + i * r) & 255) << 16) |
        (shade << 24);
    }
    const shift = v - v0;
    for (let j = 0; j < corners; j += 3) {
      index[n + j] = links[i0 + j] + shift;
      index[n + j + 1] = links[i0 + j + (mirrored ? 2 : 1)] + shift;
      index[n + j + 2] = links[i0 + j + (mirrored ? 1 : 2)] + shift;
    }
    v += count;
    n += corners;
    if (performance.now() - since > 5) {
      await breathe();
      since = performance.now();
    }
  }
  kept.forEach((v, i) => points.set(oldPoints.subarray(v * 3, v * 3 + 3), (vertices + i) * 3));
  for (let j = 0; j < farCount; j++) index[all + j] = far[j] + vertices;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("aPoint", new THREE.BufferAttribute(points, 3));
  for (const name of ["position", "normal"]) geometry.setAttribute(name, old.attributes[name]);
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.boundingSphere = old.boundingSphere;
  pack.fine = { geometry, level: { err: 0, out: [0, near], in: [near, all - near], cast: [all, farCount] } };
  arrived.count++;
}

const whole = (x: number) => (x < 0 ? 0 : x > 65535 ? 65535 : Math.round(x));

/** swaps in the fine models of a scene; the answer puts the light ones back */
export function refine(scene: THREE.Scene) {
  const swapped: [THREE.Mesh, THREE.BufferGeometry][] = [];
  scene.traverseVisible((o) => {
    const fine = (o.userData.pack as Pack | undefined)?.fine;
    if (!fine || !(o instanceof THREE.Mesh)) return;
    swapped.push([o, o.geometry]);
    o.geometry = fine.geometry;
  });
  return () => {
    for (const [mesh, geometry] of swapped) mesh.geometry = geometry;
  };
}
