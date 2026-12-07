import { clamp01, dist, headingOf, type Vec2 } from '../core/math';
import type { Simulation } from '../sim/Simulation';
import type { Civilian, Officer } from '../sim/types';
import { followPath, steer } from './steering';

/**
 * IA des civils : modèle émotionnel (colère / peur), contagion locale,
 * sélection de comportement par priorités, puis pilotage.
 * La décision est échelonnée (1 civil sur 6 par tick) ; le mouvement est calculé à chaque tick.
 */

const tmpCivs: Civilian[] = [];
const tmpCops: Officer[] = [];

function isParticipant(c: Civilian) {
  return c.profile !== 'passerby' && c.profile !== 'journalist';
}

export function civDecide(sim: Simulation, c: Civilian, dt: number): void {
  if (c.state === 'gone' || c.state === 'detained') return;
  c.cooldown = Math.max(0, c.cooldown - dt);

  // ── Blessé : dégradation si non pris en charge
  if (c.state === 'injured') {
    if (!c.treated) {
      c.health = Math.max(0, c.health - dt * 0.22);
      if (c.health <= 10) sim.injureCiv(c, 0, 'état qui s’aggrave');
    }
    return;
  }

  // ── Perceptions
  const nb = sim.civHash.query(c.x, c.z, 6, tmpCivs);
  let nAnger = 0;
  let nFear = 0;
  let nCount = 0;
  for (const o of nb) {
    if (o === c || o.state === 'injured') continue;
    nAnger += o.anger;
    nFear += o.fear;
    nCount++;
  }
  if (nCount) {
    nAnger /= nCount;
    nFear /= nCount;
  }
  const cops = sim.copHash.query(c.x, c.z, 14, tmpCops);
  let nearestCop: Officer | null = null;
  let nearestD = Infinity;
  let firmNear = 0;
  let mediation = 0;
  let pushNear = false;
  for (const o of cops) {
    if (o.state === 'incapacitated' || o.state === 'embarked') continue;
    const d = dist(o, c);
    if (d < nearestD) {
      nearestD = d;
      nearestCop = o;
    }
    const u = sim.unit(o.unitId);
    if (!u) continue;
    if (d < 9) {
      if (u.posture === 'fermete') firmNear++;
      else if (u.posture === 'dialogue') firmNear -= 0.3;
      if (u.order === 'push' && d < 4) pushNear = true;
    }
    if (o.state === 'mediating') {
      const r = o.equipment.includes('megaphone') ? 13 : 9;
      if (d < r) {
        let eff = o.specialty === 'mediation' ? 2 : 1;
        if (u.trainings.includes('deesc')) eff *= 1.3;
        if (u.kind === 'mediation') eff *= 1.3;
        mediation += eff;
      }
    }
  }
  firmNear = Math.max(-2, Math.min(6, firmNear));

  const T = sim.metrics.tension / 100;
  const tr = c.traits;
  // ── Colère
  let baseline = tr.aggression * (0.3 + 0.55 * T);
  if (c.groupTag === 'counter') baseline += 0.15;
  // les perturbateurs viennent chercher l’incident : leur colère monte d’elle-même
  if (c.profile === 'agitator') baseline = Math.max(baseline, 0.45 + 0.4 * T + Math.min(0.25, sim.time / 1200));
  else if (c.profile === 'hostile') baseline += 0.08 + Math.min(0.12, sim.time / 2400);
  const contagion = tr.conformity * 0.22 * (nAnger - c.anger);
  let dA = c.profile === 'agitator' ? (baseline - c.anger) * 0.12 + Math.max(0, contagion) : (baseline - c.anger) * 0.05 + contagion;
  dA += firmNear * 0.012 * (0.4 + tr.aggression);
  if (pushNear) dA += 0.08 * (tr.aggression + 0.2);
  if (mediation > 0) dA -= (c.anger > 0.85 ? 0.025 : 0.09) * Math.min(3, mediation) * (1.1 - tr.aggression * 0.5);
  // frustration : cortège bloqué
  if (c.state === 'march' && c.goal && dist(c, c.goal) > 7) dA += 0.02;
  // présence d’un groupe adverse
  if (c.groupTag === 'counter' || (c.profile === 'supporter' && c.groupTag === 'main')) {
    for (const o of nb) {
      if (o.groupTag !== c.groupTag && (o.groupTag === 'counter' || c.groupTag === 'counter') && o.profile !== 'passerby') {
        dA += 0.05;
        break;
      }
    }
  }
  // ── Peur
  let dF = (tr.fearfulness * 0.12 - c.fear) * 0.08 + tr.conformity * 0.3 * (nFear - c.fear);
  if (pushNear) dF += 0.12 * (1 - tr.aggression);
  if (firmNear > 2) dF += 0.01 * tr.fearfulness;
  if (mediation > 0) dF -= 0.04;
  for (const g of sim.gas) {
    const d = dist(g, c);
    if (d < g.radius) {
      dF += 0.6 * (1 - tr.aggression * 0.5);
      if (c.profile === 'hostile' || c.profile === 'agitator' || c.profile === 'determined') dA += 0.12;
      const vuln = c.profile === 'worried' || c.profile === 'passerby' || c.look.child || c.age > 65 ? 2.2 : 1;
      sim.injureCiv(c, dt * 1.6 * vuln, 'intoxication lacrymogène');
    } else if (d < g.radius + 8) {
      dF += 0.1 * tr.fearfulness;
    }
  }
  for (const f of sim.fires) {
    if (dist(f, c) < 10) dF += 0.05 * tr.fearfulness * f.intensity;
  }
  for (const w of sim.waterJets) {
    const v = sim.vehicle(w.vehicleId);
    if (!v) continue;
    const dx = c.x - v.x;
    const dz = c.z - v.z;
    const d = Math.hypot(dx, dz);
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const along = dx * fx + dz * fz;
    const lat = Math.abs(dx * fz - dz * fx);
    if (along > 2 && along < 26 && lat < 2 + along * 0.25) {
      dF += 0.5;
      c.vx += fx * 6;
      c.vz += fz * 6;
      if (d < 10) sim.injureCiv(c, dt * 1.2, 'jet du lanceur d’eau');
    }
  }
  c.anger = clamp01(c.anger + dA * dt);
  c.fear = clamp01(c.fear + dF * dt);

  if (c.state === 'evacuate' || (c.state === 'disperse' && c.fear < 0.8)) {
    return; // engagé dans la sortie
  }
  if (c.state === 'resist') {
    if (c.stateTime > 9) setState(c, 'idle'); // essoufflé, renonce
    return;
  }

  // ── Évacuation demandée par une unité proche
  for (const o of cops) {
    const u = sim.unit(o.unitId);
    if (!u || u.order !== 'evacuate' || dist(o, c) > 14) continue;
    const comply = c.profile === 'agitator' ? 0.02 : c.profile === 'hostile' ? 0.15 : 0.6 - c.anger * 0.4 + c.fear * 0.3;
    if (sim.rng.chance(comply * dt)) {
      setState(c, 'evacuate');
      sim.stats.evacuatedCivs++;
      return;
    }
    break;
  }

  // ── Sélection du comportement (priorités)
  if (c.fear > 0.75 && c.state !== 'flee') {
    setState(c, 'flee');
    return;
  }
  if (c.state === 'flee') {
    if (c.fear < 0.4) setState(c, isParticipant(c) && c.traits.commitment > 0.5 ? 'idle' : 'disperse');
    else if (c.stateTime > 25) setState(c, 'disperse');
    return;
  }

  const phase = sim.director.phase.kind;
  if (phase === 'disperse' && isParticipant(c) && c.anger < 0.6) {
    setState(c, 'disperse');
    return;
  }

  // journalistes
  if (c.profile === 'journalist') {
    if (c.state !== 'film' && c.state !== 'wander') setState(c, 'film');
    return;
  }
  // passants
  if (c.profile === 'passerby') {
    if (sim.metrics.tension > 55 && c.fear > 0.3) setState(c, 'disperse');
    else if (c.state !== 'wander' && c.state !== 'idle') setState(c, 'wander');
    return;
  }

  // individus hostiles / perturbateurs
  const agi = c.profile === 'agitator';
  const hos = c.profile === 'hostile' || (c.profile === 'supporter' && c.anger > 0.75) || c.groupTag === 'counter';
  if ((agi && c.anger > 0.55) || (hos && c.anger > 0.72)) {
    // dégradations : vitrine proche non protégée
    if (agi && c.state !== 'confront' && c.state !== 'throw' && sim.rng.chance(0.35 * dt)) {
      const shop = nearestShop(sim, c, 35);
      if (shop >= 0) {
        c.targetShop = shop;
        setState(c, 'vandalize');
        return;
      }
    }
    if (c.state === 'vandalize') {
      const shop = sim.map.shops[c.targetShop];
      const guarded = sim.copHash.query(shop.front.x, shop.front.z, 7, tmpCops).length > 0;
      if (!guarded && shop.damage < 1 && c.stateTime < 30) return;
    }
    if (nearestCop && nearestD < 28) {
      if (c.state !== 'confront' && c.state !== 'throw') setState(c, 'confront');
      if (c.cooldown <= 0 && nearestD > 5 && nearestD < 20 && (agi || sim.rng.chance(0.25))) {
        throwProjectile(sim, c, nearestCop);
        c.cooldown = sim.rng.range(4, 9) * (agi ? 1 : 1.8);
      }
      // bousculade au contact
      if (nearestD < 1.4 && c.anger > 0.88 && sim.rng.chance(0.5 * dt)) {
        nearestCop.stress = Math.min(100, nearestCop.stress + 6);
        nearestCop.health = Math.max(0, nearestCop.health - 2);
        c.offence = Math.min(1, c.offence + 0.2);
        sim.heat(0.8);
      }
      return;
    }
    // cible symbolique : tenter d’entrer dans la zone protégée
    const goalZone = sim.director.intrusionTarget;
    if (goalZone && c.state !== 'confront' && sim.director.phase.kind === 'rally' && sim.rng.chance(0.15 * dt)) {
      setState(c, 'confront');
      c.goal = { x: goalZone.x + sim.rng.range(-3, 3), z: goalZone.z + sim.rng.range(-2, 2) };
      return;
    }
  } else if (c.state === 'confront' || c.state === 'throw' || c.state === 'vandalize') {
    setState(c, 'idle');
  }

  // comportement collectif selon la phase de la mission
  if (c.groupTag === 'counter') {
    if (c.state !== 'confront') setState(c, 'rally');
    return;
  }
  if (phase === 'gather') setState(c, sim.director.spawnKind === 'march' ? 'idle' : 'rally');
  else if (phase === 'march') setState(c, sim.director.marchArrived ? 'rally' : 'march');
  else if (phase === 'rally') {
    if (c.state !== 'rally' && c.state !== 'idle' && c.state !== 'wander') setState(c, 'rally');
    if (c.state === 'idle' || c.state === 'wander') setState(c, 'rally');
  } else if (phase === 'disperse') setState(c, 'disperse');
}

function setState(c: Civilian, s: Civilian['state']) {
  if (c.state === s) return;
  c.state = s;
  c.stateTime = 0;
  c.path = [];
  c.pathIdx = 0;
  c.goal = null;
  c.stuck = 0;
}

function nearestShop(sim: Simulation, c: Civilian, maxD: number): number {
  let best = -1;
  let bd = maxD;
  for (const s of sim.map.shops) {
    if (s.damage >= 1) continue;
    const d = dist(s.front, c);
    if (d < bd) {
      bd = d;
      best = s.id;
    }
  }
  return best;
}

function throwProjectile(sim: Simulation, c: Civilian, target: Officer) {
  const t = Math.max(0.5, dist(c, target) / 13);
  const err = (1 - Math.min(0.8, c.traits.aggression * 0.6)) * 2.2;
  const tx = target.x + sim.rng.range(-err, err);
  const tz = target.z + sim.rng.range(-err, err);
  const p = {
    id: sim.nextId++, x: c.x, y: 1.9, z: c.z, vx: (tx - c.x) / t, vy: (1.2 - 1.9) / t + 4.9 * t, vz: (tz - c.z) / t, from: c.id, life: t + 0.5,
  };
  sim.projectiles.push(p);
  sim.bus.emit('projectile', p);
  c.anim = 'throw';
  c.animPhase = 0;
  c.state = 'throw';
  c.stateTime = 0;
  c.offence = Math.min(1, c.offence + 0.25);
  sim.heat(0.6);
}

/** Point de destination selon l’état courant */
function goalFor(sim: Simulation, c: Civilian): Vec2 | null {
  const d = sim.director;
  switch (c.state) {
    case 'idle':
      if (d.spawnKind === 'march' && d.phase.kind === 'gather') return d.marchTarget(c);
      return c.goal;
    case 'march':
      return d.marchTarget(c);
    case 'rally':
      if (c.groupTag === 'counter') return d.counterTarget(c);
      return { x: d.rally.x + c.rallyOffset.x, z: d.rally.z + c.rallyOffset.z };
    case 'confront': {
      if (c.goal) return c.goal;
      const cops = sim.copHash.query(c.x, c.z, 28, tmpCops);
      let best: Officer | null = null;
      let bd = Infinity;
      for (const o of cops) {
        const dd = dist(o, c);
        if (dd < bd && o.state !== 'embarked') {
          bd = dd;
          best = o;
        }
      }
      if (!best) return null;
      const keep = c.profile === 'agitator' ? 9 : 4 + (1 - c.anger) * 6;
      if (bd < keep) return { x: c.x + ((c.x - best.x) / bd) * 2, z: c.z + ((c.z - best.z) / bd) * 2 };
      return { x: best.x + ((c.x - best.x) / bd) * keep, z: best.z + ((c.z - best.z) / bd) * keep };
    }
    case 'throw':
      return null;
    case 'vandalize':
      return sim.map.shops[c.targetShop]?.front ?? null;
    case 'film': {
      // se rapproche des points chauds en gardant ses distances
      const hot = d.hotspot();
      if (!hot) return { x: d.rally.x + c.rallyOffset.x * 1.4, z: d.rally.z + c.rallyOffset.z * 1.4 };
      const dd = dist(hot, c);
      if (dd < 9) return null;
      return { x: hot.x + ((c.x - hot.x) / dd) * 10, z: hot.z + ((c.z - hot.z) / dd) * 10 };
    }
    default:
      return c.goal;
  }
}

export function updateCivilian(sim: Simulation, c: Civilian, dt: number): void {
  c.stateTime += dt;
  if (c.state === 'gone') return;
  if (c.state === 'detained') {
    const esc = sim.cop(c.escortedBy);
    if (esc) {
      const bx = esc.x - Math.sin(esc.heading) * 0.8;
      const bz = esc.z - Math.cos(esc.heading) * 0.8;
      c.x += (bx - c.x) * Math.min(1, dt * 6);
      c.z += (bz - c.z) * Math.min(1, dt * 6);
      c.heading = esc.heading;
      c.anim = Math.hypot(esc.vx, esc.vz) > 0.3 ? 'cuffed' : 'cuffed';
      c.animPhase += dt * Math.hypot(esc.vx, esc.vz) * 3;
    }
    return;
  }
  if (c.state === 'injured') {
    c.anim = 'lie';
    c.vx = c.vz = 0;
    return;
  }

  // intrusions en zone protégée
  for (const zid of sim.director.protectedZones) {
    if (c.groupTag !== 'ambient' && c.profile !== 'journalist' && sim.inZone(c, zid)) {
      if (c.inZoneTime === 0) {
        sim.stats.intrusions[zid] = (sim.stats.intrusions[zid] ?? 0) + 1;
        c.offence = Math.min(1, c.offence + 0.5);
        sim.heat(5);
        sim.alert(`Intrusion dans la zone protégée : ${sim.map.zones.find((z) => z.id === zid)?.name}`, 'alert', c);
      }
      c.inZoneTime += dt;
    }
  }

  let speed = c.speed;
  let target: Vec2 | null = null;
  let copSpace = c.profile === 'agitator' || c.profile === 'hostile' ? 0.9 : 1.6 + c.fear * 2;

  switch (c.state) {
    case 'resist': {
      const cop = nearestCopOf(sim, c);
      speed = c.speed * (c.stateTime < 5 ? 2.1 : 1.1);
      if (cop) {
        const dx = c.x - cop.x;
        const dz = c.z - cop.z;
        const d = Math.hypot(dx, dz) || 1;
        target = { x: c.x + (dx / d) * 6, z: c.z + (dz / d) * 6 };
      }
      copSpace = 0.5;
      break;
    }
    case 'flee': {
      // fuir la menace la plus proche (police / gaz / feu)
      const threat = nearestThreat(sim, c);
      speed = c.speed * 2.3;
      if (threat) {
        const dx = c.x - threat.x;
        const dz = c.z - threat.z;
        const d = Math.hypot(dx, dz) || 1;
        target = { x: c.x + (dx / d) * 6, z: c.z + (dz / d) * 6 };
      }
      copSpace = 3;
      break;
    }
    case 'disperse':
    case 'evacuate': {
      if (!c.path.length && !c.pathPending) {
        const exit = sim.director.exitFor(c, c.state === 'evacuate');
        const p = sim.requestPath(c, exit);
        if (p === undefined) break;
        c.path = p ?? [exit];
        c.pathIdx = 0;
        c.goal = exit;
      }
      target = followPath(c, 1.6);
      speed = c.speed * (c.state === 'evacuate' ? 1.25 : 1.05) * (c.fear > 0.6 ? 1.6 : 1);
      if (!target || (c.goal && dist(c, c.goal) < 3)) {
        c.state = 'gone';
        return;
      }
      break;
    }
    case 'wander': {
      if (!c.goal || dist(c, c.goal) < 1.5 || c.stateTime > 60) {
        c.goal = sim.director.randomSidewalkPoint();
        c.path = [];
        c.stateTime = 0;
      }
      if (!c.path.length) {
        const p = sim.requestPath(c, c.goal);
        if (p === undefined) break;
        c.path = p ?? [c.goal];
        c.pathIdx = 0;
      }
      target = followPath(c, 1.4);
      break;
    }
    default: {
      const g = goalFor(sim, c);
      if (g) {
        // chemin A* si la ligne directe est bloquée (vérifié par blocage persistant)
        if (c.path.length && c.pathIdx < c.path.length) {
          target = followPath(c, 1.4);
          if (!target || (c.goal && dist(c.goal, g) > 6)) {
            c.path = [];
            target = g;
          }
        } else target = g;
        c.goal = g;
      }
      if (c.state === 'march') speed = c.speed * 0.85;
      if (c.state === 'confront') speed = c.speed * 1.25;
      break;
    }
  }

  const tx = target ? target.x : c.x;
  const tz = target ? target.z : c.z;
  const before = { x: c.x, z: c.z };
  const sp = steer(sim, c, tx, tz, speed, dt, { mass: 1, copSpace, isCop: false });

  // détection de blocage -> recherche de chemin
  if (target && dist(c, target) > 2 && Math.hypot(c.x - before.x, c.z - before.z) < speed * dt * 0.2) {
    c.stuck += dt;
    if (c.stuck > 1.5 && !c.path.length && c.goal) {
      const p = sim.requestPath(c, c.goal);
      if (p) {
        c.path = p;
        c.pathIdx = 0;
      }
      c.stuck = 0;
    }
  } else c.stuck = Math.max(0, c.stuck - dt);

  // vandalisme
  if (c.state === 'vandalize') {
    const shop = sim.map.shops[c.targetShop];
    if (shop && dist(c, shop.front) < 2) {
      c.heading = headingOf(shop.front.x - c.x, shop.front.z - c.z) + Math.PI;
      shop.damage = Math.min(1, shop.damage + dt * 0.016);
      c.offence = Math.min(1, c.offence + dt * 0.12);
      sim.heat(dt * 0.25);
      if (sim.rng.chance(dt * 0.012) && !sim.fires.some((f) => f.shopId === shop.id)) {
        const f = { id: sim.nextId++, x: shop.front.x, z: shop.front.z, intensity: 0.3, shopId: shop.id, extinguishing: 0 };
        sim.fires.push(f);
        sim.stats.fires++;
        sim.bus.emit('fire', f);
        sim.alert(`Départ de feu : ${shop.name}`, 'alert', f);
        sim.addIncident('damage', 2, `Départ de feu devant ${shop.name}.`, f);
      }
      if (shop.damage > 0.3 && shop.damage - dt * 0.016 <= 0.3) {
        sim.addIncident('damage', 1, `Vitrine dégradée : ${shop.name}.`, shop.front);
        sim.addLog('warn', `Dégradations en cours : ${shop.name}.`, shop.front);
      }
      c.anim = 'throw';
      c.animPhase += dt * 4;
      return;
    }
  }

  // animation
  if (c.state === 'throw') {
    c.animPhase += dt * 3;
    c.anim = 'throw';
    if (c.stateTime > 1.1) c.state = 'confront';
    return;
  }
  if (sp > 2.2) c.anim = 'run';
  else if (sp > 0.25) c.anim = 'walk';
  else if (c.state === 'rally' && (c.profile === 'peaceful' || c.profile === 'determined' || c.profile === 'supporter') && c.anger > 0.12) c.anim = 'chant';
  else if (c.state === 'film' || (c.profile === 'journalist' && sp < 0.25)) c.anim = 'film';
  else if (c.state === 'confront' && c.anger > 0.6) c.anim = 'chant';
  else c.anim = 'idle';
  c.animPhase += dt * (c.anim === 'run' ? sp * 2.4 : c.anim === 'walk' ? sp * 3.2 : 2);
}

function nearestThreat(sim: Simulation, c: Civilian): Vec2 | null {
  let best: Vec2 | null = null;
  let bd = 30;
  for (const g of sim.gas) {
    const d = dist(g, c);
    if (d < bd) {
      bd = d;
      best = g;
    }
  }
  for (const f of sim.fires) {
    const d = dist(f, c);
    if (d < bd) {
      bd = d;
      best = f;
    }
  }
  const cops = sim.copHash.query(c.x, c.z, 12, tmpCops);
  for (const o of cops) {
    const d = dist(o, c) * 1.3;
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}

function nearestCopOf(sim: Simulation, c: Civilian): Officer | null {
  let best: Officer | null = null;
  let bd = Infinity;
  for (const o of sim.copHash.query(c.x, c.z, 15, tmpCops)) {
    const d = dist(o, c);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}
