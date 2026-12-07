import * as THREE from 'three';
import type { Simulation } from '../sim/Simulation';
import { radialTexture, smokeTexture } from './textures';

/**
 * Effets visuels : pluie, nuages lacrymogènes, feux & fumées, projectiles,
 * jets du lanceur d’eau, marqueurs d’ordres et zones d’objectifs.
 */
export class Effects {
  readonly group = new THREE.Group();
  private rain: THREE.LineSegments;
  private rainPos: Float32Array;
  private rainCount: number;
  private gasSprites: THREE.Sprite[] = [];
  private fireSprites: THREE.Sprite[] = [];
  private smokeSprites: THREE.Sprite[] = [];
  private fireLights: THREE.PointLight[] = [];
  private projMesh: THREE.InstancedMesh;
  private waterPoints: THREE.Points;
  private waterPos: Float32Array;
  private markers: { mesh: THREE.Mesh; life: number }[] = [];
  private markerGeo = new THREE.RingGeometry(0.6, 0.85, 32);
  private zoneLines: THREE.LineSegments[] = [];
  private disposables: { dispose(): void }[] = [];
  private M = new THREE.Matrix4();
  private routeLine: THREE.Line | null = null;
  private previewGroup = new THREE.Group();
  private previewGeo = new THREE.CircleGeometry(0.35, 12);
  private previewMat = new THREE.MeshBasicMaterial({ color: 0x9fd2ff, transparent: true, opacity: 0.45, depthWrite: false });
  private previewMeshes: THREE.Mesh[] = [];
  private gasMat: THREE.SpriteMaterial;
  private fireMat: THREE.SpriteMaterial;
  private smokeMat: THREE.SpriteMaterial;

  constructor(rainCount: number, private dynamicLights: boolean) {
    this.rainCount = rainCount;
    this.rainPos = new Float32Array(rainCount * 6);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    const rm = new THREE.LineBasicMaterial({ color: 0xaec4d8, transparent: true, opacity: 0.35 });
    this.rain = new THREE.LineSegments(rg, rm);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.group.add(this.rain);
    this.disposables.push(rg, rm);
    for (let i = 0; i < rainCount; i++) this.resetDrop(i, new THREE.Vector3(), true);

    this.gasMat = new THREE.SpriteMaterial({ map: smokeTexture(), color: 0xe8ecd8, transparent: true, depthWrite: false, opacity: 0.6 });
    this.fireMat = new THREE.SpriteMaterial({ map: radialTexture('rgba(255,220,120,1)', 'rgba(255,80,10,0)'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    this.smokeMat = new THREE.SpriteMaterial({ map: smokeTexture(), color: 0x3a3a3a, transparent: true, depthWrite: false, opacity: 0.7 });
    this.disposables.push(this.gasMat, this.fireMat, this.smokeMat);

    const pg = new THREE.DodecahedronGeometry(0.09, 0);
    const pm = new THREE.MeshStandardMaterial({ color: 0x77716a, roughness: 0.9 });
    this.projMesh = new THREE.InstancedMesh(pg, pm, 80);
    this.projMesh.frustumCulled = false;
    this.group.add(this.projMesh);
    this.disposables.push(pg, pm);

    this.waterPos = new Float32Array(300 * 3);
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.BufferAttribute(this.waterPos, 3));
    const wm = new THREE.PointsMaterial({ color: 0xd8ecff, size: 0.35, transparent: true, opacity: 0.7, depthWrite: false });
    this.waterPoints = new THREE.Points(wg, wm);
    this.waterPoints.frustumCulled = false;
    this.waterPoints.visible = false;
    this.group.add(this.waterPoints);
    this.disposables.push(wg, wm, this.markerGeo, this.previewGeo, this.previewMat);
    this.group.add(this.previewGroup);
  }

  private resetDrop(i: number, center: THREE.Vector3, randomY = false) {
    const x = center.x + (Math.random() - 0.5) * 90;
    const z = center.z + (Math.random() - 0.5) * 90;
    const y = randomY ? Math.random() * 40 : 35 + Math.random() * 10;
    const p = this.rainPos;
    p[i * 6] = x;
    p[i * 6 + 1] = y;
    p[i * 6 + 2] = z;
    p[i * 6 + 3] = x + 0.05;
    p[i * 6 + 4] = y - 0.7;
    p[i * 6 + 5] = z + 0.02;
  }

  /** Affiche les contours des zones d’objectifs (zones protégées, évacuation…) */
  setZones(rects: { minX: number; minZ: number; maxX: number; maxZ: number; color: number }[]) {
    for (const l of this.zoneLines) {
      this.group.remove(l);
      l.geometry.dispose();
      (l.material as THREE.Material).dispose();
    }
    this.zoneLines = [];
    for (const r of rects) {
      const pts: number[] = [];
      const y = 0.25;
      const seg = (x0: number, z0: number, x1: number, z1: number) => {
        const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 1.5);
        for (let i = 0; i < n; i += 2) {
          const t0 = i / n;
          const t1 = Math.min(1, (i + 1) / n);
          pts.push(x0 + (x1 - x0) * t0, y, z0 + (z1 - z0) * t0, x0 + (x1 - x0) * t1, y, z0 + (z1 - z0) * t1);
        }
      };
      seg(r.minX, r.minZ, r.maxX, r.minZ);
      seg(r.maxX, r.minZ, r.maxX, r.maxZ);
      seg(r.maxX, r.maxZ, r.minX, r.maxZ);
      seg(r.minX, r.maxZ, r.minX, r.minZ);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: r.color, transparent: true, opacity: 0.8 }));
      this.zoneLines.push(l);
      this.group.add(l);
    }
  }

  setRoute(points: { x: number; z: number }[] | null) {
    if (this.routeLine) {
      this.group.remove(this.routeLine);
      this.routeLine.geometry.dispose();
      (this.routeLine.material as THREE.Material).dispose();
      this.routeLine = null;
    }
    if (!points || points.length < 2) return;
    const g = new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(p.x, 0.3, p.z)));
    const mat = new THREE.LineDashedMaterial({ color: 0xffc845, dashSize: 2, gapSize: 1.5, transparent: true, opacity: 0.55 });
    this.routeLine = new THREE.Line(g, mat);
    this.routeLine.computeLineDistances();
    this.group.add(this.routeLine);
  }

  /** marqueur d’ordre (destination) */
  marker(x: number, y: number, z: number, color: number) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(this.markerGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y + 0.06, z);
    this.group.add(mesh);
    this.markers.push({ mesh, life: 1 });
  }

  /** aperçu de formation (emplacements futurs) */
  preview(points: { x: number; z: number }[] | null, heightAt: (x: number, z: number) => number) {
    while (this.previewMeshes.length < (points?.length ?? 0)) {
      const m = new THREE.Mesh(this.previewGeo, this.previewMat);
      m.rotation.x = -Math.PI / 2;
      this.previewMeshes.push(m);
      this.previewGroup.add(m);
    }
    this.previewMeshes.forEach((m, i) => {
      const p = points?.[i];
      m.visible = !!p;
      if (p) m.position.set(p.x, heightAt(p.x, p.z) + 0.05, p.z);
    });
  }

  private sprite(pool: THREE.Sprite[], i: number, mat: THREE.SpriteMaterial): THREE.Sprite {
    let s = pool[i];
    if (!s) {
      s = new THREE.Sprite(mat.clone());
      this.disposables.push(s.material);
      pool.push(s);
      this.group.add(s);
    }
    s.visible = true;
    return s;
  }

  update(sim: Simulation, dt: number, time: number, camTarget: THREE.Vector3, rainOn: boolean) {
    // pluie
    this.rain.visible = rainOn;
    if (rainOn) {
      const p = this.rainPos;
      for (let i = 0; i < this.rainCount; i++) {
        p[i * 6 + 1] -= dt * 28;
        p[i * 6 + 4] -= dt * 28;
        p[i * 6] += dt * 1.2;
        p[i * 6 + 3] += dt * 1.2;
        if (p[i * 6 + 4] < 0 || Math.abs(p[i * 6] - camTarget.x) > 50 || Math.abs(p[i * 6 + 2] - camTarget.z) > 50) this.resetDrop(i, camTarget);
      }
      (this.rain.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
    // gaz : plusieurs sprites par nuage
    let gi = 0;
    for (const g of sim.gas) {
      const fade = Math.min(1, g.life / 8) * Math.min(1, (g.maxLife - g.life) / 1.5 + 0.2);
      for (let k = 0; k < 7; k++) {
        const s = this.sprite(this.gasSprites, gi++, this.gasMat);
        const a = k * 0.9 + time * 0.15 + g.id;
        const r = k === 0 ? 0 : g.radius * 0.55;
        s.position.set(g.x + Math.cos(a) * r, 1 + (k % 3) * 0.8 + Math.sin(time + k) * 0.2, g.z + Math.sin(a) * r);
        const sc = g.radius * 1.4 + k * 0.3;
        s.scale.set(sc, sc * 0.75, 1);
        (s.material as THREE.SpriteMaterial).opacity = 0.42 * fade;
        (s.material as THREE.SpriteMaterial).rotation = a * 0.3;
      }
    }
    for (let i = gi; i < this.gasSprites.length; i++) this.gasSprites[i].visible = false;
    // feux
    let fi = 0;
    let si = 0;
    for (const f of sim.fires) {
      for (let k = 0; k < 3; k++) {
        const s = this.sprite(this.fireSprites, fi++, this.fireMat);
        const flick = 0.8 + Math.sin(time * 17 + k * 3 + f.id) * 0.2;
        s.position.set(f.x + (k - 1) * 0.3, 0.6 + k * 0.25, f.z);
        const sc = (1.2 + f.intensity * 1.8) * flick;
        s.scale.set(sc, sc * 1.3, 1);
      }
      for (let k = 0; k < 4; k++) {
        const s = this.sprite(this.smokeSprites, si++, this.smokeMat);
        const t = (time * 0.3 + k / 4) % 1;
        s.position.set(f.x + Math.sin(time + k) * 0.5, 2 + t * 7, f.z + t * 1.5);
        const sc = (1.5 + t * 4) * (0.5 + f.intensity * 0.5);
        s.scale.set(sc, sc, 1);
        (s.material as THREE.SpriteMaterial).opacity = (1 - t) * 0.55 * f.intensity;
      }
    }
    for (let i = fi; i < this.fireSprites.length; i++) this.fireSprites[i].visible = false;
    for (let i = si; i < this.smokeSprites.length; i++) this.smokeSprites[i].visible = false;
    if (this.dynamicLights) {
      while (this.fireLights.length < Math.min(3, sim.fires.length)) {
        const l = new THREE.PointLight(0xff7a2a, 0, 18, 2);
        this.fireLights.push(l);
        this.group.add(l);
      }
      this.fireLights.forEach((l, i) => {
        const f = sim.fires[i];
        if (!f) {
          l.intensity = 0;
          return;
        }
        l.position.set(f.x, 1.5, f.z);
        l.intensity = (8 + Math.sin(time * 20) * 2) * f.intensity;
      });
    }
    // projectiles
    let pi = 0;
    for (const p of sim.projectiles) {
      if (pi >= 80) break;
      this.M.makeRotationY(time * 10 + p.id).setPosition(p.x, p.y, p.z);
      this.projMesh.setMatrixAt(pi++, this.M);
    }
    this.projMesh.count = pi;
    this.projMesh.instanceMatrix.needsUpdate = true;
    // jet d’eau
    const jet = sim.waterJets[0];
    this.waterPoints.visible = !!jet;
    if (jet) {
      const v = sim.vehicle(jet.vehicleId);
      if (v) {
        const fx = Math.sin(v.heading);
        const fz = Math.cos(v.heading);
        const def = 4;
        for (let i = 0; i < 300; i++) {
          const t = ((i / 300 + time * 1.6) % 1) * 1;
          const d = def + t * 22;
          const spread = (Math.sin(i * 12.9898) * 0.5) * (0.4 + t * 2.5);
          this.waterPos[i * 3] = v.x + fx * d + fz * spread;
          this.waterPos[i * 3 + 1] = 3.6 + t * 1.2 - t * t * 4.5 + Math.cos(i * 7.1) * 0.2;
          this.waterPos[i * 3 + 2] = v.z + fz * d - fx * spread;
        }
        (this.waterPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    }
    // marqueurs d’ordres
    for (let i = this.markers.length - 1; i >= 0; i--) {
      const mk = this.markers[i];
      mk.life -= dt * 1.2;
      const s = 1 + (1 - mk.life) * 1.5;
      mk.mesh.scale.set(s, s, s);
      (mk.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, mk.life);
      if (mk.life <= 0) {
        this.group.remove(mk.mesh);
        (mk.mesh.material as THREE.Material).dispose();
        this.markers.splice(i, 1);
      }
    }
  }

  dispose() {
    for (const d of this.disposables) d.dispose();
    for (const l of this.zoneLines) l.geometry.dispose();
    this.setRoute(null);
  }
}
