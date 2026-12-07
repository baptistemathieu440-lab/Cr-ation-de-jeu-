/** Grades du joueur (carrière) – fictifs, inspirés de la hiérarchie française */
export interface CareerRank {
  id: number;
  title: string;
  short: string;
  xp: number; // XP cumulée requise
  perks: string[];
}

export const CAREER_RANKS: CareerRank[] = [
  { id: 0, title: 'Lieutenant stagiaire', short: 'LTN-S', xp: 0, perks: ['Commandement de 2 sections + équipe de médiation'] },
  { id: 1, title: 'Lieutenant', short: 'LTN', xp: 600, perks: ['Débloque : Section Charlie', 'Débloque : Camion logistique', 'Missions de niveau 2'] },
  { id: 2, title: 'Capitaine', short: 'CNE', xp: 1600, perks: ['Débloque : Brigade d’interpellation', 'Formation « Moyens lacrymogènes »', 'Missions de niveau 3'] },
  { id: 3, title: 'Commandant', short: 'CDT', xp: 3200, perks: ['Débloque : Section Delta', 'Débloque : Camion lanceur d’eau', 'Missions de niveau 4'] },
  { id: 4, title: 'Commandant divisionnaire', short: 'CDT-D', xp: 5600, perks: ['Budget annuel +25 %', 'Missions de niveau 5'] },
  { id: 5, title: 'Commissaire divisionnaire', short: 'CD', xp: 9000, perks: ['Grade maximal – accès à toutes les opérations'] },
];

export function rankForXp(xp: number): CareerRank {
  let r = CAREER_RANKS[0];
  for (const k of CAREER_RANKS) if (xp >= k.xp) r = k;
  return r;
}

/** Grades des agents (personnel) */
export const OFFICER_GRADES = ['Gardien de la paix', 'Gardien de la paix', 'Sous-brigadier', 'Brigadier', 'Brigadier-chef', 'Major'] as const;
export type OfficerGrade = (typeof OFFICER_GRADES)[number];

export const SPECIALTIES = {
  mo: { label: 'Maintien de l’ordre', desc: 'Tenue de ligne : résistance à la pression (+25 %).' },
  secours: { label: 'Secourisme', desc: 'Premiers secours deux fois plus rapides.' },
  mediation: { label: 'Médiation', desc: 'Dialogue deux fois plus efficace pour apaiser.' },
  interpellation: { label: 'Interpellation', desc: 'Interpellations plus rapides et plus sûres.' },
  conduite: { label: 'Conduite', desc: 'Conduite des véhicules : usure réduite.' },
  transmissions: { label: 'Transmissions', desc: 'Améliore la coordination radio de l’unité.' },
} as const;
export type SpecialtyId = keyof typeof SPECIALTIES;
