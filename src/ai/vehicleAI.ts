import { approachAngle, dist, headingOf, wrapAngle } from '../core/math';
import { VEHICLES } from '../data/vehicles';
import type { Simulation } from '../sim/Simulation';
import type { Civilian, Vehicle } from '../sim/types';

const tmpCivs: Civilian[] = [];

/**
 * Véhicules : conduite autonome (suivi de chemin sur la grille véhicules, freinage devant les piétons)
 * ou conduite manuelle (ZQSD / flèches) avec collisions, consommation et usure.
 */
export function updateVehicle(sim: Simulation, v: Vehicle, dt: number): void {
  const def = VEHICLES[v.type];
  v.waterCooldown = Math.max(0, v.waterCooldown - dt);
  let throttle = 0;
  let steerTarget = 0;

  if (v.playerDriven) {
    throttle = sim.input.throttle;
    steerTarget = -sim.input.steer;
  } else {
    // suivi de chemin
    while (v.pathIdx < v.path.length && dist(v.path[v.pathIdx], v) < (v.pathIdx === v.path.length - 1 ? 2 : 4)) v.pathIdx++;
    const next = v.pathIdx < v.path.length ? v.path[v.pathIdx] : null;
    if (next) {
      const want = headingOf(next.x - v.x, next.z - v.z);
      const diff = wrapAngle(want - v.heading);
      steerTarget = Math.max(-1, Math.min(1, diff * 1.6));
      const remaining = dist(v, v.path[v.path.length - 1]);
      const turnSlow = Math.abs(diff) > 0.6 ? 0.35 : 1;
      const desired = Math.min(def.maxSpeed * turnSlow, remaining * 0.8 + 1);
      throttle = v.speed < desired ? 1 : -0.6;
      if (Math.abs(diff) > 2.2 && v.speed < 1.5) {
        // demi-tour : marche arrière courte
        throttle = -0.6;
        steerTarget = -steerTarget;
      }
    } else {
      throttle = v.speed > 0.1 ? -1 : v.speed < -0.1 ? 1 : 0;
      if (v.target && v.path.length) {
        v.path = [];
        v.target = null;
        if (v.task === 'evacuate') onArrival(sim, v);
        else if (v.task === 'return') v.task = 'none';
      }
    }
    // freinage devant des piétons
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const probe = sim.civHash.query(v.x + fx * 5, v.z + fz * 5, 3.2, tmpCivs);
    if (probe.length && v.speed > 0) throttle = -1.5;
    for (const o of sim.officers) {
      if (o.state === 'embarked') continue;
      if (Math.abs(o.x - (v.x + fx * 5)) < 2.6 && Math.abs(o.z - (v.z + fz * 5)) < 2.6 && v.speed > 0) throttle = -1.5;
    }
  }

  if (v.fuel <= 0) throttle = Math.min(0, throttle);
  // dynamique simplifiée (modèle bicyclette)
  if (throttle > 0) v.speed += def.accel * throttle * dt;
  else if (throttle < 0) v.speed += (v.speed > 0 ? 7 : def.accel * 0.6) * throttle * dt;
  else v.speed *= 1 - dt * 0.8;
  v.speed = Math.max(-4, Math.min(def.maxSpeed, v.speed));
  v.steer += (steerTarget - v.steer) * Math.min(1, dt * 5);
  const wheelBase = def.length * 0.6;
  const yawRate = (v.speed / wheelBase) * Math.tan(v.steer * 0.55);
  v.heading = wrapAngle(v.heading + yawRate * dt);
  const nx = v.x + Math.sin(v.heading) * v.speed * dt;
  const nz = v.z + Math.cos(v.heading) * v.speed * dt;
  // collisions : coins avant/arrière contre les bâtiments
  const ok = footprintFree(sim, nx, nz, v.heading, def.length, def.width);
  if (ok) {
    v.x = nx;
    v.z = nz;
  } else {
    if (Math.abs(v.speed) > 4) {
      v.condition = Math.max(0, v.condition - Math.abs(v.speed) * 0.6);
      sim.director.extraCost += 150;
      sim.addLog('warn', `${v.name} : choc contre un obstacle (état ${Math.round(v.condition)} %).`);
    }
    v.speed *= -0.25;
  }
  const moved = Math.abs(v.speed) * dt;
  v.odometer += moved / 1000;
  v.fuel = Math.max(0, v.fuel - (moved / 100000) * def.consumption);
  v.condition = Math.max(0, v.condition - moved * 0.00002);
  v.wheelRot += v.speed * dt / 0.45;

  // collision piétons (conduite manuelle à vitesse excessive)
  if (Math.abs(v.speed) > 3.5) {
    for (const c of sim.civHash.query(v.x, v.z, def.length * 0.5, tmpCivs)) {
      if (c.state === 'injured' || c.state === 'detained') continue;
      sim.injureCiv(c, 35, 'heurté(e) par un véhicule de police');
      sim.adjust('procedure', -15);
      sim.adjust('publicTrust', -10);
      sim.addIncident('fault', 3, `${v.name} a heurté ${c.name}.`, c);
      sim.alert(`Accident : ${v.name} a heurté un piéton !`, 'alert', c);
      v.speed = 0;
    }
  }

  // évacuation sanitaire : embarquer les blessés pris en charge à proximité
  if (v.type === 'medic' && Math.abs(v.speed) < 0.5) {
    for (const c of sim.civs) {
      if (c.state === 'injured' && c.treated && dist(c, v) < 7) {
        c.state = 'gone';
        v.patients++;
        sim.addLog('good', `${v.name} : ${c.name} évacué(e) vers l’hôpital.`);
      }
    }
    for (const o of sim.officers) {
      if ((o.state === 'resting' || o.state === 'retreating') && o.health < 40 && dist(o, v) < 7) {
        o.health = Math.max(o.health, 45);
      }
    }
  }

  // sirène : légère hausse de tension si elle reste active en zone calme
  if (v.siren && sim.tick % 40 === 0 && sim.metrics.tension < 50) {
    const near = sim.civHash.query(v.x, v.z, 25, tmpCivs);
    for (const c of near) c.fear = Math.min(1, c.fear + 0.01);
  }
  v.steer = Math.max(-1, Math.min(1, v.steer));
  void approachAngle;
}

function onArrival(sim: Simulation, v: Vehicle) {
  v.task = 'none';
  sim.addLog('radio', `${v.name} sur place.`);
}

export function footprintFree(sim: Simulation, x: number, z: number, heading: number, length: number, width: number): boolean {
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  const rx = Math.cos(heading);
  const rz = -Math.sin(heading);
  const hl = length / 2;
  const hw = width / 2;
  for (const [a, b] of [[hl, hw], [hl, -hw], [-hl, hw], [-hl, -hw], [hl, 0]]) {
    const px = x + fx * a + rx * b;
    const pz = z + fz * a + rz * b;
    if (Math.abs(px) > sim.map.half - 1 || Math.abs(pz) > sim.map.half - 1) return false;
    if (!sim.nav.isWalkable(px, pz)) {
      // la grille piétons inclut une marge : on vérifie les bâtiments réels
      if (sim.map.buildings.some((bd) => px > bd.rect.minX && px < bd.rect.maxX && pz > bd.rect.minZ && pz < bd.rect.maxZ)) return false;
      if (sim.map.obstacles.some((r) => px > r.minX && px < r.maxX && pz > r.minZ && pz < r.maxZ)) return false;
    }
  }
  return true;
}
