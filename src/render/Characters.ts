import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Simulation } from '../sim/Simulation';
import type { AnimKind, Civilian, Officer } from '../sim/types';

/**
 * Personnages rendus par instanciation « par membre » : chaque partie du corps est un
 * InstancedMesh partagé par tous les personnages. Les animations (marche, course, slogans,
 * lancer, bouclier, film, blessé, menotté…) sont procédurales et calculées par matrice.
 */

type PartId = 'legL' | 'legR' | 'hips' | 'torso' | 'armL' | 'armR' | 'head' | 'hair' | 'helmet' | 'visor' | 'shield' | 'sign' | 'camera' | 'patch' | 'marker' | 'cap';

const UNIFORM = 0x1b2537;
const UNIFORM_MED = 0xd5e03a;
const HELMET = 0x1a1f29;

interface PartDef {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  cast: boolean;
}

export interface CharacterSelection {
  selectedCops: Set<number>;
  hovered: number;
  inspected: number;
  unitColors: Map<string, THREE.Color>;
}

export class CharacterRenderer {
  readonly group = new THREE.Group();
  private parts = new Map<PartId, THREE.InstancedMesh>();
  private counts = new Map<PartId, number>();
  private readonly cap: number;
  private M = new THREE.Matrix4();
  private L = new THREE.Matrix4();
  private T = new THREE.Matrix4();
  private R = new THREE.Matrix4();
  private tmpC = new THREE.Color();
  private rings: THREE.InstancedMesh;
  private ringCount = 0;
  private camPos = new THREE.Vector3();
  private materials: THREE.Material[] = [];

  constructor(capacity: number, shadows: boolean) {
    this.cap = capacity;
    const std = (o: THREE.MeshStandardMaterialParameters = {}) => {
      const m = new THREE.MeshStandardMaterial({ roughness: 0.75, ...o });
      this.materials.push(m);
      return m;
    };
    const cloth = std();
    const skin = std({ roughness: 0.6 });
    const hard = std({ roughness: 0.35, metalness: 0.2 });
    const glass = std({ color: 0x9fb4c6, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.45 });
    const shieldMat = std({ color: 0xcfd8e0, roughness: 0.15, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
    const markerMat = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.materials.push(markerMat);

    const leg = new THREE.CapsuleGeometry(0.085, 0.62, 3, 8);
    leg.translate(0, -0.4, 0);
    const arm = new THREE.CapsuleGeometry(0.062, 0.52, 3, 8);
    arm.translate(0, -0.32, 0);
    const torso = new THREE.CapsuleGeometry(0.17, 0.3, 4, 10);
    torso.scale(1.05, 1, 0.66);
    const hips = new THREE.BoxGeometry(0.33, 0.18, 0.2);
    const head = new THREE.SphereGeometry(0.115, 12, 10);
    head.scale(0.92, 1.05, 1);
    const hair = new THREE.SphereGeometry(0.124, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    hair.translate(0, 0.012, -0.01);
    const helmet = new THREE.SphereGeometry(0.15, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6);
    helmet.translate(0, 0.01, 0);
    const visor = new THREE.SphereGeometry(0.158, 14, 8, -Math.PI * 0.45, Math.PI * 0.9, Math.PI * 0.42, Math.PI * 0.3);
    const shield = new THREE.BoxGeometry(0.55, 0.95, 0.025);
    const signBoard = new THREE.BoxGeometry(0.62, 0.42, 0.025);
    signBoard.translate(0, 0.62, 0);
    const stick = new THREE.CylinderGeometry(0.015, 0.015, 0.9, 5);
    stick.translate(0, 0.2, 0);
    const sign = mergeGeometries([signBoard.toNonIndexed(), stick.toNonIndexed()])!;
    const camera = new THREE.BoxGeometry(0.14, 0.14, 0.28);
    const pL = new THREE.BoxGeometry(0.06, 0.05, 0.13);
    pL.translate(-0.205, 0, 0);
    const pR = new THREE.BoxGeometry(0.06, 0.05, 0.13);
    pR.translate(0.205, 0, 0);
    const patch = mergeGeometries([pL, pR])!;
    const marker = new THREE.OctahedronGeometry(0.13, 0);
    marker.scale(1, 1.4, 1);
    const cap = new THREE.CylinderGeometry(0.125, 0.13, 0.08, 12);
    const brim = new THREE.BoxGeometry(0.2, 0.015, 0.12);
    brim.translate(0, -0.03, 0.12);
    const capG = mergeGeometries([cap.toNonIndexed(), brim.toNonIndexed()])!;

    const defs: Record<PartId, PartDef> = {
      legL: { geo: leg, mat: cloth, cast: true },
      legR: { geo: leg, mat: cloth, cast: true },
      hips: { geo: hips, mat: cloth, cast: true },
      torso: { geo: torso, mat: cloth, cast: true },
      armL: { geo: arm, mat: cloth, cast: true },
      armR: { geo: arm, mat: cloth, cast: true },
      head: { geo: head, mat: skin, cast: true },
      hair: { geo: hair, mat: cloth, cast: false },
      helmet: { geo: helmet, mat: hard, cast: true },
      visor: { geo: visor, mat: glass, cast: false },
      shield: { geo: shield, mat: shieldMat, cast: true },
      sign: { geo: sign, mat: hard, cast: true },
      camera: { geo: camera, mat: hard, cast: false },
      patch: { geo: patch, mat: cloth, cast: false },
      marker: { geo: marker, mat: markerMat, cast: false },
      cap: { geo: capG, mat: cloth, cast: false },
    };
    for (const [id, d] of Object.entries(defs) as [PartId, PartDef][]) {
      const im = new THREE.InstancedMesh(d.geo, d.mat, capacity);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = d.cast && shadows;
      im.receiveShadow = false;
      im.frustumCulled = false;
      im.count = 0;
      // force la création de instanceColor
      im.setColorAt(0, new THREE.Color(1, 1, 1));
      this.parts.set(id, im);
      this.group.add(im);
    }
    // anneaux de sélection
    const ringG = new THREE.RingGeometry(0.42, 0.55, 24);
    ringG.rotateX(-Math.PI / 2);
    const ringM = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
    this.materials.push(ringM);
    this.rings = new THREE.InstancedMesh(ringG, ringM, 200);
    this.rings.frustumCulled = false;
    this.rings.setColorAt(0, new THREE.Color(1, 1, 1));
    this.rings.renderOrder = 3;
    this.group.add(this.rings);
  }

  private push(id: PartId, matrix: THREE.Matrix4, color: number | THREE.Color) {
    const im = this.parts.get(id)!;
    const n = this.counts.get(id) ?? 0;
    if (n >= this.cap) return;
    im.setMatrixAt(n, matrix);
    if (typeof color === 'number') this.tmpC.setHex(color);
    else this.tmpC.copy(color);
    im.setColorAt(n, this.tmpC);
    this.counts.set(id, n + 1);
  }

  private ring(x: number, y: number, z: number, color: THREE.Color | number, scale = 1) {
    if (this.ringCount >= 200) return;
    this.M.makeScale(scale, 1, scale).setPosition(x, y + 0.03, z);
    this.rings.setMatrixAt(this.ringCount, this.M);
    if (typeof color === 'number') this.tmpC.setHex(color);
    else this.tmpC.copy(color);
    this.rings.setColorAt(this.ringCount, this.tmpC);
    this.ringCount++;
  }

  /** limbe : rotation X autour d’un pivot local (px,py,pz) puis éventuellement Z */
  private limb(base: THREE.Matrix4, px: number, py: number, pz: number, rx: number, rz = 0): THREE.Matrix4 {
    this.R.makeRotationX(rx);
    if (rz) this.R.multiply(this.T.makeRotationZ(rz));
    this.R.setPosition(px, py, pz);
    return this.L.multiplyMatrices(base, this.R);
  }

  private eul = new THREE.Euler();
  private at(base: THREE.Matrix4, x: number, y: number, z: number, rx = 0, ry = 0): THREE.Matrix4 {
    this.R.makeRotationFromEuler(this.eul.set(rx, ry, 0));
    this.R.setPosition(x, y, z);
    return this.L.multiplyMatrices(base, this.R);
  }

  update(sim: Simulation, camera: THREE.Camera, heightAt: (x: number, z: number) => number, sel: CharacterSelection, time: number) {
    this.counts.clear();
    this.ringCount = 0;
    camera.getWorldPosition(this.camPos);
    for (const c of sim.civs) {
      if (c.state === 'gone') continue;
      this.drawCiv(c, heightAt(c.x, c.z), sel, time, sim);
    }
    for (const o of sim.officers) {
      if (o.state === 'embarked') continue;
      const u = sim.unit(o.unitId);
      this.drawCop(o, heightAt(o.x, o.z), u?.kind === 'mediation', u?.kind === 'command', u?.kind === 'bri', sel.unitColors.get(o.unitId) ?? new THREE.Color(0xffffff), sel, time);
    }
    for (const [id, im] of this.parts) {
      im.count = this.counts.get(id) ?? 0;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    this.rings.count = this.ringCount;
    this.rings.instanceMatrix.needsUpdate = true;
    if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
  }

  private baseMatrix(x: number, y: number, z: number, heading: number, scale: number, anim: AnimKind, phase: number): THREE.Matrix4 {
    const M = this.M;
    if (anim === 'lie') {
      M.makeTranslation(x, y + 0.13 * scale, z);
      M.multiply(this.T.makeRotationY(heading));
      M.multiply(this.T.makeRotationX(-Math.PI / 2));
      M.multiply(this.T.makeScale(scale, scale, scale));
      M.multiply(this.T.makeTranslation(0, -0.9, 0));
      return M;
    }
    let bob = 0;
    let lean = 0;
    if (anim === 'walk') bob = Math.abs(Math.sin(phase)) * 0.035;
    if (anim === 'run') {
      bob = Math.abs(Math.sin(phase)) * 0.07;
      lean = 0.18;
    }
    if (anim === 'aid') bob = -0.42;
    M.makeRotationY(heading);
    if (lean) M.multiply(this.T.makeRotationX(lean));
    M.multiply(this.T.makeScale(scale, scale, scale));
    M.setPosition(x, y + bob * scale, z);
    return M;
  }

  private body(base: THREE.Matrix4, anim: AnimKind, phase: number, top: number | THREE.Color, bottom: number, skin: number, armStyle: 'free' | 'shield' | 'film' | 'sign' | 'cuffed') {
    let legA = 0;
    let armA = 0;
    if (anim === 'walk') {
      legA = Math.sin(phase) * 0.5;
      armA = -Math.sin(phase) * 0.42;
    } else if (anim === 'run') {
      legA = Math.sin(phase) * 0.95;
      armA = -Math.sin(phase) * 0.85;
    }
    let legLx = legA;
    let legRx = -legA;
    if (anim === 'aid') {
      legLx = -1.45;
      legRx = -0.2;
    }
    this.push('legL', this.limb(base, -0.09, 0.93, 0, legLx), bottom);
    this.push('legR', this.limb(base, 0.09, 0.93, 0, legRx), bottom);
    this.push('hips', this.at(base, 0, 0.96, 0), bottom);
    const breathe = anim === 'idle' ? Math.sin(phase * 0.8) * 0.006 : 0;
    this.push('torso', this.at(base, 0, 1.25 + breathe, 0), top);
    // bras
    let aL = armA;
    let aR = -armA;
    let zL = 0.08;
    let zR = -0.08;
    switch (anim) {
      case 'chant':
        aR = -2.7 + Math.sin(phase * 2.2) * 0.35;
        aL = Math.sin(phase) * 0.1;
        break;
      case 'throw': {
        const t = (phase % 3) / 3;
        aR = t < 0.5 ? -2.9 + t * 1.2 : -2.3 + (t - 0.5) * 6;
        aL = -0.6;
        break;
      }
      case 'talk':
        aR = -0.9 + Math.sin(phase * 1.6) * 0.3;
        aL = -0.3 + Math.sin(phase * 1.1 + 1) * 0.15;
        break;
      case 'aid':
        aL = -1.2;
        aR = -1.3 + Math.sin(phase * 4) * 0.15;
        break;
      case 'film':
        aL = -1.35;
        aR = -1.4;
        zL = -0.35;
        zR = 0.35;
        break;
      case 'shield':
        aL = -1.45;
        aR = -0.3;
        zL = -0.25;
        break;
      case 'lie':
        aL = -0.3;
        aR = 0.2;
        break;
      case 'idle':
        aL = Math.sin(phase * 0.8) * 0.04;
        aR = -aL;
        break;
    }
    if (armStyle === 'cuffed') {
      aL = 0.55;
      aR = 0.55;
      zL = -0.32;
      zR = 0.32;
    } else if (armStyle === 'sign' && anim !== 'run' && anim !== 'throw') {
      aR = -2.55;
      zR = 0.15;
    } else if (armStyle === 'film' && anim !== 'run') {
      aL = -1.35;
      aR = -1.4;
      zL = -0.35;
      zR = 0.35;
    } else if (armStyle === 'shield' && anim !== 'run' && anim !== 'aid') {
      aL = anim === 'shield' ? -1.45 : aL * 0.4 - 0.2;
      zL = anim === 'shield' ? -0.25 : 0.1;
    }
    this.push('armL', this.limb(base, -0.235, 1.47, 0, aL, zL), top);
    this.push('armR', this.limb(base, 0.235, 1.47, 0, aR, zR), top);
    this.push('head', this.at(base, 0, 1.66, 0.01), skin);
    return { aL, aR };
  }

  private drawCiv(c: Civilian, y: number, sel: CharacterSelection, time: number, sim: Simulation) {
    const L = c.look;
    const scale = L.child ? 0.62 : c.age > 68 ? 0.96 : 1;
    const dist = Math.hypot(c.x - this.camPos.x, c.z - this.camPos.z);
    const anim = dist > 170 && c.anim !== 'lie' ? 'idle' : c.anim;
    const base = this.baseMatrix(c.x, y, c.z, c.heading, scale, anim, c.animPhase);
    const style = c.state === 'detained' ? 'cuffed' : L.camera ? 'film' : L.sign && (c.state === 'rally' || c.state === 'march' || c.state === 'idle') ? 'sign' : 'free';
    this.body(base, anim, c.animPhase, L.top, L.bottom, L.skin, style);
    if (L.hat) this.push('cap', this.at(base, 0, 1.76, 0), c.profile === 'agitator' ? 0x0d0d0f : L.top);
    else this.push('hair', this.at(base, 0, 1.68, 0), L.hair);
    if (style === 'sign') {
      const m = this.limb(base, 0.235, 1.47, 0, -2.55, 0.15);
      this.L.copy(m);
      this.R.makeTranslation(0, -0.55, 0);
      this.L.multiply(this.R);
      this.R.makeRotationX(2.55);
      this.L.multiply(this.R);
      this.push('sign', this.L, 0xf2efe6);
    }
    if (L.camera) this.push('camera', this.at(base, 0.05, 1.6, 0.3), 0x202226);
    if (L.vest && c.profile === 'journalist') this.push('patch', this.at(base, 0, 1.4, 0), 0xf0f0f0);
    // marqueurs : auteur d’infractions identifié / blessé
    const bobM = Math.sin(time * 4) * 0.05;
    if (c.state === 'injured') {
      const pulse = c.treated ? 0x3ddc84 : Math.sin(time * 6) > 0 ? 0xff8a1f : 0xffffff;
      this.M.makeTranslation(c.x, y + 1.0 + bobM, c.z);
      this.push('marker', this.M, pulse);
    } else if (c.offence >= 0.3 && c.state !== 'detained' && this.identified(sim, c)) {
      this.M.makeTranslation(c.x, y + 2.15 * scale + bobM, c.z);
      this.push('marker', this.M, 0xff2d3a);
    }
    if (sel.inspected === c.id) this.ring(c.x, y, c.z, 0xffd23f, 1.1);
    else if (sel.hovered === c.id) this.ring(c.x, y, c.z, 0xffffff, 0.9);
  }

  /** l’auteur n’est « identifié » que s’il a été vu par un agent (moins de 35 m) */
  private identified(sim: Simulation, c: Civilian): boolean {
    for (const o of sim.copHash.query(c.x, c.z, 35, [])) if (o.state !== 'incapacitated') return true;
    return false;
  }

  private drawCop(o: Officer, y: number, med: boolean, cmd: boolean, bri: boolean, unitColor: THREE.Color, sel: CharacterSelection, time: number) {
    const dist = Math.hypot(o.x - this.camPos.x, o.z - this.camPos.z);
    const anim = dist > 170 && o.anim !== 'lie' ? 'idle' : o.anim;
    const base = this.baseMatrix(o.x, y, o.z, o.heading, 1.02, anim, o.animPhase);
    const top = med ? UNIFORM_MED : bri ? 0x23262b : UNIFORM;
    const hasShield = o.equipment.includes('bouclier');
    this.body(base, anim, o.animPhase, top, bri ? 0x1e2024 : UNIFORM, 0xd9a882, hasShield ? 'shield' : 'free');
    if (o.equipment.includes('casque') && !cmd) {
      this.push('helmet', this.at(base, 0, 1.67, 0), o.isLeader ? 0x2c3646 : HELMET);
      this.push('visor', this.at(base, 0, 1.66, 0.005), 0xffffff);
    } else if (cmd) {
      this.push('cap', this.at(base, 0, 1.77, 0), 0x16213a);
    } else {
      this.push('hair', this.at(base, 0, 1.68, 0), 0x2a2018);
    }
    this.push('patch', this.at(base, 0, 1.45, 0), unitColor);
    if (hasShield && anim !== 'lie') {
      if (anim === 'shield') this.push('shield', this.at(base, -0.12, 1.12, 0.42), 0xffffff);
      else this.push('shield', this.at(base, -0.33, 1.0, 0.05, 0, Math.PI / 2), 0xffffff);
    }
    const bobM = Math.sin(time * 4) * 0.05;
    if (o.state === 'incapacitated') {
      this.M.makeTranslation(o.x, y + 1.0 + bobM, o.z);
      this.push('marker', this.M, Math.sin(time * 6) > 0 ? 0xff8a1f : 0xffffff);
    } else if (o.stress > 80) {
      this.M.makeTranslation(o.x, y + 2.2 + bobM, o.z);
      this.push('marker', this.M, 0xffd23f);
    }
    if (sel.selectedCops.has(o.id)) this.ring(o.x, y, o.z, unitColor, sel.inspected === o.id ? 1.25 : 1);
    else if (sel.hovered === o.id || sel.inspected === o.id) this.ring(o.x, y, o.z, 0xffffff, 0.9);
  }

  dispose() {
    for (const im of this.parts.values()) im.geometry.dispose();
    this.rings.geometry.dispose();
    for (const m of this.materials) m.dispose();
  }
}
