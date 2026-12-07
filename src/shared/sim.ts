import { clamp, dist, dirAlong, inRect, pathLength, pointAlong, pushOutOfRect, type Rect, type Vec } from './geom';
import { buildMap, MAP_H, MAP_W, type CityMap } from './map';
import { missionById, type EventKind, type MissionDef, type ObjectiveDef } from './missions';
import { NavGrid } from './nav';
import {
  CIV_KINDS, type CivKind, type Command, type Fx, type GameResult, type ObjectiveView, type PlayerResult, type Snapshot, type SquadAction, type SquadMode,
} from './protocol';
import { Rng } from './rng';

/**
 * Simulation de jeu (autoritaire) : tourne sur le serveur en multijoueur, dans le navigateur en solo.
 * Pas fixe de 1/20 s. Aucune dépendance au rendu.
 */
export const DT = 1 / 20;

export interface SimPlayer {
  id: string;
  name: string;
  color: string;
}

type CivState = 'normal' | 'casse' | 'lance' | 'intrusion' | 'bagarre' | 'interpelle' | 'depart' | 'parti';

interface Civ {
  id: number;
  kind: CivKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  anger: number;
  baseline: number;
  conformity: number;
  speed: number;
  group: number;
  team: number;
  state: CivState;
  ox: number;
  oy: number;
  lat: number;
  rank: number;
  goal: Vec;
  path: Vec[] | null;
  pi: number;
  pathGoal: Vec | null;
  repath: number;
  cooldown: number;
  offence: boolean;
  wet: number;
  flee: number;
  fleeFrom: Vec;
  fighting: number;
  arrestedBy: number;
  intruded: boolean;
  local: number;
  life: number;
  escortedBy: string;
  stuck: number;
}

interface Officer {
  id: number;
  squad: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  stun: number;
  task: 'forme' | 'arrest' | 'escort';
  target: number;
  taskT: number;
}

interface Squad {
  id: number;
  owner: string;
  name: string;
  mode: SquadMode;
  action: SquadAction;
  ax: number;
  ay: number;
  tx: number;
  ty: number;
  path: Vec[] | null;
  pi: number;
  heading: number;
  officers: number[];
  megaOff: number;
}

interface Vehicle {
  id: number;
  owner: string;
  kind: 'fourgon' | 'canon';
  name: string;
  x: number;
  y: number;
  angle: number;
  speed: number;
  path: Vec[] | null;
  pi: number;
  siren: boolean;
  spray: boolean;
  water: number;
  detainees: number;
}

interface PlayerStats {
  score: number;
  arrests: number;
  wrongArrests: number;
  calmSeconds: number;
  badges: Set<string>;
}

const SQUAD_NAMES = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Écho', 'Fox', 'Golf', 'Hôtel', 'India', 'Juliette'];
const HASH = 32;

export class GameSim {
  readonly map: CityMap = buildMap();
  readonly mission: MissionDef;
  readonly rng: Rng;
  readonly players: SimPlayer[];
  private nav: NavGrid;
  private navVeh: NavGrid;
  private solids: Rect[];
  private solidBuckets: number[][];
  private hash: number[][];
  private hashCols = Math.ceil(MAP_W / HASH);
  private hashRows = Math.ceil(MAP_H / HASH);

  tick = 0;
  t = 0;
  civs: Civ[] = [];
  officers: Officer[] = [];
  squads: Squad[] = [];
  vehicles: Vehicle[] = [];
  shopHp: number[];
  tension = 0;
  riot = 0;
  incidents = 0;
  phaseIndex = 0;
  head = 0;
  routeLen = 0;
  marchBlocked = 0;
  rainT = 0;
  rumorT = 0;
  fanfareT = 0;
  nextEvent: number;
  private fx: Fx[] = [];
  private nextId = 1;
  private spawned: boolean[];
  private pathBudget = 0;
  private stats = new Map<string, PlayerStats>();
  private tensionSum = 0;
  private tensionN = 0;
  maxTension = 0;
  arrests = 0;
  wrongArrests = 0;
  injuries = 0;
  officersHit = 0;
  intrusions = 0;
  fightTime = 0;
  private fighting = false;
  ended = false;
  result: GameResult | null = null;
  private failAt = -1;
  private failReason = '';
  private toldBlocked = 0;
  private usedEvents: EventKind[] = [];

  constructor(missionId: string, players: SimPlayer[], seed: number, readonly solo = false) {
    this.mission = missionById(missionId);
    this.rng = new Rng(seed);
    this.players = players.length ? players : [{ id: 'solo', name: 'Joueur', color: '#ffd23f' }];
    for (const p of this.players) this.stats.set(p.id, { score: 0, arrests: 0, wrongArrests: 0, calmSeconds: 0, badges: new Set() });
    this.solids = [...this.map.buildings, ...this.map.obstacles];
    this.nav = new NavGrid(MAP_W, MAP_H, 10, this.solids, 5);
    this.navVeh = new NavGrid(MAP_W, MAP_H, 10, this.solids, 15);
    // seaux spatiaux des bâtiments (cellules de 100 px)
    const bc = Math.ceil(MAP_W / 100), br = Math.ceil(MAP_H / 100);
    this.solidBuckets = Array.from({ length: bc * br }, () => []);
    this.solids.forEach((r, i) => {
      for (let cy = Math.max(0, Math.floor((r.y - 20) / 100)); cy <= Math.min(br - 1, Math.floor((r.y + r.h + 20) / 100)); cy++)
        for (let cx = Math.max(0, Math.floor((r.x - 20) / 100)); cx <= Math.min(bc - 1, Math.floor((r.x + r.w + 20) / 100)); cx++) this.solidBuckets[cy * bc + cx].push(i);
    });
    this.hash = Array.from({ length: this.hashCols * this.hashRows }, () => []);
    this.shopHp = this.map.shops.map(() => 100);
    this.spawned = this.mission.groups.map(() => false);
    if (this.mission.route) this.routeLen = pathLength(this.mission.route);
    this.nextEvent = this.rng.range(20, 32);
    this.spawnPolice();
    this.spawnGroups();
    this.toast(`${this.mission.emoji} ${this.mission.title} : ${this.phase.label}`, 'info');
  }

  get phase() {
    return this.mission.phases[this.phaseIndex];
  }

  // ───────────────────────────────────────────── Création
  private spawnPolice() {
    const n = Math.min(10, Math.max(this.mission.squads, this.players.length));
    const starts = [[470, 270], [1130, 270], [600, 270], [1000, 270], [470, 390], [1130, 390], [560, 330], [1040, 330], [640, 400], [960, 400]];
    for (let i = 0; i < n; i++) {
      const owner = this.players[i % this.players.length].id;
      const [x, y] = starts[i];
      this.addSquad(owner, x, y);
    }
    const vehicleKinds: ('fourgon' | 'canon')[] = [...Array(this.mission.vans).fill('fourgon'), ...Array(this.mission.cannons).fill('canon')];
    vehicleKinds.forEach((kind, i) => {
      // le joueur ayant le moins d'unités reçoit le véhicule
      const owner = [...this.players].sort((a, b) => this.unitCount(a.id) - this.unitCount(b.id))[0].id;
      this.vehicles.push({
        id: this.nextId++, owner, kind, name: kind === 'canon' ? 'Canon à eau' : `Fourgon ${i + 1}`, x: 520 + i * 120, y: 175, angle: 0, speed: 0,
        path: null, pi: 0, siren: false, spray: false, water: 100, detainees: 0,
      });
    });
  }

  private unitCount(pid: string) {
    return this.squads.filter((s) => s.owner === pid).length + this.vehicles.filter((v) => v.owner === pid).length;
  }

  private addSquad(owner: string, x: number, y: number): Squad {
    const sq: Squad = {
      id: this.nextId++, owner, name: SQUAD_NAMES[this.squads.length % SQUAD_NAMES.length], mode: 'ligne', action: 'aucune',
      ax: x, ay: y, tx: x, ty: y, path: null, pi: 0, heading: Math.PI / 2, officers: [], megaOff: 0,
    };
    for (let k = 0; k < 5; k++) {
      const o: Officer = { id: this.nextId++, squad: sq.id, x: x + (k - 2) * 16, y, vx: 0, vy: 0, stun: 0, task: 'forme', target: -1, taskT: 0 };
      this.officers.push(o);
      sq.officers.push(o.id);
    }
    this.squads.push(sq);
    return sq;
  }

  private spawnGroups() {
    this.mission.groups.forEach((g, gi) => {
      if (this.spawned[gi] || this.t < g.at) return;
      this.spawned[gi] = true;
      for (let i = 0; i < g.count; i++) {
        const kind = this.rng.weighted(g.kinds);
        const c = this.makeCiv(kind, g.spawn.x + this.rng.range(-g.spread, g.spread), g.spawn.y + this.rng.range(-g.spread * 0.6, g.spread * 0.6), gi);
        c.rank = i * 1.6 + this.rng.range(0, 10);
      }
      if (this.t > 1) this.toast('📣 Un nouveau groupe de manifestants arrive !', 'info');
    });
  }

  private makeCiv(kind: CivKind, x: number, y: number, group: number): Civ {
    const g = group >= 0 ? this.mission.groups[group] : null;
    const base = this.mission.baseAnger;
    const baseline =
      kind === 'casseur' ? 0.55 : kind === 'agite' ? base + 0.2 : kind === 'supporterA' || kind === 'supporterB' ? base + this.rng.range(0.05, 0.35) : kind === 'pacifique' ? base * 0.6 : 0;
    const r = g ? Math.sqrt(this.rng.next()) * g.rallyRadius : 0;
    const a = this.rng.range(0, Math.PI * 2);
    const p = this.nav.nearestFree(x, y, 15) ?? { x, y };
    const c: Civ = {
      id: this.nextId++, kind, x: p.x, y: p.y, vx: 0, vy: 0, anger: clamp(baseline + this.rng.range(-0.08, 0.08), 0, 1), baseline,
      conformity: this.rng.range(0.4, 1), speed: kind === 'chien' ? 95 : kind === 'pizza' ? 75 : this.rng.range(34, 50), group, team: g?.team ?? -1,
      state: 'normal', ox: Math.cos(a) * r, oy: Math.sin(a) * r, lat: this.rng.range(-26, 26), rank: 0, goal: { x: p.x, y: p.y }, path: null, pi: 0,
      pathGoal: null, repath: this.rng.range(0, 1), cooldown: this.rng.range(2, 6), offence: false, wet: 0, flee: 0, fleeFrom: { x: 0, y: 0 },
      fighting: -1, arrestedBy: -1, intruded: false, local: baseline, life: 0, escortedBy: '', stuck: 0,
    };
    this.civs.push(c);
    return c;
  }

  // ───────────────────────────────────────────── Boucle
  step() {
    if (this.ended) return;
    this.tick++;
    this.t += DT;
    this.pathBudget = 30;
    this.fxFlushGuard();
    this.updatePhase();
    this.spawnGroups();
    this.rebuildHash();
    this.updateMarch();
    for (const sq of this.squads) this.updateSquad(sq);
    for (const o of this.officers) this.updateOfficer(o);
    for (const v of this.vehicles) this.updateVehicle(v);
    for (const c of this.civs) if (c.state !== 'parti') this.updateCiv(c);
    this.separate();
    if (this.fighting) this.fightTime += DT;
    this.fighting = false;
    this.updateTension();
    this.updateEvents();
    if (this.tick % 20 === 0) this.checkObjectives(false);
    if (this.tick % 200 === 0) this.civs = this.civs.filter((c) => c.state !== 'parti');
    this.checkEnd();
  }

  private fxFlushGuard() {
    if (this.fx.length > 400) this.fx.splice(0, this.fx.length - 400);
  }

  private updatePhase() {
    const ph = this.mission.phases;
    while (this.phaseIndex < ph.length - 1 && this.t >= ph[this.phaseIndex + 1].at) {
      this.phaseIndex++;
      this.toast(`⏱️ ${this.phase.label}`, 'info');
      if (this.phase.kind === 'dispersion') for (const c of this.civs) if (c.state === 'normal' && c.anger < 0.6) c.state = 'depart';
    }
  }

  private updateMarch() {
    const route = this.mission.route;
    if (!route) return;
    if (this.phase.kind !== 'cortege') return;
    const nextAt = this.mission.phases[this.phaseIndex + 1]?.at ?? this.mission.duration;
    const speed = this.routeLen / ((nextAt - this.phase.at) * 0.72);
    const hp = pointAlong(route, this.head);
    const dir = dirAlong(route, this.head);
    // un agent posté devant la tête du cortège le bloque
    let blocked = false;
    for (const o of this.officers) {
      const dx = o.x - hp.x, dy = o.y - hp.y;
      if (dx * dx + dy * dy < 50 * 50 && dx * dir.x + dy * dir.y > -10) {
        blocked = true;
        break;
      }
    }
    if (blocked) {
      this.marchBlocked += DT;
      for (const c of this.civs) if (c.group === 0 && c.state === 'normal') c.anger = Math.min(1, c.anger + 0.025 * DT);
      if (this.t - this.toldBlocked > 20) {
        this.toldBlocked = this.t;
        this.toast('🚧 Le cortège est bloqué par vos agents ! Laissez-le passer, la colère monte.', 'alerte');
      }
    } else this.head = Math.min(this.routeLen, this.head + speed * DT);
  }

  get marchProgress() {
    return this.mission.route ? this.head / this.routeLen : -1;
  }

  // ───────────────────────────────────────────── Spatial
  private rebuildHash() {
    for (const b of this.hash) b.length = 0;
    const put = (x: number, y: number, code: number) => {
      const cx = clamp(Math.floor(x / HASH), 0, this.hashCols - 1);
      const cy = clamp(Math.floor(y / HASH), 0, this.hashRows - 1);
      this.hash[cy * this.hashCols + cx].push(code);
    };
    this.civs.forEach((c, i) => {
      if (c.state !== 'parti' && c.state !== 'interpelle') put(c.x, c.y, i);
    });
    this.officers.forEach((o, i) => put(o.x, o.y, -(i + 1)));
  }

  /** Parcourt les entités dans un rayon (code >= 0 : civil, < 0 : agent) */
  private near(x: number, y: number, r: number, fn: (code: number) => void) {
    const x0 = clamp(Math.floor((x - r) / HASH), 0, this.hashCols - 1), x1 = clamp(Math.floor((x + r) / HASH), 0, this.hashCols - 1);
    const y0 = clamp(Math.floor((y - r) / HASH), 0, this.hashRows - 1), y1 = clamp(Math.floor((y + r) / HASH), 0, this.hashRows - 1);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) for (const code of this.hash[cy * this.hashCols + cx]) fn(code);
  }

  private collideWorld(p: { x: number; y: number }, radius: number) {
    p.x = clamp(p.x, radius, MAP_W - radius);
    p.y = clamp(p.y, radius, MAP_H - radius);
    const bc = Math.ceil(MAP_W / 100);
    const b = this.solidBuckets[Math.floor(p.y / 100) * bc + Math.floor(p.x / 100)];
    if (b) for (const i of b) pushOutOfRect(p, this.solids[i], radius);
    for (const v of this.vehicles) {
      const ca = Math.cos(v.angle), sa = Math.sin(v.angle);
      const half = v.kind === 'canon' ? 18 : 14;
      for (let k = -1; k <= 1; k++) {
        const vx = v.x + ca * half * k, vy = v.y + sa * half * k;
        const dx = p.x - vx, dy = p.y - vy;
        const d = Math.hypot(dx, dy);
        const R = radius + 11;
        if (d < R && d > 0.01) {
          p.x = vx + (dx / d) * R;
          p.y = vy + (dy / d) * R;
        }
      }
    }
  }

  private requestPath(from: Vec, to: Vec, nav = this.nav): Vec[] | null {
    if (this.pathBudget <= 0) return null;
    this.pathBudget--;
    return nav.findPath(from, to);
  }

  /** Déplacement le long d'un chemin vers goal ; renvoie la distance restante */
  private moveAgent(a: { x: number; y: number; vx: number; vy: number; path: Vec[] | null; pi: number; pathGoal: Vec | null; repath: number }, goal: Vec, speed: number, reach = 6) {
    a.repath -= DT;
    const dGoal = dist(a.x, a.y, goal.x, goal.y);
    if (dGoal > 24 && (!a.pathGoal || dist(a.pathGoal.x, a.pathGoal.y, goal.x, goal.y) > 40 || (a.repath <= 0 && !a.path))) {
      const p = this.requestPath(a, goal);
      if (p) {
        a.path = p;
        a.pi = 0;
        a.pathGoal = { ...goal };
        a.repath = 3;
      }
    }
    let tx = goal.x, ty = goal.y;
    if (a.path && a.pi < a.path.length) {
      const wp = a.path[a.pi];
      if (dist(a.x, a.y, wp.x, wp.y) < 12 && a.pi < a.path.length - 1) a.pi++;
      const w = a.path[a.pi];
      tx = w.x;
      ty = w.y;
    }
    const dx = tx - a.x, dy = ty - a.y;
    const d = Math.hypot(dx, dy);
    let dvx = 0, dvy = 0;
    if (dGoal > reach && d > 0.01) {
      const s = Math.min(speed, (dGoal / 0.6) + 5);
      dvx = (dx / d) * s;
      dvy = (dy / d) * s;
    }
    const k = Math.min(1, DT * 7);
    a.vx += (dvx - a.vx) * k;
    a.vy += (dvy - a.vy) * k;
    a.x += a.vx * DT;
    a.y += a.vy * DT;
    return dGoal;
  }

  // ───────────────────────────────────────────── Escouades et agents
  private slot(sq: Squad, idx: number): Vec {
    const n = sq.officers.length;
    const hx = Math.cos(sq.heading), hy = Math.sin(sq.heading);
    const px = -hy, py = hx;
    if (sq.mode === 'ligne') {
      const off = (idx - (n - 1) / 2) * 17;
      return { x: sq.ax + px * off, y: sq.ay + py * off };
    }
    const col = idx % 2, row = Math.floor(idx / 2);
    return { x: sq.ax + px * (col - 0.5) * 15 - hx * row * 15, y: sq.ay + py * (col - 0.5) * 15 - hy * row * 15 };
  }

  private updateSquad(sq: Squad) {
    if (sq.megaOff > 0) sq.megaOff -= DT;
    const offs = sq.officers.map((id) => this.officers.find((o) => o.id === id)!).filter(Boolean);
    // attendre les retardataires
    let lag = 0;
    offs.forEach((o, i) => {
      if (o.task !== 'forme') return;
      const s = this.slot(sq, i);
      lag = Math.max(lag, dist(o.x, o.y, s.x, s.y));
    });
    if (sq.path && sq.pi < sq.path.length) {
      const wp = sq.path[sq.pi];
      const dx = wp.x - sq.ax, dy = wp.y - sq.ay;
      const d = Math.hypot(dx, dy);
      const speed = lag > 45 ? 25 : 72;
      if (d < 4) sq.pi++;
      else {
        const target = Math.atan2(dy, dx);
        sq.heading = turnTo(sq.heading, target, DT * 6);
        const s = Math.min(d, speed * DT);
        sq.ax += (dx / d) * s;
        sq.ay += (dy / d) * s;
      }
      if (sq.pi >= sq.path.length) sq.path = null;
    } else if (sq.mode === 'ligne' && sq.action !== 'repousser') {
      // face automatiquement à la foule proche
      let sx = 0, sy = 0, n = 0;
      this.near(sq.ax, sq.ay, 170, (code) => {
        if (code < 0) return;
        const c = this.civs[code];
        if (c.kind === 'chien' || c.kind === 'pizza') return;
        sx += c.x;
        sy += c.y;
        n++;
      });
      if (n >= 3) sq.heading = turnTo(sq.heading, Math.atan2(sy / n - sq.ay, sx / n - sq.ax), DT * 2);
    }
    // actions continues
    if (sq.action === 'dialogue') {
      if (sq.megaOff > 0) return;
      let calmed = 0;
      this.near(sq.ax, sq.ay, 115, (code) => {
        if (code < 0) return;
        const c = this.civs[code];
        if (c.state === 'interpelle' || c.kind === 'chien' || c.kind === 'pizza') return;
        const k = c.kind === 'casseur' ? 0.015 : c.kind === 'supporterA' || c.kind === 'supporterB' ? 0.045 : 0.075;
        if (c.anger > 0.25) calmed++;
        c.anger = Math.max(0, c.anger - k * DT);
      });
      if (calmed >= 3) {
        const st = this.stats.get(sq.owner);
        if (st) {
          st.calmSeconds += DT;
          st.score += 2 * DT;
        }
      }
    } else if (sq.action === 'repousser') {
      const hx = Math.cos(sq.heading), hy = Math.sin(sq.heading);
      let front = 0;
      for (const o of offs) {
        if (o.stun > 0) continue;
        this.near(o.x, o.y, 55, (code) => {
          if (code < 0) return;
          const c = this.civs[code];
          if (c.state === 'interpelle') return;
          const dx = c.x - o.x, dy = c.y - o.y;
          if (dx * hx + dy * hy < -4) return;
          front++;
          c.x += hx * 65 * DT;
          c.y += hy * 65 * DT;
          if (c.kind !== 'chien' && c.kind !== 'pizza') c.anger = Math.min(1, c.anger + 0.035 * DT);
          if (this.rng.chance(0.0006)) this.injure(c, 'bousculade');
        });
      }
      if (front > 0) {
        this.incidents += 0.02 * DT * Math.min(front, 20);
        if (!sq.path) {
          const nx = sq.ax + hx * 16 * DT, ny = sq.ay + hy * 16 * DT;
          if (this.nav.walkable(nx, ny)) {
            sq.ax = nx;
            sq.ay = ny;
          }
        }
      }
    }
  }

  private updateOfficer(o: Officer): void {
    const sq = this.squads.find((s) => s.id === o.squad)!;
    if (o.stun > 0) {
      o.stun -= DT;
      o.vx *= 0.8;
      o.vy *= 0.8;
      if (o.task === 'escort') this.dropDetainee(o);
      return;
    }
    let goal: Vec;
    let speed = 82;
    if (o.task === 'arrest') {
      const c = this.civById(o.target);
      o.taskT += DT;
      if (!c || c.state === 'parti' || c.state === 'interpelle' || o.taskT > 15) {
        o.task = 'forme';
        if (c && o.taskT > 15) this.pop(o.x, o.y, 'Raté !', '#ffb020');
        return this.updateOfficer(o);
      }
      goal = { x: c.x, y: c.y };
      speed = 96;
      if (dist(o.x, o.y, c.x, c.y) < 13) this.capture(o, c, sq);
    } else if (o.task === 'escort') {
      const c = this.civById(o.target);
      if (!c) {
        o.task = 'forme';
        return;
      }
      const van = this.nearestVan(o.x, o.y);
      goal = van ? { x: van.x, y: van.y } : { x: sq.ax, y: sq.ay };
      speed = 60;
      o.taskT += DT;
      c.x = o.x + 6;
      c.y = o.y + 6;
      if ((van && dist(o.x, o.y, van.x, van.y) < 34) || (!van && o.taskT > 6)) {
        c.state = 'parti';
        if (van) van.detainees++;
        o.task = 'forme';
        this.pop(o.x, o.y, '🚓', '#ffffff');
      }
    } else {
      const idx = sq.officers.indexOf(o.id);
      goal = this.slot(sq, idx);
      const d = dist(o.x, o.y, goal.x, goal.y);
      if (d > 40) speed = 100;
    }
    const dx = goal.x - o.x, dy = goal.y - o.y;
    const d = Math.hypot(dx, dy);
    let dvx = 0, dvy = 0;
    if (d > 2) {
      const s = Math.min(speed, d * 4);
      dvx = (dx / d) * s;
      dvy = (dy / d) * s;
    }
    const k = Math.min(1, DT * 8);
    o.vx += (dvx - o.vx) * k;
    o.vy += (dvy - o.vy) * k;
    o.x += o.vx * DT;
    o.y += o.vy * DT;
    // poursuite à travers les rues : contourner les bâtiments
    this.collideWorld(o, 6);
    // ramasser le chien / escorter la pizza
    for (const c of this.civs) {
      if (c.kind === 'chien' && c.state === 'normal' && dist(o.x, o.y, c.x, c.y) < 16) {
        c.state = 'parti';
        this.award(sq.owner, 150, 'chien');
        this.pop(c.x, c.y, '🐶 +150', '#3ddc97');
        this.toast(`🐶 L'escouade ${sq.name} a retrouvé le chien perdu ! Sa propriétaire est ravie (+150).`, 'drole');
        this.sfx('ok');
      } else if (c.kind === 'pizza' && !c.escortedBy && dist(o.x, o.y, c.x, c.y) < 45) {
        c.escortedBy = sq.owner;
        this.pop(c.x, c.y, '🍕 Escortée !', '#ffd23f');
      } else if (c.kind === 'mamie' && c.state === 'normal' && dist(o.x, o.y, c.x, c.y) < 18) {
        c.state = 'depart';
        for (const oid of sq.officers) {
          const oo = this.officers.find((x) => x.id === oid);
          if (oo) oo.stun = 0;
        }
        this.award(sq.owner, 50);
        this.pop(c.x, c.y, '🥮 +50', '#ffd23f');
        this.toast(`👵 Une mamie offre des madeleines à l'escouade ${sq.name}. Moral au beau fixe !`, 'drole');
      }
    }
  }

  private capture(o: Officer, c: Civ, sq: Squad) {
    c.state = 'interpelle';
    c.arrestedBy = o.id;
    c.vx = c.vy = 0;
    o.task = 'escort';
    o.taskT = 0;
    this.sfx('interpellation');
    const st = this.stats.get(sq.owner)!;
    if (c.offence) {
      this.arrests++;
      st.arrests++;
      const pts = c.kind === 'casseur' ? 80 : 60;
      st.score += pts;
      this.pop(c.x, c.y, `+${pts}`, '#3ddc97');
      this.near(c.x, c.y, 90, (code) => {
        if (code >= 0) this.civs[code].anger = Math.min(1, this.civs[code].anger + 0.02);
      });
    } else {
      this.wrongArrests++;
      st.wrongArrests++;
      st.score -= 80;
      this.incidents += 4;
      this.pop(c.x, c.y, '−80', '#ff4757');
      this.sfx('raté');
      this.near(c.x, c.y, 140, (code) => {
        if (code >= 0) this.civs[code].anger = Math.min(1, this.civs[code].anger + 0.18);
      });
      const who = this.playerName(sq.owner);
      if (c.kind === 'banane') {
        st.badges.add('banane');
        this.toast(`🍌 ${who} a interpellé… la banane. Scandale sur les réseaux : #Bananagate (−80).`, 'drole');
      } else {
        const msgs = [
          `😬 ${who} a interpellé un manifestant pacifique ! La foule s'indigne (−80).`,
          `😬 Oups : ${who} vient d'interpeller un professeur de SVT venu en voisin (−80).`,
          `😬 ${who} a interpellé un touriste qui cherchait la gare (−80).`,
        ];
        this.toast(this.rng.pick(msgs), 'alerte');
      }
    }
  }

  private dropDetainee(o: Officer) {
    const c = this.civById(o.target);
    if (c && c.state === 'interpelle') {
      c.state = 'normal';
      c.arrestedBy = -1;
      c.flee = 4;
      c.fleeFrom = { x: o.x, y: o.y };
    }
    o.task = 'forme';
  }

  private nearestVan(x: number, y: number): Vehicle | null {
    let best: Vehicle | null = null;
    let bd = Infinity;
    for (const v of this.vehicles) {
      if (v.kind !== 'fourgon') continue;
      const d = dist(x, y, v.x, v.y);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  // ───────────────────────────────────────────── Véhicules
  private updateVehicle(v: Vehicle) {
    let target = 0;
    if (v.path && v.pi < v.path.length) {
      const wp = v.path[v.pi];
      const dx = wp.x - v.x, dy = wp.y - v.y;
      const d = Math.hypot(dx, dy);
      if (d < (v.pi === v.path.length - 1 ? 6 : 18)) {
        v.pi++;
        if (v.pi >= v.path.length) v.path = null;
      } else {
        v.angle = turnTo(v.angle, Math.atan2(dy, dx), DT * 2.6);
        const align = Math.cos(wrap(Math.atan2(dy, dx) - v.angle));
        target = align > 0.3 ? (v.kind === 'canon' ? 70 : 90) * align : 12;
        if (d < 40) target = Math.min(target, d * 1.5 + 8);
      }
    }
    // ralentit dans la foule
    const fx = v.x + Math.cos(v.angle) * 26, fy = v.y + Math.sin(v.angle) * 26;
    let crowd = 0;
    this.near(fx, fy, 18, (code) => {
      if (code >= 0) crowd++;
    });
    if (crowd > 0) target = Math.min(target, 14);
    v.speed += (target - v.speed) * Math.min(1, DT * 3);
    v.x += Math.cos(v.angle) * v.speed * DT;
    v.y += Math.sin(v.angle) * v.speed * DT;
    v.x = clamp(v.x, 20, MAP_W - 20);
    v.y = clamp(v.y, 20, MAP_H - 20);
    if (v.siren && this.tick % 4 === 0) {
      this.near(v.x, v.y, 130, (code) => {
        if (code < 0) return;
        const c = this.civs[code];
        if (c.state === 'normal' || c.state === 'lance') {
          c.flee = 1.2;
          c.fleeFrom = { x: v.x, y: v.y };
        }
      });
    }
    if (v.kind === 'canon') {
      if (v.spray && v.water > 0) {
        v.water = Math.max(0, v.water - 9 * DT);
        const ca = Math.cos(v.angle), sa = Math.sin(v.angle);
        this.incidents += 0.25 * DT;
        this.near(v.x + ca * 80, v.y + sa * 80, 95, (code) => {
          if (code < 0) return;
          const c = this.civs[code];
          if (c.state === 'interpelle') return;
          const dx = c.x - v.x, dy = c.y - v.y;
          const d = Math.hypot(dx, dy);
          if (d > 165 || d < 1) return;
          if ((dx * ca + dy * sa) / d < 0.88) return;
          c.x += (dx / d) * 95 * DT;
          c.y += (dy / d) * 95 * DT;
          c.wet = 6;
          if (c.kind === 'casseur' || c.kind === 'agite') c.anger = Math.min(1, c.anger + 0.03 * DT);
          else c.anger = Math.max(0, c.anger - 0.12 * DT);
          if (c.state === 'normal' && c.kind === 'pacifique' && this.rng.chance(0.25 * DT)) c.state = 'depart';
          if (c.state === 'casse' || c.state === 'lance' || c.state === 'intrusion') c.state = 'normal';
        });
        if (v.water <= 0) {
          v.spray = false;
          this.toast('💧 Le canon à eau est vide. Il se remplit doucement.', 'info');
        }
      } else v.water = Math.min(100, v.water + 2 * DT);
    }
  }

  // ───────────────────────────────────────────── Civils
  private civById(id: number) {
    return this.civs.find((c) => c.id === id);
  }

  private decide(c: Civ) {
    const g = c.group >= 0 ? this.mission.groups[c.group] : null;
    // états offensifs
    if (c.state === 'casse' || c.state === 'lance' || c.state === 'intrusion' || c.state === 'bagarre') {
      if (c.anger < 0.4 || c.wet > 0) c.state = 'normal';
    }
    if (c.state === 'normal' && c.wet <= 0) {
      if (c.kind === 'casseur' && c.anger > 0.55) {
        const shop = this.nearestShop(c.x, c.y, 280);
        if (shop >= 0 && this.rng.chance(0.6)) {
          c.state = 'casse';
          c.goal = { x: this.map.shops[shop].x + this.rng.range(-15, 15), y: this.map.shops[shop].y - 4 };
        } else if (this.nearestOfficer(c.x, c.y, 160)) c.state = 'lance';
      } else if (c.kind === 'agite' && c.anger > 0.72 && this.nearestOfficer(c.x, c.y, 140)) {
        c.state = 'lance';
      } else if ((c.kind === 'supporterA' || c.kind === 'supporterB') && c.anger > 0.55 && this.t > 35) {
        const foe = this.nearestFoe(c, 300);
        if (foe) {
          c.state = 'bagarre';
          c.fighting = foe.id;
        }
      }
      if (c.state === 'normal' && this.mission.id === 'mairie' && this.t > 40 && !c.intruded && (c.kind === 'agite' || c.kind === 'casseur' || c.anger > 0.7) && c.anger > 0.45 && this.rng.chance(0.05)) {
        c.state = 'intrusion';
        c.goal = { x: 800 + this.rng.range(-120, 120), y: 335 + this.rng.range(-20, 20) };
      }
    }
    if (c.state !== 'normal' && c.state !== 'depart') return;
    if (c.state === 'depart') {
      let best = this.map.exits[0];
      let bd = Infinity;
      for (const e of this.map.exits) {
        const d = dist(c.x, c.y, e.x, e.y);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      c.goal = best;
      return;
    }
    // objectifs selon la phase
    if (c.kind === 'chien') {
      if (this.rng.chance(0.4) || dist(c.x, c.y, c.goal.x, c.goal.y) < 20) c.goal = { x: this.rng.range(420, 1180), y: this.rng.range(230, 590) };
      return;
    }
    if (c.kind === 'pizza') {
      c.goal = { x: MAP_W - 6, y: 545 };
      return;
    }
    if (c.kind === 'mamie') {
      const sq = this.nearestSquad(c.x, c.y);
      if (sq) c.goal = { x: sq.ax, y: sq.ay };
      return;
    }
    if (!g) return;
    const kind = this.phase.kind;
    if (kind === 'rassemblement') c.goal = { x: g.spawn.x + c.ox * 0.5, y: g.spawn.y + c.oy * 0.3 };
    else if (kind === 'cortege' && this.mission.route && c.group === 0) {
      const s = Math.max(0, this.head - c.rank);
      const p = pointAlong(this.mission.route, s);
      const d = dirAlong(this.mission.route, s);
      c.goal = { x: p.x - d.y * c.lat, y: p.y + d.x * c.lat };
    } else if (kind === 'stade' && g.gate) c.goal = g.gate;
    else c.goal = { x: g.rally.x + c.ox, y: g.rally.y + c.oy };
  }

  private nearestShop(x: number, y: number, r: number) {
    let best = -1;
    let bd = r;
    this.map.shops.forEach((s, i) => {
      if (this.shopHp[i] <= 0) return;
      const d = dist(x, y, s.x, s.y);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

  private nearestOfficer(x: number, y: number, r: number): Officer | null {
    let best: Officer | null = null;
    let bd = r * r;
    this.near(x, y, r, (code) => {
      if (code >= 0) return;
      const o = this.officers[-code - 1];
      const d = (o.x - x) ** 2 + (o.y - y) ** 2;
      if (d < bd) {
        bd = d;
        best = o;
      }
    });
    return best;
  }

  private nearestFoe(c: Civ, r: number): Civ | null {
    let best: Civ | null = null;
    let bd = r * r;
    this.near(c.x, c.y, r, (code) => {
      if (code < 0) return;
      const f = this.civs[code];
      if (f.team < 0 || f.team === c.team || f.state === 'interpelle') return;
      const d = (f.x - c.x) ** 2 + (f.y - c.y) ** 2;
      if (d < bd) {
        bd = d;
        best = f;
      }
    });
    return best;
  }

  private nearestSquad(x: number, y: number) {
    let best: Squad | null = null;
    let bd = Infinity;
    for (const s of this.squads) {
      const d = dist(x, y, s.ax, s.ay);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  private updateCiv(c: Civ) {
    c.life += DT;
    if (c.state === 'interpelle') return;
    if (c.wet > 0) c.wet -= DT;
    if (c.cooldown > 0) c.cooldown -= DT;
    // émotions (contagion locale échelonnée)
    if (c.kind !== 'chien' && c.kind !== 'pizza' && c.kind !== 'mamie') {
      if ((this.tick + c.id) % 8 === 0) {
        let s = 0, n = 0;
        this.near(c.x, c.y, 45, (code) => {
          if (code < 0) return;
          const o = this.civs[code];
          if (o.kind === 'chien' || o.kind === 'pizza' || o.kind === 'mamie') return;
          s += o.anger;
          n++;
        });
        c.local = n ? s / n : c.anger;
      }
      let target = c.baseline + this.tension * 0.0035;
      if (c.kind === 'casseur') target = Math.min(0.95, 0.6 + this.t / 900 + this.tension * 0.002);
      if (this.rainT > 0) target -= 0.15;
      if (this.fanfareT > 0) target -= 0.2;
      if (this.rumorT > 0) target += 0.15;
      if (c.kind === 'banane') target = 0.05;
      let da = (target - c.anger) * 0.05 + (c.local - c.anger) * 0.12 * c.conformity;
      if (c.kind === 'casseur' && da < 0) da *= 0.3;
      c.anger = clamp(c.anger + da * DT, 0, 1);
    }
    if ((this.tick + c.id) % 10 === 0) this.decide(c);

    let speed = c.speed;
    let goal = c.goal;
    let reach = 6;
    if (c.flee > 0) {
      c.flee -= DT;
      const dx = c.x - c.fleeFrom.x, dy = c.y - c.fleeFrom.y;
      const d = Math.hypot(dx, dy) || 1;
      goal = { x: c.x + (dx / d) * 40, y: c.y + (dy / d) * 40 };
      speed *= 1.3;
    }
    // poursuivi par un agent : les fautifs fuient
    if (c.offence && c.life % 1 < DT) {
      const o = this.nearestOfficer(c.x, c.y, 60);
      if (o && o.task === 'arrest' && o.target === c.id) {
        c.flee = 1;
        c.fleeFrom = { x: o.x, y: o.y };
      }
    }
    switch (c.state) {
      case 'casse': {
        const shop = this.nearestShop(c.x, c.y, 40);
        if (shop >= 0 && dist(c.x, c.y, this.map.shops[shop].x, this.map.shops[shop].y) < 34) {
          const before = this.shopHp[shop];
          this.shopHp[shop] = Math.max(0, before - 4 * DT);
          c.offence = true;
          this.incidents += 0.08 * DT;
          if (this.tick % 15 === 0) this.fx.push({ k: 'spark', x: c.x, y: c.y - 8 });
          if ((before > 50 && this.shopHp[shop] <= 50) || (before > 0 && this.shopHp[shop] <= 0)) {
            this.sfx('vitre');
            this.toast(`💥 La vitrine « ${this.map.shops[shop].name} » est ${this.shopHp[shop] <= 0 ? 'détruite' : 'endommagée'} !`, 'alerte');
          }
          goal = { x: c.x, y: c.y };
        } else if (this.nearestShop(c.x, c.y, 280) < 0) c.state = 'normal';
        break;
      }
      case 'lance': {
        const o = this.nearestOfficer(c.x, c.y, 170);
        if (!o) {
          c.state = 'normal';
          break;
        }
        const d = dist(c.x, c.y, o.x, o.y);
        const dx = (c.x - o.x) / (d || 1), dy = (c.y - o.y) / (d || 1);
        goal = { x: o.x + dx * 85, y: o.y + dy * 85 };
        reach = 10;
        if (c.cooldown <= 0 && d < 140) {
          c.cooldown = c.kind === 'casseur' ? this.rng.range(2, 4) : this.rng.range(4, 8);
          c.offence = true;
          const sq = this.squads.find((s) => s.id === o.squad)!;
          const hit = this.rng.chance(sq.mode === 'ligne' ? 0.25 : 0.4);
          this.fx.push({ k: 'proj', x1: c.x, y1: c.y, x2: o.x + this.rng.range(-6, 6), y2: o.y + this.rng.range(-6, 6), hit });
          this.incidents += 0.6;
          if (hit) {
            o.stun = 3;
            this.officersHit++;
            this.incidents += 1;
            this.sfx('impact');
          }
        }
        break;
      }
      case 'intrusion': {
        const parvis = this.zone('parvis');
        if (parvis && inRect(parvis, c.x, c.y)) {
          if (!c.intruded) {
            c.intruded = true;
            c.offence = true;
            this.intrusions++;
            this.incidents += 2;
            this.pop(c.x, c.y, '⚠ Intrusion', '#ff4757');
            if (this.intrusions === 1 || this.intrusions % 3 === 0) this.toast(`🏛️ Intrusion sur le parvis ! (${this.intrusions})`, 'alerte');
          }
          c.state = 'normal';
          c.goal = { x: c.x + this.rng.range(-20, 20), y: 380 };
        }
        break;
      }
      case 'bagarre': {
        const f = this.civById(c.fighting);
        if (!f || f.state === 'parti' || f.state === 'interpelle') {
          c.state = 'normal';
          break;
        }
        goal = { x: f.x, y: f.y };
        speed *= 1.15;
        reach = 2;
        if (dist(c.x, c.y, f.x, f.y) < 16) {
          c.offence = true;
          f.offence = true;
          this.fighting = true;
          this.incidents += 0.3 * DT;
          if (this.tick % 10 === 0) this.fx.push({ k: 'pop', x: c.x, y: c.y - 10, text: '💢' });
          if (this.rng.chance(0.03 * DT)) this.injure(this.rng.chance(0.5) ? c : f, 'bagarre');
          // un agent à proximité sépare les belligérants
          if (this.nearestOfficer(c.x, c.y, 45)) {
            c.anger = Math.max(0, c.anger - 0.5 * DT);
            c.flee = 1;
            c.fleeFrom = { x: f.x, y: f.y };
          }
        }
        break;
      }
    }
    if (c.kind === 'chien') speed *= 0.7 + 0.5 * Math.abs(Math.sin(c.life * 2));
    const remaining = this.moveAgent(c, goal, speed, reach);
    this.collideWorld(c, 5);
    // départs / entrées au stade
    if (c.state === 'depart' && remaining < 20) c.state = 'parti';
    if (c.kind === 'pizza') {
      if (c.x > MAP_W - 30) {
        c.state = 'parti';
        if (c.escortedBy) {
          this.award(c.escortedBy, 150, 'pizza');
          this.toast(`🍕 La pizza est livrée chaude grâce à ${this.playerName(c.escortedBy)} ! (+150)`, 'drole');
        } else this.toast('🍕 Le livreur est passé… la pizza est un peu froide.', 'drole');
      }
      if (Math.hypot(c.vx, c.vy) < 8) c.stuck += DT;
      if (c.stuck > 25) {
        c.state = 'parti';
        this.toast('🍕 Le livreur abandonne : trop de monde ! Quelqu’un va avoir faim.', 'drole');
      }
    }
    if (c.kind === 'chien' && c.life > 70) {
      c.state = 'parti';
      this.toast('🐶 Le chien est rentré tout seul chez lui. Dommage !', 'drole');
    }
    if (this.phase.kind === 'stade' && c.group >= 0 && this.mission.groups[c.group].gate && c.state === 'normal' && remaining < 22) c.state = 'parti';
  }

  private injure(c: Civ, why: string) {
    if (c.state === 'parti' || c.state === 'interpelle') return;
    this.injuries++;
    this.incidents += 2;
    c.state = 'depart';
    c.anger = 0;
    this.pop(c.x, c.y, '🤕', '#ffffff');
    if (this.injuries === 1 || this.injuries % 3 === 0) this.toast(`🚑 Un blessé (${why}). Total : ${this.injuries}.`, 'alerte');
  }

  /** Séparation des agents (foule compacte, agents « lourds ») */
  private separate() {
    for (let i = 0; i < this.civs.length; i++) {
      const c = this.civs[i];
      if (c.state === 'parti' || c.state === 'interpelle') continue;
      this.near(c.x, c.y, 14, (code) => {
        if (code >= 0) {
          if (code <= i) return;
          const o = this.civs[code];
          const dx = o.x - c.x, dy = o.y - c.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= 100 || d2 < 1e-4) return;
          const d = Math.sqrt(d2);
          const push = (10 - d) * 0.35;
          c.x -= (dx / d) * push;
          c.y -= (dy / d) * push;
          o.x += (dx / d) * push;
          o.y += (dy / d) * push;
        } else {
          const o = this.officers[-code - 1];
          const sq = this.squads.find((s) => s.id === o.squad)!;
          const dx = c.x - o.x, dy = c.y - o.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= 144 || d2 < 1e-4) return;
          const d = Math.sqrt(d2);
          const overlap = 12 - d;
          const wo = o.stun > 0 ? 0.5 : sq.mode === 'ligne' ? 0.05 : 0.3;
          c.x += (dx / d) * overlap * (1 - wo);
          c.y += (dy / d) * overlap * (1 - wo);
          o.x -= (dx / d) * overlap * wo;
          o.y -= (dy / d) * overlap * wo;
        }
      });
    }
    // agents entre eux
    for (let i = 0; i < this.officers.length; i++) {
      const a = this.officers[i];
      for (let j = i + 1; j < this.officers.length; j++) {
        const b = this.officers[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 144 || d2 < 1e-4) continue;
        const d = Math.sqrt(d2);
        const p = (12 - d) * 0.5;
        a.x -= (dx / d) * p;
        a.y -= (dy / d) * p;
        b.x += (dx / d) * p;
        b.y += (dy / d) * p;
      }
    }
  }

  // ───────────────────────────────────────────── Tension
  private updateTension() {
    let s = 0, n = 0;
    for (const c of this.civs) {
      if (c.state === 'parti' || c.state === 'interpelle' || c.kind === 'chien' || c.kind === 'pizza' || c.kind === 'mamie') continue;
      s += c.anger;
      n++;
    }
    const avg = n ? s / n : 0;
    this.incidents *= Math.exp(-0.12 * DT);
    const raw = n ? 100 * (0.72 * avg + 0.28 * Math.min(1, this.incidents / 10)) : 0;
    this.tension += (raw - this.tension) * Math.min(1, DT * 0.8);
    this.tension = clamp(this.tension, 0, 100);
    this.maxTension = Math.max(this.maxTension, this.tension);
    this.tensionSum += this.tension;
    this.tensionN++;
    if (this.tension >= 88) {
      if (this.riot === 0) this.toast('🔥 La situation dégénère ! Calmez la foule vite !', 'alerte');
      this.riot += DT;
    } else this.riot = Math.max(0, this.riot - DT * 0.5);
    if (this.rainT > 0) this.rainT -= DT;
    if (this.rumorT > 0) this.rumorT -= DT;
    if (this.fanfareT > 0) this.fanfareT -= DT;
  }

  get avgTension() {
    return this.tensionN ? this.tensionSum / this.tensionN : 0;
  }

  // ───────────────────────────────────────────── Événements
  private updateEvents() {
    if (this.t < this.nextEvent || this.t > this.mission.duration - 30) return;
    const [a, b] = this.mission.eventEvery;
    this.nextEvent = this.t + this.rng.range(a, b);
    const pool = this.mission.events.filter((e) => !this.usedEvents.slice(-3).includes(e));
    const ev = this.rng.pick(pool.length ? pool : this.mission.events);
    this.usedEvents.push(ev);
    this.trigger(ev);
  }

  trigger(ev: EventKind) {
    const crowd = this.civs.filter((c) => c.state === 'normal' && c.group >= 0);
    switch (ev) {
      case 'pigeons':
        this.toast('🐦 Une nuée de pigeons survole la foule… tout le monde éclate de rire.', 'drole');
        for (const c of crowd) c.anger = Math.max(0, c.anger - 0.08);
        for (let i = 0; i < 8 && crowd.length; i++) {
          const c = this.rng.pick(crowd);
          this.pop(c.x, c.y - 10, '😂');
        }
        break;
      case 'pizza': {
        const c = this.makeCiv('pizza', 10, 545, -1);
        c.goal = { x: MAP_W - 6, y: 545 };
        this.toast('🛵 Un livreur de pizza traverse le boulevard ! Escortez-le pour une livraison rapide (+150).', 'drole');
        break;
      }
      case 'banane': {
        const pacifists = crowd.filter((c) => c.kind === 'pacifique');
        if (!pacifists.length) return;
        const c = this.rng.pick(pacifists);
        c.kind = 'banane';
        c.anger = 0;
        this.toast('🍌 Un manifestant déguisé en banane rejoint la foule. Il est totalement inoffensif…', 'drole');
        break;
      }
      case 'chien': {
        const e = this.rng.pick(this.map.exits.slice(0, 6));
        this.makeCiv('chien', e.x, e.y, -1);
        this.toast('🐶 Un chien s’est échappé et court partout ! Attrapez-le avec un agent (+150).', 'drole');
        break;
      }
      case 'averse':
        this.rainT = 40;
        this.sfx('pluie');
        this.toast('🌧️ Averse soudaine ! Les esprits se rafraîchissent, certains rentrent chez eux.', 'info');
        for (const c of crowd) if (c.kind === 'pacifique' && this.rng.chance(0.15)) c.state = 'depart';
        break;
      case 'casseurs': {
        const target = crowd.length ? this.rng.pick(crowd) : null;
        const e = target ? this.closestExit(target.x, target.y) : this.map.exits[0];
        const g = target ? target.group : 0;
        for (let i = 0; i < 5; i++) {
          const c = this.makeCiv('casseur', e.x + this.rng.range(-15, 15), e.y + this.rng.range(-15, 15), Math.max(0, g));
          c.anger = 0.7;
        }
        this.toast('🥷 Des casseurs cagoulés arrivent ! Repérez-les quand ils passent à l’acte, puis interpellez-les.', 'alerte');
        break;
      }
      case 'rumeur':
        this.rumorT = 30;
        this.toast('📱 Une fausse rumeur circule sur les réseaux sociaux : la colère monte ! Envoyez des équipes dialoguer.', 'alerte');
        break;
      case 'fanfare':
        this.fanfareT = 35;
        this.sfx('fanfare');
        this.toast('🎺 Une fanfare se joint à la foule ! L’ambiance se détend.', 'bon');
        break;
      case 'megaphone': {
        const sq = this.rng.pick(this.squads);
        sq.megaOff = 30;
        this.toast(`📢 Le mégaphone de l’escouade ${sq.name} n’a plus de piles ! Dialogue impossible pendant 30 s.`, 'drole');
        break;
      }
      case 'renforts': {
        const p = [...this.players].sort((a, b) => this.unitCount(a.id) - this.unitCount(b.id))[0];
        const sq = this.addSquad(p.id, 800, 1090);
        sq.ay = 1060;
        this.orderSquadMove(sq, 800, 470);
        this.toast(`🚔 Renforts ! L’escouade ${sq.name} arrive pour ${p.name}.`, 'bon');
        break;
      }
      case 'mamie': {
        const e = this.rng.pick(this.map.exits.slice(0, 6));
        this.makeCiv('mamie', e.x, e.y, -1);
        this.toast('👵 Une mamie arrive avec des madeleines pour les forces de l’ordre. Allez à sa rencontre !', 'drole');
        break;
      }
      case 'selfie': {
        if (!crowd.length) return;
        const c = this.rng.pick(crowd);
        this.near(c.x, c.y, 90, (code) => {
          if (code >= 0) this.civs[code].anger = Math.max(0, this.civs[code].anger - 0.15);
        });
        this.pop(c.x, c.y - 12, '📱🤳');
        this.toast('🤳 Un influenceur fait un live au milieu de la foule : « Les CRS sont trop stylés ». Ambiance détendue autour de lui.', 'drole');
        break;
      }
    }
  }

  private closestExit(x: number, y: number) {
    let best = this.map.exits[0];
    let bd = Infinity;
    for (const e of this.map.exits) {
      const d = dist(x, y, e.x, e.y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  private zone(id: string) {
    return this.map.zones.find((z) => z.id === id);
  }

  // ───────────────────────────────────────────── Ordres
  command(playerId: string, cmd: Command) {
    if (this.ended) return;
    const mine = (id: number) => {
      const sq = this.squads.find((s) => s.id === id);
      return sq && sq.owner === playerId ? sq : null;
    };
    switch (cmd.t) {
      case 'move': {
        const sqs = (cmd.squads ?? []).map(mine).filter((s): s is Squad => !!s);
        const x = clamp(Number(cmd.x) || 0, 5, MAP_W - 5);
        const y = clamp(Number(cmd.y) || 0, 5, MAP_H - 5);
        if (sqs.length) {
          // répartit les escouades côte à côte, perpendiculairement au déplacement
          let cx = 0, cy = 0;
          for (const s of sqs) {
            cx += s.ax;
            cy += s.ay;
          }
          cx /= sqs.length;
          cy /= sqs.length;
          const ang = Math.atan2(y - cy, x - cx);
          const px = -Math.sin(ang), py = Math.cos(ang);
          const ordered = [...sqs].sort((a, b) => (a.ax - cx) * px + (a.ay - cy) * py - ((b.ax - cx) * px + (b.ay - cy) * py));
          ordered.forEach((s, i) => {
            const off = (i - (ordered.length - 1) / 2) * 75;
            this.orderSquadMove(s, x + px * off, y + py * off);
          });
        }
        for (const vid of cmd.vehicles ?? []) {
          const v = this.vehicles.find((vv) => vv.id === vid && vv.owner === playerId);
          if (!v) continue;
          const p = this.navVeh.findPath({ x: v.x, y: v.y }, { x, y });
          if (p) {
            v.path = p;
            v.pi = 0;
          } else this.toastTo('🚐 Le véhicule ne peut pas aller là.');
        }
        break;
      }
      case 'mode':
        for (const id of cmd.squads ?? []) {
          const s = mine(id);
          if (s && (cmd.mode === 'ligne' || cmd.mode === 'groupe')) s.mode = cmd.mode;
        }
        break;
      case 'action':
        for (const id of cmd.squads ?? []) {
          const s = mine(id);
          if (!s || !['aucune', 'dialogue', 'repousser'].includes(cmd.action)) continue;
          s.action = s.action === cmd.action ? 'aucune' : cmd.action;
          if (s.action === 'dialogue' && s.megaOff > 0) this.toastTo(`📢 Mégaphone de ${s.name} en panne…`);
          if (s.action !== 'aucune') this.sfx('sifflet');
        }
        break;
      case 'arrest': {
        const s = mine(cmd.squad);
        const c = this.civById(cmd.civ);
        if (!s || !c || c.state === 'parti' || c.state === 'interpelle' || c.kind === 'chien' || c.kind === 'pizza' || c.kind === 'mamie') return;
        const free = s.officers
          .map((id) => this.officers.find((o) => o.id === id)!)
          .filter((o) => o && o.task === 'forme' && o.stun <= 0)
          .sort((a, b) => dist(a.x, a.y, c.x, c.y) - dist(b.x, b.y, c.x, c.y));
        if (!free.length) return;
        if (dist(free[0].x, free[0].y, c.x, c.y) > 260) {
          this.pop(s.ax, s.ay - 14, 'Trop loin !', '#ffb020');
          return;
        }
        if (this.officers.some((o) => o.task === 'arrest' && o.target === c.id)) return;
        free[0].task = 'arrest';
        free[0].target = c.id;
        free[0].taskT = 0;
        this.sfx('sifflet');
        break;
      }
      case 'siren': {
        const v = this.vehicles.find((vv) => vv.id === cmd.vehicle && vv.owner === playerId);
        if (v) v.siren = !v.siren;
        break;
      }
      case 'spray': {
        const v = this.vehicles.find((vv) => vv.id === cmd.vehicle && vv.owner === playerId);
        if (v && v.kind === 'canon') v.spray = !v.spray && v.water > 5;
        break;
      }
    }
  }

  private orderSquadMove(s: Squad, x: number, y: number) {
    const dest = this.nav.nearestFree(x, y, 12) ?? { x, y };
    const p = this.nav.findPath({ x: s.ax, y: s.ay }, dest);
    s.tx = dest.x;
    s.ty = dest.y;
    if (p) {
      s.path = p;
      s.pi = 0;
    }
  }

  /** Réattribue les unités d'un joueur parti définitivement */
  reassign(fromId: string, toId: string) {
    for (const s of this.squads) if (s.owner === fromId) s.owner = toId;
    for (const v of this.vehicles) if (v.owner === fromId) v.owner = toId;
  }

  // ───────────────────────────────────────────── Objectifs et fin
  private objectiveView(o: ObjectiveDef, final: boolean): ObjectiveView {
    let status: ObjectiveView['status'] = 'en cours';
    let detail = '';
    const shopDmg = this.shopDamage;
    switch (o.kind) {
      case 'cortege': {
        const p = this.marchProgress;
        detail = `${Math.round(p * 100)} %`;
        if (p >= o.value) status = 'réussi';
        else if (final || (this.phase.kind !== 'cortege' && this.phase.kind !== 'rassemblement')) status = 'échoué';
        break;
      }
      case 'tensionMoyenne':
        detail = `moyenne ${Math.round(this.avgTension)} / ${o.value}`;
        if (final) status = this.avgTension < o.value ? 'réussi' : 'échoué';
        break;
      case 'intrusions':
        detail = `${this.intrusions} / ${o.value}`;
        if (this.intrusions > o.value) status = 'échoué';
        else if (final) status = 'réussi';
        break;
      case 'boutiques':
        detail = `${Math.round(shopDmg)} % / ${o.value} %`;
        if (shopDmg > o.value) status = 'échoué';
        else if (final) status = 'réussi';
        break;
      case 'interpellations':
        detail = `${this.arrests} / ${o.value}`;
        if (this.arrests >= o.value) status = 'réussi';
        else if (final) status = 'échoué';
        break;
      case 'blesses':
        detail = `${this.injuries} / ${o.value}`;
        if (this.injuries >= o.value) status = 'échoué';
        else if (final) status = 'réussi';
        break;
      case 'agentsTouches':
        detail = `${this.officersHit} / ${o.value}`;
        if (this.officersHit > o.value) status = 'échoué';
        else if (final) status = 'réussi';
        break;
      case 'bagarres':
        detail = `${Math.round(this.fightTime)} s / ${o.value} s`;
        if (this.fightTime >= o.value) status = 'échoué';
        else if (final) status = 'réussi';
        break;
      case 'aucuneErreur':
        detail = `${this.wrongArrests} erreur(s)`;
        if (this.wrongArrests > 0) status = 'échoué';
        else if (final) status = 'réussi';
        break;
    }
    return { label: o.label, primary: o.primary, status, detail };
  }

  get shopDamage() {
    if (!this.shopHp.length) return 0;
    return this.shopHp.reduce((s, h) => s + (100 - h), 0) / this.shopHp.length;
  }

  objectives(final = false) {
    return this.mission.objectives.map((o) => this.objectiveView(o, final));
  }

  private checkObjectives(final: boolean) {
    if (this.failAt >= 0) return;
    const failed = this.objectives(final).find((o) => o.primary && o.status === 'échoué');
    if (failed && !final) {
      this.failAt = this.t + 3;
      this.failReason = `Objectif principal échoué : ${failed.label}.`;
      this.toast(`❌ ${failed.label} : objectif échoué !`, 'alerte');
    }
  }

  private checkEnd() {
    if (this.failAt >= 0 && this.t >= this.failAt) return this.finish(false, this.failReason);
    if (this.riot >= 25) return this.finish(false, 'Émeute générale : la situation est hors de contrôle.');
    if (this.t >= this.mission.duration) return this.finish(true, 'Fin de la mission.');
    const remaining = this.civs.some((c) => c.state !== 'parti' && c.group >= 0);
    const allSpawned = this.spawned.every(Boolean);
    if (this.t > 60 && allSpawned && !remaining) this.finish(true, 'La foule s’est entièrement dispersée.');
  }

  finish(ok: boolean, reason: string) {
    if (this.ended) return;
    this.ended = true;
    const objectives = this.objectives(true);
    const primaryOk = objectives.filter((o) => o.primary).every((o) => o.status === 'réussi');
    const success = ok && primaryOk;
    if (ok && !primaryOk) reason = 'Les objectifs principaux ne sont pas tous remplis.';
    const secondaries = objectives.filter((o) => !o.primary);
    const secOk = secondaries.filter((o) => o.status === 'réussi').length;
    let team = 0;
    for (const o of objectives) if (o.status === 'réussi') team += o.primary ? 300 : 150;
    team += Math.round((100 - this.avgTension) * 3);
    if (success) team += 500;
    const players: PlayerResult[] = this.players.map((p) => {
      const st = this.stats.get(p.id)!;
      return {
        id: p.id, name: p.name, color: p.color, score: Math.round(st.score), arrests: st.arrests, wrongArrests: st.wrongArrests,
        calmSeconds: Math.round(st.calmSeconds), badges: [...st.badges],
      };
    });
    const score = Math.max(0, team + players.reduce((s, p) => s + p.score, 0));
    const stars: GameResult['stars'] = !success ? 0 : secOk === secondaries.length && this.avgTension < 45 ? 3 : secOk * 2 >= secondaries.length ? 2 : 1;
    this.result = {
      missionId: this.mission.id, missionTitle: this.mission.title, success, reason, score, stars, objectives, players,
      stats: {
        avgTension: Math.round(this.avgTension), maxTension: Math.round(this.maxTension), arrests: this.arrests, wrongArrests: this.wrongArrests,
        injuries: this.injuries, officersHit: this.officersHit, shopDamage: Math.round(this.shopDamage), intrusions: this.intrusions, duration: Math.round(this.t),
      },
      solo: this.solo,
    };
  }

  // ───────────────────────────────────────────── Sortie
  private award(pid: string, pts: number, badge?: string) {
    const st = this.stats.get(pid);
    if (!st) return;
    st.score += pts;
    if (badge) st.badges.add(badge);
  }
  private playerName(id: string) {
    return this.players.find((p) => p.id === id)?.name ?? '?';
  }
  private toast(text: string, level: 'info' | 'bon' | 'alerte' | 'drole') {
    this.fx.push({ k: 'toast', text, level });
  }
  private toastTo(text: string) {
    this.fx.push({ k: 'toast', text, level: 'info' });
  }
  private pop(x: number, y: number, text: string, color?: string) {
    this.fx.push({ k: 'pop', x, y, text, color });
  }
  private sfx(name: Extract<Fx, { k: 'sfx' }>['name']) {
    this.fx.push({ k: 'sfx', name });
  }

  snapshot(paused = false): Snapshot {
    const civ: number[] = [];
    for (const c of this.civs) {
      if (c.state === 'parti') continue;
      const level = c.anger < 0.3 ? 0 : c.anger < 0.55 ? 1 : c.anger < 0.75 ? 2 : 3;
      const flags =
        level | (c.offence ? 4 : 0) | (c.wet > 0 ? 8 : 0) | (c.state === 'interpelle' ? 16 : 0) | (c.flee > 0 ? 32 : 0) | (c.state === 'bagarre' || c.state === 'lance' || c.state === 'casse' ? 64 : 0);
      civ.push(c.id, Math.round(c.x), Math.round(c.y), CIV_KINDS.indexOf(c.kind), flags);
    }
    const off: number[] = [];
    for (const o of this.officers) off.push(o.id, Math.round(o.x), Math.round(o.y), o.squad, (o.stun > 0 ? 1 : 0) | (o.task === 'escort' ? 2 : 0) | (o.task === 'arrest' ? 4 : 0));
    const veh: number[] = [];
    for (const v of this.vehicles) veh.push(v.id, Math.round(v.x), Math.round(v.y), Math.round(v.angle * 100), (v.siren ? 1 : 0) | (v.spray ? 2 : 0));
    const scores: Record<string, number> = {};
    for (const [id, st] of this.stats) scores[id] = Math.round(st.score);
    const squads = this.squads.map((s) => {
      let cx = 0, cy = 0;
      const os = s.officers.map((id) => this.officers.find((o) => o.id === id)!).filter(Boolean);
      for (const o of os) {
        cx += o.x;
        cy += o.y;
      }
      return {
        id: s.id, owner: s.owner, name: s.name, mode: s.mode, action: s.action, tx: Math.round(s.tx), ty: Math.round(s.ty),
        cx: Math.round(cx / (os.length || 1)), cy: Math.round(cy / (os.length || 1)), size: os.length, megaphoneOff: s.megaOff > 0,
      };
    });
    const fx = this.fx;
    this.fx = [];
    return {
      tick: this.tick, t: Math.round(this.t * 10) / 10, duration: this.mission.duration, phase: this.phase.label, tension: Math.round(this.tension * 10) / 10,
      riot: Math.round(this.riot), rain: this.rainT > 0, paused, civ, off, veh, squads,
      vehicles: this.vehicles.map((v) => ({ id: v.id, owner: v.owner, kind: v.kind, name: v.name, water: Math.round(v.water), detainees: v.detainees })),
      shops: this.shopHp.map((h) => Math.round(h)), objectives: this.objectives(false), scores,
      teamScore: Object.values(scores).reduce((s, v) => s + v, 0), fx, march: this.marchProgress,
    };
  }
}

function wrap(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
function turnTo(cur: number, target: number, maxStep: number) {
  const d = wrap(target - cur);
  return cur + clamp(d, -maxStep, maxStep);
}
