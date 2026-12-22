import * as THREE from "three";
import { packMesh, runs, type Pack } from "./pack";

export type Ball = {
  mesh: THREE.Object3D;
  v: THREE.Vector3;
  w: THREE.Vector3;
  live: boolean;
  age: number;
};

/** POLLEN: 71 mm practice balls that fly, bounce and roll. */
export class Balls {
  readonly group = new THREE.Group();
  readonly list: Ball[] = [];
  static readonly R = 0.0355;
  private next = 0;

  constructor(pack: Pack, count: number) {
    const { mesh } = packMesh(pack);
    for (let i = 0; i < count; i++) {
      const m = i ? new THREE.Mesh(mesh.geometry, mesh.material) : mesh;
      m.customDepthMaterial = mesh.customDepthMaterial;
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      runs(m, pack);
      const holder = new THREE.Group();
      holder.add(m);
      holder.visible = false;
      this.group.add(holder);
      this.list.push({ mesh: holder, v: new THREE.Vector3(), w: new THREE.Vector3(), live: false, age: 0 });
    }
  }

  launch(from: THREE.Vector3, v: THREE.Vector3): Ball {
    const b = this.list[this.next++ % this.list.length];
    b.mesh.position.copy(from);
    b.mesh.scale.setScalar(1);
    b.mesh.visible = b.live = true;
    b.v.copy(v);
    // backspin about the level axis square to the flight
    b.w.set(-v.y, v.x, 0).normalize().multiplyScalar(-24);
    b.age = 0;
    return b;
  }

  update(dt: number, life = 4) {
    for (const b of this.list) {
      if (!b.live) continue;
      b.age += dt;
      const p = b.mesh.position;
      b.v.z -= 9.81 * dt;
      p.addScaledVector(b.v, dt);
      if (p.z < Balls.R && b.v.z < 0) {
        p.z = Balls.R;
        b.v.z = b.v.z < -0.35 ? -b.v.z * 0.52 : 0;
        b.v.x *= 0.93;
        b.v.y *= 0.93;
        b.w.set(-b.v.y, b.v.x, 0).divideScalar(Balls.R);
      }
      turn(b.mesh, b.w, dt);
      const fade = (life - b.age) / 0.3;
      if (fade < 1) b.mesh.scale.setScalar(Math.max(0.001, fade));
      if (fade <= 0) b.live = b.mesh.visible = false;
    }
  }
}

const A = new THREE.Vector3();
const Q = new THREE.Quaternion();
export function turn(o: THREE.Object3D, w: THREE.Vector3, dt: number) {
  const n = w.length();
  if (n > 1e-4) o.quaternion.premultiply(Q.setFromAxisAngle(A.copy(w).divideScalar(n), n * dt));
}

/** the speed that carries a ball from one place to another in a given time */
export function lob(from: THREE.Vector3, to: THREE.Vector3, time: number, out = new THREE.Vector3()) {
  out.subVectors(to, from).divideScalar(time);
  out.z += 0.5 * 9.81 * time;
  return out;
}
