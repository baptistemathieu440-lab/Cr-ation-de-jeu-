import * as THREE from 'three';
import { audio } from '../audio/AudioEngine';
import { dist, headingOf } from '../core/math';
import { EQUIPMENT } from '../data/equipment';
import { SPECIALTIES } from '../data/ranks';
import { VEHICLES } from '../data/vehicles';
import { missionById } from '../missions/defs';
import { applyReport, buildReport, type MissionReport } from '../missions/report';
import { GameRenderer } from '../render/GameRenderer';
import { formationOffsets, localToWorld } from '../sim/formations';
import { SIM_DT, Simulation } from '../sim/Simulation';
import {
  CIV_STATE_LABELS, COP_STATE_LABELS, FORMATION_LABELS, ORDER_LABELS, POSTURE_LABELS, WEATHER_LABELS,
  type Command, type Formation, type Posture,
} from '../sim/types';
import type { MissionSetup } from '../store/appStore';
import { useHud, type HudSnapshot, type InspectInfo } from '../store/hudStore';
import type { Profile } from './profile';
import { QUALITY, type Settings } from './settings';

type Mode = 'none' | 'arrest' | 'gas' | 'face' | 'embark';

/**
 * Session de jeu : relie simulation, rendu, entrées, audio et interface.
 * Boucle à pas fixe (20 Hz) découplée de l’affichage, accélération ×0.5 → ×4.
 */
export class GameSession {
  readonly sim: Simulation;
  readonly view: GameRenderer;
  speed = 1;
  paused = false;
  mode: Mode = 'none';
  selectedUnits = new Set<string>();
  selectedOfficers = new Set<number>();
  selectedVehicle: number | null = null;
  inspected: { kind: 'cop' | 'civ' | 'vehicle'; id: number } | null = null;
  hovered = -1;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private hudTimer = 0;
  private fpsFrames = 0;
  private fpsTime = 0;
  private fps = 60;
  private keys = new Set<string>();
  private pointers = new Map<number, { x: number; y: number; button: number; type: string }>();
  private dragStart: { x: number; y: number; button: number; shift: boolean; alt: boolean; ctrl: boolean } | null = null;
  private rightStart: THREE.Vector3 | null = null;
  private pinchDist = 0;
  private disposed = false;
  private endTimer = -1;
  private unitColors = new Map<string, THREE.Color>();
  private lastHoverAt = 0;
  private mouse = { x: 0, y: 0, inside: false };
  private unsub: (() => void)[] = [];

  /** Étape 1 du chargement : simulation (carte, navigation, population) */
  static createSimulation(setup: MissionSetup, profile: Profile, settings: Settings): Simulation {
    const mission = missionById(setup.missionId)!;
    const preset = QUALITY[settings.quality];
    return new Simulation({ mission, profile, deployment: setup.deployment, seed: setup.seed, weather: setup.weather, maxCrowd: preset.maxCrowd });
  }

  constructor(
    private canvas: HTMLCanvasElement,
    sim: Simulation,
    private profile: Profile,
    private settings: Settings,
    private onEnd: (report: MissionReport, profile: Profile) => void,
  ) {
    const mission = sim.mission;
    const preset = QUALITY[settings.quality];
    this.sim = sim;
    this.view = new GameRenderer(canvas, preset, this.sim);
    for (const u of this.sim.units) this.unitColors.set(u.id, new THREE.Color(u.color));
    // caméra initiale : vue d’ensemble du PC vers la place
    this.view.cam.focus(0, 20, 110);
    const zones: { minX: number; minZ: number; maxX: number; maxZ: number; color: number }[] = [];
    for (const zid of this.sim.director.protectedZones) {
      const z = this.sim.map.zones.find((zz) => zz.id === zid);
      if (z) zones.push({ ...z.rect, color: 0xff4757 });
    }
    for (const o of mission.objectives) {
      if (o.type === 'evacuateZone' && o.zone) {
        const z = this.sim.map.zones.find((zz) => zz.id === o.zone);
        if (z) zones.push({ ...z.rect, color: 0xffb020 });
      }
    }
    this.view.effects.setZones(zones);
    if (this.sim.director.marchPath.length) this.view.effects.setRoute(this.sim.director.marchPath);
    this.bindSimEvents();
    this.bindInput();
  }

  start() {
    this.last = performance.now();
    const loop = (t: number) => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (t - this.last) / 1000);
      this.last = t;
      this.frame(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  // ─────────────────────────────────────────── Boucle
  private frame(dt: number) {
    const sim = this.sim;
    this.applyContinuousInput(dt);
    if (!this.paused) {
      this.acc += dt * this.speed;
      let n = 0;
      while (this.acc >= SIM_DT && n < 10) {
        sim.step();
        this.acc -= SIM_DT;
        n++;
      }
      if (n >= 10) this.acc = 0;
    }
    // caméra de suivi
    const cmd = sim.commander;
    if (this.view.cam.mode === 'immersive' && cmd) {
      this.view.cam.follow.set(cmd.x, this.view.city.heightAt(cmd.x, cmd.z), cmd.z);
    } else if (this.view.cam.mode === 'vehicle' && this.selectedVehicle !== null) {
      const v = sim.vehicle(this.selectedVehicle);
      if (v) {
        this.view.cam.follow.set(v.x, 0, v.z);
        this.view.cam.followHeading = v.heading;
      }
    }
    const sel = {
      selectedCops: this.effectiveOfficers(),
      hovered: this.hovered,
      inspected: this.inspected && this.inspected.kind !== 'vehicle' ? this.inspected.id : -1,
      unitColors: this.unitColors,
    };
    this.view.render(sim, dt, sel, this.selectedVehicle);
    this.updateAudio(dt);
    // FPS
    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsTime);
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.15;
      this.pushHud();
    }
    // fin de mission
    if (sim.ended && this.endTimer < 0) this.endTimer = 2.5;
    if (this.endTimer > 0) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) this.finish();
    }
  }

  private finish() {
    const report = buildReport(this.sim);
    const profile = applyReport(this.profile, report, this.sim);
    audio.stopVoices();
    this.onEnd(report, profile);
  }

  abandon() {
    if (!this.sim.ended) this.sim.finish(false, 'Opération abandonnée par le commandant.');
    this.endTimer = 0.01;
    this.paused = false;
  }

  private applyContinuousInput(dt: number) {
    const k = this.keys;
    const sim = this.sim;
    const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const right = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const cam = this.view.cam;
    sim.input.moveX = 0;
    sim.input.moveZ = 0;
    sim.input.throttle = 0;
    sim.input.steer = 0;
    if (cam.mode === 'tactical') {
      let r = right;
      let f = fwd;
      if (this.settings.edgeScroll && this.mouse.inside) {
        const m = 12;
        if (this.mouse.x < m) r = -1;
        if (this.mouse.x > window.innerWidth - m) r = 1;
        if (this.mouse.y < m) f = 1;
        if (this.mouse.y > window.innerHeight - m) f = -1;
      }
      if (r || f) cam.pan(r * dt * 60, f * dt * 60);
      const rot = (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0);
      if (rot) cam.rotate(rot * dt * 1.6 * (this.settings.invertRotate ? -1 : 1), 0);
    } else if (cam.mode === 'immersive') {
      const yaw = cam.immersiveYaw;
      // avant = direction de la caméra
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      sim.input.moveX = fx * fwd + -fz * right;
      sim.input.moveZ = fz * fwd + fx * right;
      const l = Math.hypot(sim.input.moveX, sim.input.moveZ);
      if (l > 1) {
        sim.input.moveX /= l;
        sim.input.moveZ /= l;
      }
      sim.input.run = k.has('ShiftLeft') || k.has('ShiftRight');
    } else if (cam.mode === 'vehicle') {
      sim.input.throttle = fwd;
      sim.input.steer = right;
    }
  }

  private updateAudio(dt: number) {
    const sim = this.sim;
    const t = this.view.cam.target;
    const camDist = this.view.cam.mode === 'tactical' ? this.view.cam.distance : 8;
    let crowdNear = 0;
    let chanting = 0;
    let total = 0;
    for (const c of sim.civs) {
      if (c.state === 'gone') continue;
      total++;
      if (c.anim === 'chant') chanting++;
      if (Math.hypot(c.x - t.x, c.z - t.z) < 45) crowdNear++;
    }
    const zoomAtt = Math.max(0.15, 1 - camDist / 260);
    let fireNear = 0;
    for (const f of sim.fires) fireNear += Math.max(0, 1 - Math.hypot(f.x - t.x, f.z - t.z) / 40) * f.intensity;
    let sirenNear = 0;
    for (const v of sim.vehicles) if (v.siren) sirenNear = Math.max(sirenNear, Math.max(0, 1 - Math.hypot(v.x - t.x, v.z - t.z) / 120));
    audio.update(dt, {
      crowdNear: crowdNear * zoomAtt * 1.3,
      chanting: total ? chanting / total : 0,
      tension: sim.metrics.tension,
      rain: sim.weather === 'rain',
      fireNear: fireNear * zoomAtt,
      sirenNear: sirenNear * zoomAtt,
      night: this.view.env.night,
      inGame: true,
    });
  }

  private bindSimEvents() {
    const bus = this.sim.bus;
    const hud = useHud.getState();
    this.unsub.push(
      bus.on('alert', (a) => {
        hud.toast(a.text, a.level);
        audio.alert(a.level);
      }),
      bus.on('radio', (r) => audio.radio(r.text)),
      bus.on('hit', () => audio.hit(true)),
      bus.on('gas', () => audio.gas()),
      bus.on('water', () => audio.water()),
      bus.on('arrest', () => audio.arrest()),
      bus.on('warning', (w) => {
        audio.megaphone(w.text.split(':')[1] ?? w.text);
        hud.toast(w.text, 'warn');
      }),
      bus.on('phase', (p) => hud.toast(`Phase : ${p.label}`, 'info')),
      bus.on('decision', () => {
        audio.alert('warn');
      }),
      bus.on('end', (e) => {
        hud.toast(e.reason, e.success ? 'good' : 'alert');
        audio.alert(e.success ? 'good' : 'alert');
      }),
      bus.on('weather', (w) => hud.toast(`Météo : ${WEATHER_LABELS[w.weather]}`, 'info')),
    );
  }

  // ─────────────────────────────────────────── Sélection
  effectiveOfficers(): Set<number> {
    const s = new Set(this.selectedOfficers);
    for (const uid of this.selectedUnits) {
      const u = this.sim.unit(uid);
      if (u) for (const id of u.memberIds) s.add(id);
    }
    return s;
  }

  selectUnit(id: string, additive = false) {
    if (!additive) {
      this.selectedUnits.clear();
      this.selectedOfficers.clear();
      this.selectedVehicle = null;
    }
    if (additive && this.selectedUnits.has(id)) this.selectedUnits.delete(id);
    else this.selectedUnits.add(id);
    const u = this.sim.unit(id);
    if (u) this.inspected = { kind: 'cop', id: u.leaderId >= 0 ? u.leaderId : u.memberIds[0] };
    audio.select();
    this.pushHud();
  }

  selectVehicle(id: number) {
    this.selectedUnits.clear();
    this.selectedOfficers.clear();
    this.selectedVehicle = id;
    this.inspected = { kind: 'vehicle', id };
    audio.select();
    this.pushHud();
  }

  focusUnit(id: string) {
    const u = this.sim.unit(id);
    if (u) this.view.cam.focus(u.anchor.x, u.anchor.z);
  }

  focusVehicle(id: number) {
    const v = this.sim.vehicle(id);
    if (v) this.view.cam.focus(v.x, v.z);
  }

  focusPoint(x: number, z: number) {
    if (this.view.cam.mode !== 'tactical') this.setCameraMode('tactical');
    this.view.cam.focus(x, z);
  }

  clearSelection() {
    this.selectedUnits.clear();
    this.selectedOfficers.clear();
    this.selectedVehicle = null;
    this.inspected = null;
    this.mode = 'none';
  }

  private pickEntity(clientX: number, clientY: number): { kind: 'cop' | 'civ' | 'vehicle'; id: number } | null {
    const sim = this.sim;
    let best: { kind: 'cop' | 'civ'; id: number } | null = null;
    let bd = 22 * 22;
    const test = (kind: 'cop' | 'civ', id: number, x: number, z: number) => {
      for (const yy of [0.9, 1.6]) {
        const p = this.view.project(x, yy, z);
        if (!p) continue;
        const d = (p.x - clientX) ** 2 + (p.y - clientY) ** 2;
        if (d < bd) {
          bd = d;
          best = { kind, id };
        }
      }
    };
    for (const o of sim.officers) if (o.state !== 'embarked') test('cop', o.id, o.x, o.z);
    for (const c of sim.civs) if (c.state !== 'gone') test('civ', c.id, c.x, c.z);
    if (best) return best;
    const g = this.view.screenToGround(clientX, clientY);
    if (g) {
      for (const v of sim.vehicles) {
        const def = VEHICLES[v.type];
        const dx = g.x - v.x;
        const dz = g.z - v.z;
        const fx = Math.sin(v.heading);
        const fz = Math.cos(v.heading);
        const along = dx * fx + dz * fz;
        const lat = dx * fz - dz * fx;
        if (Math.abs(along) < def.length / 2 + 0.6 && Math.abs(lat) < def.width / 2 + 0.6) return { kind: 'vehicle', id: v.id };
      }
    }
    return null;
  }

  private clickSelect(clientX: number, clientY: number, shift: boolean, alt: boolean) {
    const sim = this.sim;
    const e = this.pickEntity(clientX, clientY);
    if (this.mode !== 'none') {
      this.handleModeClick(clientX, clientY, e);
      return;
    }
    if (!e) {
      if (!shift) this.clearSelection();
      this.pushHud();
      return;
    }
    if (e.kind === 'cop') {
      const o = sim.cop(e.id)!;
      if (alt) {
        // sélection individuelle
        this.selectedVehicle = null;
        if (!shift) {
          this.selectedUnits.clear();
          this.selectedOfficers.clear();
        }
        if (this.selectedOfficers.has(o.id)) this.selectedOfficers.delete(o.id);
        else this.selectedOfficers.add(o.id);
      } else {
        if (!shift) {
          this.selectedUnits.clear();
          this.selectedOfficers.clear();
        }
        this.selectedVehicle = null;
        this.selectedUnits.add(o.unitId);
      }
      this.inspected = { kind: 'cop', id: o.id };
      audio.select();
    } else if (e.kind === 'civ') {
      this.inspected = { kind: 'civ', id: e.id };
      audio.click();
    } else {
      this.selectVehicle(e.id);
    }
    this.pushHud();
  }

  private boxSelect(x0: number, y0: number, x1: number, y1: number, shift: boolean, alt: boolean) {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1);
    const maxY = Math.max(y0, y1);
    if (!shift) {
      this.selectedUnits.clear();
      this.selectedOfficers.clear();
    }
    this.selectedVehicle = null;
    let first: number | null = null;
    for (const o of this.sim.officers) {
      if (o.state === 'embarked') continue;
      const p = this.view.project(o.x, 1, o.z);
      if (!p || p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) continue;
      if (alt) this.selectedOfficers.add(o.id);
      else this.selectedUnits.add(o.unitId);
      first ??= o.id;
    }
    if (first !== null) {
      this.inspected = { kind: 'cop', id: first };
      audio.select();
    }
    this.pushHud();
  }

  private handleModeClick(clientX: number, clientY: number, e: ReturnType<GameSession['pickEntity']>) {
    const sim = this.sim;
    const g = this.view.screenToGround(clientX, clientY);
    const units = [...this.selectedUnits];
    if (this.mode === 'arrest') {
      if (e?.kind === 'civ') {
        this.command({ t: 'arrest', unitIds: units, officerIds: [...this.selectedOfficers], targetId: e.id });
        this.mode = 'none';
      } else useHud.getState().toast('Interpellation : cliquez sur une personne.', 'info');
    } else if (this.mode === 'gas' && g) {
      this.command({ t: 'gas', unitIds: units, x: g.x, z: g.z });
      this.mode = 'none';
    } else if (this.mode === 'face' && g) {
      this.command({ t: 'face', unitIds: units, x: g.x, z: g.z });
      this.view.effects.marker(g.x, this.view.city.heightAt(g.x, g.z), g.z, 0x9fd2ff);
      this.mode = 'none';
    } else if (this.mode === 'embark') {
      if (e?.kind === 'vehicle') {
        this.command({ t: 'embark', unitIds: units, vehicleId: e.id });
        this.mode = 'none';
      } else useHud.getState().toast('Embarquement : cliquez sur un véhicule.', 'info');
    }
    void sim;
    this.pushHud();
  }

  setMode(m: Mode) {
    if (m !== 'none' && this.selectedUnits.size === 0 && this.selectedOfficers.size === 0) {
      useHud.getState().toast('Sélectionnez d’abord une unité.', 'info');
      return;
    }
    this.mode = this.mode === m ? 'none' : m;
    this.pushHud();
  }

  // ─────────────────────────────────────────── Ordres
  command(cmd: Command) {
    this.sim.dispatch(cmd);
    audio.order();
    this.pushHud();
  }

  orderMove(x: number, z: number, facing?: number) {
    const units = [...this.selectedUnits];
    const y = this.view.city.heightAt(x, z);
    if (this.selectedVehicle !== null && units.length === 0) {
      this.command({ t: 'vehicleMove', vehicleId: this.selectedVehicle, x, z });
      this.view.effects.marker(x, y, z, 0x4cc3ff);
      return;
    }
    if (units.length) this.command({ t: 'move', unitIds: units, x, z, facing });
    if (this.selectedOfficers.size) this.command({ t: 'moveOfficers', ids: [...this.selectedOfficers], x, z });
    if (units.length || this.selectedOfficers.size) this.view.effects.marker(x, y, z, 0x5ee08a);
  }

  unitAction(kind: 'hold' | 'push' | 'mediate' | 'aid' | 'rest' | 'evacuate' | 'warning' | 'rejoin' | 'disembark' | 'siren' | 'water' | 'drive') {
    const units = [...this.selectedUnits];
    switch (kind) {
      case 'warning':
        this.command({ t: 'warning' });
        return;
      case 'rejoin':
        this.command({ t: 'rejoin', ids: [...this.effectiveOfficers()] });
        return;
      case 'disembark': {
        const vid = this.selectedVehicle ?? this.sim.units.find((u) => this.selectedUnits.has(u.id) && u.vehicleId >= 0)?.vehicleId;
        if (vid !== undefined && vid !== null) this.command({ t: 'disembark', vehicleId: vid });
        return;
      }
      case 'siren': {
        if (this.selectedVehicle === null) return;
        const v = this.sim.vehicle(this.selectedVehicle)!;
        this.command({ t: 'vehicleSiren', vehicleId: v.id, on: !v.siren });
        return;
      }
      case 'water':
        if (this.selectedVehicle !== null) this.command({ t: 'vehicleWater', vehicleId: this.selectedVehicle });
        return;
      case 'drive':
        this.toggleDrive();
        return;
    }
    if (!units.length) {
      useHud.getState().toast('Sélectionnez d’abord une unité.', 'info');
      return;
    }
    this.command({ t: kind, unitIds: units } as Command);
  }

  setFormation(f: Formation) {
    if (!this.selectedUnits.size) return;
    this.command({ t: 'formation', unitIds: [...this.selectedUnits], formation: f });
  }

  setPosture(p: Posture) {
    if (!this.selectedUnits.size) return;
    this.command({ t: 'posture', unitIds: [...this.selectedUnits], posture: p });
  }

  decide(eventId: number, choice: number) {
    this.command({ t: 'eventChoice', eventId, choice });
  }

  setSpeed(s: number) {
    this.speed = s;
    this.paused = false;
    this.pushHud();
  }

  togglePause(v?: boolean) {
    this.paused = v ?? !this.paused;
    this.pushHud();
  }

  setCameraMode(m: 'tactical' | 'immersive' | 'vehicle') {
    const cam = this.view.cam;
    if (m === 'immersive') {
      const c = this.sim.commander;
      if (!c) return;
      cam.immersiveYaw = c.heading;
      cam.follow.set(c.x, 0, c.z);
      cam.camera.position.set(c.x - Math.sin(c.heading) * 6, 4, c.z - Math.cos(c.heading) * 6);
    }
    if (m === 'tactical') cam.focus(cam.target.x, cam.target.z);
    cam.setMode(m);
    this.pushHud();
  }

  toggleDrive() {
    if (this.selectedVehicle === null) {
      useHud.getState().toast('Sélectionnez un véhicule pour le conduire.', 'info');
      return;
    }
    const v = this.sim.vehicle(this.selectedVehicle)!;
    const on = !v.playerDriven;
    this.command({ t: 'vehicleDrive', vehicleId: v.id, on });
    if (on) {
      this.view.cam.immersiveYaw = 0;
      this.view.cam.immersivePitch = 0.3;
      this.setCameraMode('vehicle');
    } else this.setCameraMode('tactical');
  }

  // ─────────────────────────────────────────── Entrées
  private bindInput() {
    const c = this.canvas;
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      el.addEventListener(type, fn as EventListener, opts);
      this.unsub.push(() => el.removeEventListener(type, fn as EventListener));
    };
    on(c, 'contextmenu', (e) => e.preventDefault());
    on(c, 'pointerdown', (e) => this.onPointerDown(e));
    on(c, 'pointermove', (e) => this.onPointerMove(e));
    on(c, 'pointerup', (e) => this.onPointerUp(e));
    on(c, 'pointercancel', (e) => {
      this.pointers.delete(e.pointerId);
      this.dragStart = null;
      useHud.getState().setBox(null);
    });
    on(c, 'pointerleave', () => {
      this.mouse.inside = false;
    });
    on(c, 'wheel', (e) => {
      e.preventDefault();
      this.view.cam.zoom(Math.sign(e.deltaY) * 0.12);
    }, { passive: false });
    on(window, 'keydown', (e) => this.onKey(e, true));
    on(window, 'keyup', (e) => this.onKey(e, false));
    on(window, 'blur', () => this.keys.clear());
    on(window, 'resize', () => this.view.resize());
  }

  private onPointerDown(e: PointerEvent) {
    audio.ensure();
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button, type: e.pointerType });
    if (e.pointerType === 'touch' && this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      this.dragStart = null;
      return;
    }
    if (e.button === 2) {
      const g = this.view.screenToGround(e.clientX, e.clientY);
      this.rightStart = g;
      return;
    }
    this.dragStart = { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey, alt: e.altKey || e.ctrlKey, ctrl: e.ctrlKey };
  }

  private onPointerMove(e: PointerEvent) {
    this.mouse = { x: e.clientX, y: e.clientY, inside: true };
    const p = this.pointers.get(e.pointerId);
    const cam = this.view.cam;
    if (p) {
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      // pincement (tactile)
      if (e.pointerType === 'touch' && this.pointers.size === 2) {
        p.x = e.clientX;
        p.y = e.clientY;
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinchDist > 0) cam.zoom((this.pinchDist - d) / 300);
        this.pinchDist = d;
        return;
      }
      if (p.button === 1) {
        // molette enfoncée : rotation (ou déplacement avec Maj)
        if (e.shiftKey) cam.pan(-dx * 0.08, dy * 0.08);
        else cam.rotate(-dx * 0.006 * (this.settings.invertRotate ? -1 : 1), dy * 0.004);
        p.x = e.clientX;
        p.y = e.clientY;
        return;
      }
      if (p.button === 0 && this.dragStart) {
        const moved = Math.hypot(e.clientX - this.dragStart.x, e.clientY - this.dragStart.y);
        if (e.pointerType === 'touch' || cam.mode !== 'tactical') {
          // glisser : déplacement caméra (tactile) / rotation (vue immersive)
          if (cam.mode === 'tactical') cam.pan(-dx * 0.12, dy * 0.12);
          else cam.rotate(-dx * 0.006, dy * 0.004);
          p.x = e.clientX;
          p.y = e.clientY;
          if (moved > 8) this.dragStart = { ...this.dragStart, x: -9999, y: -9999 };
          return;
        }
        if (moved > 6 && this.mode === 'none') {
          useHud.getState().setBox({ x0: this.dragStart.x, y0: this.dragStart.y, x1: e.clientX, y1: e.clientY });
        }
      }
    }
    // aperçu de formation pendant un glisser droit
    if (this.rightStart && (e.buttons & 2)) {
      const g = this.view.screenToGround(e.clientX, e.clientY);
      if (g && dist(g, this.rightStart) > 2) this.previewFormation(this.rightStart.x, this.rightStart.z, headingOf(g.x - this.rightStart.x, g.z - this.rightStart.z));
    }
    // survol (limité à 15 Hz)
    const now = performance.now();
    if (now - this.lastHoverAt > 66 && !p) {
      this.lastHoverAt = now;
      const ent = this.pickEntity(e.clientX, e.clientY);
      this.hovered = ent && ent.kind !== 'vehicle' ? ent.id : -1;
    }
  }

  private previewFormation(x: number, z: number, facing: number) {
    const pts: { x: number; z: number }[] = [];
    const units = [...this.selectedUnits].map((id) => this.sim.unit(id)!).filter(Boolean);
    units.forEach((u, i) => {
      const off = (i - (units.length - 1) / 2) * 11;
      const anchor = { x: x + Math.cos(facing) * off, z: z - Math.sin(facing) * off };
      const offs = formationOffsets(u.kind === 'command' ? 'column' : u.formation, u.memberIds.length);
      for (const o of offs) pts.push(localToWorld(anchor, facing, o));
    });
    this.view.effects.preview(pts, this.view.city.heightAt);
  }

  private onPointerUp(e: PointerEvent) {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    if (e.button === 2 && this.rightStart) {
      const g = this.view.screenToGround(e.clientX, e.clientY);
      const start = this.rightStart;
      this.rightStart = null;
      this.view.effects.preview(null, this.view.city.heightAt);
      if (this.mode !== 'none') {
        this.mode = 'none';
        this.pushHud();
        return;
      }
      if (g) {
        const d = dist(g, start);
        if (d > 2) this.orderMove(start.x, start.z, headingOf(g.x - start.x, g.z - start.z));
        else this.orderMove(g.x, g.z);
      }
      return;
    }
    const box = useHud.getState().box;
    if (box && this.dragStart) {
      this.boxSelect(box.x0, box.y0, box.x1, box.y1, this.dragStart.shift, this.dragStart.alt);
      useHud.getState().setBox(null);
      this.dragStart = null;
      return;
    }
    if (p && this.dragStart && this.dragStart.button === 0 && this.dragStart.x > -9000) {
      // tactile : un tap au sol avec une sélection = ordre de déplacement
      if (e.pointerType === 'touch' && this.mode === 'none') {
        const ent = this.pickEntity(e.clientX, e.clientY);
        if (!ent && (this.selectedUnits.size || this.selectedOfficers.size || this.selectedVehicle !== null)) {
          const g = this.view.screenToGround(e.clientX, e.clientY);
          if (g) this.orderMove(g.x, g.z);
          this.dragStart = null;
          return;
        }
      }
      this.clickSelect(e.clientX, e.clientY, this.dragStart.shift, this.dragStart.alt);
    }
    this.dragStart = null;
  }

  private onKey(e: KeyboardEvent, down: boolean) {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
    if (down) this.keys.add(e.code);
    else this.keys.delete(e.code);
    if (!down) return;
    audio.ensure();
    const hud = useHud.getState();
    const code = e.code;
    if (code === 'Tab') {
      e.preventDefault();
      hud.toggleDashboard();
      return;
    }
    if (code === 'Escape') {
      if (this.mode !== 'none') {
        this.mode = 'none';
        this.pushHud();
      } else if (hud.dashboard) hud.toggleDashboard(false);
      else {
        const open = !hud.pauseMenu;
        hud.setPauseMenu(open);
        this.togglePause(open);
      }
      return;
    }
    if (code === 'Space') {
      e.preventDefault();
      this.togglePause();
      return;
    }
    if (code === 'Equal' || code === 'NumpadAdd') this.setSpeed(Math.min(4, this.speed * 2));
    if (code === 'Minus' || code === 'NumpadSubtract') this.setSpeed(Math.max(0.5, this.speed / 2));
    const digit = /^Digit([1-9])$/.exec(code);
    if (digit) {
      const n = Number(digit[1]);
      if (e.shiftKey) {
        const f: Formation[] = ['line', 'double', 'column', 'wedge', 'circle', 'spread'];
        if (f[n - 1]) this.setFormation(f[n - 1]);
      } else {
        const units = this.sim.units.filter((u) => u.kind !== 'command');
        const u = n === 9 ? this.sim.unit('cmd') : units[n - 1];
        if (u) {
          this.selectUnit(u.id, e.ctrlKey);
          if (e.altKey) this.focusUnit(u.id);
        }
      }
      return;
    }
    if (this.view.cam.mode === 'vehicle' && code !== 'KeyF' && code !== 'KeyB') return;
    switch (code) {
      case 'KeyH': this.unitAction('hold'); break;
      case 'KeyP': this.unitAction('push'); break;
      case 'KeyM': this.unitAction('mediate'); break;
      case 'KeyI': this.setMode('arrest'); break;
      case 'KeyL': this.setMode('gas'); break;
      case 'KeyO': this.setMode('face'); break;
      case 'KeyK': this.unitAction('aid'); break;
      case 'KeyR': this.unitAction('rest'); break;
      case 'KeyV': this.unitAction('evacuate'); break;
      case 'KeyN': this.unitAction('warning'); break;
      case 'KeyJ': this.unitAction('rejoin'); break;
      case 'KeyU':
        if (this.selectedVehicle !== null) this.unitAction('disembark');
        else this.setMode('embark');
        break;
      case 'KeyF': this.toggleDrive(); break;
      case 'KeyB': this.unitAction('siren'); break;
      case 'KeyT': this.unitAction('water'); break;
      case 'KeyC':
        this.setCameraMode(this.view.cam.mode === 'immersive' ? 'tactical' : 'immersive');
        break;
    }
  }

  // ─────────────────────────────────────────── Interface
  pushHud() {
    const sim = this.sim;
    const d = sim.director;
    const units = sim.units.map((u) => {
      const ms = u.memberIds.map((id) => sim.cop(id)!).filter(Boolean);
      const act = ms.filter((o) => o.state !== 'incapacitated');
      const avg = (f: (o: (typeof ms)[number]) => number) => (ms.length ? ms.reduce((s, o) => s + f(o), 0) / ms.length : 0);
      return {
        id: u.id, name: u.name, callsign: u.callsign, color: u.color, kind: u.kind, formation: FORMATION_LABELS[u.formation], posture: POSTURE_LABELS[u.posture],
        order: ORDER_LABELS[u.order], members: ms.length, active: act.length, health: avg((o) => o.health), fatigue: avg((o) => o.fatigue), stress: avg((o) => o.stress),
        pressure: u.pressure, embarked: u.order === 'embarked' && ms.every((o) => o.state === 'embarked' || o.state === 'incapacitated'), selected: this.selectedUnits.has(u.id),
        radioDegraded: u.radioDelayUntil > sim.time, gasQualified: u.trainings.includes('lacrymo'),
      };
    });
    const vehicles = sim.vehicles.map((v) => {
      const def = VEHICLES[v.type];
      return {
        id: v.id, name: v.name, type: v.type, typeName: def.name, condition: v.condition, fuel: v.fuel, passengers: v.passengers.length, detainees: v.detainees.length,
        capacity: def.capacity, siren: v.siren, driven: v.playerDriven, selected: this.selectedVehicle === v.id, task: v.task,
      };
    });
    let crowd = 0;
    let injured = 0;
    for (const c of sim.civs) {
      if (c.state === 'gone' || c.state === 'detained') continue;
      if (c.groupTag !== 'ambient') crowd++;
      if (c.state === 'injured') injured++;
    }
    const snap: HudSnapshot = {
      missionTitle: sim.mission.title, clock: sim.clock, time: sim.time, duration: sim.mission.durationSec, speed: this.speed, paused: this.paused,
      metrics: { ...sim.metrics }, budget: sim.mission.budget, phase: d.phase.label, objectives: d.objectives.map((o) => ({ ...o })), units, vehicles,
      log: sim.log.slice(-60), decisions: d.pendingDecisions.map((e) => ({ ...e })), inspect: this.inspectInfo(), mode: this.mode,
      cameraMode: this.view.cam.mode, warnings: sim.warningsGiven, gasStock: d.gasStock, gasAllowed: sim.mission.constraints.gasAllowed,
      selectedOfficers: this.selectedOfficers.size, fps: this.fps, tensionHistory: [...sim.tensionHistory], ended: !!sim.ended, weather: WEATHER_LABELS[sim.weather],
      crowd, detained: sim.stats.arrestsJustified + sim.stats.arrestsWrong, injured, riot: sim.riotTimer,
    };
    useHud.getState().set(snap);
  }

  private inspectInfo(): InspectInfo | null {
    const sim = this.sim;
    const i = this.inspected;
    if (!i) return null;
    if (i.kind === 'cop') {
      const o = sim.cop(i.id);
      if (!o) return null;
      return {
        kind: 'cop', id: o.id, name: o.name, matricule: o.matricule, grade: o.grade, specialty: SPECIALTIES[o.specialty].label, unit: sim.unit(o.unitId)?.name ?? '',
        state: COP_STATE_LABELS[o.state], experience: o.experience, fatigue: o.fatigue, health: o.health, stress: o.stress, discipline: o.discipline,
        equipment: o.equipment.map((e) => EQUIPMENT[e]?.name ?? e), history: o.history.slice(-4), arrests: o.arrests, faults: o.faults, leader: o.isLeader, commander: o.isCommander,
      };
    }
    if (i.kind === 'civ') {
      const c = sim.civ(i.id);
      if (!c) return null;
      const identified = c.offence >= 0.3;
      const hint =
        c.profile === 'journalist' ? 'Journaliste (carte de presse)' : c.groupTag === 'ambient' ? 'Passant / riverain' : c.anger > 0.65 ? 'Comportement hostile' : c.anger > 0.35 ? 'Agité(e)' : c.fear > 0.5 ? 'Inquiet / inquiète' : 'Calme';
      return {
        kind: 'civ', id: c.id, name: c.name, age: c.age, observed: CIV_STATE_LABELS[c.state], state: c.state, anger: c.anger, fear: c.fear, health: c.health, offence: c.offence,
        identified, serious: c.serious, treated: c.treated, journalist: c.profile === 'journalist', profileHint: hint,
      };
    }
    const v = sim.vehicle(i.id);
    if (!v) return null;
    const def = VEHICLES[v.type];
    return {
      kind: 'vehicle', id: v.id, name: v.name, typeName: def.name, role: def.role, condition: v.condition, fuel: v.fuel, speed: Math.abs(v.speed) * 3.6,
      passengers: v.passengers.length, capacity: def.capacity, detainees: v.detainees.length, detaineeCapacity: def.detaineeCapacity, consumption: def.consumption,
      maxSpeed: def.maxSpeed * 3.6, siren: v.siren, driven: v.playerDriven,
    };
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    for (const u of this.unsub) u();
    this.sim.bus.clear();
    this.view.dispose();
    useHud.getState().reset();
    audio.stopVoices();
  }
}
