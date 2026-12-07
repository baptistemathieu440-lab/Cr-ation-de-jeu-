import { dist, headingOf, type Vec2 } from '../core/math';
import { VEHICLES } from '../data/vehicles';
import type { Simulation } from './Simulation';
import type { Command, Officer, Unit } from './types';

/**
 * Exécution des ordres du joueur. Toutes les commandes sont des objets sérialisables :
 * elles pourront être transmises sur le réseau (multijoueur) ou rejouées (replays).
 */
export function executeCommand(sim: Simulation, cmd: Command): void {
  const units = 'unitIds' in cmd ? cmd.unitIds.map((id) => sim.unit(id)).filter((u): u is Unit => !!u) : [];
  switch (cmd.t) {
    case 'move': {
      units.forEach((u, i) => {
        // plusieurs unités : décalage latéral pour ne pas se superposer
        const off = (i - (units.length - 1) / 2) * 11;
        const facing = cmd.facing ?? headingOf(cmd.x - u.anchor.x, cmd.z - u.anchor.z);
        const tx = cmd.x + Math.cos(facing) * off;
        const tz = cmd.z - Math.sin(facing) * off;
        moveUnit(sim, u, { x: tx, z: tz }, facing);
      });
      break;
    }
    case 'moveOfficers': {
      cmd.ids.forEach((id, i) => {
        const o = sim.cop(id);
        if (!o || o.state === 'incapacitated' || o.state === 'embarked') return;
        const a = (i / Math.max(1, cmd.ids.length)) * Math.PI * 2;
        const r = cmd.ids.length > 1 ? 1.2 : 0;
        o.manualTarget = { x: cmd.x + Math.sin(a) * r, z: cmd.z + Math.cos(a) * r };
        o.state = 'detached';
        o.path = [];
        o.pathIdx = 0;
      });
      break;
    }
    case 'rejoin': {
      for (const id of cmd.ids) {
        const o = sim.cop(id);
        if (!o || o.state === 'incapacitated' || o.state === 'embarked') continue;
        o.manualTarget = null;
        o.state = 'formation';
        o.path = [];
      }
      break;
    }
    case 'formation':
      for (const u of units) u.formation = cmd.formation;
      break;
    case 'posture':
      for (const u of units) {
        u.posture = cmd.posture;
        if (cmd.posture === 'fermete' && sim.metrics.tension < 30 && u.kind !== 'command') {
          sim.adjust('publicTrust', -1);
        }
      }
      sim.addLog('info', `Posture « ${cmd.posture === 'dialogue' ? 'Dialogue' : cmd.posture === 'vigilance' ? 'Vigilance' : 'Fermeté'} » pour ${units.map((u) => u.callsign).join(', ')}.`);
      break;
    case 'hold':
      for (const u of units) {
        u.order = 'hold';
        u.target = { ...u.anchor };
        u.path = [];
        for (const id of u.memberIds) {
          const o = sim.cop(id);
          if (o && (o.state === 'mediating' || o.state === 'aiding' || o.state === 'moving')) o.state = 'formation';
        }
      }
      break;
    case 'face':
      for (const u of units) u.facing = headingOf(cmd.x - u.anchor.x, cmd.z - u.anchor.z);
      break;
    case 'push': {
      for (const u of units) {
        if (u.kind === 'command' || u.kind === 'mediation') continue;
        u.order = 'push';
        u.orderTime = sim.time;
        u.formation = u.formation === 'column' ? 'line' : u.formation;
        u.target = { x: u.anchor.x + Math.sin(u.facing) * 12, z: u.anchor.z + Math.cos(u.facing) * 12 };
        u.path = [];
        sim.stats.pushes++;
        useOfForce(sim, u.anchor, `Poussée de la ${u.name}`, 'push');
        sim.addLog('radio', `${u.callsign} : progression, on repousse.`);
      }
      break;
    }
    case 'mediate': {
      for (const u of units) {
        if (u.kind === 'command') continue;
        u.order = 'mediate';
        u.orderTime = sim.time;
        sim.addLog('radio', `${u.callsign} : engagement du dialogue avec les personnes présentes.`);
      }
      break;
    }
    case 'warning':
      issueWarning(sim);
      break;
    case 'arrest': {
      const target = sim.civ(cmd.targetId);
      if (!target || target.state === 'detained' || target.state === 'gone') return;
      let pool: Officer[] = cmd.officerIds.map((id) => sim.cop(id)).filter((o): o is Officer => !!o);
      if (pool.length === 0) for (const u of units) for (const id of u.memberIds) pool.push(sim.cop(id)!);
      pool = pool.filter((o) => o && !o.isCommander && ['formation', 'moving', 'detached', 'mediating'].includes(o.state) && o.health > 30);
      pool.sort((a, b) => dist(a, target) - dist(b, target));
      const team = pool.slice(0, 2);
      if (team.length === 0) {
        sim.addLog('warn', 'Aucun agent disponible pour cette interpellation.');
        return;
      }
      for (const o of team) {
        o.state = 'arresting';
        o.targetId = target.id;
        o.stateTime = 0;
        o.path = [];
      }
      sim.addLog('radio', `${sim.unit(team[0].unitId)?.callsign} : interpellation en cours (${team.map((o) => o.name.split(' ')[1] ?? o.name).join(', ')}).`, target);
      break;
    }
    case 'gas': {
      const u = units.find((uu) => uu.kind === 'section' || uu.kind === 'bri');
      if (!u) return;
      if (!sim.mission.constraints.gasAllowed) {
        sim.alert('Moyens lacrymogènes interdits sur cette opération.', 'warn');
        return;
      }
      if (!u.trainings.includes('lacrymo')) {
        sim.alert(`${u.name} n’est pas qualifiée pour les moyens lacrymogènes.`, 'warn');
        return;
      }
      if (sim.director.gasStock <= 0) {
        sim.alert('Stock de moyens lacrymogènes épuisé.', 'warn');
        return;
      }
      const d = dist(u.anchor, cmd);
      if (d > 40) {
        sim.alert('Cible hors de portée (40 m max).', 'warn');
        return;
      }
      sim.director.gasStock--;
      sim.director.extraCost += 900;
      const t = Math.max(0.6, d / 18);
      sim.projectiles.push({
        id: sim.nextId++, x: u.anchor.x, y: 1.6, z: u.anchor.z, vx: (cmd.x - u.anchor.x) / t, vy: 4.9 * t + (0 - 1.6) / t, vz: (cmd.z - u.anchor.z) / t, from: -1, life: t,
      });
      setTimeout0(sim, t, () => {
        const g = { id: sim.nextId++, x: cmd.x, z: cmd.z, radius: 3, life: 40, maxLife: 40 };
        sim.gas.push(g);
        sim.bus.emit('gas', g);
      });
      sim.stats.gasUsed++;
      useOfForce(sim, cmd, `Emploi de moyens lacrymogènes (${u.name})`, 'gas');
      break;
    }
    case 'aid': {
      for (const u of units) {
        u.order = 'aid';
        u.orderTime = sim.time;
      }
      sim.addLog('radio', `${units.map((u) => u.callsign).join(', ')} : prise en charge des blessés.`);
      break;
    }
    case 'rest': {
      const st = sim.map.zones.find((z) => z.id === 'staging')!.rect;
      units.forEach((u, i) => {
        moveUnit(sim, u, { x: st.minX + 8 + (i % 4) * 13, z: st.minZ + 6 + Math.floor(i / 4) * 8 }, Math.PI);
        u.order = 'rest';
      });
      sim.addLog('radio', `${units.map((u) => u.callsign).join(', ')} : relève, retour au point de regroupement.`);
      break;
    }
    case 'evacuate': {
      for (const u of units) {
        u.order = 'evacuate';
        u.orderTime = sim.time;
      }
      sim.addLog('radio', `${units.map((u) => u.callsign).join(', ')} : évacuation des personnes dans le secteur.`);
      break;
    }
    case 'embark': {
      const v = sim.vehicle(cmd.vehicleId);
      if (!v) return;
      const def = VEHICLES[v.type];
      for (const u of units) {
        if (u.kind === 'command') continue;
        const free = def.capacity - v.passengers.length;
        if (u.memberIds.length > free) {
          sim.alert(`${v.name} : capacité insuffisante pour ${u.name}.`, 'warn');
          continue;
        }
        moveUnit(sim, u, { x: v.x, z: v.z }, u.facing);
        u.vehicleId = v.id;
        u.order = 'embarked';
        u.formation = 'column';
      }
      break;
    }
    case 'disembark': {
      const v = sim.vehicle(cmd.vehicleId);
      if (!v) return;
      const unitsIn = sim.units.filter((u) => u.vehicleId === v.id);
      const back = { x: v.x - Math.sin(v.heading) * 5, z: v.z - Math.cos(v.heading) * 5 };
      const spot = sim.nav.nearestWalkable(back.x, back.z) ?? back;
      for (const u of unitsIn) {
        u.vehicleId = -1;
        u.order = 'hold';
        u.anchor = { ...spot };
        u.target = { ...spot };
        u.path = [];
        for (const id of u.memberIds) {
          const o = sim.cop(id);
          if (!o || o.state !== 'embarked') continue;
          o.state = 'formation';
          o.vehicleId = -1;
          o.x = spot.x + sim.rng.range(-1, 1);
          o.z = spot.z + sim.rng.range(-1, 1);
        }
      }
      v.passengers = [];
      if (unitsIn.length) sim.addLog('radio', `${unitsIn.map((u) => u.callsign).join(', ')} : débarquement effectué.`);
      break;
    }
    case 'vehicleMove': {
      const v = sim.vehicle(cmd.vehicleId);
      if (!v) return;
      if (sim.mission.id === 'm08' && sim.inZone(cmd, 'plaza')) {
        sim.alert('Périmètre de fuite de gaz : véhicules interdits sur la place.', 'warn');
        return;
      }
      v.playerDriven = false;
      v.task = 'none';
      v.target = { x: cmd.x, z: cmd.z };
      v.path = sim.navVeh.findPath(v, cmd) ?? [];
      v.pathIdx = 0;
      if (!v.path.length) sim.addLog('warn', `${v.name} : itinéraire impossible.`);
      break;
    }
    case 'vehicleSiren': {
      const v = sim.vehicle(cmd.vehicleId);
      if (!v) return;
      v.siren = cmd.on;
      sim.bus.emit('siren', { vehicleId: v.id, on: cmd.on });
      if (cmd.on && sim.metrics.tension < 40) sim.heat(1.5);
      break;
    }
    case 'vehicleDrive': {
      const v = sim.vehicle(cmd.vehicleId);
      if (!v) return;
      v.playerDriven = cmd.on;
      v.path = [];
      v.target = null;
      break;
    }
    case 'vehicleWater': {
      const v = sim.vehicle(cmd.vehicleId);
      if (!v || v.type !== 'water') return;
      if (v.waterCooldown > 0) return;
      v.waterCooldown = 18;
      sim.waterJets.push({ vehicleId: v.id, life: 6 });
      sim.stats.waterUsed++;
      sim.director.extraCost += 400;
      sim.bus.emit('water', { vehicleId: v.id });
      const front = { x: v.x + Math.sin(v.heading) * 12, z: v.z + Math.cos(v.heading) * 12 };
      useOfForce(sim, front, `Emploi du lanceur d’eau (${v.name})`, 'water');
      break;
    }
    case 'eventChoice':
      sim.director.resolveChoice(cmd.eventId, cmd.choice);
      break;
  }
}

export function moveUnit(sim: Simulation, u: Unit, to: Vec2, facing: number) {
  u.order = 'move';
  u.orderTime = sim.time;
  u.target = sim.nav.nearestWalkable(to.x, to.z) ?? to;
  u.facing = facing;
  u.path = sim.nav.findPath(u.anchor, u.target) ?? [u.target];
  u.pathIdx = 0;
  for (const id of u.memberIds) {
    const o = sim.cop(id);
    if (!o) continue;
    if (o.state === 'mediating' || o.state === 'resting' || o.state === 'aiding') o.state = 'formation';
  }
}

/**
 * Contrôle de proportionnalité et de procédure lors de tout usage de la force.
 * Sommations préalables + niveau de trouble constaté.
 */
export function useOfForce(sim: Simulation, pos: Vec2, label: string, kind: 'push' | 'gas' | 'water') {
  sim.stats.forceUses++;
  const tension = sim.metrics.tension;
  const severity = kind === 'push' ? 1 : 2;
  const recentOffences = sim.civs.some((c) => c.offence > 0.3 && c.state !== 'gone' && c.state !== 'detained' && dist(c, pos) < 40);
  let text = label;
  if (kind !== 'push' && sim.warningsGiven < 2) {
    sim.adjust('procedure', -22);
    sim.adjust('publicTrust', -10);
    text += ' SANS les deux sommations réglementaires';
    sim.addIncident('fault', 3, text + '.', pos);
    sim.alert('Faute de procédure : usage de la force sans sommations !', 'alert', pos);
  } else if (tension < 45 && !recentOffences) {
    sim.adjust('procedure', kind === 'push' ? -8 : -15);
    sim.adjust('publicTrust', kind === 'push' ? -5 : -9);
    text += ' – usage jugé disproportionné (pas de trouble grave constaté)';
    sim.addIncident('fault', kind === 'push' ? 2 : 3, text + '.', pos);
    sim.alert('Usage de la force disproportionné au regard de la situation.', 'alert', pos);
  } else {
    sim.adjust('publicTrust', kind === 'push' ? -2 : -5);
    sim.addIncident('force', severity, text + ' (cadre respecté).', pos);
  }
  sim.heat(kind === 'push' ? 5 : 9);
}

export function issueWarning(sim: Simulation) {
  if (sim.time - sim.lastWarningAt < 15) {
    sim.addLog('warn', 'Laissez à la foule le temps de réagir entre deux sommations (15 s).');
    return;
  }
  if (sim.warningsGiven >= 2) {
    sim.addLog('info', 'Les sommations ont déjà été effectuées.');
    return;
  }
  // portée : haut-parleur du véhicule de commandement ou mégaphone du commandant
  const sources: { p: Vec2; r: number }[] = [];
  const cmd = sim.commander;
  if (cmd) sources.push({ p: cmd, r: 40 });
  for (const v of sim.vehicles) if (v.type === 'command') sources.push({ p: v, r: 70 });
  sim.warningsGiven++;
  sim.stats.warnings++;
  sim.lastWarningAt = sim.time;
  const n = sim.warningsGiven;
  const text =
    n === 1
      ? 'Première sommation : « Obéissance à la loi. Dispersez-vous. »'
      : 'Dernière sommation : « Nous allons faire usage de la force. Dispersez-vous. »';
  sim.addLog('alert', text);
  sim.bus.emit('warning', { n, text });
  const unjustified = sim.metrics.tension < 35 && !sim.civs.some((c) => c.offence > 0.3 && c.state !== 'gone' && c.state !== 'detained');
  if (unjustified) {
    sim.adjust('procedure', -6);
    sim.adjust('publicTrust', -5);
    sim.addIncident('fault', 1, 'Sommation prononcée sans trouble à l’ordre public caractérisé.');
  }
  if (n >= 2) sim.dispersalOrdered = true;
  for (const c of sim.civs) {
    if (c.state === 'gone' || c.state === 'detained' || c.state === 'injured') continue;
    if (!sources.some((s) => dist(s.p, c) < s.r)) continue;
    c.fear = Math.min(1, c.fear + 0.12);
    const pLeave = (1 - c.traits.commitment) * 0.45 + c.fear * 0.25 + (n === 2 ? 0.2 : 0);
    if (c.profile !== 'agitator' && c.profile !== 'journalist' && sim.rng.chance(pLeave)) {
      c.state = 'disperse';
      c.path = [];
      c.goal = null;
    } else {
      c.traits.commitment = Math.max(0, c.traits.commitment - 0.1);
    }
  }
}

/** Planifie une action après un délai en secondes de simulation */
export function setTimeout0(sim: Simulation, delay: number, fn: () => void) {
  sim.director.schedule(sim.time + delay, fn);
}
