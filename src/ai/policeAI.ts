import { approachAngle, dist, headingOf, type Vec2 } from '../core/math';
import { VEHICLES } from '../data/vehicles';
import { formationOffsets, localToWorld } from '../sim/formations';
import type { Simulation } from '../sim/Simulation';
import type { Civilian, Officer, Unit } from '../sim/types';
import { followPath, steer } from './steering';

/**
 * IA policière à deux niveaux :
 *  - l’unité (ancre de formation, progression le long d’un chemin, ordres collectifs) ;
 *  - l’agent (machine à états : formation, interpellation, secours, dialogue, repli…),
 *    avec fatigue, stress, signalements radio et risque de faute individuelle.
 */

const tmpCivs: Civilian[] = [];

export function updateUnit(sim: Simulation, u: Unit, dt: number, init: boolean): void {
  const members = u.memberIds.map((id) => sim.cop(id)!).filter(Boolean);
  const active = members.filter((o) => o.state !== 'incapacitated' && o.state !== 'retreating');
  if (u.kind === 'command') {
    const cmd = members[0];
    if (cmd && !init) {
      const ix = sim.input.moveX;
      const iz = sim.input.moveZ;
      if (Math.abs(ix) + Math.abs(iz) > 0.01) {
        // contrôle direct (vue immersive)
        u.order = 'hold';
        u.path = [];
        u.anchor = { x: cmd.x, z: cmd.z };
        u.target = { ...u.anchor };
      }
    }
  }

  // progression de l’ancre
  let anchorSpeed = 1.45;
  if (u.order === 'push') anchorSpeed = 0.8;
  if (active.length) {
    const avgFat = active.reduce((s, o) => s + o.fatigue, 0) / active.length;
    anchorSpeed *= 1 - avgFat / 250;
    // attendre les retardataires
    let lag = 0;
    for (const o of active) {
      if (o.state !== 'formation') continue;
      lag = Math.max(lag, dist(o, o.slot));
    }
    if (lag > 4) anchorSpeed *= 0.35;
  }
  if (u.order === 'move' || u.order === 'rest' || u.order === 'embarked' || u.order === 'push') {
    let next: Vec2 | null = null;
    if (u.order === 'push') {
      next = u.target;
      if (sim.time - u.orderTime > 16) {
        u.order = 'hold';
        next = null;
      }
    } else {
      while (u.pathIdx < u.path.length && dist(u.path[u.pathIdx], u.anchor) < (u.pathIdx === u.path.length - 1 ? 0.5 : 1.0)) u.pathIdx++;
      next = u.pathIdx < u.path.length ? u.path[u.pathIdx] : null;
    }
    if (next) {
      const d = dist(next, u.anchor);
      const step = Math.min(d, anchorSpeed * dt);
      if (d > 0.01) {
        const nx = u.anchor.x + ((next.x - u.anchor.x) / d) * step;
        const nz = u.anchor.z + ((next.z - u.anchor.z) / d) * step;
        // en poussée, l’ancre ne traverse pas les bâtiments
        if (sim.nav.isWalkable(nx, nz)) {
          u.anchor.x = nx;
          u.anchor.z = nz;
        }
        // cap pendant le déplacement : direction de marche, sauf en poussée
        if (u.order !== 'push' && d > 2) {
          const h = headingOf(next.x - u.anchor.x, next.z - u.anchor.z);
          u.facingMove = approachAngle(u.facingMove ?? h, h, dt * 3);
        }
      }
    } else if (u.order === 'move') {
      u.order = 'hold';
      u.facingMove = undefined;
    } else if (u.order === 'embarked') {
      // embarquement des agents proches du véhicule
      const v = sim.vehicle(u.vehicleId);
      if (v) {
        for (const o of active) {
          if (o.state === 'embarked') continue;
          if (dist(o, v) < 4.5) {
            o.state = 'embarked';
            o.vehicleId = v.id;
            v.passengers.push(o.id);
          }
        }
        if (active.every((o) => o.state === 'embarked')) {
          if (u.facingMove !== undefined) sim.addLog('radio', `${u.callsign} : unité embarquée dans ${v.name}.`);
          u.facingMove = undefined;
        }
      }
    } else if (u.order === 'rest') {
      u.facingMove = undefined;
    }
  }
  const v = u.vehicleId >= 0 ? sim.vehicle(u.vehicleId) : undefined;
  if (v && u.order === 'embarked' && members.every((o) => o.state === 'embarked' || o.state === 'incapacitated')) {
    u.anchor = { x: v.x, z: v.z };
  }

  // emplacements de formation
  const facing = u.order === 'move' || u.order === 'rest' || u.order === 'embarked' ? u.facingMove ?? u.facing : u.facing;
  const inFormation = members.filter((o) => o.state === 'formation' || o.state === 'moving' || o.state === 'resting');
  // leader toujours en premier
  inFormation.sort((a, b) => Number(b.isLeader) - Number(a.isLeader));
  const offs = formationOffsets(u.kind === 'command' ? 'column' : u.formation, inFormation.length);
  inFormation.forEach((o, i) => {
    o.slot = localToWorld(u.anchor, facing, offs[i]);
    o.slotHeading = facing;
  });

  // pression de la foule sur l’unité
  if (!init && sim.tick % 10 === u.memberIds.length % 10) {
    let press = 0;
    for (const o of active) {
      const n = sim.civHash.query(o.x, o.z, 2.6, tmpCivs).filter((c) => c.state !== 'injured' && c.profile !== 'journalist').length;
      press += Math.min(1, n / 4);
    }
    u.pressure = active.length ? press / active.length : 0;
    const leaderOk = sim.cop(u.leaderId)?.state !== 'incapacitated';
    if (u.pressure > 0.55 && u.kind !== 'command') {
      const leader = sim.cop(u.leaderId);
      if (leader && sim.time - leader.lastReport > 40) {
        leader.lastReport = sim.time;
        sim.addLog('radio', `${u.callsign} à PC : forte pression de la foule sur notre position${leaderOk ? '' : ' – chef de section hors de combat'}, demandons consignes.`, u.anchor);
      }
    }
  }

  // ordres de dialogue : les agents s’engagent vers les personnes proches
  if (u.order === 'mediate' && !init && sim.tick % 20 === 0) {
    for (const o of active) {
      if (o.state !== 'formation' && o.state !== 'mediating') continue;
      const near = sim.civHash.query(o.x, o.z, 28, tmpCivs).filter((c) => c.state !== 'injured' && c.profile !== 'journalist' && c.profile !== 'passerby');
      if (!near.length) {
        if (o.isLeader && sim.time - u.orderTime < 1.5) sim.addLog('info', `${u.callsign} : aucun interlocuteur à proximité.`);
        continue;
      }
      near.sort((a, b) => dist(a, o) - dist(b, o));
      const c = near[Math.min(near.length - 1, sim.rng.int(0, 2))];
      o.state = 'mediating';
      o.targetId = c.id;
      o.stateTime = 0;
    }
  }
  // ordre de secours : chaque agent valide cherche un blessé
  if (u.order === 'aid' && !init && sim.tick % 20 === 5) {
    for (const o of active) {
      if (o.state !== 'formation') continue;
      const victim = findInjured(sim, o, 90);
      if (victim) {
        o.state = 'aiding';
        o.targetId = victim.id;
        o.stateTime = 0;
        o.path = [];
      }
    }
  }
}

function findInjured(sim: Simulation, o: Officer, range: number): { id: number; x: number; z: number } | null {
  let best: { id: number; x: number; z: number } | null = null;
  let bd = range;
  const taken = new Set(sim.officers.filter((p) => p.state === 'aiding').map((p) => p.targetId));
  for (const c of sim.civs) {
    if (c.state !== 'injured' || c.treated || taken.has(c.id)) continue;
    const d = dist(c, o);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  for (const p of sim.officers) {
    if (p.state !== 'incapacitated' || p.id === o.id || taken.has(p.id) || p.health >= 30) continue;
    const d = dist(p, o);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

export function updateOfficer(sim: Simulation, o: Officer, dt: number): void {
  o.stateTime += dt;
  const u = sim.unit(o.unitId)!;
  if (o.state === 'embarked') {
    const v = sim.vehicle(o.vehicleId);
    if (v) {
      o.x = v.x;
      o.z = v.z;
    }
    o.fatigue = Math.max(0, o.fatigue - dt * 0.4);
    o.stress = Math.max(0, o.stress - dt * 0.4);
    return;
  }

  // ── états physiques
  if (o.health <= 8 && o.state !== 'incapacitated') {
    o.state = 'incapacitated';
    o.stateTime = 0;
    sim.stats.officersDown++;
    sim.adjust('publicTrust', -1);
    sim.addIncident('injury', 2, `Agent ${o.name} (${u.callsign}) hors de combat.`, o, o.name);
    sim.alert(`${u.callsign} : agent ${o.name} hors de combat !`, 'alert', o);
  }
  if (o.state === 'incapacitated') {
    o.anim = 'lie';
    o.vx = o.vz = 0;
    if (o.health >= 30) {
      o.state = 'retreating';
    }
    return;
  }
  if (o.health < 35 && o.state !== 'retreating' && o.state !== 'resting' && !o.isCommander) {
    o.state = 'retreating';
    o.path = [];
    o.stateTime = 0;
    sim.stats.officerInjuries++;
  }

  // ── fatigue / stress
  const sp = Math.hypot(o.vx, o.vz);
  let fat = sp > 2.2 ? 0.55 : sp > 0.4 ? 0.12 : 0.02;
  if (o.equipment.includes('protections')) fat *= 1.1;
  fat += u.pressure * (u.trainings.includes('ligne') ? 0.35 : 0.5);
  if (o.state === 'resting') {
    const nearLog = sim.vehicles.some((v) => v.type === 'logistics' && dist(v, o) < 15);
    fat = -1.2 * (nearLog ? 2 : 1);
    o.health = Math.min(100, o.health + dt * 0.15);
  }
  o.fatigue = Math.max(0, Math.min(100, o.fatigue + fat * dt));
  let st = -0.15;
  const hostile = sim.civHash.query(o.x, o.z, 6, tmpCivs);
  for (const c of hostile) if (c.anger > 0.6) st += 0.08;
  st += u.pressure * 0.6;
  const leader = sim.cop(u.leaderId);
  if (leader && leader !== o && leader.state !== 'incapacitated' && dist(leader, o) < 15) st -= 0.15;
  const cmd = sim.commander;
  if (cmd && cmd !== o && dist(cmd, o) < 20) st -= 0.2;
  if (o.state === 'resting') st -= 1.5;
  st *= 1 - o.experience / 250;
  o.stress = Math.max(0, Math.min(100, o.stress + st * dt * 2));

  // ── risque de faute individuelle sous stress
  if (!o.isCommander && sim.tick % 20 === o.id % 20 && o.stress > 72) {
    let p = ((o.stress - 72) / 28) * (1 - o.discipline / 110) * 0.05 * (1 + o.fatigue / 100);
    if (o.equipment.includes('camera')) p *= 0.7;
    if (sim.rng.chance(p)) individualFault(sim, o);
  }

  // ── comportement autonome : secouriste qui voit un blessé proche
  if (o.state === 'formation' && o.specialty === 'secours' && u.order === 'hold' && sim.tick % 40 === o.id % 40) {
    const victim = findInjured(sim, o, 18);
    if (victim) {
      o.state = 'aiding';
      o.targetId = victim.id;
      o.stateTime = 0;
      sim.addLog('radio', `${u.callsign} : ${o.name} porte secours à un blessé.`, victim);
    }
  }

  let target: Vec2 | null = null;
  let speed = 1.55 * (1 - o.fatigue / 220);
  if (o.equipment.includes('bouclier')) speed *= 0.95;
  let face: number | null = null;

  switch (o.state) {
    case 'formation':
    case 'moving':
    case 'resting': {
      target = o.slot;
      const d = dist(o, o.slot);
      if (d > 3) speed *= 1.8;
      else if (d < 0.4) face = o.slotHeading;
      if (u.order === 'rest' && d < 3 && u.pathIdx >= u.path.length) o.state = 'resting';
      else if (o.state === 'resting' && u.order !== 'rest') o.state = 'formation';
      break;
    }
    case 'detached': {
      target = o.manualTarget;
      if (target && dist(o, target) > 3) speed *= 1.8;
      break;
    }
    case 'arresting': {
      const c = sim.civ(o.targetId);
      if (!c || c.state === 'gone' || c.state === 'detained' || o.stateTime > 30) {
        if (c && c.state !== 'detained' && o.stateTime > 30) sim.addLog('radio', `${u.callsign} : interpellation abandonnée, individu perdu de vue.`);
        o.state = 'formation';
        break;
      }
      target = c;
      speed = 3.6 * (1 - o.fatigue / 200) * (o.specialty === 'interpellation' ? 1.12 : 1);
      const d = dist(o, c);
      // l’individu peut tenter de se soustraire (décision unique)
      if (d < 7 && !c.resistChecked && c.state !== 'injured') {
        c.resistChecked = true;
        const p = c.profile === 'agitator' ? 0.6 : c.profile === 'hostile' ? 0.4 : 0.08;
        if (sim.rng.chance(p)) {
          c.state = 'resist';
          c.stateTime = 0;
          c.path = [];
        }
      }
      if (d < 1.15) completeArrest(sim, o, c);
      break;
    }
    case 'escorting': {
      const c = sim.civ(o.targetId);
      if (!c) {
        o.state = 'formation';
        break;
      }
      const van = nearestVan(sim, o);
      const dest = van ?? sim.map.zones.find((z) => z.id === 'staging')!.rect;
      const dp = 'type' in dest ? { x: dest.x, z: dest.z } : { x: (dest.minX + dest.maxX) / 2, z: (dest.minZ + dest.maxZ) / 2 };
      if (!o.path.length) {
        o.path = sim.nav.findPath(o, dp) ?? [dp];
        o.pathIdx = 0;
      }
      target = followPath(o, 1.4) ?? dp;
      speed = 1.4;
      if (dist(o, dp) < 4.5) {
        c.state = 'gone';
        if (van) van.detainees.push(c.id);
        o.state = 'formation';
        o.path = [];
        sim.addLog('info', `Personne interpellée remise ${van ? `au ${van.name}` : 'au PC'}.`);
      }
      break;
    }
    case 'aiding': {
      const victimCiv = sim.civ(o.targetId);
      const victimCop = victimCiv ? undefined : sim.cop(o.targetId);
      const victim = victimCiv ?? victimCop;
      if (!victim || (victimCiv && (victimCiv.treated || victimCiv.state !== 'injured')) || (victimCop && victimCop.health >= 30)) {
        o.state = 'formation';
        break;
      }
      const d = dist(o, victim);
      target = d > 1.2 ? victim : null;
      speed = 2.8;
      if (d < 1.4) {
        face = headingOf(victim.x - o.x, victim.z - o.z);
        o.anim = 'aid';
        let rate = 1 / 7;
        if (o.equipment.includes('trousse')) rate *= 2;
        if (o.specialty === 'secours') rate *= 2;
        if (u.trainings.includes('secours')) rate *= 1.5;
        o.aidGiven += rate * dt;
        if (o.aidGiven >= 1) {
          o.aidGiven = 0;
          if (victimCiv) {
            victimCiv.treated = true;
            victimCiv.health = Math.max(victimCiv.health, 32);
            sim.stats.civTreated++;
            sim.adjust('publicTrust', 1.5);
            sim.addIncident('good', 1, `${o.name} a porté secours à ${victimCiv.name}.`, victimCiv, o.name);
            sim.director.requestMedevac(victimCiv);
          } else if (victimCop) {
            victimCop.health = 32;
            sim.addLog('radio', `${u.callsign} : ${victimCop.name} pris en charge, il se replie.`);
          }
          o.history.push('Premiers secours prodigués en opération.');
          o.state = 'formation';
        }
      }
      break;
    }
    case 'mediating': {
      const c = sim.civ(o.targetId);
      if (!c || c.state === 'gone' || c.state === 'detained' || u.order !== 'mediate') {
        o.state = 'formation';
        break;
      }
      const d = dist(o, c);
      if (d > 3) target = { x: c.x + ((o.x - c.x) / d) * 2.5, z: c.z + ((o.z - c.z) / d) * 2.5 };
      else face = headingOf(c.x - o.x, c.z - o.z);
      sim.stats.mediationSeconds += dt / 4;
      if (c.anger > 0.85) o.stress = Math.min(100, o.stress + dt * 1.2);
      if (o.stateTime > 14) {
        // change d’interlocuteur
        o.state = 'formation';
      }
      break;
    }
    case 'retreating': {
      const staging = sim.map.zones.find((z) => z.id === 'staging')!.rect;
      const medic = sim.vehicles.find((v) => v.type === 'medic');
      const dest = medic ? { x: medic.x, z: medic.z } : { x: (staging.minX + staging.maxX) / 2, z: staging.minZ + 8 };
      if (!o.path.length) {
        o.path = sim.nav.findPath(o, dest) ?? [dest];
        o.pathIdx = 0;
      }
      target = followPath(o, 1.4) ?? dest;
      speed = 1.1;
      if (dist(o, dest) < 5) {
        o.state = 'resting';
        o.path = [];
      }
      break;
    }
  }

  // contrôle direct du commandant
  if (o.isCommander && (Math.abs(sim.input.moveX) + Math.abs(sim.input.moveZ) > 0.01)) {
    const run = sim.input.run ? 3.4 : 1.7;
    target = { x: o.x + sim.input.moveX * 3, z: o.z + sim.input.moveZ * 3 };
    speed = run;
    face = null;
  }

  if (o.state === 'resting' && u.order !== 'rest' && o.health >= 35) o.state = 'formation';

  const mass = u.order === 'push' ? 3.5 : u.order === 'hold' && o.state === 'formation' ? 2.6 : 1.4;
  const vel = steer(sim, o, target ? target.x : o.x, target ? target.z : o.z, speed, dt, { mass, copSpace: 0, isCop: true, accel: 7 });

  // poussée : les civils devant la ligne sont repoussés
  if (u.order === 'push' && o.state === 'formation') {
    const fx = Math.sin(u.facing);
    const fz = Math.cos(u.facing);
    for (const c of sim.civHash.query(o.x, o.z, 2.2, tmpCivs)) {
      const along = (c.x - o.x) * fx + (c.z - o.z) * fz;
      if (along > 0 && c.state !== 'injured') {
        c.vx += fx * 2.5 * dt * 10;
        c.vz += fz * 2.5 * dt * 10;
        if (sim.rng.chance(dt * 0.01)) sim.injureCiv(c, 25, 'chute lors d’une poussée');
      }
    }
  }

  if (face !== null && vel < 0.3) o.heading = approachAngle(o.heading, face, dt * 5);
  if (o.state === 'aiding' && !target) {
    o.anim = 'aid';
    o.animPhase += dt * 2;
  } else if (o.state === 'mediating' && !target) {
    o.anim = 'talk';
    o.animPhase += dt * 3;
  } else if (vel > 2.4) {
    o.anim = 'run';
    o.animPhase += dt * vel * 2.4;
  } else if (vel > 0.25) {
    o.anim = 'walk';
    o.animPhase += dt * vel * 3.2;
  } else {
    o.anim = o.equipment.includes('bouclier') && (u.posture === 'fermete' || u.pressure > 0.3 || u.order === 'push') ? 'shield' : 'idle';
    o.animPhase += dt * 2;
  }
}

function nearestVan(sim: Simulation, o: Officer) {
  let best = null;
  let bd = Infinity;
  for (const v of sim.vehicles) {
    if (v.type !== 'van') continue;
    if (v.detainees.length >= VEHICLES.van.detaineeCapacity) continue;
    const d = dist(v, o);
    if (d < bd) {
      bd = d;
      best = v;
    }
  }
  return best;
}

function completeArrest(sim: Simulation, o: Officer, c: Civilian) {
  const u = sim.unit(o.unitId)!;
  const stayedAfterWarnings = sim.dispersalOrdered && c.state !== 'disperse' && c.state !== 'flee' && c.profile !== 'journalist';
  const justified = c.offence >= 0.3 || (stayedAfterWarnings && c.offence >= 0.1);
  c.state = 'detained';
  c.escortedBy = o.id;
  c.path = [];
  o.state = 'escorting';
  o.targetId = c.id;
  o.path = [];
  o.arrests++;
  // le binôme retourne en formation
  for (const p of sim.officers) if (p !== o && p.state === 'arresting' && p.targetId === c.id) p.state = 'formation';
  sim.bus.emit('arrest', { x: c.x, z: c.z, justified });
  if (justified) {
    sim.stats.arrestsJustified++;
    sim.adjust('procedure', 1.5);
    sim.adjust('publicTrust', c.offence > 0.6 ? 1.5 : 0.5);
    sim.addIncident('arrest', 1, `Interpellation de ${c.name} par ${o.name} (${u.callsign}) – infractions constatées.`, c, o.name);
    sim.addLog('good', `${u.callsign} : interpellation réalisée (${c.name}).`, c);
    o.history.push('Interpellation d’un auteur d’infractions.');
  } else {
    sim.stats.arrestsWrong++;
    let pen = 12;
    if (o.equipment.includes('camera')) pen *= 0.7;
    sim.adjust('procedure', -pen);
    sim.adjust('publicTrust', -8);
    sim.heat(10);
    for (const n of sim.civHash.query(c.x, c.z, 12, tmpCivs)) n.anger = Math.min(1, n.anger + 0.25 * n.traits.conformity);
    const w = sim.addIncident('fault', 2, `Interpellation injustifiée de ${c.name} (aucune infraction constatée).`, c, o.name);
    sim.alert(`Interpellation injustifiée de ${c.name}${w ? ' – filmée par la presse' : ''} !`, 'alert', c);
    o.faults++;
  }
  // les proches réagissent
  for (const n of sim.civHash.query(c.x, c.z, 8, tmpCivs)) {
    if (n.profile === 'hostile' || n.profile === 'agitator') n.anger = Math.min(1, n.anger + 0.1);
    else n.fear = Math.min(1, n.fear + 0.08);
  }
}

function individualFault(sim: Simulation, o: Officer) {
  const u = sim.unit(o.unitId)!;
  const victims = sim.civHash.query(o.x, o.z, 3.5, tmpCivs).filter((c) => c.state !== 'injured' && c.state !== 'detained');
  if (!victims.length) return;
  const v = victims[0];
  sim.stats.faults++;
  o.faults++;
  o.stress = Math.max(40, o.stress - 25);
  let pen = 10;
  if (o.equipment.includes('camera')) pen *= 0.7;
  sim.adjust('procedure', -pen);
  sim.adjust('publicTrust', -6);
  sim.heat(9);
  sim.injureCiv(v, 22, 'geste disproportionné d’un agent');
  v.anger = Math.min(1, v.anger + 0.4);
  for (const n of sim.civHash.query(v.x, v.z, 10, tmpCivs)) n.anger = Math.min(1, n.anger + 0.15 * n.traits.conformity);
  const w = sim.addIncident('fault', 3, `Geste disproportionné de l’agent ${o.name} (${u.callsign}) sous l’effet du stress.`, v, o.name);
  sim.alert(`Faute individuelle : ${o.name} (${u.callsign})${w ? ' – scène filmée' : ''}. Pensez à relever les agents épuisés.`, 'alert', o);
  o.history.push('Mis en cause pour un geste disproportionné (rapport d’incident).');
}
