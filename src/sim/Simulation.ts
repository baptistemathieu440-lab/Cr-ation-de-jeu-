import { EventBus } from '../core/events';
import { clamp, dist, formatClock, pointInRect, rect, type Rect, type Vec2 } from '../core/math';
import { Rng } from '../core/rng';
import { EQUIPMENT } from '../data/equipment';
import { UNIT_TEMPLATES } from '../data/units';
import { VEHICLES } from '../data/vehicles';
import type { Profile } from '../game/profile';
import type { MissionDef } from '../missions/types';
import { MissionDirector } from '../missions/director';
import { updateCivilian, civDecide } from '../ai/civilianAI';
import { updateOfficer, updateUnit } from '../ai/policeAI';
import { updateVehicle } from '../ai/vehicleAI';
import { buildValmontMap, type CityMap } from './map';
import { NavGrid, SpatialHash } from './navgrid';
import { executeCommand } from './commands';
import type {
  Civilian, Command, Fire, GasCloud, IncidentRecord, LogEntry, LogLevel, Metrics, Officer, Projectile, Unit, Vehicle, WaterJet, Weather,
} from './types';

export interface Deployment {
  unitIds: string[];
  vehicleIds: string[];
}

export interface SimOptions {
  mission: MissionDef;
  profile: Profile;
  deployment: Deployment;
  seed: number;
  weather: Weather;
  maxCrowd: number;
}

/** Événements émis vers le rendu / l’audio / l’interface */
export interface SimEvents {
  log: LogEntry;
  alert: { text: string; level: 'warn' | 'alert' | 'good'; pos?: Vec2 };
  projectile: Projectile;
  hit: { x: number; z: number; officer: boolean };
  gas: GasCloud;
  warning: { n: number; text: string };
  arrest: { x: number; z: number; justified: boolean };
  fire: Fire;
  water: { vehicleId: number };
  siren: { vehicleId: number; on: boolean };
  radio: { text: string };
  weather: { weather: Weather };
  phase: { label: string };
  decision: { eventId: number };
  end: { success: boolean; reason: string };
}

export interface Stats {
  arrestsJustified: number;
  arrestsWrong: number;
  forceUses: number;
  gasUsed: number;
  waterUsed: number;
  pushes: number;
  warnings: number;
  civInjured: number;
  civSerious: number;
  civTreated: number;
  officersDown: number;
  officerInjuries: number;
  intrusions: Record<string, number>;
  journalistsInjured: number;
  faults: number;
  mediationSeconds: number;
  peakTension: number;
  tensionSum: number;
  tensionSamples: number;
  groupContact: number;
  fires: number;
  projectiles: number;
  witnessedNegative: number;
  witnessedPositive: number;
  evacuatedCivs: number;
}

export const SIM_DT = 1 / 20;

export class Simulation {
  readonly map: CityMap;
  readonly nav: NavGrid;
  readonly navVeh: NavGrid;
  readonly rng: Rng;
  readonly mission: MissionDef;
  readonly profile: Profile;
  readonly bus = new EventBus<SimEvents>();
  readonly director: MissionDirector;
  /** barrières temporaires (rendu + navigation) */
  readonly barriers: Rect[] = [];

  weather: Weather;
  time = 0;
  tick = 0;
  civs: Civilian[] = [];
  officers: Officer[] = [];
  units: Unit[] = [];
  vehicles: Vehicle[] = [];
  projectiles: Projectile[] = [];
  gas: GasCloud[] = [];
  fires: Fire[] = [];
  waterJets: WaterJet[] = [];
  civHash = new SpatialHash<Civilian>(4);
  copHash = new SpatialHash<Officer>(4);
  metrics: Metrics;
  tensionHistory: number[] = [];
  log: LogEntry[] = [];
  incidents: IncidentRecord[] = [];
  stats: Stats;
  warningsGiven = 0;
  lastWarningAt = -999;
  dispersalOrdered = false;
  incidentHeat = 0;
  riotTimer = 0;
  ended: { success: boolean; reason: string } | null = null;
  endAt = -1;
  nextId = 1;
  pathBudget = 0;
  /** commandes différées (panne radio) */
  delayed: { at: number; cmd: Command }[] = [];
  /** entrées temps réel (vue immersive / conduite) */
  input = { moveX: 0, moveZ: 0, run: false, throttle: 0, steer: 0 };
  commanderId = -1;
  maxCrowd: number;
  private lastMetricsAt = 0;

  constructor(readonly opts: SimOptions) {
    this.mission = opts.mission;
    this.profile = opts.profile;
    this.rng = new Rng(opts.seed);
    this.weather = opts.weather;
    this.maxCrowd = opts.maxCrowd;
    this.map = buildValmontMap(1337);
    // barrières de protection propres à la mission (tribune officielle : une seule entrée au sud)
    if (opts.mission.objectives.some((o) => o.zone === 'vip')) {
      this.barriers.push(rect(-10, -30.4, 10, -29.6), rect(-10.4, -30, -9.6, -17), rect(9.6, -30, 10.4, -17), rect(-10, -17.4, -2.5, -16.6), rect(2.5, -17.4, 10, -16.6));
    }
    this.nav = new NavGrid(this.map, 0.6, this.barriers);
    this.navVeh = new NavGrid(this.map, 1.8, [this.map.gate, ...this.barriers]);
    this.metrics = {
      tension: 10, civilSafety: 100, agentState: 100, publicTrust: opts.mission.baseTrust, procedure: 100, cost: 0, efficiency: 100, media: opts.mission.baseTrust,
    };
    this.stats = {
      arrestsJustified: 0, arrestsWrong: 0, forceUses: 0, gasUsed: 0, waterUsed: 0, pushes: 0, warnings: 0, civInjured: 0, civSerious: 0, civTreated: 0,
      officersDown: 0, officerInjuries: 0, intrusions: {}, journalistsInjured: 0, faults: 0, mediationSeconds: 0, peakTension: 0, tensionSum: 0,
      tensionSamples: 0, groupContact: 0, fires: 0, projectiles: 0, witnessedNegative: 0, witnessedPositive: 0, evacuatedCivs: 0,
    };
    this.spawnPolice(opts.deployment);
    this.director = new MissionDirector(this);
    this.director.init();
    this.addLog('radio', `PC Valmont à toutes les unités : début de l’opération « ${this.mission.title} ».`);
  }

  // ─────────────────────────────────────────────── Horloge
  get clockMinutes(): number {
    return this.mission.startHour * 60 + this.time * this.mission.timeScale;
  }
  get clock(): string {
    return formatClock(this.clockMinutes);
  }
  /** facteur de nuit 0 (jour) .. 1 (nuit) */
  get nightFactor(): number {
    const h = (this.clockMinutes / 60) % 24;
    if (h >= 7.5 && h <= 18.5) return 0;
    if (h > 18.5 && h < 21) return (h - 18.5) / 2.5;
    if (h >= 21 || h < 5.5) return 1;
    return 1 - (h - 5.5) / 2;
  }

  // ─────────────────────────────────────────────── Création des forces
  private spawnPolice(dep: Deployment) {
    const staging = this.map.zones.find((z) => z.id === 'staging')!.rect;
    // commandant (avatar du joueur)
    const cmdUnit: Unit = this.makeUnit('cmd', 'Commandement', 'AUTORITÉ', 'command', '#f8fafc');
    cmdUnit.anchor = { x: 0, z: 40 };
    cmdUnit.target = { ...cmdUnit.anchor };
    cmdUnit.facing = Math.PI;
    cmdUnit.formation = 'column';
    const cmd = this.makeOfficer({
      personnelId: 'CMD', name: this.profile.commander, matricule: 'CDT-0001', grade: 'Commandant d’opération', specialty: 'transmissions',
      experience: 70, discipline: 95, equipment: ['casque', 'megaphone', 'camera', 'trousse'], history: ['Officier responsable du dispositif.'],
    }, cmdUnit, true);
    cmd.isCommander = true;
    this.commanderId = cmd.id;
    this.units.push(cmdUnit);

    let col = 0;
    for (const uid of dep.unitIds) {
      const tpl = UNIT_TEMPLATES.find((t) => t.id === uid);
      const rec = this.profile.units.find((u) => u.id === uid);
      if (!tpl || !rec) continue;
      const unit = this.makeUnit(tpl.id, tpl.name, tpl.callsign, tpl.kind, tpl.color);
      unit.trainings = [...rec.trainings];
      unit.formation = tpl.kind === 'mediation' ? 'spread' : 'line';
      unit.posture = tpl.kind === 'mediation' ? 'dialogue' : 'vigilance';
      const ax = -22 + (col % 5) * 11;
      const az = 50 + Math.floor(col / 5) * 9;
      col++;
      unit.anchor = { x: ax, z: az };
      unit.target = { ...unit.anchor };
      unit.facing = Math.PI; // face au nord
      const members = this.profile.personnel.filter((p) => p.unitId === uid && p.unavailable <= 0);
      members.sort((a, b) => Number(b.isLeader) - Number(a.isLeader));
      for (const p of members) {
        const loadout = rec.loadout.filter((e) => EQUIPMENT[e] && !EQUIPMENT[e].consumable);
        this.makeOfficer({
          personnelId: p.id, name: p.name, matricule: p.matricule, grade: p.grade, specialty: p.specialty, experience: p.experience,
          discipline: Math.min(100, p.discipline + (unit.trainings.includes('stress') ? 20 : 0)), equipment: loadout, history: p.history.slice(-6),
          fatigue: p.fatigue, health: p.health,
        }, unit, false);
      }
      if (unit.memberIds.length === 0) continue;
      unit.leaderId = unit.memberIds[0];
      this.officers.find((o) => o.id === unit.leaderId)!.isLeader = true;
      this.units.push(unit);
    }

    // véhicules alignés dans la zone de regroupement
    let vi = 0;
    for (const fid of dep.vehicleIds) {
      const rec = this.profile.fleet.find((f) => f.id === fid);
      if (!rec) continue;
      const def = VEHICLES[rec.type];
      const x = staging.minX + 5 + (vi % 6) * 9.5;
      const z = staging.maxZ - 6 - Math.floor(vi / 6) * 10;
      vi++;
      this.vehicles.push({
        id: this.nextId++, type: rec.type, name: rec.name, fleetId: rec.id, x, z, heading: Math.PI, speed: 0, steer: 0,
        condition: rec.condition, fuel: rec.fuel, odometer: rec.odometer, path: [], pathIdx: 0, target: null, playerDriven: false,
        passengers: [], detainees: [], siren: false, lights: true, task: 'none', taskTarget: -1, wheelRot: 0, waterCooldown: 0, patients: 0,
      });
      void def;
    }
    // positionner les membres sur leurs emplacements initiaux
    for (const u of this.units) updateUnit(this, u, 0, true);
    for (const o of this.officers) {
      o.x = o.slot.x;
      o.z = o.slot.z;
      o.heading = o.slotHeading;
    }
  }

  makeUnit(id: string, name: string, callsign: string, kind: Unit['kind'], color: string): Unit {
    return {
      id, name, callsign, kind, color, memberIds: [], leaderId: -1, formation: 'line', posture: 'vigilance', order: 'hold',
      anchor: { x: 0, z: 0 }, target: { x: 0, z: 0 }, facing: 0, path: [], pathIdx: 0, trainings: [], orderTime: 0, pressure: 0,
      radioDelayUntil: 0, vehicleId: -1,
    };
  }

  makeOfficer(
    p: { personnelId: string; name: string; matricule: string; grade: string; specialty: Officer['specialty']; experience: number; discipline: number; equipment: Officer['equipment']; history: string[]; fatigue?: number; health?: number },
    unit: Unit,
    leader: boolean,
  ): Officer {
    const o: Officer = {
      kind: 'cop', id: this.nextId++, personnelId: p.personnelId, unitId: unit.id, name: p.name, matricule: p.matricule, grade: p.grade,
      specialty: p.specialty, experience: p.experience, discipline: p.discipline, fatigue: p.fatigue ?? 0, health: p.health ?? 100, stress: 10,
      equipment: [...p.equipment], history: [...p.history], isLeader: leader, isCommander: false, x: unit.anchor.x, z: unit.anchor.z, vx: 0, vz: 0,
      heading: unit.facing, state: 'formation', slot: { ...unit.anchor }, slotHeading: unit.facing, manualTarget: null, targetId: -1, path: [],
      pathIdx: 0, stateTime: 0, vehicleId: -1, animPhase: this.rng.range(0, 6), anim: 'idle', hitsTaken: 0, arrests: 0, aidGiven: 0, faults: 0,
      lastReport: -100,
    };
    this.officers.push(o);
    this.copById.set(o.id, o);
    unit.memberIds.push(o.id);
    return o;
  }

  // ─────────────────────────────────────────────── Accès
  private civById = new Map<number, Civilian>();
  private copById = new Map<number, Officer>();
  civ(id: number) {
    return this.civById.get(id);
  }
  cop(id: number) {
    return this.copById.get(id);
  }
  unit(id: string) {
    return this.units.find((u) => u.id === id);
  }
  vehicle(id: number) {
    return this.vehicles.find((v) => v.id === id);
  }
  addCiv(c: Civilian) {
    this.civs.push(c);
    this.civById.set(c.id, c);
  }
  get commander(): Officer | undefined {
    return this.cop(this.commanderId);
  }

  // ─────────────────────────────────────────────── Journal & incidents
  addLog(level: LogLevel, text: string, pos?: Vec2) {
    const e: LogEntry = { t: this.time, clock: this.clock, level, text, pos };
    this.log.push(e);
    if (this.log.length > 300) this.log.shift();
    this.bus.emit('log', e);
    if (level === 'radio') this.bus.emit('radio', { text });
  }

  alert(text: string, level: 'warn' | 'alert' | 'good', pos?: Vec2) {
    this.addLog(level === 'good' ? 'good' : level, text, pos);
    this.bus.emit('alert', { text, level, pos });
  }

  /** Un incident est-il vu par un journaliste (à moins de 25 m) ? */
  witnessed(pos: Vec2): boolean {
    for (const c of this.civs) {
      if (c.profile === 'journalist' && c.state !== 'gone' && c.state !== 'injured' && dist(c, pos) < 25) return true;
    }
    return false;
  }

  addIncident(kind: IncidentRecord['kind'], severity: 1 | 2 | 3, text: string, pos?: Vec2, officer?: string) {
    const witnessed = pos ? this.witnessed(pos) : false;
    this.incidents.push({ t: this.time, clock: this.clock, kind, severity, text, officer, witnessed });
    if (witnessed && (kind === 'fault' || kind === 'force' || kind === 'injury')) this.stats.witnessedNegative += severity;
    if (witnessed && kind === 'good') this.stats.witnessedPositive += 1;
    return witnessed;
  }

  /** Modifie un indicateur (bornes 0..100) */
  adjust(key: 'publicTrust' | 'procedure', delta: number) {
    this.metrics[key] = clamp(this.metrics[key] + delta, 0, 100);
  }

  heat(amount: number) {
    this.incidentHeat = Math.min(60, this.incidentHeat + amount);
  }

  // ─────────────────────────────────────────────── Commandes
  dispatch(cmd: Command) {
    if (this.ended) return;
    // panne radio : délai sur les unités concernées
    if ('unitIds' in cmd) {
      const delayed = cmd.unitIds.some((id) => (this.unit(id)?.radioDelayUntil ?? 0) > this.time);
      if (delayed) {
        this.delayed.push({ at: this.time + 4, cmd });
        this.addLog('warn', 'Transmission dégradée : ordre relayé avec retard.');
        return;
      }
    }
    executeCommand(this, cmd);
  }

  // ─────────────────────────────────────────────── Boucle
  step() {
    if (this.ended && this.time > this.endAt) return;
    const dt = SIM_DT;
    this.time += dt;
    this.tick++;
    this.pathBudget = 8;

    for (let i = this.delayed.length - 1; i >= 0; i--) {
      if (this.delayed[i].at <= this.time) {
        executeCommand(this, this.delayed[i].cmd);
        this.delayed.splice(i, 1);
      }
    }

    // index spatiaux
    this.civHash.clear();
    for (const c of this.civs) if (c.state !== 'gone' && c.state !== 'detained') this.civHash.insert(c);
    this.copHash.clear();
    for (const o of this.officers) if (o.state !== 'embarked') this.copHash.insert(o);

    this.director.update(dt);

    for (const u of this.units) updateUnit(this, u, dt, false);
    for (const o of this.officers) updateOfficer(this, o, dt);
    const stagger = this.tick % 6;
    for (const c of this.civs) {
      if (c.state === 'gone') continue;
      if (c.id % 6 === stagger) civDecide(this, c, dt * 6);
      updateCivilian(this, c, dt);
    }
    for (const v of this.vehicles) updateVehicle(this, v, dt);
    this.updateEffects(dt);

    if (this.time - this.lastMetricsAt >= 0.5) {
      this.updateMetrics(this.time - this.lastMetricsAt);
      this.lastMetricsAt = this.time;
    }
    // nettoyage périodique des civils partis
    if (this.tick % 200 === 0) {
      const before = this.civs.length;
      this.civs = this.civs.filter((c) => c.state !== 'gone');
      if (this.civs.length !== before) {
        this.civById.clear();
        for (const c of this.civs) this.civById.set(c.id, c);
      }
    }
  }

  private updateEffects(dt: number) {
    // projectiles balistiques
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.life -= dt;
      let done = p.y <= 0.05 || p.life <= 0;
      if (p.y < 2 && p.vy < 0) {
        const near = this.copHash.query(p.x, p.z, 0.7, []);
        for (const o of near) {
          if (o.state === 'incapacitated' || o.state === 'embarked') continue;
          this.hitOfficer(o, p.from);
          done = true;
          break;
        }
      }
      if (done) {
        this.projectiles.splice(i, 1);
      }
    }
    // nuages lacrymogènes : dérive au vent
    for (let i = this.gas.length - 1; i >= 0; i--) {
      const g = this.gas[i];
      g.life -= dt;
      g.radius = Math.min(9, g.radius + dt * 0.6);
      g.x += 0.25 * dt;
      g.z -= 0.1 * dt;
      if (g.life <= 0) this.gas.splice(i, 1);
    }
    // feux
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      const copsNear = this.copHash.query(f.x, f.z, 3, []).filter((o) => o.state !== 'incapacitated').length;
      if (copsNear > 0) f.extinguishing += dt * copsNear;
      if (f.extinguishing > 8) f.intensity -= dt * 0.25;
      else f.intensity = Math.min(1, f.intensity + dt * 0.012);
      if (f.shopId >= 0) {
        const shop = this.map.shops[f.shopId];
        shop.damage = Math.min(1, shop.damage + dt * 0.004 * f.intensity);
      }
      this.heat(dt * 0.08 * f.intensity);
      if (f.intensity <= 0) {
        this.fires.splice(i, 1);
        this.addLog('good', 'Feu maîtrisé.');
      }
    }
    for (let i = this.waterJets.length - 1; i >= 0; i--) {
      this.waterJets[i].life -= dt;
      if (this.waterJets[i].life <= 0) this.waterJets.splice(i, 1);
    }
  }

  hitOfficer(o: Officer, fromCiv: number) {
    let dmg = this.rng.range(6, 14);
    if (o.equipment.includes('casque')) dmg *= 0.75;
    if (o.equipment.includes('bouclier')) dmg *= 0.6;
    if (o.equipment.includes('protections')) dmg *= 0.8;
    o.health = Math.max(0, o.health - dmg);
    o.stress = Math.min(100, o.stress + 9);
    o.hitsTaken++;
    this.stats.projectiles++;
    this.heat(1.2);
    const c = this.civ(fromCiv);
    if (c) c.offence = Math.min(1, c.offence + 0.35);
    this.bus.emit('hit', { x: o.x, z: o.z, officer: true });
    if (o.health < 35 && o.health + dmg >= 35) {
      this.addLog('radio', `${this.unit(o.unitId)?.callsign} : agent ${o.name} touché, il se replie.`, o);
    }
  }

  injureCiv(c: Civilian, amount: number, cause: string) {
    if (c.state === 'gone' || c.state === 'detained') return;
    const wasInjured = c.state === 'injured';
    c.health = Math.max(0, c.health - amount);
    if (c.health <= 30 && !wasInjured) {
      c.state = 'injured';
      c.stateTime = 0;
      c.path = [];
      c.goal = null;
      c.treated = false;
      this.stats.civInjured++;
      if (c.profile === 'journalist') this.stats.journalistsInjured++;
      this.heat(4);
      this.adjust('publicTrust', -2);
      this.addIncident('injury', 2, `${c.name} blessé(e) (${cause}).`, c);
      this.alert(`Blessé signalé : ${c.name} (${cause})`, 'warn', c);
    }
    if (c.health <= 10 && !c.serious) {
      c.serious = true;
      this.stats.civSerious++;
      this.adjust('publicTrust', -4);
      this.addIncident('injury', 3, `${c.name} : état grave.`, c);
      this.alert(`Blessé grave : ${c.name}`, 'alert', c);
    }
  }

  // ─────────────────────────────────────────────── Indicateurs
  private updateMetrics(dt: number) {
    const m = this.metrics;
    let angerSum = 0;
    let n = 0;
    let active = 0;
    let injuredOpen = 0;
    for (const c of this.civs) {
      if (c.state === 'gone' || c.state === 'detained') continue;
      if (c.profile !== 'passerby' && c.profile !== 'journalist') {
        angerSum += c.anger;
        n++;
      }
      if (c.state === 'throw' || c.state === 'vandalize' || c.state === 'confront') active++;
      if (c.state === 'injured' && !c.treated) injuredOpen++;
    }
    const avgAnger = n ? angerSum / n : 0;
    let pressure = 0;
    let pu = 0;
    for (const u of this.units) {
      if (u.kind === 'command') continue;
      pressure += u.pressure;
      pu++;
    }
    pressure = pu ? pressure / pu : 0;
    this.incidentHeat *= Math.exp(-dt / 35);
    const target = 100 * (0.62 * avgAnger + 0.23 * Math.min(1, active / 10) + 0.15 * pressure) + this.incidentHeat;
    m.tension = clamp(m.tension + (target - m.tension) * (1 - Math.exp(-dt / 5)), 0, 100);
    this.stats.peakTension = Math.max(this.stats.peakTension, m.tension);
    this.stats.tensionSum += m.tension * dt;
    this.stats.tensionSamples += dt;
    if (this.time >= this.tensionHistory.length * 5) this.tensionHistory.push(Math.round(m.tension));

    // sécurité des civils
    m.civilSafety = clamp(100 - this.stats.civInjured * 3 - this.stats.civSerious * 12 - injuredOpen * 4 - this.stats.journalistsInjured * 3, 0, 100);
    // état des agents
    let st = 0;
    let no = 0;
    for (const o of this.officers) {
      if (o.isCommander) continue;
      st += o.health * 0.5 + (100 - o.fatigue) * 0.25 + (100 - o.stress) * 0.25;
      no++;
    }
    m.agentState = no ? st / no : 100;
    // dérive lente de la confiance avec les dégâts non maîtrisés
    const shopDmg = this.shopDamagePct();
    if (shopDmg > 20) this.adjust('publicTrust', -dt * 0.03);
    // coût
    m.cost = this.director.costSoFar();
    m.efficiency = this.director.efficiency();
    m.media = clamp(m.publicTrust + this.stats.witnessedPositive * 2 - this.stats.witnessedNegative * 3, 0, 100);

    // perte de contrôle
    if (m.tension >= 95) this.riotTimer += dt;
    else this.riotTimer = Math.max(0, this.riotTimer - dt * 0.5);
    if (this.riotTimer > 30) this.finish(false, 'Débordement généralisé : la situation est hors de contrôle.');
    if (m.procedure <= 15) this.finish(false, 'Relevé(e) de commandement : manquements graves et répétés aux procédures.');
    const down = this.officers.filter((o) => !o.isCommander && o.state === 'incapacitated').length;
    const total = this.officers.filter((o) => !o.isCommander).length;
    if (total > 0 && down / total >= 0.5) this.finish(false, 'La moitié des effectifs est hors de combat : retrait du dispositif.');
  }

  shopDamagePct(): number {
    let s = 0;
    for (const sh of this.map.shops) s += sh.damage;
    return clamp((s / Math.max(1, this.map.shops.length * 0.35)) * 100, 0, 100);
  }

  inZone(p: Vec2, zoneId: string): boolean {
    const z = this.map.zones.find((zz) => zz.id === zoneId);
    return !!z && pointInRect(p, z.rect);
  }

  finish(success: boolean, reason: string) {
    if (this.ended) return;
    this.ended = { success, reason };
    this.endAt = this.time + 0.1;
    this.addLog(success ? 'good' : 'alert', `FIN DE MISSION – ${reason}`);
    this.bus.emit('end', { success, reason });
  }

  /** Demande de chemin A* soumise à un budget par tick (évite les pics CPU). */
  requestPath(from: Vec2, to: Vec2, force = false): Vec2[] | null | undefined {
    if (!force && this.pathBudget <= 0) return undefined;
    this.pathBudget--;
    return this.nav.findPath(from, to);
  }
}
