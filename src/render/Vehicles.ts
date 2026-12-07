import * as THREE from 'three';
import { VEHICLES, type VehicleTypeId } from '../data/vehicles';
import type { Simulation } from '../sim/Simulation';
import type { Vehicle } from '../sim/types';

/** Modèles 3D procéduraux des véhicules + gyrophares, phares, roues animées. */

interface VehicleVisual {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  blueA: THREE.MeshStandardMaterial;
  blueB: THREE.MeshStandardMaterial;
  head: THREE.MeshStandardMaterial;
  light: THREE.PointLight | null;
  ring: THREE.Mesh;
  cannon?: THREE.Object3D;
}

export class VehicleRenderer {
  readonly group = new THREE.Group();
  private visuals = new Map<number, VehicleVisual>();
  private disposables: { dispose(): void }[] = [];

  constructor(private shadows: boolean, private dynamicLights: boolean) {}

  private build(v: Vehicle): VehicleVisual {
    const def = VEHICLES[v.type];
    const g = new THREE.Group();
    const L = def.length;
    const W = def.width;
    const H = def.height;
    const mat = (c: number, o: THREE.MeshStandardMaterialParameters = {}) => {
      const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.35, ...o });
      this.disposables.push(m);
      return m;
    };
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      this.disposables.push(geo);
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = this.shadows;
      mesh.receiveShadow = this.shadows;
      g.add(mesh);
      return mesh;
    };
    const body = mat(def.color);
    const stripe = mat(def.stripe, { roughness: 0.6 });
    const glass = mat(0x1a242e, { roughness: 0.05, metalness: 0.6 });
    const dark = mat(0x16181b, { roughness: 0.8 });
    const clear = 0.32;
    const isTruck = v.type === 'logistics' || v.type === 'water';
    if (isTruck) {
      const cabL = 2.2;
      box(W, H * 0.62, cabL, body, 0, clear + H * 0.31, L / 2 - cabL / 2);
      box(W * 0.98, H * 0.25, 0.05, glass, 0, clear + H * 0.48, L / 2 + 0.005);
      box(W + 0.02, 0.2, cabL * 0.9, stripe, 0, clear + H * 0.2, L / 2 - cabL / 2);
      if (v.type === 'logistics') {
        box(W, H - 0.2, L - cabL - 0.2, mat(0x4b5562), 0, clear + (H - 0.2) / 2, -cabL / 2 - 0.1);
        box(W + 0.02, 0.3, L - cabL - 0.3, stripe, 0, clear + 0.6, -cabL / 2 - 0.1);
      } else {
        box(W, H * 0.6, L - cabL - 0.2, body, 0, clear + H * 0.3, -cabL / 2 - 0.1);
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(W * 0.45, W * 0.45, L - cabL - 0.6, 16), body);
        tank.rotation.x = Math.PI / 2;
        tank.position.set(0, clear + H * 0.75, -cabL / 2 - 0.1);
        tank.castShadow = this.shadows;
        g.add(tank);
        this.disposables.push(tank.geometry);
      }
    } else {
      box(W, H - clear - 0.05, L, body, 0, clear + (H - clear) / 2, 0);
      box(W * 0.96, 0.5, 0.05, glass, 0, H - 0.75, L / 2 + 0.005);
      box(0.05, 0.45, L * 0.55, glass, W / 2 + 0.005, H - 0.75, L * 0.08);
      box(0.05, 0.45, L * 0.55, glass, -W / 2 - 0.005, H - 0.75, L * 0.08);
      box(W + 0.02, 0.22, L * 0.98, stripe, 0, clear + 0.55, 0);
      if (v.type === 'medic') box(W + 0.02, 0.15, L * 0.98, mat(0xf2a31b), 0, clear + 0.85, 0);
      // capot
      box(W * 0.98, 0.25, 0.6, body, 0, clear + 0.45, L / 2 + 0.25);
    }
    // pare-chocs
    box(W, 0.25, 0.15, dark, 0, clear + 0.1, L / 2 + (isTruck ? 0.05 : 0.55));
    box(W, 0.25, 0.15, dark, 0, clear + 0.1, -L / 2 - 0.05);
    // phares
    const head = mat(0xfff6d8, { emissive: new THREE.Color(0xfff2c8), emissiveIntensity: 0.2 });
    for (const sx of [-1, 1]) box(0.3, 0.14, 0.05, head, sx * (W / 2 - 0.3), clear + 0.42, L / 2 + (isTruck ? 0.02 : 0.56));
    const tail = mat(0x5a0b0b, { emissive: new THREE.Color(0xff2020), emissiveIntensity: 0.6 });
    for (const sx of [-1, 1]) box(0.22, 0.18, 0.04, tail, sx * (W / 2 - 0.2), clear + 0.5, -L / 2 - 0.13);
    // rampe lumineuse
    const blueA = mat(0x0a1a66, { emissive: new THREE.Color(0x2060ff), emissiveIntensity: 0 });
    const blueB = mat(0x0a1a66, { emissive: new THREE.Color(0x2060ff), emissiveIntensity: 0 });
    const roofY = isTruck ? clear + H * 0.62 + 0.08 : H + 0.08;
    const barZ = isTruck ? L / 2 - 1.1 : L * 0.25;
    box(W * 0.75, 0.1, 0.3, dark, 0, roofY - 0.02, barZ);
    box(W * 0.3, 0.14, 0.26, blueA, -W * 0.2, roofY + 0.07, barZ);
    box(W * 0.3, 0.14, 0.26, blueB, W * 0.2, roofY + 0.07, barZ);
    if (v.type === 'command') {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 6), dark);
      mast.position.set(0.5, H + 0.8, -L * 0.3);
      g.add(mast);
      this.disposables.push(mast.geometry);
      box(0.6, 0.35, 0.35, mat(0xd8d8d8), -0.4, H + 0.2, -L * 0.2); // haut-parleur
    }
    let cannon: THREE.Object3D | undefined;
    if (v.type === 'water') {
      const tur = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 0.3, 12), dark);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.4, 8), mat(0x9aa0a6));
      barrel.rotation.x = Math.PI / 2 - 0.25;
      barrel.position.set(0, 0.2, 0.6);
      tur.add(base, barrel);
      tur.position.set(0, clear + H * 0.62 + 0.3, L / 2 - 1.2);
      g.add(tur);
      cannon = tur;
      this.disposables.push(base.geometry, barrel.geometry);
    }
    // roues
    const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    this.disposables.push(wheelGeo);
    const wheels: THREE.Mesh[] = [];
    const axles = isTruck ? [L / 2 - 1.1, -L / 2 + 1.6, -L / 2 + 0.6] : [L / 2 - 0.95, -L / 2 + 0.95];
    for (const z of axles) {
      for (const sx of [-1, 1]) {
        const w = new THREE.Mesh(wheelGeo, dark);
        w.position.set(sx * (W / 2 - 0.12), 0.42, z);
        w.castShadow = this.shadows;
        g.add(w);
        wheels.push(w);
      }
    }
    // anneau de sélection
    const ringGeo = new THREE.RingGeometry(Math.max(L, W) * 0.62, Math.max(L, W) * 0.68, 40);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x4cc3ff, transparent: true, opacity: 0.9, depthWrite: false });
    this.disposables.push(ringGeo, ringMat);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.05;
    ring.visible = false;
    g.add(ring);
    let light: THREE.PointLight | null = null;
    if (this.dynamicLights) {
      light = new THREE.PointLight(0x3060ff, 0, 14, 2);
      light.position.set(0, roofY + 0.4, barZ);
      g.add(light);
    }
    this.group.add(g);
    return { group: g, wheels, blueA, blueB, head, light, ring, cannon };
  }

  update(sim: Simulation, time: number, night: number, selected: number | null) {
    for (const v of sim.vehicles) {
      let vis = this.visuals.get(v.id);
      if (!vis) {
        vis = this.build(v);
        this.visuals.set(v.id, vis);
      }
      vis.group.position.set(v.x, 0, v.z);
      vis.group.rotation.y = v.heading;
      for (const w of vis.wheels) w.rotation.x = v.wheelRot;
      const flashing = v.siren || v.lights;
      const phase = Math.floor(time * 6) % 2;
      const k = v.siren ? 6 : v.lights ? 2.5 : 0;
      vis.blueA.emissiveIntensity = flashing ? (phase ? k : 0.2) : 0;
      vis.blueB.emissiveIntensity = flashing ? (phase ? 0.2 : k) : 0;
      vis.head.emissiveIntensity = 0.2 + night * 2.5;
      if (vis.light) vis.light.intensity = flashing ? (phase ? 1 : 0.2) * (v.siren ? 14 : 6) * (0.3 + night) : 0;
      vis.ring.visible = selected === v.id;
      if (vis.cannon) {
        const active = sim.waterJets.some((w) => w.vehicleId === v.id);
        vis.cannon.rotation.y = active ? Math.sin(time * 1.5) * 0.25 : 0;
      }
    }
  }

  getType(id: number, sim: Simulation): VehicleTypeId | undefined {
    return sim.vehicle(id)?.type;
  }

  dispose() {
    for (const d of this.disposables) d.dispose();
    this.visuals.clear();
  }
}
