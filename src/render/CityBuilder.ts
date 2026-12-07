import * as THREE from 'three';
import { Rng } from '../core/rng';
import type { Rect } from '../core/math';
import type { CityMap, Shop } from '../sim/map';
import { GeometryBuilder } from './GeometryBuilder';
import {
  asphaltTexture, brokenShopOverlay, facadeTexture, flagTexture, grassTexture, gravelTexture, markingTexture, pavingTexture,
  radialTexture, screenTexture, shopTexture, sidewalkTexture,
} from './textures';

export const SLAB_H = 0.15;

export interface ShopVisual {
  shop: Shop;
  front: THREE.MeshStandardMaterial;
  overlay: THREE.MeshBasicMaterial;
  lastDamage: number;
}

export interface City {
  group: THREE.Group;
  windowMaterials: THREE.MeshStandardMaterial[];
  lampHeadMaterial: THREE.MeshStandardMaterial;
  lightPools: THREE.InstancedMesh;
  lampPositions: THREE.Vector3[];
  shops: ShopVisual[];
  groundMaterials: THREE.MeshStandardMaterial[];
  water: THREE.MeshStandardMaterial;
  flags: THREE.Mesh[];
  heightAt: (x: number, z: number) => number;
  update(night: number, wet: number, time: number): void;
  dispose(): void;
}

function m(opts: THREE.MeshStandardMaterialParameters) {
  return new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.0, ...opts });
}

function inRect(x: number, z: number, r: Rect) {
  return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
}

export function buildCity(map: CityMap, opts: { shadows: boolean; detail: number; missionId?: string; barriers?: Rect[] }): City {
  const group = new THREE.Group();
  group.name = 'city';
  const rng = new Rng(4242);
  const disposables: { dispose(): void }[] = [];
  const add = (mesh: THREE.Mesh | THREE.InstancedMesh, cast = false, receive = true) => {
    mesh.castShadow = cast && opts.shadows;
    mesh.receiveShadow = receive && opts.shadows;
    group.add(mesh);
    disposables.push(mesh.geometry);
    return mesh;
  };

  // ─────────────────────────────── Sol (chaussée)
  const asphalt = asphaltTexture().clone();
  asphalt.repeat.set(70, 70);
  asphalt.needsUpdate = true;
  const groundMat = m({ map: asphalt, roughness: 0.92 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(560, 560), groundMat);
  ground.rotation.x = -Math.PI / 2;
  add(ground);

  // ─────────────────────────────── Îlots : trottoirs, place, parc
  const walk = new GeometryBuilder();
  const pave = new GeometryBuilder();
  const grass = new GeometryBuilder();
  const curb = new GeometryBuilder();
  const park = map.zones.find((z) => z.id === 'park')!.rect;
  const slabs: Rect[] = [];
  for (const b of map.sidewalks) {
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    slabs.push(b);
    const central = cx > -40 && cx < 40 && cz > -80 && cz < 80;
    const isPark = inRect(cx, cz, park);
    if (isPark) {
      // bordure de trottoir puis pelouse
      walk.box(b.minX, 0, b.minZ, b.maxX, SLAB_H, b.maxZ, { tileW: 4, tileH: 4, top: null });
      walk.box(b.minX, SLAB_H - 0.01, b.minZ, b.maxX, SLAB_H, b.minZ + 4, { sides: false, topTile: 4 });
      walk.box(b.minX, SLAB_H - 0.01, b.maxZ - 4, b.maxX, SLAB_H, b.maxZ, { sides: false, topTile: 4 });
      walk.box(b.minX, SLAB_H - 0.01, b.minZ + 4, b.minX + 4, SLAB_H, b.maxZ - 4, { sides: false, topTile: 4 });
      walk.box(b.maxX - 4, SLAB_H - 0.01, b.minZ + 4, b.maxX, SLAB_H, b.maxZ - 4, { sides: false, topTile: 4 });
      grass.box(b.minX + 4, SLAB_H - 0.005, b.minZ + 4, b.maxX - 4, SLAB_H, b.maxZ - 4, { sides: false, topTile: 6 });
    } else if (central) {
      pave.box(b.minX, 0, b.minZ, b.maxX, SLAB_H, b.maxZ, { tileW: 4, tileH: 4, topTile: 8 });
    } else {
      walk.box(b.minX, 0, b.minZ, b.maxX, SLAB_H, b.maxZ, { tileW: 4, tileH: 4, topTile: 4 });
    }
    curb.box(b.minX - 0.12, 0, b.minZ - 0.12, b.maxX + 0.12, SLAB_H + 0.02, b.maxZ + 0.12, { top: null, tileW: 1, tileH: 1 });
  }
  const walkMat = m({ map: sidewalkTexture() });
  const paveMat = m({ map: pavingTexture(), roughness: 0.8 });
  const grassMat = m({ map: grassTexture(), roughness: 1 });
  const curbMat = m({ color: 0xb8b4aa });
  add(new THREE.Mesh(walk.build(), walkMat));
  add(new THREE.Mesh(pave.build(), paveMat));
  add(new THREE.Mesh(grass.build(), grassMat));
  add(new THREE.Mesh(curb.build(), curbMat));
  // allées du parc
  const paths = new GeometryBuilder();
  paths.box(-72.5, SLAB_H, park.minZ + 4, -67.5, SLAB_H + 0.01, park.maxZ - 4, { sides: false, topTile: 3 });
  paths.box(park.minX + 4, SLAB_H, 40, park.maxX - 4, SLAB_H + 0.01, 45, { sides: false, topTile: 3 });
  add(new THREE.Mesh(paths.build(), m({ map: gravelTexture(), color: 0xc9b99a })));

  const heightAt = (x: number, z: number) => {
    for (const s of slabs) if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) return SLAB_H;
    return 0;
  };

  // ─────────────────────────────── Marquages au sol
  const mark = new GeometryBuilder();
  const y = 0.012;
  const vRoads = map.roads.filter((r) => !r.horizontal);
  const hRoads = map.roads.filter((r) => r.horizontal);
  const nearCross = (v: number, roads: typeof map.roads, horizontal: boolean) =>
    roads.some((r) => {
      const c = horizontal ? (r.rect.minX + r.rect.maxX) / 2 : (r.rect.minZ + r.rect.maxZ) / 2;
      return Math.abs(v - c) < r.width / 2 + 3;
    });
  for (const r of hRoads) {
    const cz = (r.rect.minZ + r.rect.maxZ) / 2;
    for (let x = -map.half; x < map.half; x += 6) {
      if (nearCross(x, vRoads, true) || (r.width > 20 && x > -36 && x < 36)) continue;
      mark.quad([x, y, cz + 0.08], [x + 3, y, cz + 0.08], [x + 3, y, cz - 0.08], [x, y, cz - 0.08], [0, 1, 0], [0, 0, 1, 1]);
      if (r.width > 20) {
        for (const o of [-5.2, 5.2]) mark.quad([x, y, cz + o + 0.06], [x + 3, y, cz + o + 0.06], [x + 3, y, cz + o - 0.06], [x, y, cz + o - 0.06], [0, 1, 0], [0, 0, 1, 1]);
      }
    }
  }
  for (const r of vRoads) {
    const cx = (r.rect.minX + r.rect.maxX) / 2;
    for (let z = -map.half; z < map.half; z += 6) {
      if (nearCross(z, hRoads, false)) continue;
      mark.quad([cx - 0.08, y, z + 3], [cx + 0.08, y, z + 3], [cx + 0.08, y, z], [cx - 0.08, y, z], [0, 1, 0], [0, 0, 1, 1]);
    }
  }
  // passages piétons aux carrefours
  for (const v of vRoads) {
    const cx = (v.rect.minX + v.rect.maxX) / 2;
    for (const h of hRoads) {
      const cz = (h.rect.minZ + h.rect.maxZ) / 2;
      for (const side of [-1, 1]) {
        const zz = cz + side * (h.width / 2 + 2.2);
        for (let k = -v.width / 2 + 0.6; k < v.width / 2 - 0.4; k += 1.1) {
          mark.quad([cx + k, y, zz + 1.6], [cx + k + 0.55, y, zz + 1.6], [cx + k + 0.55, y, zz - 1.6], [cx + k, y, zz - 1.6], [0, 1, 0], [0, 0, 1, 1]);
        }
        const xx = cx + side * (v.width / 2 + 2.2);
        for (let k = -h.width / 2 + 0.6; k < h.width / 2 - 0.4; k += 1.1) {
          mark.quad([xx - 1.6, y, zz * 0 + cz + k + 0.55], [xx + 1.6, y, cz + k + 0.55], [xx + 1.6, y, cz + k], [xx - 1.6, y, cz + k], [0, 1, 0], [0, 0, 1, 1]);
        }
      }
    }
  }
  const markMat = m({ map: markingTexture(), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 });
  add(new THREE.Mesh(mark.build(), markMat));

  // ─────────────────────────────── Bâtiments
  const styles = ['haussmann', 'modern', 'brick', 'office', 'public'] as const;
  const wallBuilders = new Map<string, GeometryBuilder>(styles.map((s) => [s, new GeometryBuilder()]));
  const roofB = new GeometryBuilder();
  const zincB = new GeometryBuilder();
  const trimB = new GeometryBuilder();
  const detailB = new GeometryBuilder();
  for (const b of map.buildings) {
    const fs = facadeTexture(b.style);
    const wb = wallBuilders.get(b.style)!;
    const { minX, minZ, maxX, maxZ } = b.rect;
    const offU = rng.int(0, 7) / 8;
    const offV = 0;
    let h = b.height;
    if (b.style === 'haussmann' && h > 12) {
      const mans = 3.2;
      wb.box(minX, 0, minZ, maxX, h - mans, maxZ, { tileW: fs.bay * fs.tiles, tileH: fs.floor * fs.tiles, offU, offV, top: roofB, topTile: 6 });
      // corniche
      trimB.box(minX - 0.35, h - mans - 0.3, minZ - 0.35, maxX + 0.35, h - mans + 0.05, maxZ + 0.35, { tileW: 2, tileH: 2 });
      // toit mansardé en zinc
      zincB.box(minX + 0.9, h - mans, minZ + 0.9, maxX - 0.9, h - 0.2, maxZ - 0.9, { tileW: 2, tileH: 2, topTile: 3 });
      // lucarnes et cheminées
      const n = Math.floor((maxX - minX) / 4);
      for (let i = 0; i < n; i++) {
        const x = minX + 2 + i * 4;
        if (opts.detail > 0) {
          trimB.box(x - 0.5, h - mans + 0.4, maxZ - 1.2, x + 0.5, h - mans + 1.9, maxZ - 0.7, { tileW: 2, tileH: 2 });
          trimB.box(x - 0.5, h - mans + 0.4, minZ + 0.7, x + 0.5, h - mans + 1.9, minZ + 1.2, { tileW: 2, tileH: 2 });
        }
      }
      for (let i = 0; i < 2 + rng.int(0, 2); i++) {
        const cx = rng.range(minX + 2, maxX - 2);
        const cz = rng.range(minZ + 2, maxZ - 2);
        detailB.box(cx - 0.4, h - 0.6, cz - 0.6, cx + 0.4, h + 1.0, cz + 0.6, { tileW: 1, tileH: 1, color: [0.62, 0.45, 0.38] });
      }
    } else {
      wb.box(minX, 0, minZ, maxX, h, maxZ, { tileW: fs.bay * fs.tiles, tileH: fs.floor * fs.tiles, offU, offV, top: roofB, topTile: 6 });
      trimB.box(minX - 0.15, h, minZ - 0.15, maxX + 0.15, h + 0.5, maxZ + 0.15, { tileW: 2, tileH: 2, top: trimB });
      if (opts.detail > 0 && h > 8) {
        // équipements de toiture
        for (let i = 0; i < rng.int(1, 3); i++) {
          const cx = rng.range(minX + 2, maxX - 2);
          const cz = rng.range(minZ + 2, maxZ - 2);
          const s = rng.range(0.8, 1.8);
          detailB.box(cx - s, h, cz - s * 0.7, cx + s, h + rng.range(0.8, 1.6), cz + s * 0.7, { tileW: 1, tileH: 1, color: [0.55, 0.57, 0.6] });
        }
      }
    }
    h = 0;
  }
  const wallMats: THREE.MeshStandardMaterial[] = [];
  for (const s of styles) {
    const fs = facadeTexture(s);
    const mat = m({ map: fs.map, emissiveMap: fs.emissive, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0, roughness: 0.8 });
    wallMats.push(mat);
    const b = wallBuilders.get(s)!;
    if (!b.empty) add(new THREE.Mesh(b.build(), mat), true, true);
  }
  add(new THREE.Mesh(roofB.build(), m({ map: gravelTexture(), color: 0x8a8c90 })), false, true);
  add(new THREE.Mesh(zincB.build(), m({ color: 0x6f7a86, roughness: 0.55, metalness: 0.35 })), true, true);
  add(new THREE.Mesh(trimB.build(), m({ color: 0xe6dfcd })), true, true);
  add(new THREE.Mesh(detailB.build(), m({ color: 0x8b8d90 })), true, true);

  // ─────────────────────────────── Devantures de commerces
  const shops: ShopVisual[] = [];
  const awningB = new GeometryBuilder();
  for (const s of map.shops) {
    const b = map.buildings.find((bb) => bb.id === s.buildingId)!;
    const r = b.rect;
    const w = s.side === 'n' || s.side === 's' ? r.maxX - r.minX : r.maxZ - r.minZ;
    const geo = new THREE.PlaneGeometry(Math.min(w - 0.6, 14), 4.2);
    const front = m({ map: shopTexture(s.id, s.name), roughness: 0.5, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0 });
    front.emissiveMap = front.map;
    const mesh = new THREE.Mesh(geo, front);
    const overlay = new THREE.MeshBasicMaterial({ map: brokenShopOverlay(), transparent: true, opacity: 0, depthWrite: false });
    const om = new THREE.Mesh(geo, overlay);
    const cx = (r.minX + r.maxX) / 2;
    const cz = (r.minZ + r.maxZ) / 2;
    const off = 0.06;
    if (s.side === 's') mesh.position.set(cx, 2.25, r.maxZ + off);
    if (s.side === 'n') {
      mesh.position.set(cx, 2.25, r.minZ - off);
      mesh.rotation.y = Math.PI;
    }
    if (s.side === 'e') {
      mesh.position.set(r.maxX + off, 2.25, cz);
      mesh.rotation.y = Math.PI / 2;
    }
    if (s.side === 'w') {
      mesh.position.set(r.minX - off, 2.25, cz);
      mesh.rotation.y = -Math.PI / 2;
    }
    om.position.copy(mesh.position);
    om.rotation.copy(mesh.rotation);
    om.translateZ(0.02);
    group.add(mesh, om);
    disposables.push(geo, front, overlay);
    shops.push({ shop: s, front, overlay, lastDamage: -1 });
    // store
    const aw = Math.min(w - 0.6, 14) / 2;
    if (s.side === 's') awningB.box(cx - aw, 4.3, r.maxZ, cx + aw, 4.5, r.maxZ + 1.4, { tileW: 1, tileH: 1 });
    if (s.side === 'n') awningB.box(cx - aw, 4.3, r.minZ - 1.4, cx + aw, 4.5, r.minZ, { tileW: 1, tileH: 1 });
    if (s.side === 'e') awningB.box(r.maxX, 4.3, cz - aw, r.maxX + 1.4, 4.5, cz + aw, { tileW: 1, tileH: 1 });
    if (s.side === 'w') awningB.box(r.minX - 1.4, 4.3, cz - aw, r.minX, 4.5, cz + aw, { tileW: 1, tileH: 1 });
  }
  add(new THREE.Mesh(awningB.build(), m({ color: 0x7c2430, roughness: 0.9 })), true, false);

  // ─────────────────────────────── Préfecture : portique, perron, grille, drapeaux
  const stone = m({ color: 0xece5d4, roughness: 0.7 });
  const pref = new GeometryBuilder();
  pref.box(-13, 0, -50.2, 13, 0.6, -47.2, { tileW: 2, tileH: 2 }); // perron
  pref.box(-12, 0.6, -50.2, 12, 1.0, -48.2, { tileW: 2, tileH: 2 });
  pref.box(-12, 9.0, -50.6, 12, 10.2, -47.8, { tileW: 2, tileH: 2 }); // entablement
  add(new THREE.Mesh(pref.build(), stone), true, true);
  const colGeo = new THREE.CylinderGeometry(0.42, 0.48, 8, 14);
  const cols = new THREE.InstancedMesh(colGeo, stone, 8);
  for (let i = 0; i < 8; i++) {
    const mtx = new THREE.Matrix4().makeTranslation(-10.5 + i * 3, 5, -48.6);
    cols.setMatrixAt(i, mtx);
  }
  add(cols, true, true);
  const ped = new THREE.Mesh(new THREE.BoxGeometry(25, 0.1, 3), stone);
  ped.position.set(0, 10.25, -49.2);
  add(ped, true, false);
  // fronton triangulaire (prisme)
  const triShape = new THREE.Shape();
  triShape.moveTo(-12.5, 0);
  triShape.lineTo(12.5, 0);
  triShape.lineTo(0, 3);
  triShape.closePath();
  const triGeo = new THREE.ExtrudeGeometry(triShape, { depth: 2.6, bevelEnabled: false });
  const tri = new THREE.Mesh(triGeo, stone);
  tri.position.set(0, 10.3, -50.6);
  add(tri, true, false);
  // grille
  const metal = m({ color: 0x1d2228, roughness: 0.4, metalness: 0.7 });
  const barGeo = new THREE.BoxGeometry(0.05, 2.4, 0.05);
  const fenceXs: number[] = [];
  for (let x = -30; x <= 30; x += 0.25) if (x < -5 || x > 5) fenceXs.push(x);
  const bars = new THREE.InstancedMesh(barGeo, metal, fenceXs.length);
  fenceXs.forEach((x, i) => bars.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 1.2 + SLAB_H, -40.3)));
  add(bars, true, false);
  const rail = new GeometryBuilder();
  for (const [a, b] of [[-30, -5], [5, 30]]) {
    rail.box(a, 2.3, -40.4, b, 2.42, -40.2);
    rail.box(a, 0.3, -40.4, b, 0.42, -40.2);
  }
  for (const x of [-5.3, 5.3, -30, 30]) rail.box(x - 0.3, 0, -40.6, x + 0.3, 3.0, -40.0);
  add(new THREE.Mesh(rail.build(), metal), true, false);
  // portail ouvert (deux battants)
  for (const side of [-1, 1]) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.4, 0.08), metal);
    leaf.position.set(side * 5 + side * -0.2, 1.35, -42.6);
    leaf.rotation.y = side * Math.PI * 0.45;
    leaf.position.set(side * 4.9, 1.35, -40.3 - 2.3);
    add(leaf, true, false);
  }
  // drapeaux
  const flags: THREE.Mesh[] = [];
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.06, 9, 6);
  for (const x of [-15, 15]) {
    const pole = new THREE.Mesh(poleGeo, metal);
    pole.position.set(x, 4.5, -47);
    add(pole, true, false);
    const fg = new THREE.PlaneGeometry(2.2, 1.4, 10, 2);
    fg.translate(1.1, 0, 0);
    const flag = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: flagTexture(), side: THREE.DoubleSide, roughness: 0.9 }));
    flag.position.set(x + 0.05, 8.2, -47);
    add(flag, true, false);
    flags.push(flag);
  }

  // ─────────────────────────────── Mobilier urbain (instancié)
  const counts: Record<string, number> = {};
  for (const p of map.props) counts[p.kind] = (counts[p.kind] ?? 0) + 1;
  const mtx = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s3 = new THREE.Vector3();
  const v3 = new THREE.Vector3();
  const setM = (im: THREE.InstancedMesh, i: number, x: number, yy: number, z: number, rot: number, sx = 1, sy = 1, sz = 1) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
    mtx.compose(v3.set(x, yy, z), q, s3.set(sx, sy, sz));
    im.setMatrixAt(i, mtx);
  };
  const propsOf = (kind: string) => map.props.filter((p) => p.kind === kind);
  /** crée un InstancedMesh pour un type de mobilier ; place(i, p) fournit [y, sx, sy, sz] */
  const instanced = (kind: string, geo: THREE.BufferGeometry, mat: THREE.Material, cast = true, place?: (i: number, p: (typeof map.props)[number]) => [number, number, number, number]) => {
    const list = propsOf(kind);
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => {
      const [yy, sx, sy, sz] = place ? place(i, p) : [heightAt(p.x, p.z), 1, 1, 1];
      setM(im, i, p.x, yy, p.z, p.rot, sx, sy, sz);
    });
    im.instanceMatrix.needsUpdate = true;
    add(im, cast, true);
    return im;
  };
  // lampadaires
  const lampPositions: THREE.Vector3[] = [];
  const poleG = new THREE.CylinderGeometry(0.07, 0.11, 5.4, 6);
  poleG.translate(0, 2.7, 0);
  const lampMetal = m({ color: 0x2a3036, metalness: 0.6, roughness: 0.4 });
  instanced('lamp', poleG, lampMetal);
  const headG = new THREE.BoxGeometry(0.5, 0.18, 0.9);
  headG.translate(0, 5.35, 0.55);
  const lampHeadMaterial = m({ color: 0x30353b, emissive: new THREE.Color(0xffd9a0), emissiveIntensity: 0 });
  instanced('lamp', headG, lampHeadMaterial, false);
  for (const p of propsOf('lamp')) lampPositions.push(new THREE.Vector3(p.x + Math.sin(p.rot) * 0.55, 5.2, p.z + Math.cos(p.rot) * 0.55));
  // halos au sol (nuit)
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({ map: radialTexture('rgba(255,210,150,0.55)', 'rgba(255,210,150,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const lightPools = new THREE.InstancedMesh(poolGeo, poolMat, lampPositions.length);
  lampPositions.forEach((p, i) => {
    mtx.compose(v3.set(p.x, heightAt(p.x, p.z) + 0.03, p.z), q.identity(), s3.set(11, 1, 11));
    lightPools.setMatrixAt(i, mtx);
  });
  lightPools.renderOrder = 2;
  group.add(lightPools);
  disposables.push(poolGeo, poolMat);

  // arbres
  const treeScale = (i: number) => 0.8 + ((i * 37) % 10) / 20;
  const trunkG = new THREE.CylinderGeometry(0.14, 0.22, 3.2, 6);
  trunkG.translate(0, 1.6, 0);
  const trunkMat = m({ color: 0x4a3a2c });
  instanced('tree', trunkG, trunkMat, true, (i, p) => {
    const sc = treeScale(i);
    return [heightAt(p.x, p.z), sc, sc, sc];
  });
  const foliageG = new THREE.IcosahedronGeometry(2.2, 1);
  const foliageMat = m({ color: 0xffffff, roughness: 0.95, flatShading: true });
  const foliage = instanced('tree', foliageG, foliageMat, true, (i, p) => {
    const sc = treeScale(i);
    return [heightAt(p.x, p.z) + 4.1 * sc, sc * 1.1, sc * 1.25, sc * 1.1];
  })!;
  const col = new THREE.Color();
  for (let i = 0; i < foliage.count; i++) {
    col.setHSL(0.24 + ((i * 13) % 10) / 200, 0.42, 0.24 + ((i * 7) % 10) / 120);
    foliage.setColorAt(i, col);
  }
  if (foliage.instanceColor) foliage.instanceColor.needsUpdate = true;

  // bancs
  const benchG = new THREE.BoxGeometry(1.8, 0.08, 0.5);
  benchG.translate(0, 0.45, 0);
  const backG = new THREE.BoxGeometry(1.8, 0.45, 0.06);
  backG.translate(0, 0.75, -0.24);
  const wood = m({ color: 0x6b4a2e });
  instanced('bench', benchG, wood);
  instanced('bench', backG, wood);
  const simple = (kind: string, geo: THREE.BufferGeometry, mat: THREE.Material, yOff = 0) => {
    const list = map.props.filter((p) => p.kind === kind);
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => setM(im, i, p.x, heightAt(p.x, p.z) + yOff, p.z, p.rot));
    im.instanceMatrix.needsUpdate = true;
    add(im, true, true);
  };
  const binG = new THREE.CylinderGeometry(0.28, 0.25, 0.9, 10);
  binG.translate(0, 0.45, 0);
  simple('bin', binG, m({ color: 0x2f5a3a }));
  const bolG = new THREE.CylinderGeometry(0.08, 0.1, 0.9, 6);
  bolG.translate(0, 0.45, 0);
  simple('bollard', bolG, lampMetal);
  const planterG = new THREE.BoxGeometry(1.6, 0.7, 1.6);
  planterG.translate(0, 0.35, 0);
  simple('planter', planterG, m({ color: 0x6d6a64 }));
  const bushG = new THREE.IcosahedronGeometry(0.75, 1);
  bushG.translate(0, 1.15, 0);
  simple('planter', bushG, m({ color: 0x3d5e2c, flatShading: true }));
  // abribus
  const busG = new THREE.BoxGeometry(4, 2.4, 1.4);
  busG.translate(0, 1.2, 0);
  simple('busstop', busG, new THREE.MeshStandardMaterial({ color: 0x9fc2d6, transparent: true, opacity: 0.35, roughness: 0.1 }));
  const busRoofG = new THREE.BoxGeometry(4.3, 0.12, 1.7);
  busRoofG.translate(0, 2.45, 0);
  simple('busstop', busRoofG, lampMetal);
  // kiosque
  const kG = new THREE.CylinderGeometry(1.5, 1.5, 2.6, 8);
  kG.translate(0, 1.3, 0);
  simple('kiosk', kG, m({ color: 0x2c5a3c }));
  const kR = new THREE.ConeGeometry(1.9, 1.3, 8);
  kR.translate(0, 3.25, 0);
  simple('kiosk', kR, m({ color: 0x24482f, metalness: 0.3 }));
  // fontaine
  const water = m({ color: 0x4f86a6, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.85 });
  for (const p of map.props.filter((pp) => pp.kind === 'fountain')) {
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(4, 4.2, 0.7, 28), stone);
    basin.position.set(p.x, SLAB_H + 0.35, p.z);
    add(basin, true, true);
    const wtr = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 3.7, 0.05, 28), water);
    wtr.position.set(p.x, SLAB_H + 0.62, p.z);
    add(wtr, false, true);
    const colm = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, 2.4, 12), stone);
    colm.position.set(p.x, SLAB_H + 1.4, p.z);
    add(colm, true, true);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 0.4, 0.4, 16), stone);
    bowl.position.set(p.x, SLAB_H + 2.6, p.z);
    add(bowl, true, true);
  }
  // statue
  const bronze = m({ color: 0x5b6a52, metalness: 0.6, roughness: 0.45 });
  for (const p of map.props.filter((pp) => pp.kind === 'statue')) {
    const ped2 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.6, 2.4), stone);
    ped2.position.set(p.x, SLAB_H + 1.3, p.z);
    add(ped2, true, true);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 2.2, 8), bronze);
    body.position.set(p.x, SLAB_H + 3.7, p.z);
    add(body, true, false);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), bronze);
    head.position.set(p.x, SLAB_H + 5.05, p.z);
    add(head, true, false);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.4, 6), bronze);
    arm.position.set(p.x + 0.5, SLAB_H + 4.7, p.z + 0.2);
    arm.rotation.z = -0.9;
    add(arm, true, false);
  }

  // ─────────────────────────────── Barrières (mission)
  if (opts.barriers?.length) {
    const bar = new GeometryBuilder();
    for (const r of opts.barriers) {
      const horiz = r.maxX - r.minX > r.maxZ - r.minZ;
      const cz = (r.minZ + r.maxZ) / 2;
      const cx = (r.minX + r.maxX) / 2;
      if (horiz) {
        bar.box(r.minX, 1.0, cz - 0.03, r.maxX, 1.06, cz + 0.03);
        bar.box(r.minX, 0.15, cz - 0.03, r.maxX, 0.2, cz + 0.03);
        for (let x = r.minX; x <= r.maxX; x += 0.2) bar.box(x - 0.012, 0.15, cz - 0.012, x + 0.012, 1.05, cz + 0.012, { top: null });
        for (let x = r.minX; x <= r.maxX; x += 2.2) bar.box(x - 0.15, 0, cz - 0.3, x + 0.15, 0.06, cz + 0.3);
      } else {
        bar.box(cx - 0.03, 1.0, r.minZ, cx + 0.03, 1.06, r.maxZ);
        bar.box(cx - 0.03, 0.15, r.minZ, cx + 0.03, 0.2, r.maxZ);
        for (let z = r.minZ; z <= r.maxZ; z += 0.2) bar.box(cx - 0.012, 0.15, z - 0.012, cx + 0.012, 1.05, z + 0.012, { top: null });
        for (let z = r.minZ; z <= r.maxZ; z += 2.2) bar.box(cx - 0.3, 0, z - 0.15, cx + 0.3, 0.06, z + 0.15);
      }
    }
    const bm = new THREE.Mesh(bar.build(), m({ color: 0xc9ccd0, metalness: 0.6, roughness: 0.35 }));
    bm.position.y = SLAB_H;
    add(bm, true, false);
  }

  // ─────────────────────────────── Éléments propres aux missions
  if (opts.missionId === 'm04') {
    // écran géant de la fan zone
    const frame = new THREE.Mesh(new THREE.BoxGeometry(12.6, 7.4, 0.5), metal);
    frame.position.set(0, 6.2, -29);
    add(frame, true, false);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(12, 6.75), new THREE.MeshBasicMaterial({ map: screenTexture() }));
    scr.position.set(0, 6.2, -28.7);
    add(scr, false, false);
    for (const x of [-5.5, 5.5]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3, 0.4), metal);
      leg.position.set(x, 1.5, -29);
      add(leg, true, false);
    }
  }
  if (opts.missionId === 'm06') {
    // tribune officielle
    const stage = new THREE.Mesh(new THREE.BoxGeometry(12, 0.8, 5), m({ color: 0x2b3f6b }));
    stage.position.set(0, SLAB_H + 0.4, -20.5);
    add(stage, true, true);
    const carpet = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.05, 6), m({ color: 0x8c1d24 }));
    carpet.position.set(0, SLAB_H + 0.03, -17);
    add(carpet, false, true);
  }

  // ─────────────────────────────── Silhouette urbaine lointaine
  const far = new GeometryBuilder();
  const farRng = new Rng(77);
  for (let i = 0; i < 160; i++) {
    const a = (i / 160) * Math.PI * 2 + farRng.range(-0.01, 0.01);
    const r = farRng.range(150, 230);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.abs(x) < 136 && Math.abs(z) < 136) continue;
    const w = farRng.range(10, 24);
    const h = farRng.range(12, 48);
    far.box(x - w / 2, 0, z - w / 2, x + w / 2, h, z + w / 2, { tileW: 3.0 * 8, tileH: 3.1 * 8, offU: farRng.int(0, 7) / 8, top: roofB });
  }
  const farMat = m({ map: facadeTexture('modern').map, emissiveMap: facadeTexture('modern').emissive, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0, color: 0x9aa3ad });
  wallMats.push(farMat);
  add(new THREE.Mesh(far.build(), farMat), false, false);

  disposables.push(groundMat, walkMat, paveMat, grassMat, curbMat, markMat, stone, metal, lampMetal, lampHeadMaterial, trunkMat, foliageMat, wood, water, bronze, asphalt);
  for (const w of wallMats) disposables.push(w);

  const groundMaterials = [groundMat, walkMat, paveMat];
  const baseRough = groundMaterials.map((g) => g.roughness);
  const baseColor = groundMaterials.map((g) => g.color.clone());

  return {
    group, windowMaterials: wallMats, lampHeadMaterial, lightPools, lampPositions, shops, groundMaterials, water, flags, heightAt,
    update(night: number, wet: number, time: number) {
      for (const w of wallMats) w.emissiveIntensity = night * 0.9;
      lampHeadMaterial.emissiveIntensity = night * 3;
      poolMat.opacity = night * 0.9;
      lightPools.visible = night > 0.05;
      groundMaterials.forEach((g, i) => {
        g.roughness = baseRough[i] * (1 - wet * 0.65);
        g.color.copy(baseColor[i]).multiplyScalar(1 - wet * 0.25);
        g.metalness = wet * 0.25;
      });
      for (const s of shops) {
        s.front.emissiveIntensity = night * 0.35 * (1 - s.shop.damage);
        if (Math.abs(s.shop.damage - s.lastDamage) > 0.02) {
          s.lastDamage = s.shop.damage;
          s.overlay.opacity = s.shop.damage > 0.25 ? Math.min(1, s.shop.damage * 1.4) : 0;
          const k = 1 - s.shop.damage * 0.6;
          s.front.color.setRGB(k, k * 0.95, k * 0.92);
        }
      }
      // drapeaux qui ondulent
      for (const f of flags) {
        const pos = f.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          pos.setZ(i, Math.sin(time * 3 + x * 2.2) * 0.12 * (x / 2.2));
        }
        pos.needsUpdate = true;
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
      for (const s of shops) {
        s.front.map?.dispose();
      }
    },
  };
}
