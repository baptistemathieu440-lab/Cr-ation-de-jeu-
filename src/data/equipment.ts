export type EquipmentId = 'casque' | 'bouclier' | 'protections' | 'masque' | 'camera' | 'trousse' | 'megaphone' | 'grenades';

export interface EquipmentDef {
  id: EquipmentId;
  name: string;
  price: number;
  /** Consommable (stock décrémenté à l’usage) ou dotation individuelle */
  consumable: boolean;
  effect: string;
  regulation: string;
  minRank: number;
}

export const EQUIPMENT: Record<EquipmentId, EquipmentDef> = {
  casque: { id: 'casque', name: 'Casque de protection', price: 320, consumable: false, effect: 'Blessures par projectiles −25 %', regulation: 'Dotation standard.', minRank: 0 },
  bouclier: { id: 'bouclier', name: 'Bouclier de protection', price: 450, consumable: false, effect: 'Blessures par projectiles −40 %, vitesse −5 %', regulation: 'Usage strictement défensif.', minRank: 0 },
  protections: { id: 'protections', name: 'Protections corporelles', price: 600, consumable: false, effect: 'Blessures −20 %, fatigue +10 %', regulation: 'Dotation standard.', minRank: 0 },
  masque: { id: 'masque', name: 'Masque filtrant', price: 180, consumable: false, effect: 'Immunise contre les nuages lacrymogènes', regulation: 'Obligatoire si usage de moyens lacrymogènes dans l’unité.', minRank: 0 },
  camera: { id: 'camera', name: 'Caméra-piéton', price: 750, consumable: false, effect: 'Fautes de procédure −30 %, confiance +', regulation: 'Enregistrement à déclencher lors de toute intervention (cadre fictif).', minRank: 0 },
  trousse: { id: 'trousse', name: 'Trousse de premiers secours', price: 140, consumable: false, effect: 'Premiers secours ×2 plus rapides', regulation: 'Dotation recommandée.', minRank: 0 },
  megaphone: { id: 'megaphone', name: 'Mégaphone', price: 260, consumable: false, effect: 'Portée des sommations et du dialogue +50 %', regulation: '—', minRank: 0 },
  grenades: { id: 'grenades', name: 'Moyens lacrymogènes (lot)', price: 900, consumable: true, effect: 'Nuage dispersant de zone (consommable)', regulation: 'Réservé aux unités qualifiées. Deux sommations préalables obligatoires ; usage proportionné uniquement en cas de troubles graves.', minRank: 2 },
};

export const EQUIPMENT_LIST = Object.values(EQUIPMENT);
