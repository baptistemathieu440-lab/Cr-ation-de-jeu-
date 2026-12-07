import type { Vec2 } from '../core/math';
import type { CivProfile, Weather } from '../sim/types';

export type MissionCategory =
  | 'pacifique' | 'tension' | 'rassemblement' | 'sport' | 'debordements' | 'evenement' | 'quartier' | 'urgence' | 'protection' | 'nocturne';

export const CATEGORY_LABELS: Record<MissionCategory, string> = {
  pacifique: 'Manifestation pacifique',
  tension: 'Manifestation sous tension',
  rassemblement: 'Rassemblement important',
  sport: 'Événement sportif',
  debordements: 'Débordements urbains',
  evenement: 'Sécurisation d’événement',
  quartier: 'Intervention en quartier',
  urgence: 'Situation d’urgence',
  protection: 'Protection de bâtiment',
  nocturne: 'Opération nocturne',
};

export type SpawnKind = 'march' | 'gather' | 'fanzone' | 'neighborhood' | 'scattered' | 'riot' | 'ceremony' | 'siege';

export interface CrowdSpec {
  size: [number, number];
  composition: Partial<Record<CivProfile, number>>;
  spawn: SpawnKind;
  routes?: Vec2[][];
  rallyPoint: Vec2;
  rallyRadius: number;
  baseAnger: [number, number];
  passersby: number;
  /** groupe opposé (contre-manifestants, supporters adverses) */
  counter?: { size: number; composition: Partial<Record<CivProfile, number>>; at: number };
}

export type PhaseKind = 'gather' | 'march' | 'rally' | 'disperse';
export interface PhaseDef {
  at: number;
  kind: PhaseKind;
  label: string;
}

export type ObjectiveType =
  | 'protectZone' | 'tensionNeverAbove' | 'avgTensionBelow' | 'maxCivInjuries' | 'maxOfficerInjuries' | 'arrestOffenders'
  | 'procedureAbove' | 'withinBudget' | 'marchArrives' | 'maxShopDamage' | 'evacuateZone' | 'trustAbove' | 'noForce'
  | 'noWrongArrests' | 'protectJournalists' | 'separateGroups';

export interface ObjectiveDef {
  id: string;
  label: string;
  primary: boolean;
  type: ObjectiveType;
  value?: number;
  zone?: string;
}

export type EventKind =
  | 'infiltration' | 'malaise' | 'rumeur' | 'contre_manif' | 'journaliste' | 'incendie' | 'pluie' | 'appel_calme'
  | 'enfant_perdu' | 'panne_radio' | 'renforts' | 'ordre_prefet' | 'interview' | 'coup_chaleur' | 'resultat_match';

export interface MissionDef {
  id: string;
  index: number;
  category: MissionCategory;
  title: string;
  location: string;
  summary: string;
  briefing: string[];
  difficulty: 1 | 2 | 3 | 4 | 5;
  unlockRank: number;
  durationSec: number;
  startHour: number;
  /** minutes de jeu par seconde réelle */
  timeScale: number;
  weather: Weather[];
  crowd: CrowdSpec;
  phases: PhaseDef[];
  objectives: ObjectiveDef[];
  constraints: { gasAllowed: boolean; maxUnits: number; notes: string[] };
  budget: number;
  events: EventKind[];
  eventInterval: [number, number];
  reward: { xp: number; budget: number };
  baseTrust: number;
}
