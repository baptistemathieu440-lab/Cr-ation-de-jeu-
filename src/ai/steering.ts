import { approachAngle, headingOf } from '../core/math';
import type { Simulation } from '../sim/Simulation';
import type { Civilian, Officer } from '../sim/types';

const tmpCivs: Civilian[] = [];
const tmpCops: Officer[] = [];

export interface Mover {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
}

export interface SteerOpts {
  /** masse relative : plus elle est grande, moins l’agent est poussé */
  mass: number;
  /** distance de confort aux policiers (civils) */
  copSpace: number;
  isCop: boolean;
  accel?: number;
}

/**
 * Pilotage local : recherche de cible + séparation + évitement de véhicules +
 * glissement le long des obstacles de la grille. Retourne la vitesse effective.
 */
export function steer(sim: Simulation, a: Mover, tx: number, tz: number, maxSpeed: number, dt: number, o: SteerOpts): number {
  let dx = tx - a.x;
  let dz = tz - a.z;
  const d = Math.hypot(dx, dz);
  let desX = 0;
  let desZ = 0;
  if (d > 0.15) {
    const s = d < 1.5 ? maxSpeed * Math.max(0.25, d / 1.5) : maxSpeed;
    desX = (dx / d) * s;
    desZ = (dz / d) * s;
  }
  // séparation
  let sx = 0;
  let sz = 0;
  const civs = sim.civHash.query(a.x, a.z, 1.1, tmpCivs);
  for (const c of civs) {
    if (c.id === a.id || c.state === 'injured') continue;
    const ex = a.x - c.x;
    const ez = a.z - c.z;
    const dd = Math.hypot(ex, ez) || 0.01;
    const r = 0.75;
    if (dd < r) {
      const k = ((r - dd) / r) * 2.4 / o.mass;
      sx += (ex / dd) * k;
      sz += (ez / dd) * k;
    }
  }
  const cops = sim.copHash.query(a.x, a.z, Math.max(1.2, o.copSpace), tmpCops);
  for (const c of cops) {
    if (c.id === a.id || c.state === 'embarked') continue;
    const ex = a.x - c.x;
    const ez = a.z - c.z;
    const dd = Math.hypot(ex, ez) || 0.01;
    const r = o.isCop ? 0.8 : Math.max(0.95, o.copSpace);
    if (dd < r) {
      const k = ((r - dd) / r) * (o.isCop ? 2.2 : 4.5) / o.mass;
      sx += (ex / dd) * k;
      sz += (ez / dd) * k;
    }
  }
  // véhicules (cercle approximatif)
  for (const v of sim.vehicles) {
    const ex = a.x - v.x;
    const ez = a.z - v.z;
    const dd = Math.hypot(ex, ez) || 0.01;
    const r = 3.4;
    if (dd < r) {
      const k = ((r - dd) / r) * 5;
      sx += (ex / dd) * k;
      sz += (ez / dd) * k;
    }
  }
  const acc = Math.min(1, (o.accel ?? 6) * dt);
  a.vx += (desX + sx - a.vx) * acc;
  a.vz += (desZ + sz - a.vz) * acc;
  const sp = Math.hypot(a.vx, a.vz);
  const cap = maxSpeed + 2.5;
  if (sp > cap) {
    a.vx = (a.vx / sp) * cap;
    a.vz = (a.vz / sp) * cap;
  }
  const nx = a.x + a.vx * dt;
  const nz = a.z + a.vz * dt;
  if (sim.nav.isWalkable(nx, nz)) {
    a.x = nx;
    a.z = nz;
  } else if (sim.nav.isWalkable(nx, a.z)) {
    a.x = nx;
    a.vz *= 0.3;
  } else if (sim.nav.isWalkable(a.x, nz)) {
    a.z = nz;
    a.vx *= 0.3;
  } else {
    a.vx *= -0.2;
    a.vz *= -0.2;
    // éjecté d’un obstacle : rapprocher de la cellule libre la plus proche
    if (!sim.nav.isWalkable(a.x, a.z)) {
      const p = sim.nav.nearestWalkable(a.x, a.z, 3);
      if (p) {
        a.x += (p.x - a.x) * 0.2;
        a.z += (p.z - a.z) * 0.2;
      }
    }
  }
  const speed = Math.hypot(a.vx, a.vz);
  if (speed > 0.2) a.heading = approachAngle(a.heading, headingOf(a.vx, a.vz), dt * 8);
  return speed;
}

/** Suit un chemin (liste de points) ; retourne true quand la fin est atteinte. */
export function followPath(agent: { x: number; z: number; path: { x: number; z: number }[]; pathIdx: number }, reach = 1.2): { x: number; z: number } | null {
  while (agent.pathIdx < agent.path.length) {
    const p = agent.path[agent.pathIdx];
    const last = agent.pathIdx === agent.path.length - 1;
    if (Math.hypot(p.x - agent.x, p.z - agent.z) < (last ? 0.6 : reach)) agent.pathIdx++;
    else return p;
  }
  return null;
}
