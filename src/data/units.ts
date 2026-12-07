import type { EquipmentId } from './equipment';

export type UnitKind = 'section' | 'mediation' | 'bri';

export interface UnitTemplate {
  id: string;
  name: string;
  callsign: string;
  kind: UnitKind;
  size: number;
  color: string;
  minRank: number;
  defaultLoadout: EquipmentId[];
  costPerHour: number;
  desc: string;
}

export const UNIT_TEMPLATES: UnitTemplate[] = [
  { id: 'alpha', name: 'Section Alpha', callsign: 'ALPHA', kind: 'section', size: 8, color: '#3b82f6', minRank: 0, defaultLoadout: ['casque', 'bouclier', 'protections'], costPerHour: 320, desc: 'Section de maintien de l’ordre polyvalente.' },
  { id: 'bravo', name: 'Section Bravo', callsign: 'BRAVO', kind: 'section', size: 8, color: '#22c55e', minRank: 0, defaultLoadout: ['casque', 'bouclier', 'protections'], costPerHour: 320, desc: 'Section de maintien de l’ordre polyvalente.' },
  { id: 'med', name: 'Équipe de médiation', callsign: 'DIALOGUE', kind: 'mediation', size: 4, color: '#eab308', minRank: 0, defaultLoadout: ['megaphone', 'camera'], costPerHour: 150, desc: 'Agents en tenue allégée, spécialisés dans le dialogue avec les organisateurs et la foule.' },
  { id: 'charlie', name: 'Section Charlie', callsign: 'CHARLIE', kind: 'section', size: 8, color: '#a855f7', minRank: 1, defaultLoadout: ['casque', 'bouclier', 'protections'], costPerHour: 320, desc: 'Section supplémentaire de maintien de l’ordre.' },
  { id: 'bri', name: 'Brigade d’interpellation', callsign: 'TANGO', kind: 'bri', size: 6, color: '#f97316', minRank: 2, defaultLoadout: ['casque', 'protections', 'camera'], costPerHour: 300, desc: 'Agents mobiles, sans bouclier, spécialisés dans les interpellations ciblées.' },
  { id: 'delta', name: 'Section Delta', callsign: 'DELTA', kind: 'section', size: 8, color: '#ec4899', minRank: 3, defaultLoadout: ['casque', 'bouclier', 'protections'], costPerHour: 320, desc: 'Section de réserve.' },
];

export const TRAININGS = {
  lacrymo: { id: 'lacrymo', name: 'Qualification moyens lacrymogènes', cost: 6000, minRank: 2, desc: 'Autorise l’unité à employer des moyens lacrymogènes (avec sommations).' },
  deesc: { id: 'deesc', name: 'Désescalade et communication', cost: 3500, minRank: 0, desc: 'Effet apaisant de l’unité +30 % ; réduit le stress.' },
  stress: { id: 'stress', name: 'Gestion du stress', cost: 3000, minRank: 0, desc: 'Discipline +20 : réduit fortement le risque de faute individuelle.' },
  secours: { id: 'secours', name: 'Secourisme avancé', cost: 2500, minRank: 0, desc: 'Premiers secours +50 % plus rapides pour toute l’unité.' },
  ligne: { id: 'ligne', name: 'Tenue de ligne', cost: 4000, minRank: 1, desc: 'Fatigue sous pression −30 %, poussée de la foule mieux contenue.' },
} as const;
export type TrainingId = keyof typeof TRAININGS;
