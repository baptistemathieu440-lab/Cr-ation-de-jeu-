import { clamp } from '../core/math';
import { rankForXp } from '../data/ranks';
import type { Profile } from '../game/profile';
import type { Simulation, Stats } from '../sim/Simulation';
import type { IncidentRecord, Metrics, Weather } from '../sim/types';

export interface OfficerOutcome {
  personnelId: string;
  name: string;
  unit: string;
  health: number;
  fatigue: number;
  arrests: number;
  faults: number;
  hits: number;
  xp: number;
  note: string;
}

export interface MissionReport {
  id: string;
  missionId: string;
  missionTitle: string;
  date: number;
  success: boolean;
  reason: string;
  grade: 'S' | 'A' | 'B' | 'C' | 'D' | 'E';
  score: number;
  duration: number;
  weather: Weather;
  metrics: Metrics;
  avgTension: number;
  stats: Stats;
  objectives: { label: string; primary: boolean; status: string; detail: string }[];
  incidents: IncidentRecord[];
  tensionHistory: number[];
  headlines: string[];
  hierarchy: string;
  investigation: { opened: boolean; text: string; sanction: string | null };
  rewards: string[];
  xpGained: number;
  budgetDelta: number;
  reputationDelta: number;
  officers: OfficerOutcome[];
  budget: number;
  cost: number;
}

export function buildReport(sim: Simulation): MissionReport {
  const m = sim.metrics;
  const s = sim.stats;
  const ended = sim.ended ?? { success: false, reason: 'Opération interrompue.' };
  const avgTension = s.tensionSamples ? s.tensionSum / s.tensionSamples : 0;
  sim.director.evaluateObjectives(true);
  const objectives = sim.director.objectives.map((o) => ({ label: o.def.label, primary: o.def.primary, status: o.status, detail: o.detail }));
  const secOk = objectives.filter((o) => !o.primary && o.status === 'success').length;
  const secTotal = objectives.filter((o) => !o.primary).length || 1;
  const overspend = Math.max(0, m.cost - sim.mission.budget);
  let score =
    0.24 * m.civilSafety + 0.12 * m.agentState + 0.18 * m.publicTrust + 0.2 * m.procedure + 0.14 * (100 - avgTension) + 0.12 * (secOk / secTotal) * 100;
  score -= (overspend / sim.mission.budget) * 40;
  if (!ended.success) score = Math.min(score, 44);
  score = clamp(Math.round(score), 0, 100);
  const grade = score >= 90 ? 'S' : score >= 80 ? 'A' : score >= 70 ? 'B' : score >= 58 ? 'C' : score >= 45 ? 'D' : 'E';

  // médias
  const headlines: string[] = [];
  const city = 'Valmont';
  if (ended.success && m.publicTrust >= 65 && s.forceUses === 0) headlines.push(`${city} : « ${sim.mission.title} » s’est déroulé(e) dans le calme, un dispositif policier salué`);
  if (s.arrestsWrong > 0) headlines.push(`Interpellations contestées à ${city} : des images circulent sur les réseaux sociaux`);
  if (s.faults > 0) headlines.push(`Un geste d’un policier filmé lors de « ${sim.mission.title} » : l’inspection saisie`);
  if (s.gasUsed > 0) headlines.push(`Gaz lacrymogènes en centre-ville : ${s.warnings >= 2 ? 'les autorités défendent un usage encadré' : 'polémique sur l’absence de sommations'}`);
  if (sim.shopDamagePct() > 30) headlines.push(`Vitrines brisées et commerces dégradés : les commerçants de ${city} en colère`);
  if (s.civSerious > 0) headlines.push(`${s.civSerious} blessé(s) grave(s) lors des événements de ${city}`);
  if (s.arrestsJustified >= 3 && s.arrestsWrong === 0) headlines.push(`${s.arrestsJustified} casseurs interpellés : la stratégie d’interpellations ciblées porte ses fruits`);
  if (s.mediationSeconds > 60) headlines.push('Le dialogue privilégié par les forces de l’ordre a permis de faire baisser la tension');
  if (!ended.success) headlines.push(`Fiasco sécuritaire à ${city} : la préfecture sous le feu des critiques`);
  if (headlines.length === 0) headlines.push(`${city} : une opération de maintien de l’ordre sans incident notable`);

  // inspection / enquête administrative
  const grave = sim.incidents.filter((i) => i.kind === 'fault' && i.severity === 3).length;
  const opened = grave > 0 || m.procedure < 55 || s.arrestsWrong >= 2;
  let sanction: string | null = null;
  let invText = 'Aucune enquête administrative ouverte : les procédures ont été respectées.';
  if (opened) {
    if (m.procedure < 35 || grave >= 3) sanction = 'Blâme inscrit au dossier du commandant d’opération';
    else if (m.procedure < 55 || grave >= 1) sanction = 'Avertissement';
    invText = `Une enquête administrative (inspection générale, cadre fictif) est ouverte : ${grave} manquement(s) grave(s), ${s.arrestsWrong} interpellation(s) contestée(s), indice de procédure ${Math.round(m.procedure)}/100.`;
    if (!sanction) invText += ' Conclusion : manquements mineurs, rappel des règles.';
  }

  // évaluation hiérarchique
  const strengths: string[] = [];
  const weaknesses: string[] = [];
  if (m.civilSafety >= 85) strengths.push('la protection des personnes');
  else weaknesses.push('la sécurité des personnes présentes');
  if (m.procedure >= 85) strengths.push('le respect rigoureux des procédures');
  else if (m.procedure < 65) weaknesses.push('le respect du cadre légal d’emploi de la force');
  if (avgTension < 40) strengths.push('la maîtrise de la tension');
  else if (avgTension > 60) weaknesses.push('la gestion de la montée en tension');
  if (m.agentState >= 75) strengths.push('la gestion des effectifs');
  else weaknesses.push('la gestion de la fatigue et du stress des effectifs');
  if (overspend > 0) weaknesses.push(`la maîtrise budgétaire (dépassement de ${Math.round(overspend).toLocaleString('fr-FR')} €)`);
  const hierarchy =
    (ended.success ? 'L’opération est jugée réussie. ' : 'L’opération est jugée en échec. ') +
    (strengths.length ? `L’état-major relève positivement ${strengths.join(', ')}. ` : '') +
    (weaknesses.length ? `Des axes de progrès sont identifiés concernant ${weaknesses.join(', ')}.` : 'Aucune réserve particulière.');

  // récompenses
  const mult = { S: 1.5, A: 1.25, B: 1, C: 0.8, D: 0.5, E: 0.2 }[grade];
  // l’expérience acquise est proportionnelle au temps réellement passé sur le terrain
  const played = clamp(sim.time / sim.mission.durationSec, 0, 1);
  let xp = Math.round(sim.mission.reward.xp * mult * (ended.success ? 1 : played));
  let budgetDelta = ended.success ? Math.round(sim.mission.reward.budget * Math.min(1.2, mult)) : 0;
  budgetDelta -= Math.round(overspend);
  let repDelta = Math.round((score - 60) / 4);
  const rewards: string[] = [];
  if ((grade === 'S' || grade === 'A') && !opened) {
    rewards.push('Lettre de félicitations du préfet (+5 000 €)');
    budgetDelta += 5000;
    repDelta += 3;
  }
  if (sanction) {
    repDelta -= sanction.startsWith('Blâme') ? 10 : 5;
    xp = Math.round(xp * 0.6);
  }

  const officers: OfficerOutcome[] = sim.officers
    .filter((o) => o.personnelId !== 'CMD' && o.personnelId !== 'TMP')
    .map((o) => {
      let note = 'RAS';
      if (o.faults > 0) note = 'Mis en cause (faute)';
      else if (o.arrests >= 2) note = 'Témoignage de satisfaction';
      else if (o.health < 40) note = 'Blessé en service';
      return {
        personnelId: o.personnelId, name: o.name, unit: sim.unit(o.unitId)?.callsign ?? '', health: Math.round(o.health), fatigue: Math.round(o.fatigue),
        arrests: o.arrests, faults: o.faults, hits: o.hitsTaken, xp: Math.round(4 + o.arrests * 2 + (ended.success ? 3 : 0) - o.faults * 2), note,
      };
    });

  return {
    id: `R${Date.now()}`,
    missionId: sim.mission.id,
    missionTitle: sim.mission.title,
    date: Date.now(),
    success: ended.success,
    reason: ended.reason,
    grade,
    score,
    duration: Math.round(sim.time),
    weather: sim.weather,
    metrics: { ...m },
    avgTension: Math.round(avgTension),
    stats: { ...s, intrusions: { ...s.intrusions } },
    objectives,
    incidents: sim.incidents.slice(-80),
    tensionHistory: [...sim.tensionHistory],
    headlines: headlines.slice(0, 4),
    hierarchy,
    investigation: { opened, text: invText, sanction },
    rewards,
    xpGained: xp,
    budgetDelta,
    reputationDelta: repDelta,
    officers,
    budget: sim.mission.budget,
    cost: Math.round(m.cost),
  };
}

/** Applique les conséquences d’une mission à la carrière (données persistantes). */
export function applyReport(profile: Profile, report: MissionReport, sim: Simulation): Profile {
  const p: Profile = structuredClone(profile);
  const oldRank = rankForXp(p.xp);
  p.xp = Math.max(0, p.xp + report.xpGained);
  p.budget += report.budgetDelta;
  p.reputation = clamp(p.reputation + report.reputationDelta, 0, 100);
  if (report.investigation.sanction) p.sanctions.push(`${new Date(report.date).toLocaleDateString('fr-FR')} – ${report.missionTitle} : ${report.investigation.sanction}`);
  for (const r of report.rewards) p.commendations.push(`${new Date(report.date).toLocaleDateString('fr-FR')} – ${report.missionTitle} : ${r}`);
  for (const oc of report.officers) {
    const rec = p.personnel.find((x) => x.id === oc.personnelId);
    if (!rec) continue;
    rec.missions++;
    rec.experience = Math.min(100, rec.experience + Math.max(0, oc.xp));
    rec.arrests += oc.arrests;
    rec.faults += oc.faults;
    rec.fatigue = Math.round(oc.fatigue * 0.5);
    rec.health = Math.max(60, oc.health);
    if (oc.health < 15) {
      rec.unavailable = 2;
      rec.history.push(`${report.missionTitle} : blessé en service (indisponible 2 opérations).`);
    } else if (oc.health < 40) {
      rec.unavailable = 1;
      rec.history.push(`${report.missionTitle} : blessure légère (indisponible 1 opération).`);
    }
    if (oc.faults > 0) {
      rec.discipline = Math.max(10, rec.discipline - 8);
      rec.history.push(`${report.missionTitle} : rapport d’incident (geste disproportionné / procédure).`);
    } else if (oc.arrests >= 2) {
      rec.commendations++;
      rec.history.push(`${report.missionTitle} : témoignage de satisfaction (${oc.arrests} interpellations).`);
    }
  }
  // les agents non engagés récupèrent
  const engaged = new Set(report.officers.map((o) => o.personnelId));
  for (const rec of p.personnel) {
    if (!engaged.has(rec.id)) {
      rec.fatigue = Math.max(0, rec.fatigue - 30);
      if (rec.unavailable > 0) rec.unavailable--;
    }
  }
  // flotte : carburant, état, kilométrage
  for (const v of sim.vehicles) {
    const rec = p.fleet.find((f) => f.id === v.fleetId);
    if (!rec) continue;
    rec.fuel = Math.round(v.fuel * 10) / 10;
    rec.condition = Math.round(v.condition * 10) / 10;
    rec.odometer = Math.round(rec.odometer + (v.odometer - rec.odometer));
  }
  if (sim.mission.constraints.gasAllowed) p.stock.grenades = sim.director.gasStock;
  p.history.push(report);
  if (p.history.length > 40) p.history.shift();
  const newRank = rankForXp(p.xp);
  if (newRank.id > oldRank.id) {
    p.commendations.push(`Promotion au grade de ${newRank.title}.`);
    if (newRank.id === 4) p.budget += 25000;
  }
  return p;
}
