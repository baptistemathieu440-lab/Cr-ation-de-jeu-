/** Types partagés client ⇄ serveur (et mode solo). */

export const MAX_PLAYERS = 8;
export const PLAYER_COLORS = ['#ffd23f', '#3ddc97', '#ff7eb6', '#7ae7ff', '#ff9f1c', '#b388ff', '#c6ff00', '#ffffff'];

export type SquadMode = 'ligne' | 'groupe';
export type SquadAction = 'aucune' | 'dialogue' | 'repousser';

export type Command =
  | { t: 'move'; squads: number[]; vehicles: number[]; x: number; y: number }
  | { t: 'mode'; squads: number[]; mode: SquadMode }
  | { t: 'action'; squads: number[]; action: SquadAction }
  | { t: 'arrest'; squad: number; civ: number }
  | { t: 'siren'; vehicle: number }
  | { t: 'spray'; vehicle: number };

export interface PlayerInfo {
  id: string;
  name: string;
  color: string;
  connected: boolean;
  host: boolean;
}

export interface LobbyState {
  code: string;
  hostId: string;
  missionId: string;
  phase: 'lobby' | 'playing' | 'ended';
  players: PlayerInfo[];
}

export interface ChatMessage {
  id: number;
  from: string; // nom ('' = système)
  color: string;
  text: string;
  at: number;
}

/** Codes compacts des types de civils dans les instantanés */
export const CIV_KINDS = ['pacifique', 'agite', 'casseur', 'supporterA', 'supporterB', 'banane', 'chien', 'pizza', 'mamie'] as const;
export type CivKind = (typeof CIV_KINDS)[number];

export interface SquadInfo {
  id: number;
  owner: string;
  name: string;
  mode: SquadMode;
  action: SquadAction;
  tx: number;
  ty: number;
  /** centre actuel */
  cx: number;
  cy: number;
  size: number;
  megaphoneOff: boolean;
}

export interface VehicleInfo {
  id: number;
  owner: string;
  kind: 'fourgon' | 'canon';
  name: string;
  water: number;
  detainees: number;
}

export interface ObjectiveView {
  label: string;
  primary: boolean;
  status: 'en cours' | 'réussi' | 'échoué';
  detail: string;
}

export type Fx =
  | { k: 'proj'; x1: number; y1: number; x2: number; y2: number; hit: boolean }
  | { k: 'pop'; x: number; y: number; text: string; color?: string }
  | { k: 'toast'; text: string; level: 'info' | 'bon' | 'alerte' | 'drole' }
  | { k: 'spark'; x: number; y: number }
  | { k: 'sfx'; name: 'sifflet' | 'impact' | 'interpellation' | 'vitre' | 'fanfare' | 'pluie' | 'ok' | 'raté' };

export interface Snapshot {
  tick: number;
  t: number;
  duration: number;
  phase: string;
  tension: number;
  riot: number;
  rain: boolean;
  paused: boolean;
  /** id, x, y, kind, flags (bit0-1 colère 0..3, bit2 repéré, bit3 trempé, bit4 interpellé, bit5 fuit, bit6 bagarre) */
  civ: number[];
  /** id, x, y, escouade, flags (bit0 sonné, bit1 escorte) */
  off: number[];
  /** id, x, y, angle×100, flags (bit0 sirène, bit1 arrosage) */
  veh: number[];
  squads: SquadInfo[];
  vehicles: VehicleInfo[];
  shops: number[]; // état 0..100 par boutique
  objectives: ObjectiveView[];
  scores: Record<string, number>;
  teamScore: number;
  fx: Fx[];
  march: number; // progression du cortège 0..1 (-1 si pas de cortège)
}

export interface StartInfo {
  missionId: string;
  seed: number;
  solo: boolean;
  players: PlayerInfo[];
}

export interface PlayerResult {
  id: string;
  name: string;
  color: string;
  score: number;
  arrests: number;
  wrongArrests: number;
  calmSeconds: number;
  badges: string[]; // identifiants de succès débloqués dans la partie (banane, chien...)
}

export interface GameResult {
  missionId: string;
  missionTitle: string;
  success: boolean;
  reason: string;
  score: number;
  stars: 0 | 1 | 2 | 3;
  objectives: ObjectiveView[];
  players: PlayerResult[];
  stats: { avgTension: number; maxTension: number; arrests: number; wrongArrests: number; injuries: number; officersHit: number; shopDamage: number; intrusions: number; duration: number };
  solo: boolean;
}

export interface LeaderboardEntry {
  missionId: string;
  score: number;
  stars: number;
  players: string[];
  mode: 'solo' | 'multi';
  date: number;
}

export function sanitizeName(raw: unknown): string {
  const s = typeof raw === 'string' ? raw : '';
  const clean = s.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
  return clean || 'Agent';
}
