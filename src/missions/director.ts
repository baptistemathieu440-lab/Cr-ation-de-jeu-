import { dist, pointInRect, type Vec2 } from '../core/math';
import { FIRST_NAMES_F, FIRST_NAMES_M, LAST_NAMES } from '../data/names';
import { UNIT_TEMPLATES } from '../data/units';
import { VEHICLES } from '../data/vehicles';
import { makeRecruit } from '../game/profile';
import type { Simulation } from '../sim/Simulation';
import type { Civilian, CivProfile } from '../sim/types';
import type { EventKind, ObjectiveDef, PhaseDef, SpawnKind } from './types';

export interface ObjectiveState {
  def: ObjectiveDef;
  status: 'pending' | 'success' | 'failed';
  detail: string;
}

export interface ActiveEvent {
  id: number;
  kind: EventKind;
  title: string;
  text: string;
  t: number;
  choices: { label: string; desc: string }[];
  resolved: boolean;
  chosen: number;
  deadline: number;
  pos?: Vec2;
  data: Record<string, number>;
}

const PROFILE_TRAITS: Record<CivProfile, { ag: [number, number]; fe: [number, number]; co: [number, number]; cm: [number, number] }> = {
  peaceful: { ag: [0, 0.2], fe: [0.3, 0.6], co: [0.3, 0.6], cm: [0.4, 0.8] },
  determined: { ag: [0.2, 0.45], fe: [0.1, 0.4], co: [0.4, 0.7], cm: [0.7, 1] },
  worried: { ag: [0, 0.1], fe: [0.6, 0.95], co: [0.5, 0.8], cm: [0.1, 0.4] },
  hostile: { ag: [0.5, 0.8], fe: [0.05, 0.3], co: [0.5, 0.8], cm: [0.6, 0.9] },
  agitator: { ag: [0.82, 1], fe: [0, 0.2], co: [0.2, 0.4], cm: [0.8, 1] },
  journalist: { ag: [0, 0.05], fe: [0.2, 0.4], co: [0.05, 0.15], cm: [0.9, 1] },
  passerby: { ag: [0, 0.1], fe: [0.4, 0.8], co: [0.3, 0.5], cm: [0, 0.1] },
  supporter: { ag: [0.2, 0.55], fe: [0.1, 0.3], co: [0.6, 0.9], cm: [0.6, 0.9] },
};

const EVENT_TITLES: Record<EventKind, string> = {
  infiltration: 'Groupe perturbateur signalé', malaise: 'Malaise dans la foule', rumeur: 'Rumeur sur les réseaux sociaux',
  contre_manif: 'Contre-manifestation', journaliste: 'Journaliste pris à partie', incendie: 'Départ de feu', pluie: 'Changement météo',
  appel_calme: 'Appel au calme des organisateurs', enfant_perdu: 'Enfant égaré', panne_radio: 'Panne de transmissions',
  renforts: 'Renforts proposés', ordre_prefet: 'Instruction préfectorale', interview: 'Demande d’interview', coup_chaleur: 'Agent en malaise',
  resultat_match: 'Résultat du match',
};

export class MissionDirector {
  phase: PhaseDef;
  spawnKind: SpawnKind;
  rally: Vec2;
  marchPath: Vec2[] = [];
  marchCum: number[] = [];
  marchLen = 0;
  marchProgress = 0;
  marchArrived = false;
  marchMaxAlong = 0;
  objectives: ObjectiveState[] = [];
  events: ActiveEvent[] = [];
  protectedZones: string[] = [];
  intrusionTarget: Vec2 | null = null;
  gasStock: number;
  extraCost = 0;
  private fixedCost = 0;
  private hourlyCost = 0;
  private nextEventAt: number;
  private usedEvents = new Map<EventKind, number>();
  private scheduled: { at: number; fn: () => void }[] = [];
  private pendingSpawns: { at: number; profile: CivProfile; from: Vec2; tag: Civilian['groupTag'] }[] = [];
  private treatedAt = new Map<number, number>();
  private lastObjEval = 0;
  private counterFrom: Vec2 = { x: 124, z: 0 };
  private eventSeq = 1;

  constructor(private sim: Simulation) {
    const m = sim.mission;
    this.phase = m.phases[0];
    this.spawnKind = m.crowd.spawn;
    this.rally = { ...m.crowd.rallyPoint };
    this.nextEventAt = sim.rng.range(m.eventInterval[0], m.eventInterval[1]);
    this.gasStock = m.constraints.gasAllowed ? sim.profile.stock.grenades ?? 0 : 0;
    this.objectives = m.objectives.map((def) => ({ def, status: 'pending', detail: '' }));
    for (const o of m.objectives) if (o.type === 'protectZone' && o.zone) this.protectedZones.push(o.zone);
    if (this.protectedZones.includes('prefcourt')) this.intrusionTarget = { x: 0, z: -46 };
    if (this.protectedZones.includes('vip')) this.intrusionTarget = { x: 0, z: -21 };
  }

  init() {
    const sim = this.sim;
    const m = sim.mission;
    // coûts
    for (const u of sim.units) {
      const tpl = UNIT_TEMPLATES.find((t) => t.id === u.id);
      this.fixedCost += tpl ? 1200 : 300;
      this.hourlyCost += tpl ? tpl.costPerHour : 100;
    }
    for (const v of sim.vehicles) {
      this.fixedCost += 300;
      this.hourlyCost += VEHICLES[v.type].costPerHour;
    }

    const rng = sim.rng;
    let count = rng.int(m.crowd.size[0], m.crowd.size[1]);
    const diff = sim.profile.difficulty;
    if (diff === 'facile') count = Math.round(count * 0.85);
    count = Math.min(count, sim.maxCrowd);
    const profiles = Object.keys(m.crowd.composition) as CivProfile[];
    const weights = profiles.map((p) => m.crowd.composition[p]!);
    const pickProfile = () => rng.weighted(profiles, weights);

    switch (this.spawnKind) {
      case 'march': {
        const route = rng.pick(m.crowd.routes!);
        this.buildMarchPath(route);
        const perRow = 8;
        this.marchMaxAlong = Math.ceil(count / perRow) * 1.35;
        this.marchProgress = this.marchMaxAlong + 6;
        for (let i = 0; i < count; i++) {
          const c = this.makeCiv(pickProfile(), 0, 0, 'main');
          c.marchOffset = { along: Math.floor(i / perRow) * 1.35 + rng.range(-0.4, 0.4), lateral: ((i % perRow) - (perRow - 1) / 2) * 1.2 + rng.range(-0.3, 0.3) };
          // les perturbateurs se placent plutôt en tête de cortège
          if (c.profile === 'agitator' || c.profile === 'hostile') c.marchOffset.along *= 0.35;
          const p = this.marchTarget(c);
          c.x = p.x + rng.range(-1, 1);
          c.z = p.z + rng.range(-1, 1);
          c.state = 'idle';
        }
        break;
      }
      case 'gather':
      case 'siege':
      case 'ceremony': {
        const already = this.spawnKind === 'ceremony' ? 0.4 : 0.15;
        for (let i = 0; i < count; i++) {
          const prof = pickProfile();
          if (rng.chance(already)) {
            const c = this.makeCiv(prof, 0, 0, 'main');
            this.placeNear(c, this.rally, m.crowd.rallyRadius);
            c.state = 'rally';
          } else {
            const exits = sim.map.exits;
            const from = rng.pick(exits);
            this.pendingSpawns.push({ at: rng.range(0, this.spawnKind === 'siege' ? 90 : 120), profile: prof, from, tag: 'main' });
          }
        }
        break;
      }
      case 'fanzone':
      case 'neighborhood':
      case 'riot':
      case 'scattered': {
        for (let i = 0; i < count; i++) {
          const prof = pickProfile();
          const c = this.makeCiv(prof, 0, 0, 'main');
          if (this.spawnKind === 'scattered') {
            const p = this.randomPointInRect(sim.map.zones.find((z) => z.id === 'plaza')!.rect);
            c.x = p.x;
            c.z = p.z;
            c.state = 'wander';
            c.goal = null;
            c.rallyOffset = { x: c.x - this.rally.x, z: c.z - this.rally.z };
          } else if (this.spawnKind === 'riot') {
            const p = this.randomPointInRect({ minX: 48, minZ: -11, maxX: 124, maxZ: 11 });
            c.x = p.x;
            c.z = p.z;
            c.rallyOffset = { x: c.x - this.rally.x, z: c.z - this.rally.z };
            c.state = 'rally';
          } else {
            this.placeNear(c, this.rally, m.crowd.rallyRadius);
            c.state = 'rally';
          }
        }
        if (this.spawnKind === 'scattered') {
          for (const c of sim.civs) c.state = 'idle';
        }
        break;
      }
    }
    if (m.crowd.counter) {
      this.counterFrom = rng.pick([{ x: 124, z: 0 }, { x: 100, z: -124 }, { x: 124, z: -80 }]);
    }
    // passants
    for (let i = 0; i < m.crowd.passersby; i++) {
      const c = this.makeCiv('passerby', 0, 0, 'ambient');
      const p = this.randomSidewalkPoint();
      c.x = p.x;
      c.z = p.z;
      c.state = 'wander';
    }
    // briefing radio
    sim.addLog('info', `Effectifs engagés : ${sim.officers.length} agents, ${sim.vehicles.length} véhicules. Foule estimée : ${count} personnes.`);
    if (this.spawnKind === 'march' && this.marchPath.length) {
      sim.addLog('info', 'Le cortège se rassemble à son point de départ (voir mini-carte).', this.marchPath[0]);
    }
    if (m.events.includes('resultat_match')) this.schedule(300, () => this.trigger('resultat_match'));
    if (m.crowd.counter) this.schedule(m.crowd.counter.at, () => this.trigger('contre_manif'));
  }

  // ───────────────────────────────────── Fabrique de civils
  makeCiv(profile: CivProfile, x: number, z: number, tag: Civilian['groupTag']): Civilian {
    const sim = this.sim;
    const rng = sim.rng;
    const t = PROFILE_TRAITS[profile];
    const female = rng.chance(0.45);
    const age = profile === 'passerby' || profile === 'worried' ? rng.int(16, 82) : rng.int(17, 66);
    const skins = [0xf1c7a5, 0xe0ac87, 0xc68e64, 0x9a6845, 0x6b4630, 0x4a3022];
    const hairs = [0x1b1410, 0x3b2a1e, 0x6b4a2b, 0xa07a46, 0xd8c08a, 0x777777, 0xb0b0b0];
    let top = rng.pick([0x5a7bb5, 0xc0473b, 0x3f8f5a, 0xe2c044, 0x8a5fb0, 0xf0f0f0, 0x2f2f35, 0x6d8a96, 0xd9824a, 0x95a843]);
    let bottom = rng.pick([0x2b3a55, 0x3a3a3a, 0x5b4636, 0x1f2a3a, 0x7a7466]);
    let hat = rng.chance(0.15);
    let vest = false;
    if (profile === 'agitator') {
      top = 0x121214;
      bottom = 0x111111;
      hat = true;
    } else if (profile === 'hostile') {
      top = rng.pick([0x222226, 0x3a3a40, 0x4b2a2a, 0x283040]);
      hat = rng.chance(0.5);
    } else if (profile === 'journalist') {
      vest = true;
      top = 0x2a5ea8;
    } else if (profile === 'determined') {
      if (rng.chance(0.25)) {
        vest = true;
        top = 0xd23b2e;
      }
    } else if (profile === 'supporter') {
      top = tag === 'counter' ? rng.pick([0xd9622b, 0x1d1d1d]) : rng.pick([0x1e5bc6, 0xf2f2f2]);
      hat = rng.chance(0.3);
    }
    if (tag === 'counter' && profile !== 'supporter') top = rng.pick([0xd9622b, 0x1d1d1d, 0x7a1f1f]);
    const c: Civilian = {
      kind: 'civ', id: sim.nextId++, name: `${female ? rng.pick(FIRST_NAMES_F) : rng.pick(FIRST_NAMES_M)} ${rng.pick(LAST_NAMES)}`, age, profile,
      traits: { aggression: rng.range(t.ag[0], t.ag[1]), fearfulness: rng.range(t.fe[0], t.fe[1]), conformity: rng.range(t.co[0], t.co[1]), commitment: rng.range(t.cm[0], t.cm[1]) },
      x, z, vx: 0, vz: 0, heading: rng.range(-Math.PI, Math.PI), speed: rng.range(1.15, 1.45) * (age > 68 ? 0.7 : 1),
      anger: 0, fear: 0, health: 100, serious: false, treated: false, state: 'idle', stateTime: 0, goal: null, path: [], pathIdx: 0, pathPending: false,
      stuck: 0, marchOffset: { along: 0, lateral: 0 }, rallyOffset: { x: 0, z: 0 }, offence: 0, cooldown: rng.range(2, 8), targetShop: -1, escortedBy: -1,
      groupTag: tag,
      look: {
        skin: rng.pick(skins), top, bottom, hair: age > 60 ? rng.pick([0x9a9a9a, 0xcfcfcf, 0xe6e6e6]) : rng.pick(hairs),
        sign: (profile === 'peaceful' || profile === 'determined') && rng.chance(0.28), child: false, hat, camera: profile === 'journalist', vest,
      },
      animPhase: rng.range(0, 6), anim: 'idle', inZoneTime: 0, lastHitBy: -1, resistChecked: false,
    };
    const [a0, a1] = sim.mission.crowd.baseAnger;
    c.anger = profile === 'passerby' || profile === 'journalist' ? 0 : Math.min(1, rng.range(a0, a1) * (0.5 + c.traits.aggression));
    if (profile === 'agitator') c.anger = Math.max(c.anger, 0.35);
    c.rallyOffset = this.discOffset(sim.mission.crowd.rallyRadius);
    for (let i = 0; i < 12 && this.inProtected({ x: this.rally.x + c.rallyOffset.x, z: this.rally.z + c.rallyOffset.z }, 3); i++) {
      c.rallyOffset = this.discOffset(sim.mission.crowd.rallyRadius);
    }
    sim.addCiv(c);
    return c;
  }

  private discOffset(r: number): Vec2 {
    const rng = this.sim.rng;
    const a = rng.range(0, Math.PI * 2);
    const d = Math.sqrt(rng.next()) * r;
    return { x: Math.cos(a) * d, z: Math.sin(a) * d };
  }

  /** point dans (ou à moins de `margin` m d’)une zone protégée de la mission ? */
  inProtected(p: Vec2, margin = 0): boolean {
    for (const id of this.protectedZones) {
      const r = this.sim.map.zones.find((z) => z.id === id)?.rect;
      if (r && p.x > r.minX - margin && p.x < r.maxX + margin && p.z > r.minZ - margin && p.z < r.maxZ + margin) return true;
    }
    return false;
  }

  private placeNear(c: Civilian, p: Vec2, r: number) {
    for (let i = 0; i < 30; i++) {
      const o = this.discOffset(r);
      if (this.sim.nav.isWalkable(p.x + o.x, p.z + o.z) && !this.inProtected({ x: p.x + o.x, z: p.z + o.z }, 3)) {
        c.x = p.x + o.x;
        c.z = p.z + o.z;
        c.rallyOffset = o;
        return;
      }
    }
    c.x = p.x;
    c.z = p.z;
  }

  randomPointInRect(r: { minX: number; minZ: number; maxX: number; maxZ: number }): Vec2 {
    const rng = this.sim.rng;
    for (let i = 0; i < 30; i++) {
      const x = rng.range(r.minX, r.maxX);
      const z = rng.range(r.minZ, r.maxZ);
      if (this.sim.nav.isWalkable(x, z) && !this.inProtected({ x, z }, 2)) return { x, z };
    }
    return { x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 };
  }

  randomSidewalkPoint(): Vec2 {
    const sim = this.sim;
    const rng = sim.rng;
    for (let i = 0; i < 30; i++) {
      const road = rng.pick(sim.map.roads);
      const side = rng.chance(0.5) ? -1 : 1;
      let x: number;
      let z: number;
      if (road.horizontal) {
        x = rng.range(-sim.map.half + 4, sim.map.half - 4);
        z = (road.rect.minZ + road.rect.maxZ) / 2 + side * (road.width / 2 + 2);
      } else {
        z = rng.range(-sim.map.half + 4, sim.map.half - 4);
        x = (road.rect.minX + road.rect.maxX) / 2 + side * (road.width / 2 + 2);
      }
      if (sim.nav.isWalkable(x, z)) return { x, z };
    }
    return { x: 0, z: 40 };
  }

  // ───────────────────────────────────── Cortège
  private buildMarchPath(route: Vec2[]) {
    const pts: Vec2[] = [route[0]];
    for (let i = 1; i < route.length; i++) {
      const seg = this.sim.nav.findPath(route[i - 1], route[i]) ?? [route[i]];
      pts.push(...seg);
    }
    this.marchPath = pts;
    this.marchCum = [0];
    for (let i = 1; i < pts.length; i++) this.marchCum.push(this.marchCum[i - 1] + dist(pts[i - 1], pts[i]));
    this.marchLen = this.marchCum[this.marchCum.length - 1];
  }

  private pointAt(s: number): { p: Vec2; nx: number; nz: number } {
    const pts = this.marchPath;
    s = Math.max(0, Math.min(this.marchLen, s));
    let i = 1;
    while (i < pts.length - 1 && this.marchCum[i] < s) i++;
    const a = pts[i - 1];
    const b = pts[i];
    const segLen = this.marchCum[i] - this.marchCum[i - 1] || 1;
    const t = (s - this.marchCum[i - 1]) / segLen;
    const dx = (b.x - a.x) / segLen;
    const dz = (b.z - a.z) / segLen;
    return { p: { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, nx: -dz, nz: dx };
  }

  marchTarget(c: Civilian): Vec2 {
    if (!this.marchPath.length) return this.rally;
    const s = this.marchProgress - c.marchOffset.along;
    const { p, nx, nz } = this.pointAt(s);
    const x = p.x + nx * c.marchOffset.lateral;
    const z = p.z + nz * c.marchOffset.lateral;
    if (this.sim.nav.isWalkable(x, z)) return { x, z };
    return p;
  }

  counterTarget(c: Civilian): Vec2 {
    const dx = this.counterFrom.x - this.rally.x;
    const dz = this.counterFrom.z - this.rally.z;
    const d = Math.hypot(dx, dz) || 1;
    const base = { x: this.rally.x + (dx / d) * 30, z: this.rally.z + (dz / d) * 30 };
    return { x: base.x + c.rallyOffset.x * 0.3, z: base.z + c.rallyOffset.z * 0.3 };
  }

  exitFor(c: Vec2, evac: boolean): Vec2 {
    const exits = this.sim.map.exits;
    let best = exits[0];
    let bd = Infinity;
    const evZone = this.objectives.find((o) => o.def.type === 'evacuateZone')?.def.zone;
    const zr = evZone ? this.sim.map.zones.find((z) => z.id === evZone)?.rect : undefined;
    const zc = zr ? { x: (zr.minX + zr.maxX) / 2, z: (zr.minZ + zr.maxZ) / 2 } : null;
    for (const e of exits) {
      let d = dist(e, c);
      if (evac && zc) {
        const dot = (e.x - zc.x) * (c.x - zc.x) + (e.z - zc.z) * (c.z - zc.z);
        if (dot < 0) d *= 2.5;
      }
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  hotspot(): Vec2 | null {
    const sim = this.sim;
    for (let i = sim.log.length - 1; i >= 0; i--) {
      const e = sim.log[i];
      if (sim.time - e.t > 30) break;
      if (e.pos && (e.level === 'alert' || e.level === 'warn')) return e.pos;
    }
    let best: Vec2 | null = null;
    let bd = Infinity;
    for (const u of sim.units) {
      if (u.kind === 'command') continue;
      const d = dist(u.anchor, this.rally);
      if (d < bd) {
        bd = d;
        best = u.anchor;
      }
    }
    return bd < 60 ? best : null;
  }

  // ───────────────────────────────────── Planification
  schedule(at: number, fn: () => void) {
    this.scheduled.push({ at, fn });
  }

  requestMedevac(c: Civilian) {
    this.treatedAt.set(c.id, this.sim.time);
  }

  costSoFar(): number {
    const sim = this.sim;
    const hours = (sim.time * sim.mission.timeScale) / 60;
    let fuel = 0;
    for (const v of sim.vehicles) {
      const rec = sim.profile.fleet.find((f) => f.id === v.fleetId);
      if (rec) fuel += Math.max(0, rec.fuel - v.fuel) * 1.9;
    }
    return Math.round(this.fixedCost + this.hourlyCost * hours + this.extraCost + fuel);
  }

  efficiency(): number {
    let w = 0;
    let ok = 0;
    for (const o of this.objectives) {
      const k = o.def.primary ? 2 : 1;
      w += k;
      if (o.status !== 'failed') ok += k;
    }
    return w ? (ok / w) * 100 : 100;
  }

  // ───────────────────────────────────── Mise à jour
  update(dt: number) {
    const sim = this.sim;
    const m = sim.mission;
    // phase
    let ph = m.phases[0];
    for (const p of m.phases) if (sim.time >= p.at) ph = p;
    if (ph !== this.phase) {
      this.phase = ph;
      sim.addLog('info', `Phase : ${ph.label}.`);
      sim.bus.emit('phase', { label: ph.label });
      if (ph.kind === 'disperse') sim.addLog('radio', 'PC à toutes les unités : fin de la manifestation, facilitez la dispersion.');
    }
    // cortège
    if (this.spawnKind === 'march' && ph.kind === 'march' && !this.marchArrived) {
      let sum = 0;
      let n = 0;
      for (const c of sim.civs) {
        if (c.state !== 'march' || c.marchOffset.along > 6) continue;
        sum += dist(c, this.marchTarget(c));
        if (++n > 16) break;
      }
      const blocked = n > 0 && sum / n > 4.5;
      this.marchProgress += (blocked ? 0.08 : 0.95) * dt;
      if (blocked && sim.tick % 400 === 0) sim.addLog('warn', 'La tête de cortège est bloquée : la foule s’impatiente.');
      if (this.marchProgress >= this.marchLen) {
        this.marchArrived = true;
        sim.addLog('good', 'La tête du cortège est arrivée sur la place.');
        sim.alert('Le cortège est arrivé à destination.', 'good');
      }
    }
    // apparitions différées
    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      const s = this.pendingSpawns[i];
      if (s.at > sim.time) continue;
      this.pendingSpawns.splice(i, 1);
      const c = this.makeCiv(s.profile, s.from.x + sim.rng.range(-2, 2), s.from.z + sim.rng.range(-2, 2), s.tag);
      const p = sim.nav.nearestWalkable(c.x, c.z);
      if (p) {
        c.x = p.x;
        c.z = p.z;
      }
      c.state = 'rally';
    }
    // tâches planifiées
    for (let i = this.scheduled.length - 1; i >= 0; i--) {
      if (this.scheduled[i].at <= sim.time) {
        const fn = this.scheduled[i].fn;
        this.scheduled.splice(i, 1);
        fn();
      }
    }
    // évacuations sanitaires
    this.updateMedevac();
    // contact entre groupes adverses
    if (sim.tick % 10 === 0) this.updateGroupContact(dt * 10);
    // événements aléatoires
    if (sim.time >= this.nextEventAt && !sim.ended) {
      this.nextEventAt = sim.time + sim.rng.range(m.eventInterval[0], m.eventInterval[1]);
      this.randomEvent();
    }
    this.updateEvents();
    // objectifs
    if (sim.time - this.lastObjEval >= 1) {
      this.lastObjEval = sim.time;
      this.evaluateObjectives(false);
    }
    if (sim.time >= m.durationSec && !sim.ended) {
      this.evaluateObjectives(true);
      const failed = this.objectives.filter((o) => o.def.primary && o.status !== 'success');
      sim.finish(failed.length === 0, failed.length === 0 ? 'Opération terminée : objectifs principaux atteints.' : `Objectif principal non atteint : ${failed[0].def.label}.`);
    }
    // fin anticipée : la foule est entièrement dispersée
    if (!sim.ended && ph.kind === 'disperse' && sim.tick % 40 === 0) {
      const remaining = sim.civs.filter((c) => c.state !== 'gone' && c.state !== 'detained' && c.groupTag !== 'ambient' && c.profile !== 'journalist').length;
      if (remaining === 0) {
        this.evaluateObjectives(true);
        const failed = this.objectives.filter((o) => o.def.primary && o.status !== 'success');
        sim.finish(failed.length === 0, failed.length === 0 ? 'Dispersion terminée dans le calme. Opération réussie.' : `Objectif principal non atteint : ${failed[0].def.label}.`);
      }
    }
  }

  private updateMedevac() {
    const sim = this.sim;
    const medic = sim.vehicles.find((v) => v.type === 'medic');
    for (const [id, at] of this.treatedAt) {
      const c = sim.civ(id);
      if (!c || c.state !== 'injured') {
        this.treatedAt.delete(id);
        continue;
      }
      if (medic) {
        if (medic.task === 'none' && !medic.playerDriven && medic.path.length === 0) {
          medic.task = 'evacuate';
          medic.taskTarget = id;
          medic.target = { x: c.x, z: c.z };
          medic.path = sim.navVeh.findPath(medic, c) ?? [];
          medic.pathIdx = 0;
          medic.siren = true;
          sim.bus.emit('siren', { vehicleId: medic.id, on: true });
          sim.addLog('radio', `${medic.name} engagé pour évacuer ${c.name}.`);
          if (!medic.path.length) medic.task = 'none';
        }
        // si le VSAV ne peut pas approcher, brancardage après un délai
        if (sim.time - at > 45) {
          c.state = 'gone';
          medic.patients++;
          sim.addLog('good', `${c.name} brancardé(e) jusqu’au ${medic.name}.`);
        }
      } else if (sim.time - at > 25) {
        c.state = 'gone';
        this.extraCost += 800;
        sim.addLog('info', `${c.name} pris(e) en charge par les secours extérieurs (−800 €).`);
      }
    }
    if (medic && medic.task === 'none' && medic.siren && medic.path.length === 0 && this.treatedAt.size === 0) {
      medic.siren = false;
      sim.bus.emit('siren', { vehicleId: medic.id, on: false });
    }
  }

  private updateGroupContact(dt: number) {
    const sim = this.sim;
    const counters = sim.civs.filter((c) => c.groupTag === 'counter' && c.state !== 'gone' && c.state !== 'detained' && c.state !== 'injured');
    if (!counters.length) return;
    let contact = false;
    const tmp: Civilian[] = [];
    for (const c of counters) {
      for (const o of sim.civHash.query(c.x, c.z, 3.5, tmp)) {
        if (o.groupTag === 'main' && o.state !== 'injured' && o.state !== 'detained') {
          contact = true;
          if (sim.rng.chance(0.04 * dt) && (c.anger > 0.6 || o.anger > 0.6)) {
            const victim = sim.rng.chance(0.5) ? o : c;
            sim.injureCiv(victim, sim.rng.range(15, 40), 'rixe entre groupes');
            (victim === o ? c : o).offence = Math.min(1, (victim === o ? c : o).offence + 0.5);
          }
          break;
        }
      }
    }
    if (contact) {
      sim.stats.groupContact += dt;
      sim.heat(dt * 1.5);
      if (sim.tick % 200 === 0) sim.alert('Affrontements entre groupes rivaux !', 'alert', counters[0]);
    }
  }

  // ───────────────────────────────────── Objectifs
  evaluateObjectives(final: boolean) {
    const sim = this.sim;
    const s = sim.stats;
    for (const o of this.objectives) {
      if (o.status === 'failed') continue;
      const d = o.def;
      const v = d.value ?? 0;
      let status: ObjectiveState['status'] = 'pending';
      let detail = '';
      switch (d.type) {
        case 'protectZone': {
          const n = s.intrusions[d.zone!] ?? 0;
          detail = `${n} intrusion(s) / max ${v}`;
          status = n > v ? 'failed' : final ? 'success' : 'pending';
          break;
        }
        case 'tensionNeverAbove':
          detail = `pic ${Math.round(s.peakTension)} / ${v}`;
          status = s.peakTension > v ? 'failed' : final ? 'success' : 'pending';
          break;
        case 'avgTensionBelow': {
          const avg = s.tensionSamples ? s.tensionSum / s.tensionSamples : 0;
          detail = `moyenne ${Math.round(avg)} / ${v}`;
          status = final ? (avg < v ? 'success' : 'failed') : 'pending';
          break;
        }
        case 'maxCivInjuries':
          detail = `${s.civSerious} grave(s) / max ${v}`;
          status = s.civSerious > v ? 'failed' : final ? 'success' : 'pending';
          break;
        case 'maxOfficerInjuries':
          detail = `${s.officersDown} / max ${v}`;
          status = s.officersDown > v ? 'failed' : final ? 'success' : 'pending';
          break;
        case 'arrestOffenders':
          detail = `${s.arrestsJustified} / ${v}`;
          status = s.arrestsJustified >= v ? 'success' : final ? 'failed' : 'pending';
          break;
        case 'procedureAbove':
          detail = `${Math.round(sim.metrics.procedure)} / ${v}`;
          status = final ? (sim.metrics.procedure >= v ? 'success' : 'failed') : 'pending';
          break;
        case 'withinBudget':
          detail = `${Math.round(sim.metrics.cost)} / ${sim.mission.budget} €`;
          status = sim.metrics.cost > sim.mission.budget ? 'failed' : final ? 'success' : 'pending';
          break;
        case 'marchArrives':
          detail = this.marchArrived ? 'arrivé' : `${Math.round(Math.min(100, (this.marchProgress / Math.max(1, this.marchLen)) * 100))} %`;
          status = this.marchArrived ? 'success' : final ? 'failed' : 'pending';
          break;
        case 'maxShopDamage': {
          const pct = sim.shopDamagePct();
          detail = `${Math.round(pct)} % / ${v} %`;
          status = pct >= v ? 'failed' : final ? 'success' : 'pending';
          break;
        }
        case 'evacuateZone': {
          const z = sim.map.zones.find((zz) => zz.id === d.zone)!;
          const n = sim.civs.filter((c) => c.state !== 'gone' && c.state !== 'detained' && pointInRect(c, z.rect)).length;
          detail = `${n} personne(s) restante(s)`;
          status = n <= v ? 'success' : final ? 'failed' : 'pending';
          if (status === 'success' && !final && o.status !== 'success') {
            sim.alert('Périmètre évacué !', 'good');
          }
          break;
        }
        case 'trustAbove':
          detail = `${Math.round(sim.metrics.publicTrust)} / ${v}`;
          status = final ? (sim.metrics.publicTrust >= v ? 'success' : 'failed') : 'pending';
          break;
        case 'noForce':
          detail = s.forceUses === 0 ? 'respecté' : `${s.forceUses} usage(s)`;
          status = s.forceUses > 0 ? 'failed' : final ? 'success' : 'pending';
          break;
        case 'noWrongArrests':
          detail = s.arrestsWrong === 0 ? 'respecté' : `${s.arrestsWrong} injustifiée(s)`;
          status = s.arrestsWrong > 0 ? 'failed' : final ? 'success' : 'pending';
          break;
        case 'protectJournalists':
          detail = s.journalistsInjured === 0 ? 'respecté' : `${s.journalistsInjured} blessé(s)`;
          status = s.journalistsInjured > 0 ? 'failed' : final ? 'success' : 'pending';
          break;
        case 'separateGroups':
          detail = `contact ${Math.round(s.groupContact)} s / ${v} s`;
          status = s.groupContact > v ? 'failed' : final ? 'success' : 'pending';
          break;
      }
      if (o.status === 'success' && !final && (d.type === 'arrestOffenders' || d.type === 'marchArrives' || d.type === 'evacuateZone')) {
        o.detail = detail;
        // objectif « atteint » reste acquis (sauf évacuation qui peut se dégrader)
        if (d.type !== 'evacuateZone') continue;
      }
      if (status === 'failed') {
        sim.alert(`Objectif ${d.primary ? 'PRINCIPAL ' : ''}échoué : ${d.label}`, 'alert');
        if (d.primary && !final) {
          o.status = 'failed';
          o.detail = detail;
          sim.finish(false, `Objectif principal échoué : ${d.label}.`);
          return;
        }
      }
      if (status === 'success' && o.status !== 'success' && !final) sim.addLog('good', `Objectif atteint : ${d.label}.`);
      o.status = status;
      o.detail = detail;
    }
    if (this.spawnKind === 'scattered' && !final && this.objectives.every((o) => !o.def.primary || o.status === 'success') && sim.time > 20) {
      const evac = this.objectives.find((o) => o.def.type === 'evacuateZone');
      if (evac?.status === 'success') {
        this.evaluateObjectives(true);
        sim.finish(this.objectives.every((o) => !o.def.primary || o.status === 'success'), 'Périmètre évacué : opération réussie.');
      }
    }
  }

  // ───────────────────────────────────── Événements dynamiques
  private randomEvent() {
    const sim = this.sim;
    const pool = sim.mission.events.filter((k) => {
      const used = this.usedEvents.get(k) ?? 0;
      const repeatable = k === 'malaise' || k === 'incendie' || k === 'infiltration' || k === 'rumeur';
      if (k === 'resultat_match' || k === 'contre_manif') return false;
      if (k === 'pluie' && sim.weather === 'rain') return false;
      if (k === 'incendie' && sim.metrics.tension < 35) return false;
      if (k === 'infiltration' && this.phase.kind === 'disperse') return false;
      return repeatable ? used < 2 : used < 1;
    });
    if (!pool.length) return;
    this.trigger(sim.rng.pick(pool));
  }

  private crowdMember(filter?: (c: Civilian) => boolean): Civilian | undefined {
    const list = this.sim.civs.filter((c) => c.groupTag === 'main' && c.state !== 'gone' && c.state !== 'detained' && c.state !== 'injured' && (!filter || filter(c)));
    return list.length ? this.sim.rng.pick(list) : undefined;
  }

  private newEvent(kind: EventKind, text: string, choices: { label: string; desc: string }[] = [], deadline = 0, pos?: Vec2): ActiveEvent {
    const e: ActiveEvent = { id: this.eventSeq++, kind, title: EVENT_TITLES[kind], text, t: this.sim.time, choices, resolved: choices.length === 0 && deadline === 0, chosen: -1, deadline, pos, data: {} };
    this.events.push(e);
    this.usedEvents.set(kind, (this.usedEvents.get(kind) ?? 0) + 1);
    this.sim.addIncident('event', 1, `${e.title} – ${text}`);
    this.sim.alert(`${e.title} : ${text}`, choices.length ? 'warn' : 'warn', pos);
    if (choices.length) this.sim.bus.emit('decision', { eventId: e.id });
    return e;
  }

  trigger(kind: EventKind) {
    const sim = this.sim;
    const rng = sim.rng;
    switch (kind) {
      case 'infiltration': {
        const from = rng.pick(sim.map.exits.filter((e) => dist(e, this.rally) > 60));
        const n = rng.int(5, 9);
        for (let i = 0; i < n; i++) {
          const c = this.makeCiv(rng.chance(0.7) ? 'agitator' : 'hostile', from.x + rng.range(-2, 2), from.z + rng.range(-2, 2), 'infiltrated');
          const p = sim.nav.nearestWalkable(c.x, c.z);
          if (p) {
            c.x = p.x;
            c.z = p.z;
          }
          c.anger = Math.max(c.anger, 0.5);
          c.state = 'rally';
          c.groupTag = 'main';
        }
        this.newEvent('infiltration', `Un groupe de ${n} individus masqués rejoint la foule depuis ${this.placeName(from)}.`, [], 0, from);
        break;
      }
      case 'malaise': {
        const c = this.crowdMember((cc) => cc.profile !== 'agitator');
        if (!c) return;
        c.health = 24;
        c.state = 'injured';
        c.treated = false;
        sim.stats.civInjured++;
        this.newEvent('malaise', `${c.name} (${c.age} ans) fait un malaise. Prise en charge requise rapidement (ordre « Secourir »).`, [], 0, c);
        break;
      }
      case 'rumeur':
        this.newEvent('rumeur', 'Une fausse information accuse la police d’avoir blessé un manifestant. La colère monte.', [
          { label: 'Démentir publiquement', desc: 'Communiqué + réseaux sociaux (−500 €). Apaise la foule, confiance +.' },
          { label: 'Ignorer', desc: 'Aucun coût. La rumeur se propage.' },
        ], sim.time + 30);
        break;
      case 'contre_manif': {
        const spec = sim.mission.crowd.counter;
        const n = spec ? spec.size : rng.int(15, 25);
        const comp = spec?.composition ?? { hostile: 60, agitator: 40 };
        const profs = Object.keys(comp) as CivProfile[];
        const ws = profs.map((p) => comp[p]!);
        for (let i = 0; i < n; i++) {
          this.pendingSpawns.push({ at: sim.time + i * 0.6, profile: rng.weighted(profs, ws), from: this.counterFrom, tag: 'counter' });
        }
        this.newEvent('contre_manif', `Un groupe adverse d’environ ${n} personnes arrive par ${this.placeName(this.counterFrom)}. Empêchez le contact entre les groupes.`, [], 0, this.counterFrom);
        break;
      }
      case 'journaliste': {
        const j = sim.civs.find((c) => c.profile === 'journalist' && c.state !== 'gone' && c.state !== 'injured');
        if (!j) return;
        const e = this.newEvent('journaliste', `${j.name}, journaliste, est pris(e) à partie par des individus hostiles. Envoyez une unité (moins de 8 m) sous 40 s.`, [], sim.time + 40, j);
        e.data.journalist = j.id;
        e.resolved = false;
        const aggressors = sim.civs.filter((c) => (c.profile === 'hostile' || c.profile === 'agitator') && c.state !== 'gone' && c.state !== 'detained').slice(0, 3);
        for (const a of aggressors) {
          a.goal = { x: j.x, z: j.z };
          a.state = 'confront';
          a.anger = Math.min(1, a.anger + 0.2);
        }
        break;
      }
      case 'incendie': {
        const bins = sim.map.props.filter((p) => p.kind === 'bin');
        const near = bins.filter((b) => dist(b, this.rally) < 70);
        const b = near.length ? rng.pick(near) : rng.pick(bins);
        const f = { id: sim.nextId++, x: b.x, z: b.z, intensity: 0.4, shopId: -1, extinguishing: 0 };
        const shop = sim.map.shops.find((s) => dist(s.front, b) < 10);
        if (shop) f.shopId = shop.id;
        sim.fires.push(f);
        sim.stats.fires++;
        sim.bus.emit('fire', f);
        const e = this.newEvent('incendie', `Feu de poubelle ${shop ? `devant ${shop.name}` : 'sur la voie publique'}. Risque de propagation.`, [
          { label: 'Appeler les pompiers', desc: 'Intervention en 20 s (−1 500 €).' },
          { label: 'Traiter avec les agents', desc: 'Au moins un agent doit rester 8 s près du feu.' },
        ], sim.time + 25, f);
        e.data.fire = f.id;
        break;
      }
      case 'pluie':
        sim.weather = 'rain';
        sim.bus.emit('weather', { weather: 'rain' });
        for (const c of sim.civs) {
          if (c.groupTag === 'ambient' || c.state === 'gone' || c.state === 'detained' || c.state === 'injured') continue;
          c.anger = Math.max(0, c.anger - 0.05);
          if (c.traits.commitment < 0.4 && rng.chance(0.5)) {
            c.state = 'disperse';
            c.path = [];
          }
        }
        this.newEvent('pluie', 'Une averse s’abat sur la ville : une partie de la foule se disperse.');
        break;
      case 'appel_calme':
        this.newEvent('appel_calme', 'Les organisateurs souhaitent prendre la parole pour appeler au calme.', [
          { label: 'Faciliter la prise de parole', desc: 'Laisser la sono s’installer : apaisement, confiance +.' },
          { label: 'Refuser', desc: 'Aucun effet sur la foule, confiance −.' },
        ], sim.time + 30);
        break;
      case 'enfant_perdu': {
        const ref = this.crowdMember() ?? { x: this.rally.x, z: this.rally.z };
        const c = this.makeCiv('worried', ref.x + 3, ref.z + 3, 'ambient');
        c.look.child = true;
        c.name = `${rng.pick(FIRST_NAMES_M.concat(FIRST_NAMES_F))} (7 ans)`;
        c.speed = 0.9;
        c.state = 'wander';
        c.traits.commitment = 1;
        c.profile = 'passerby';
        const e = this.newEvent('enfant_perdu', 'Un enfant a perdu ses parents dans la foule. Un agent doit le rejoindre (moins de 3 m) et le confier au PC.', [], sim.time + 120, c);
        e.data.child = c.id;
        e.resolved = false;
        break;
      }
      case 'panne_radio': {
        const units = sim.units.filter((u) => u.kind !== 'command');
        if (!units.length) return;
        const u = rng.pick(units);
        u.radioDelayUntil = sim.time + 50;
        this.newEvent('panne_radio', `Les transmissions avec ${u.name} sont dégradées pendant 50 s : ordres retardés.`);
        break;
      }
      case 'renforts':
        this.newEvent('renforts', 'L’état-major propose l’envoi d’une section de renfort.', [
          { label: 'Accepter', desc: '+1 section (8 agents) au PC. Coût : 6 000 €.' },
          { label: 'Refuser', desc: 'Aucun coût.' },
        ], sim.time + 35);
        break;
      case 'ordre_prefet':
        this.newEvent('ordre_prefet', 'Le préfet demande que la place soit libérée à la fin de l’opération.');
        this.objectives.push({ def: { id: 'dyn1', label: 'Place libérée à la fin (≤ 10 pers.)', primary: false, type: 'evacuateZone', zone: 'plaza', value: 10 }, status: 'pending', detail: '' });
        break;
      case 'interview':
        this.newEvent('interview', 'Une chaîne d’information demande une courte interview du commandant d’opération.', [
          { label: 'Accepter', desc: 'Expliquer le dispositif : confiance +, médias +.' },
          { label: 'Refuser', desc: 'Concentré sur l’opération : léger impact négatif.' },
        ], sim.time + 30);
        break;
      case 'coup_chaleur': {
        const cands = sim.officers.filter((o) => !o.isCommander && o.state !== 'incapacitated' && o.state !== 'embarked');
        if (!cands.length) return;
        cands.sort((a, b) => b.fatigue - a.fatigue);
        const o = cands[0];
        o.health = 7;
        this.newEvent('coup_chaleur', `L’agent ${o.name} (${sim.unit(o.unitId)?.callsign}) fait un malaise (fatigue ${Math.round(o.fatigue)} %). Ordre « Secourir » recommandé.`, [], 0, o);
        break;
      }
      case 'resultat_match': {
        const win = rng.chance(0.55);
        for (const c of sim.civs) {
          if (c.profile !== 'supporter' && c.profile !== 'hostile') continue;
          if (c.groupTag === 'counter') c.anger = Math.min(1, c.anger + (win ? 0.3 : -0.1));
          else c.anger = Math.max(0, Math.min(1, c.anger + (win ? -0.15 : 0.3)));
        }
        if (!win) sim.heat(14);
        this.newEvent('resultat_match', win ? 'Victoire de l’équipe locale ! Liesse sur la place, mais les supporters adverses sont furieux.' : 'Défaite de l’équipe locale : la frustration gagne la fan zone.');
        break;
      }
    }
  }

  resolveChoice(eventId: number, choice: number) {
    const sim = this.sim;
    const e = this.events.find((ev) => ev.id === eventId);
    if (!e || e.resolved || !e.choices.length) return;
    e.resolved = true;
    e.chosen = choice;
    switch (e.kind) {
      case 'rumeur':
        if (choice === 0) {
          this.extraCost += 500;
          for (const c of sim.civs) c.anger = Math.max(0, c.anger - 0.08);
          sim.adjust('publicTrust', 3);
          sim.addLog('good', 'Démenti publié : la rumeur perd en intensité.');
        } else this.applyRumor();
        break;
      case 'appel_calme':
        if (choice === 0) {
          for (const c of sim.civs) if (c.profile === 'peaceful' || c.profile === 'determined' || c.profile === 'supporter') c.anger = Math.max(0, c.anger - 0.2);
          sim.adjust('publicTrust', 4);
          sim.addIncident('good', 1, 'Prise de parole des organisateurs facilitée : appel au calme.');
          sim.addLog('good', 'Les organisateurs appellent au calme : la foule s’apaise.');
        } else {
          sim.adjust('publicTrust', -3);
        }
        break;
      case 'incendie':
        if (choice === 0) {
          this.extraCost += 1500;
          sim.addLog('radio', 'Pompiers engagés, arrivée dans 20 s.');
          this.schedule(sim.time + 20, () => {
            const f = sim.fires.find((ff) => ff.id === e.data.fire);
            if (f) f.extinguishing = 99;
            sim.addLog('good', 'Les pompiers éteignent le feu.');
          });
        } else sim.addLog('info', 'Envoyez un agent près du feu pour l’éteindre.');
        break;
      case 'renforts':
        if (choice === 0) {
          this.extraCost += 6000;
          this.spawnReinforcements();
        }
        break;
      case 'interview':
        if (choice === 0) {
          sim.adjust('publicTrust', 5);
          sim.stats.witnessedPositive += 2;
          sim.addLog('good', 'Interview accordée : le dispositif est expliqué au public.');
        } else sim.adjust('publicTrust', -2);
        break;
    }
  }

  private applyRumor() {
    const sim = this.sim;
    for (const c of sim.civs) c.anger = Math.min(1, c.anger + 0.15 * c.traits.conformity);
    sim.heat(12);
    sim.adjust('publicTrust', -3);
    sim.addLog('warn', 'La rumeur se propage : la colère monte dans la foule.');
  }

  private spawnReinforcements() {
    const sim = this.sim;
    const unit = sim.makeUnit('renfort', 'Section de renfort', 'ROMÉO', 'section', '#14b8a6');
    unit.anchor = { x: 0, z: 66 };
    unit.target = { ...unit.anchor };
    unit.facing = Math.PI;
    for (let i = 0; i < 8; i++) {
      const p = makeRecruit(sim.rng, 9000 + i, 'alpha', 'section', i === 0);
      sim.makeOfficer({ personnelId: 'TMP', name: p.name, matricule: p.matricule, grade: p.grade, specialty: p.specialty, experience: p.experience, discipline: p.discipline, equipment: ['casque', 'bouclier', 'protections'], history: ['Section de renfort départementale.'] }, unit, i === 0);
    }
    unit.leaderId = unit.memberIds[0];
    sim.cop(unit.leaderId)!.isLeader = true;
    sim.units.push(unit);
    for (const id of unit.memberIds) {
      const o = sim.cop(id)!;
      o.x = unit.anchor.x + sim.rng.range(-4, 4);
      o.z = unit.anchor.z + sim.rng.range(-2, 2);
    }
    sim.addLog('radio', 'Section de renfort ROMÉO arrivée au point de regroupement, à vos ordres.');
  }

  private updateEvents() {
    const sim = this.sim;
    for (const e of this.events) {
      if (e.resolved) continue;
      switch (e.kind) {
        case 'journaliste': {
          const j = sim.civ(e.data.journalist);
          if (!j || j.state === 'gone') {
            e.resolved = true;
            break;
          }
          const protectedBy = sim.copHash.query(j.x, j.z, 8, []).length > 0;
          if (protectedBy) {
            e.resolved = true;
            sim.adjust('publicTrust', 5);
            sim.stats.witnessedPositive += 2;
            sim.addIncident('good', 1, `Protection du journaliste ${j.name}.`, j);
            sim.alert(`${j.name} mis(e) en sécurité. La presse salue l’intervention.`, 'good', j);
          } else if (sim.time > e.deadline) {
            e.resolved = true;
            sim.injureCiv(j, 75, 'agression');
            sim.stats.witnessedNegative += 3;
          }
          break;
        }
        case 'enfant_perdu': {
          const c = sim.civ(e.data.child);
          if (!c || c.state === 'gone') {
            e.resolved = true;
            break;
          }
          if (sim.copHash.query(c.x, c.z, 3, []).length > 0) {
            e.resolved = true;
            const st = sim.map.zones.find((z) => z.id === 'staging')!.rect;
            c.state = 'disperse';
            c.goal = { x: (st.minX + st.maxX) / 2, z: st.minZ + 4 };
            c.path = sim.nav.findPath(c, c.goal) ?? [c.goal];
            c.pathIdx = 0;
            sim.adjust('publicTrust', 4);
            sim.addIncident('good', 1, 'Enfant égaré retrouvé et confié au PC.', c);
            sim.alert('Enfant retrouvé : ses parents sont prévenus.', 'good', c);
          } else if (sim.time > e.deadline) {
            e.resolved = true;
            sim.adjust('publicTrust', -2);
            sim.addLog('info', 'L’enfant a finalement été retrouvé par des passants.');
            c.state = 'disperse';
          }
          break;
        }
        default:
          if (e.choices.length && sim.time > e.deadline) {
            // pas de décision : choix par défaut (le plus passif)
            const def = e.choices.length - 1;
            sim.addLog('warn', `Sans décision du commandement : « ${e.choices[def].label} ».`);
            this.resolveChoice(e.id, def);
          }
      }
    }
  }

  placeName(p: Vec2): string {
    const sim = this.sim;
    let best = sim.map.roads[0];
    let bd = Infinity;
    for (const r of sim.map.roads) {
      const cx = Math.max(r.rect.minX, Math.min(r.rect.maxX, p.x));
      const cz = Math.max(r.rect.minZ, Math.min(r.rect.maxZ, p.z));
      const d = Math.hypot(cx - p.x, cz - p.z);
      if (d < bd) {
        bd = d;
        best = r;
      }
    }
    for (const z of sim.map.zones) if (pointInRect(p, z.rect)) return z.name;
    return best.name;
  }

  get pendingDecisions(): ActiveEvent[] {
    return this.events.filter((e) => !e.resolved && e.choices.length > 0);
  }
}
