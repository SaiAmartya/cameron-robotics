import * as THREE from "three";
import { underSky } from "./sky";

/** hammered and brushed metal, as a height map */
function grain(kind: "hammered" | "brushed", size = 256) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = "#808080";
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < (kind === "hammered" ? 2600 : 1500); i++) {
    const v = Math.floor(90 + Math.random() * 90);
    g.fillStyle = `rgba(${v},${v},${v},.55)`;
    const x = Math.random() * size;
    const y = Math.random() * size;
    if (kind === "hammered") g.fillRect(x, y, 3 + Math.random() * 7, 2 + Math.random() * 4);
    else g.fillRect(x - 40, y, 40 + Math.random() * 120, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function picture(file: string) {
  const t = new THREE.TextureLoader().load(`/3d/${file}.webp`);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * The Innovate Award from the Waterloo Qualifier, modelled from a photo of it.
 * Drawn in units of a thousandth of `size`, y up, the middle of the medal at 0,0.
 */
export function trophy(size = 0.21) {
  const root = new THREE.Group();
  const g = new THREE.Group();
  root.add(g);
  const hammered = grain("hammered");
  hammered.repeat.set(0.012, 0.012);
  const brushed = grain("brushed");
  brushed.repeat.set(0.003, 0.003);
  const gold = new THREE.MeshStandardMaterial({ color: "#f3bd4e", metalness: 1, roughness: 0.34, side: THREE.DoubleSide });
  const silver = new THREE.MeshStandardMaterial({ color: "#c2c6cb", metalness: 1, roughness: 0.42, bumpMap: hammered, bumpScale: 2.6 });
  const steel = new THREE.MeshStandardMaterial({ color: "#c3c7cc", metalness: 1, roughness: 0.36, bumpMap: brushed, bumpScale: 0.9 });
  const plain = new THREE.MeshStandardMaterial({ color: "#d4d8dc", metalness: 1, roughness: 0.28, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: "#1b1c20", metalness: 0.6, roughness: 0.5, side: THREE.DoubleSide });

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, z = 0) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.z = z;
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const lathe = (profile: [number, number][], material: THREE.Material) =>
    add(new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), 128).rotateX(Math.PI / 2), material);
  const plate = (points: [number, number][], depth: number, bevel = 4) => {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 24 });
  };
  /** a round-cornered gold wire along a closed or open line */
  const wire = (points: [number, number][], width: number, z: number, closed = false) => {
    const path = new THREE.CurvePath<THREE.Vector3>();
    const n = points.length;
    for (let i = 0; i < (closed ? n : n - 1); i++)
      path.add(new THREE.LineCurve3(new THREE.Vector3(...points[i], 0), new THREE.Vector3(...points[(i + 1) % n], 0)));
    for (const c of path.curves) {
      const line = c as THREE.LineCurve3;
      const l = line.v1.distanceTo(line.v2);
      const m = add(new THREE.BoxGeometry(l + width * 0.4, width, 26), gold, z);
      m.position.set((line.v1.x + line.v2.x) / 2, (line.v1.y + line.v2.y) / 2, z);
      m.rotation.z = Math.atan2(line.v2.y - line.v1.y, line.v2.x - line.v1.x);
      const knot = add(new THREE.CylinderGeometry(width / 2, width / 2, 26, 16).rotateX(Math.PI / 2), gold, z);
      knot.position.set(line.v1.x, line.v1.y, z);
    }
  };

  // medal: gold rim with its slots, silver step, printed face under a clear dome
  lathe([[292, -30], [330, -30], [338, -20], [338, 26], [328, 38], [296, 38], [290, 30], [290, -30]], gold);
  lathe([[0, 6], [292, 6]], dark);
  lathe([[246, 8], [250, 24], [262, 32], [274, 30], [284, 12]], plain);
  const slots = new THREE.InstancedMesh(new THREE.BoxGeometry(8, 25, 6), silver, 64);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    m.makeRotationZ(-a).setPosition(Math.sin(a) * 312, Math.cos(a) * 312, 36.5);
    slots.setMatrixAt(i, m);
  }
  g.add(slots);
  add(
    new THREE.CircleGeometry(249, 96),
    new THREE.MeshPhysicalMaterial({ map: picture("award-face"), roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.05 }),
    24,
  );

  // wings
  for (const s of [-1, 1]) {
    const wing: [number, number][] = [[s * 445, -75], [s * 226, -500], [s * 148, -440], [s * 176, -270], [s * 290, -110], [s * 300, -52]];
    add(plate(s > 0 ? wing.slice().reverse() : wing, 34), silver, -34);
    wire([[s * 300, -58], [s * 452, -72], [s * 228, -512]], 17, -2);
    wire([[s * 170, -270], [s * 146, -448]], 13, -2);
    for (let k = 0; k < 2; k++) {
      const y = -40 + k * 26;
      const step = plate([[s * 250, y - 14], [s * (424 - k * 30), y - 20], [s * (424 - k * 30 - 6), y], [s * 250, y + 6]].slice()[s > 0 ? "slice" : "reverse"]() as [number, number][], 22, 2);
      add(step, gold, -30 - k * 6);
    }
    // the two struts between medal and base
    add(plate(([[s * 52, -300], [s * 122, -300], [s * 126, -640], [s * 40, -640]] as [number, number][])[s > 0 ? "reverse" : "slice"](), 22), silver, -26);
  }
  add(new THREE.BoxGeometry(110, 380, 12), dark, -34).position.y = -470;

  // the small shield with rays behind the game's badge
  const shield: [number, number][] = [[0, -345], [208, -528], [160, -640], [-160, -640], [-208, -528]];
  add(plate(shield.slice().reverse(), 14, 2), dark, 0);
  for (let i = 0; i < 15; i++) {
    const a = -Math.PI * (0.06 + (i / 14) * 0.88);
    const x = Math.cos(a) * 178;
    const y = Math.sin(a) * 128;
    const ray = add(new THREE.BoxGeometry(130, 15, 10 + (i % 2) * 12), plain, 22);
    ray.position.set(x * 0.92, Math.max(-624, -512 + y * 0.8), 20);
    ray.rotation.z = a;
    ray.scale.x = 0.55 + 0.3 * Math.abs(Math.cos(a));
  }
  wire(shield, 19, 26, true);
  lathe([[100, 0], [118, 0], [120, 36], [112, 44], [104, 44], [100, 34]], gold).position.y = -510;
  add(
    new THREE.CircleGeometry(103, 64),
    new THREE.MeshPhysicalMaterial({ map: picture("award-disc"), roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.05 }),
    40,
  ).position.y = -510;

  // base with its plate: the front leans back
  const h = 300;
  const y0 = -940;
  const bottom = [392, 150];
  const top = [304, 92];
  const v: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => v.push(...a, ...b, ...c, ...a, ...c, ...d);
  const p = (sx: number, up: number, sz: number) => [sx * (up ? top[0] : bottom[0]), y0 + up * h, sz * (up ? top[1] : bottom[1])];
  quad(p(-1, 0, 1), p(1, 0, 1), p(1, 1, 1), p(-1, 1, 1));
  quad(p(1, 0, 1), p(1, 0, -1), p(1, 1, -1), p(1, 1, 1));
  quad(p(1, 0, -1), p(-1, 0, -1), p(-1, 1, -1), p(1, 1, -1));
  quad(p(-1, 0, -1), p(-1, 0, 1), p(-1, 1, 1), p(-1, 1, -1));
  quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1));
  quad(p(-1, 0, -1), p(1, 0, -1), p(1, 0, 1), p(-1, 0, 1));
  const block = new THREE.BufferGeometry();
  block.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  const uv: number[] = [];
  for (let i = 0; i < v.length; i += 3) uv.push(v[i], v[i + 1] + v[i + 2]);
  block.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  block.computeVertexNormals();
  add(block, steel);
  const lean = Math.atan2(bottom[1] - top[1], h);
  const engraved = new THREE.MeshStandardMaterial({ map: picture("award-plate"), metalness: 0.55, roughness: 0.34 });
  const label = add(new THREE.BoxGeometry(540, 246, 6), [gold, gold, gold, gold, engraved, gold] as unknown as THREE.Material);
  label.position.set(0, y0 + h / 2, (bottom[1] + top[1]) / 2 + 2);
  label.rotation.x = -lean;

  const paints = new Set<THREE.Material>();
  g.traverse((o) => o instanceof THREE.Mesh && [o.material].flat().forEach((x: THREE.Material) => paints.add(x)));
  paints.forEach((x) => underSky(x));

  // stand it on the floor, z up
  g.scale.setScalar(size / 1280);
  g.position.z = (-y0 * size) / 1280;
  g.rotation.x = Math.PI / 2;
  return root;
}
